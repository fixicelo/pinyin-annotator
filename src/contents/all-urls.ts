import type { PlasmoCSConfig } from "plasmo"

import { Storage } from "@plasmohq/storage"

import {
  BACKDROP_ATTR,
  DEFAULT_IGNORED_NODES,
  IS_ANNOTATED_ATTR,
  NON_CHINESE_CLASS,
  PronunciationSystem,
  ResponseStatus,
  RESULT_CLASS,
  RubyPosition,
  TAB_ANNOTATION_QUERY,
  TAG_NAME,
  ToneType,
  UserAction,
  type AnnotatorActionMessage,
  type HtmlOptions,
  type Response,
  type UserPreferences
} from "~constants"
import {
  ANNOTATION_SCALE_DEFAULT,
  clampAnnotationScale,
  getAnnotationFontSizeEm,
  getScaledTextFontSize,
  getScaledTextLineHeight,
  SCALE_TEXT_TOGETHER_DEFAULT
} from "~lib/annotation-scale"
import { buildCaptionBackdropCss } from "~lib/caption-styles"
import { reportFrameStatus } from "~lib/frame-status"
import { createMutationBatcher } from "~lib/mutation-batcher"
import { collectMutationRoots } from "~lib/mutation-roots"
import { loadUserPreferences, saveUserPreferences } from "~lib/user-preferences"
import {
  backdropHostFor,
  buildAnnotatedFragment,
  clearAnnotation,
  createReadingContextCache,
  findReadingContext,
  findTextNodesWithContent,
  isAnnotated
} from "~util"

/**
 * Video captions normally live in a cross-origin player iframe — a separate
 * document the top frame can neither read nor annotate — so the annotator has
 * to be injected into every frame instead of the top document alone.
 */
export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  all_frames: true
}

type ActionHandlers = {
  [action in UserAction]?: (data?: UserPreferences) => void
}

export class Annotator {
  private storage = new Storage()
  private mutationObserver: MutationObserver
  private isObserverEnabled = true
  private autoAnnotate = false
  private cachedIgnoredNodes: string[] = DEFAULT_IGNORED_NODES
  private styleTag: HTMLStyleElement | null = null
  private styleCss = ""
  private annotationVersion = 0

  private htmlOptions: HtmlOptions = {
    toneType: ToneType.Symbol
  }
  private observerOptions: MutationObserverInit = {
    characterData: true,
    childList: true,
    subtree: true
  }
  private mutationBatcher = createMutationBatcher((mutations, version) => {
    void this.processDOMMutations(mutations, version)
  })
  private lastAppliedStyleKey = ""

  constructor() {
    this.mutationObserver = new MutationObserver((mutations) =>
      this.mutationBatcher.push(mutations, this.annotationVersion)
    )
    chrome.runtime.onMessage.addListener(this.handleUserAction.bind(this))
    this.init()
  }

  private async init() {
    await this.syncUserPreferences()
    if (this.autoAnnotate || (await this.isTabAnnotating())) {
      await this.actionHandlers[UserAction.Annotate]()
      // Nothing asked this document for an answer, but the toolbar icon follows
      // whatever ends up annotated, including a page annotated as it loads.
      this.reportStatus()
    }
  }

  /** Tells the background and the popup which state this frame ended up in. */
  private reportStatus(requestId?: number) {
    const target = this.getObservationTarget()
    reportFrameStatus(
      requestId,
      target && isAnnotated(target)
        ? ResponseStatus.Annotated
        : ResponseStatus.NotAnnotated
    )
  }

  /**
   * A frame that appears after the user asked for annotations — the player
   * iframe of a streaming site — never received that click, so it asks the
   * background whether its tab is annotating and joins in.
   */
  private async isTabAnnotating(): Promise<boolean> {
    try {
      const response = await chrome.runtime.sendMessage({
        type: TAB_ANNOTATION_QUERY
      })
      return Boolean(response?.annotating)
    } catch {
      // No background to answer, which is not worth failing startup over.
      return false
    }
  }

  /**
   * A frame can be asked to annotate before it has a body. Waiting for one
   * costs nothing and keeps the frame from starting idle.
   */
  private retryWhenDocumentReady() {
    if (document.readyState !== "loading") {
      return
    }

    const version = this.annotationVersion
    document.addEventListener(
      "DOMContentLoaded",
      () => {
        if (version !== this.annotationVersion) {
          return
        }
        void this.actionHandlers[UserAction.Annotate]()
      },
      { once: true }
    )
  }

  private getObservationTarget(): HTMLElement {
    return document.querySelector("body")
  }

  private async processDOMMutations(
    mutationsList: MutationRecord[],
    version: number
  ) {
    if (!this.isObserverEnabled) {
      return
    }

    // Walks run one after another: two overlapping sweeps would interleave
    // reads with each other's writes and force the style flush that the
    // read/write split in processNodes exists to avoid.
    for (const root of collectMutationRoots(mutationsList)) {
      await this.processNodes(root, this.htmlOptions, version)
    }
  }

  public async syncUserPreferences(options: UserPreferences = {}) {
    const storedPreferences = await loadUserPreferences(this.storage)

    const updatedPreferences = {
      toneType:
        options.toneType || storedPreferences.toneType || ToneType.Symbol,
      pronunciationSystem:
        options.pronunciationSystem ||
        storedPreferences.pronunciationSystem ||
        PronunciationSystem.Pinyin,
      observerEnabled:
        options.observerEnabled !== undefined
          ? options.observerEnabled
          : storedPreferences.observerEnabled !== undefined
            ? storedPreferences.observerEnabled
            : true,
      rubyPosition:
        options.rubyPosition ||
        storedPreferences.rubyPosition ||
        RubyPosition.OVER,
      autoAnnotate:
        options.autoAnnotate !== undefined
          ? options.autoAnnotate
          : storedPreferences.autoAnnotate !== undefined
            ? storedPreferences.autoAnnotate
            : false,
      annotationScale:
        options.annotationScale !== undefined
          ? clampAnnotationScale(options.annotationScale)
          : storedPreferences.annotationScale !== undefined
            ? clampAnnotationScale(storedPreferences.annotationScale)
            : ANNOTATION_SCALE_DEFAULT,
      scaleTextTogether:
        options.scaleTextTogether !== undefined
          ? options.scaleTextTogether
          : storedPreferences.scaleTextTogetherTouched
            ? storedPreferences.scaleTextTogether !== undefined
              ? storedPreferences.scaleTextTogether
              : SCALE_TEXT_TOGETHER_DEFAULT
            : SCALE_TEXT_TOGETHER_DEFAULT,
      scaleTextTogetherTouched:
        options.scaleTextTogetherTouched !== undefined
          ? options.scaleTextTogetherTouched
          : storedPreferences.scaleTextTogetherTouched !== undefined
            ? storedPreferences.scaleTextTogetherTouched
            : false
    }

    const shouldPersistPreferences =
      updatedPreferences.toneType !== storedPreferences.toneType ||
      updatedPreferences.pronunciationSystem !==
        storedPreferences.pronunciationSystem ||
      updatedPreferences.observerEnabled !==
        storedPreferences.observerEnabled ||
      updatedPreferences.rubyPosition !== storedPreferences.rubyPosition ||
      updatedPreferences.autoAnnotate !== storedPreferences.autoAnnotate ||
      updatedPreferences.annotationScale !==
        storedPreferences.annotationScale ||
      updatedPreferences.scaleTextTogether !==
        storedPreferences.scaleTextTogether ||
      updatedPreferences.scaleTextTogetherTouched !==
        storedPreferences.scaleTextTogetherTouched

    if (shouldPersistPreferences) {
      await saveUserPreferences(this.storage, updatedPreferences)
    }

    this.updateStyle(
      updatedPreferences.rubyPosition,
      updatedPreferences.annotationScale,
      updatedPreferences.scaleTextTogether
    )

    this.htmlOptions = {
      ...this.htmlOptions,
      toneType: updatedPreferences.toneType,
      pronunciationSystem: updatedPreferences.pronunciationSystem
    }
    this.setObserverEnabled(updatedPreferences.observerEnabled)
    this.autoAnnotate = updatedPreferences.autoAnnotate

    // A list the user has touched wins as-is; the defaults are only what the
    // box starts with. The annotator's own markup is always skipped, or it
    // would re-annotate its own output.
    const ignored = new Set(
      storedPreferences.ignoredNodes.length === 0
        ? DEFAULT_IGNORED_NODES
        : storedPreferences.ignoredNodes
    )
    ignored.add(TAG_NAME.toUpperCase())
    this.cachedIgnoredNodes = [...ignored]
  }

  /**
   * Applies the Monitor setting to the observer itself. Turning it off
   * disconnects rather than letting the observer keep recording mutations the
   * annotator will ignore, and turning it on re-attaches to a page that was
   * annotated while no observer was attached.
   */
  private setObserverEnabled(enabled: boolean) {
    if (this.isObserverEnabled === enabled) {
      return
    }
    this.isObserverEnabled = enabled

    if (!enabled) {
      this.mutationObserver.disconnect()
      this.mutationBatcher.cancel()
      return
    }

    const target = this.getObservationTarget()
    if (target && isAnnotated(target)) {
      this.mutationObserver.observe(target, this.observerOptions)
    }
  }

  private updateStyle(
    rubyPosition: RubyPosition,
    annotationScale: number,
    scaleTextTogether: boolean
  ) {
    const annotationFontSize = getAnnotationFontSizeEm(
      annotationScale,
      rubyPosition,
      scaleTextTogether
    )
    const scaledTextFontSize = getScaledTextFontSize(
      annotationScale,
      scaleTextTogether
    )
    const scaledTextLineHeight = getScaledTextLineHeight(
      annotationScale,
      rubyPosition,
      scaleTextTogether
    )
    const nextStyleKey = `${rubyPosition}:${annotationFontSize}:${scaledTextFontSize}:${scaledTextLineHeight}`
    if (this.lastAppliedStyleKey === nextStyleKey) {
      return
    }

    this.lastAppliedStyleKey = nextStyleKey
    const flexboxFallback =
      rubyPosition === RubyPosition.RIGHT
        ? `
      @supports not (ruby-position: inter-character) {
        .${RESULT_CLASS}[${IS_ANNOTATED_ATTR}] {
          display: inline-flex;
          align-items: center;
        }
        .${RESULT_CLASS}[${IS_ANNOTATED_ATTR}] ruby {
          display: contents;
        }
        .${RESULT_CLASS}[${IS_ANNOTATED_ATTR}] rt {
          display: inline-block;
          writing-mode: vertical-lr;
          text-orientation: upright;
          font-size: ${annotationFontSize};
          line-height: 1;
          padding-left: 1px;
        }
      }
    `
        : ""
    const captionBackdrop = buildCaptionBackdropCss(
      rubyPosition,
      annotationFontSize
    )
    this.styleCss = `
      ${TAG_NAME} {
        ruby-position: ${rubyPosition};
      }
      .${RESULT_CLASS}[${IS_ANNOTATED_ATTR}],
      .${NON_CHINESE_CLASS} {
        font-size: ${scaledTextFontSize};
        line-height: ${scaledTextLineHeight};
      }
      .${RESULT_CLASS}[${IS_ANNOTATED_ATTR}] rt {
        font-size: ${annotationFontSize};
      }
      ${flexboxFallback}
      ${captionBackdrop}
    `

    if (this.styleTag) {
      this.styleTag.innerHTML = this.styleCss
    }
  }

  /**
   * Adds the stylesheet on first use. A frame that never annotates anything —
   * an ad iframe, a page without Chinese — should not pay for a style element
   * the page will not use.
   */
  private ensureStyleTag() {
    if (this.styleTag) {
      return
    }

    this.styleTag = document.createElement("style")
    this.styleTag.innerHTML = this.styleCss
    // XML documents have no head; HTML ones always do, but the parser may not
    // have created it yet when the content script starts.
    ;(document.head ?? document.documentElement).appendChild(this.styleTag)
  }

  /**
   * Yields to the main thread so the page can paint between chunks of work.
   *
   * requestAnimationFrame is the natural choice while the document is visible,
   * but it never fires while it is hidden. Waiting on it there stalls
   * annotation partway through a large page, leaves the action without a
   * response, and keeps the mutation observer detached, so a timer backs it up.
   */
  private yieldToMainThread(): Promise<void> {
    return new Promise((resolve) => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        resolve()
      }

      if (!document.hidden && typeof requestAnimationFrame === "function") {
        requestAnimationFrame(finish)
        // Also covers rAF being throttled for an occluded window.
        setTimeout(finish, 250)
        return
      }

      setTimeout(finish, 0)
    })
  }

  private async processNodes(
    root: Node,
    htmlOptions: HtmlOptions,
    version: number
  ) {
    const nodes = findTextNodesWithContent(root, this.cachedIgnoredNodes)
    // Readings are chosen from the block around each node, and the offsets are
    // shared between the nodes of one sweep instead of rebuilt for each.
    const readingContexts = createReadingContextCache()

    // Read the whole subtree before writing anything to it. getComputedStyle
    // and the reading index both force the browser to resolve style, and a
    // write between two reads makes every later node pay for a recalculation
    // of everything the previous write invalidated.
    const planned: Array<{ node: Node; fragment: DocumentFragment }> = []
    const backdropHosts = new Set<Element>()

    for (let i = 0; i < nodes.length; i++) {
      if (i > 0 && i % 80 === 0) {
        await this.yieldToMainThread()
      }

      if (version !== this.annotationVersion) {
        return
      }

      const node = nodes[i]
      if (!node.isConnected) {
        continue
      }

      // Resolved before the text node is replaced: the host is only
      // recognisable while it still holds nothing but text.
      const host = backdropHostFor(node.parentElement)
      if (host) {
        backdropHosts.add(host)
      }

      planned.push({
        node,
        fragment: buildAnnotatedFragment(
          node.textContent,
          htmlOptions,
          findReadingContext(node, readingContexts, htmlOptions)
        )
      })
    }

    for (const host of backdropHosts) {
      host.setAttribute(BACKDROP_ATTR, "")
    }

    for (let i = 0; i < planned.length; i++) {
      if (i > 0 && i % 80 === 0) {
        await this.yieldToMainThread()
      }

      if (version !== this.annotationVersion) {
        return
      }

      const { node, fragment } = planned[i]
      if (node.isConnected && node.parentNode) {
        node.parentNode.replaceChild(fragment, node)
      }
    }
  }

  private actionHandlers: ActionHandlers = {
    [UserAction.Check]: async () => await this.syncUserPreferences(),
    [UserAction.UpdateOptions]: async (options: UserPreferences) =>
      await this.syncUserPreferences(options),
    [UserAction.Annotate]: async () => {
      await this.syncUserPreferences()
      this.ensureStyleTag()
      this.actionHandlers[UserAction.Clear]()

      const target = this.getObservationTarget()
      if (!target) {
        this.retryWhenDocumentReady()
        return
      }

      const version = ++this.annotationVersion
      await this.processNodes(target, this.htmlOptions, version)

      if (this.isObserverEnabled && version === this.annotationVersion) {
        this.mutationObserver.observe(target, this.observerOptions)
      }
    },
    [UserAction.Clear]: () => {
      this.annotationVersion++
      this.mutationBatcher.cancel()
      this.mutationObserver.disconnect()
      const target = this.getObservationTarget()
      if (target) {
        clearAnnotation(target)
      }
    }
  }

  public handleUserAction(
    message: AnnotatorActionMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: Response) => void
  ) {
    const actionHandler = message?.action
      ? this.actionHandlers[message.action]
      : undefined
    if (!actionHandler) {
      // Not an action this version sends — a frame status report from another
      // frame, or a message from a newer version. Leave it unanswered.
      return false
    }

    ;(async () => {
      try {
        await actionHandler(message.data)

        const target = this.getObservationTarget()
        const response = {
          status:
            target && isAnnotated(target)
              ? ResponseStatus.Annotated
              : ResponseStatus.NotAnnotated
        }
        sendResponse(response)
        // tabs.sendMessage only delivers the first frame's response, so every
        // frame also reports itself for the popup and background to merge.
        this.reportStatus(message.requestId)
      } catch (error) {
        console.debug("Error handling user action:", error)
        sendResponse({ status: ResponseStatus.NotAnnotated })
        this.reportStatus(message.requestId)
      }
    })()
    return true
  }
}

function canAnnotateDocument(): boolean {
  try {
    // An XML or SVG document has no body to observe and no head the
    // stylesheet could attach to, so annotating one only throws.
    if (document.contentType && !/x?html/i.test(document.contentType)) {
      return false
    }
    return !!document.documentElement
  } catch {
    return false
  }
}

if (canAnnotateDocument()) {
  void new Annotator()
}
