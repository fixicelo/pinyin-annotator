import designSystemCss from "data-text:~/popup/design-system.css"
import popupCss from "data-text:~/popup/popup.css"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import chineseFindIcon from "url:~/assets/chinese-find.png"
import iconUrl from "url:~/assets/icon.png"

import { useStorage } from "@plasmohq/storage/hook"

import {
  NON_CHINESE_CLASS,
  PronunciationSystem,
  RESULT_CLASS,
  RubyPosition,
  StorageKey,
  TabStatus,
  ToneType,
  UserAction,
  type HtmlOptions,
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
import {
  applyLanguage,
  LOCALE_NAMES,
  SUPPORTED_LOCALES,
  t,
  useI18n
} from "~lib/i18n"
import { isFirefoxAndroid } from "~lib/platform"
import { useCommandShortcut } from "~lib/use-command-shortcut"
import { convertTextContentToHtml } from "~util"

import { BrowserMock, Pointer } from "../components/browser-mock"
import { MobileBrowserMock } from "../components/mobile-browser-mock"
import { openOptionsPage } from "../popup/openOptionsPage"
import PopupView from "../popup/PopupView"

import "./welcome.css"

const REPO_URL = "https://github.com/fixicelo/pinyin-annotator"
const FEEDBACK_URL = "https://github.com/fixicelo/pinyin-annotator/issues/new"

/**
 * Chinese Find, the sibling extension. This guide is the mirror of its own:
 * there this extension is the one being recommended, here it is the one being
 * pinned and Chinese Find is the row that links out.
 */
const CHINESE_FIND_STORES = {
  chrome:
    "https://chrome.google.com/webstore/detail/ggdpaigngdljdilmcbdeeffahjpmgema",
  edge: "https://microsoftedge.microsoft.com/addons/detail/peebdkhlndmpmhdlgalnkcmkklipockf",
  firefox: "https://addons.mozilla.org/addon/chinese-find/"
} as const
const CHINESE_FIND_UTM = "?utm_source=pinyin-annotator&utm_medium=onboarding"
/** Its store name, which is Chinese in every locale it is listed in. */
const CHINESE_FIND_NAME = "繁簡易搜"
/**
 * Their store icon, bundled: the guide is opened on an install, before anything
 * has been granted to reach the network, and an icon that arrives from a store
 * is one more request this page does not need to make.
 */
const CHINESE_FIND_ICON = chineseFindIcon

function chineseFindUrl(): string {
  const ua = navigator.userAgent
  const store = ua.includes("Firefox/")
    ? "firefox"
    : ua.includes("Edg/")
      ? "edge"
      : "chrome"
  return CHINESE_FIND_STORES[store] + CHINESE_FIND_UTM
}

const ARTICLE_TITLE = "字上有音"
const PAGE_SAMPLE = "讀音落在字上，一頁書就有了聲音。"
const PAGE_SAMPLE_SECOND_LINE = "看得懂讀音，陌生的字不再停頓。"
/** Short enough to sit on one line of a cue, as a subtitle would. */
const CAPTION_SAMPLES = [
  "字幕一句一句地出現。",
  "每個字上方都有讀音。",
  "換句時，讀音也跟著換。"
]
const CAPTION_INTERVAL_MS = 4200

const PIN_FILLED = (
  <svg viewBox="0 0 24 24" fill="currentColor">
    <g transform="rotate(45 12 12)">
      <path d="M16 9V4h1a1 1 0 0 0 0-2H7a1 1 0 0 0 0 2h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z" />
    </g>
  </svg>
)

const PIN_OUTLINE = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinejoin="round"
    aria-hidden="true">
    <g transform="rotate(45 12 12)">
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z" />
    </g>
  </svg>
)

/** The guide opens in its own tab, which window.close() may not close. */
async function closeGuide() {
  try {
    const tab = await chrome.tabs.getCurrent()
    if (tab?.id !== undefined) {
      await chrome.tabs.remove(tab.id)
      return
    }
  } catch {
    // Fall through to closing the window.
  }
  window.close()
}

/**
 * The guide a fresh install opens, laid out like the one Chinese Find ships:
 * browser windows drawn step by step, the real popup on the last step driving a
 * live demonstration, then what else the extension does.
 */
function Welcome() {
  useI18n()
  const onFirefoxAndroid = useMemo(
    () => isFirefoxAndroid(navigator.userAgent),
    []
  )
  const [uiLanguage, setUiLanguage] = useStorage<string>(
    StorageKey.uiLanguage,
    ""
  )
  const [toneType] = useStorage<ToneType>(StorageKey.toneType, ToneType.Symbol)
  const [pronunciationSystem] = useStorage<PronunciationSystem>(
    StorageKey.pronunciationSystem,
    PronunciationSystem.Pinyin
  )
  const [rubyPosition] = useStorage<RubyPosition>(
    StorageKey.rubyPosition,
    RubyPosition.OVER
  )
  const [annotationScale] = useStorage<number>(
    StorageKey.annotationScale,
    ANNOTATION_SCALE_DEFAULT
  )
  const [scaleTextTogether] = useStorage<boolean>(
    StorageKey.scaleTextTogether,
    SCALE_TEXT_TOGETHER_DEFAULT
  )
  const [scaleTextTogetherTouched] = useStorage<boolean>(
    StorageKey.scaleTextTogetherTouched,
    false
  )
  const shortcut = useCommandShortcut()
  const [isAnnotated, setIsAnnotated] = useState(false)
  const [captionIndex, setCaptionIndex] = useState(0)
  const popupHostRef = useRef<HTMLDivElement>(null)
  const [popupRoot, setPopupRoot] = useState<ShadowRoot | null>(null)

  // The popup brings its own stylesheet and its own idea of a paragraph; this
  // page has both. A shadow root keeps them from meeting.
  useEffect(() => {
    const host = popupHostRef.current
    if (host && !host.shadowRoot) {
      setPopupRoot(host.attachShadow({ mode: "open" }))
    }
  }, [])

  /** The demonstration's buttons: annotate the page in the window, nothing else. */
  const driveDemo = useCallback(
    (action: UserAction, _data?: UserPreferences) => {
      if (action === UserAction.Annotate) {
        setIsAnnotated(true)
      }
      if (action === UserAction.Clear) {
        setIsAnnotated(false)
      }
    },
    []
  )

  useEffect(() => {
    void applyLanguage(uiLanguage)
    document.documentElement.lang = (
      uiLanguage ||
      navigator.language ||
      "en"
    ).replace(/_/g, "-")
  }, [uiLanguage])

  useEffect(() => {
    // The captions run from the moment the guide opens, the way a video that is
    // already playing would.
    const timer = setInterval(
      () => setCaptionIndex((index) => (index + 1) % CAPTION_SAMPLES.length),
      CAPTION_INTERVAL_MS
    )
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        void closeGuide()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  const scale = clampAnnotationScale(annotationScale)
  const resolvedScaleTextTogether = scaleTextTogetherTouched
    ? scaleTextTogether
    : SCALE_TEXT_TOGETHER_DEFAULT

  const htmlOptions: HtmlOptions = { toneType, pronunciationSystem }
  const annotationFontSize = getAnnotationFontSizeEm(
    scale,
    rubyPosition,
    resolvedScaleTextTogether
  )
  const scaledTextFontSize = getScaledTextFontSize(
    scale,
    resolvedScaleTextTogether
  )
  const scaledTextLineHeight = getScaledTextLineHeight(
    scale,
    rubyPosition,
    resolvedScaleTextTogether
  )

  const titleHtml = useMemo(
    () => convertTextContentToHtml(ARTICLE_TITLE, htmlOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toneType, pronunciationSystem]
  )
  const pageHtml = useMemo(
    () => convertTextContentToHtml(PAGE_SAMPLE, htmlOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toneType, pronunciationSystem]
  )
  const pageSecondLineHtml = useMemo(
    () => convertTextContentToHtml(PAGE_SAMPLE_SECOND_LINE, htmlOptions),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toneType, pronunciationSystem]
  )
  const captionHtml = useMemo(
    () =>
      CAPTION_SAMPLES.map((line) =>
        convertTextContentToHtml(line, htmlOptions)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toneType, pronunciationSystem]
  )
  const bankHtml = useMemo(
    () => [
      convertTextContentToHtml("銀行", htmlOptions),
      convertTextContentToHtml("行走", htmlOptions)
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toneType, pronunciationSystem]
  )
  const chineseFindHref = useMemo(() => chineseFindUrl(), [])

  const chineseFindPromo = {
    href: chineseFindHref,
    icon: CHINESE_FIND_ICON,
    label: CHINESE_FIND_NAME
  }
  const heroTags = onFirefoxAndroid
    ? t("welcomeHeroTagsAndroid")
    : t("welcomeHeroTags")
  const step1Body = onFirefoxAndroid
    ? t("welcomeStep1BodyAndroid")
    : t("welcomeStep1Body")
  const step2Title = onFirefoxAndroid
    ? t("welcomeStep2TitleAndroid", t("welcomeBrand"))
    : t("welcomeStep2Title", t("welcomeBrand"))
  const step2Body = onFirefoxAndroid
    ? t("welcomeStep2BodyAndroid", t("welcomeBrand"))
    : t("welcomeStep2Body", t("welcomeBrand"))
  const shortcutParts = shortcut ? shortcut.split("+") : []

  // Clicking a window moves on to the step below it.
  const stepRefs = useRef<Array<HTMLElement | null>>([])
  const advanceFrom = (index: number) =>
    stepRefs.current[index + 1]?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    })

  /** The live demonstration, shared by the desktop and the Android window. */
  const demoContent = (
    <>
      <div className="mock-page-text">
        <p>{t("welcomeStep3Body", t("buttonAnnotate"))}</p>
      </div>
      <article className="mock-article">
        {isAnnotated ? (
          <h3
            className="mock-article-title"
            dangerouslySetInnerHTML={{ __html: titleHtml }}
          />
        ) : (
          <h3 className="mock-article-title">{ARTICLE_TITLE}</h3>
        )}
        <div className="mock-article-rule" aria-hidden="true"></div>
        {isAnnotated ? (
          <>
            <div
              className="demo-sample is-annotated"
              dangerouslySetInnerHTML={{ __html: pageHtml }}
            />
            <div
              className="demo-sample is-annotated"
              dangerouslySetInnerHTML={{
                __html: pageSecondLineHtml
              }}
            />
          </>
        ) : (
          <>
            <div className="demo-sample">{PAGE_SAMPLE}</div>
            <div className="demo-sample">{PAGE_SAMPLE_SECOND_LINE}</div>
          </>
        )}
      </article>
      <div className="caption-stage">
        {isAnnotated ? (
          <span
            key={captionIndex}
            className="caption-cue"
            dangerouslySetInnerHTML={{
              __html: captionHtml[captionIndex]
            }}
          />
        ) : (
          <span key={captionIndex} className="caption-cue">
            {CAPTION_SAMPLES[captionIndex]}
          </span>
        )}
      </div>
      <div className="popup-mock" data-popup-mock="" ref={popupHostRef}>
        {popupRoot &&
          createPortal(
            <>
              {/* The popup's own tokens and styles, scoped to the host:
                  :root matches nothing inside a shadow root. */}
              {/* The popup's design system as written: its `:root` token
                  blocks match nothing inside a shadow root, so the tokens
                  inherit from the page and the popup follows the theme
                  this page is already in. */}
              <style>{designSystemCss}</style>
              <style>{popupCss.replace(/@import[^;]+;/g, "")}</style>
              <style>{`
                .actions .btn-primary {
                  position: relative;
                }
                .is-inviting .actions .btn-primary::after {
                  content: "";
                  position: absolute;
                  inset: 0;
                  border-radius: var(--border-radius-base);
                  border: 2px solid var(--primary-color);
                  pointer-events: none;
                  animation: converge 1.8s ease-out infinite;
                }
                @keyframes converge {
                  0% { transform: scale(1.18); opacity: 0; }
                  30% { opacity: 1; }
                  100% { transform: scale(1); opacity: 0; }
                }
                @media (prefers-reduced-motion: reduce) {
                  .is-inviting .actions .btn-primary::after {
                    animation: none;
                  }
                }
                /* The Android popup fills the width it is given, the way the
                   real popup does there; 420px would be clipped on a phone. */
                .is-mobile .popup {
                  width: 100%;
                  padding: 16px;
                  gap: 14px;
                  border: 1px solid var(--border-color, #e5e7eb);
                  border-radius: 14px;
                }
                @media (max-width: 620px) {
                  .popup {
                    width: 100%;
                    padding: 16px;
                    gap: 14px;
                    border: 1px solid var(--border-color, #e5e7eb);
                    border-radius: 14px;
                  }
                }
              `}</style>
              <div className={onFirefoxAndroid ? "is-mobile" : ""}>
                <PopupView
                  isAnnotated={isAnnotated}
                  tabStatus={TabStatus.Available}
                  shortcut={onFirefoxAndroid ? "" : shortcut}
                  onRefresh={() => {}}
                  onOpenOptions={() => void openOptionsPage()}
                  communicateWithContentScript={driveDemo}
                />
              </div>
            </>,
            popupRoot
          )}
      </div>
    </>
  )

  return (
    <main
      className={`onboarding-shell${onFirefoxAndroid ? " is-android" : ""}`}>
      <style>{`
        .demo-sample, .caption-cue, .mini-annotated {
          ruby-position: ${rubyPosition};
        }
        .demo-sample .${RESULT_CLASS}[data-pya-is-annotated],
        .demo-sample .${NON_CHINESE_CLASS},
        .caption-cue .${RESULT_CLASS}[data-pya-is-annotated],
        .caption-cue .${NON_CHINESE_CLASS},
        .mini-annotated .${RESULT_CLASS}[data-pya-is-annotated],
        .mini-annotated .${NON_CHINESE_CLASS} {
          font-size: ${scaledTextFontSize};
          line-height: ${scaledTextLineHeight};
        }
        .demo-sample rt, .caption-cue rt, .mini-annotated rt {
          font-size: ${annotationFontSize};
          position: relative;
        }
      `}</style>

      <header className="onboarding-header">
        <img src={iconUrl} alt="" />
        <div>
          <h1>{t("welcomeBrand")}</h1>
          <p>{t("welcomeTagline")}</p>
          <p className="hero-tags">{heroTags}</p>
        </div>
        <div className="onboarding-lang">
          <select
            className="lang-select"
            aria-label={t("optionsLanguage")}
            value={uiLanguage}
            onChange={(event) => setUiLanguage(event.target.value)}>
            <option value="">{t("optionsFollowSystem")}</option>
            {SUPPORTED_LOCALES.map((locale) => (
              <option key={locale} value={locale}>
                {LOCALE_NAMES[locale]}
              </option>
            ))}
          </select>
        </div>
      </header>

      <section className="steps">
        <article
          className="step"
          ref={(element) => {
            stepRefs.current[0] = element
          }}>
          <header className="step-head">
            <span className="step-number">1</span>
            <h2>{t("welcomeStep1Title")}</h2>
          </header>
          {onFirefoxAndroid ? (
            <MobileBrowserMock
              mode="menu"
              url="github.com/fixicelo/pinyin-annotator"
              href={REPO_URL}
              onAdvance={() => advanceFrom(0)}>
              <div className="mock-page-text">
                <p>{step1Body}</p>
              </div>
            </MobileBrowserMock>
          ) : (
            <BrowserMock
              mode="puzzle"
              tab={t("welcomeMockTab")}
              url="github.com/fixicelo/pinyin-annotator"
              href={REPO_URL}
              onAdvance={() => advanceFrom(0)}
              promo={chineseFindPromo}>
              <div className="mock-page-text">
                <p>{step1Body}</p>
              </div>
            </BrowserMock>
          )}
        </article>

        <article
          className="step"
          ref={(element) => {
            stepRefs.current[1] = element
          }}>
          <header className="step-head">
            <span className="step-number">2</span>
            <h2>{step2Title}</h2>
          </header>
          {onFirefoxAndroid ? (
            <MobileBrowserMock
              mode="extensions"
              url="github.com/fixicelo/pinyin-annotator"
              href={REPO_URL}
              onAdvance={() => advanceFrom(1)}
              promo={chineseFindPromo}>
              <div className="mock-page-text">
                <p>{step2Body}</p>
              </div>
            </MobileBrowserMock>
          ) : (
            <BrowserMock
              mode="menu"
              tab={t("welcomeMockTab")}
              url="github.com/fixicelo/pinyin-annotator"
              href={REPO_URL}
              onAdvance={() => advanceFrom(1)}
              promo={chineseFindPromo}>
              <div className="mock-page-text">
                <p>{step2Body}</p>
              </div>
              <div className="ext-menu">
                <a
                  className="ext-row ext-row-link"
                  data-store-link=""
                  data-chrome={CHINESE_FIND_STORES.chrome}
                  data-edge={CHINESE_FIND_STORES.edge}
                  data-firefox={CHINESE_FIND_STORES.firefox}
                  data-icon={CHINESE_FIND_ICON}
                  href={chineseFindHref}
                  target="_blank"
                  rel="noopener"
                  aria-label={t("welcomePromoAria", CHINESE_FIND_NAME)}>
                  <img
                    className="ext-icon store-icon"
                    src={CHINESE_FIND_ICON}
                    alt=""
                  />
                  <span className="ext-name">{CHINESE_FIND_NAME}</span>
                  <span className="ext-pin is-pinned" aria-hidden="true">
                    {PIN_FILLED}
                  </span>
                </a>
                <div className="ext-row is-active" aria-hidden="true">
                  <img className="ext-icon" src={iconUrl} alt="" />
                  <span className="ext-name">{t("welcomeBrand")}</span>
                  <span className="ext-pin is-target" data-cursor="">
                    {PIN_OUTLINE}
                    <span className="mock-badge" aria-hidden="true">
                      {t("welcomePinBadge")}
                    </span>
                    <Pointer />
                  </span>
                </div>
                <div className="ext-menu-sep" aria-hidden="true"></div>
                <div className="ext-row manage" aria-hidden="true">
                  <span className="ext-name">
                    {t("welcomeManageExtensions")}
                  </span>
                </div>
              </div>
            </BrowserMock>
          )}
        </article>

        <article
          className="step"
          ref={(element) => {
            stepRefs.current[2] = element
          }}>
          <header className="step-head">
            <span className="step-number">3</span>
            <h2>{t("welcomeStep3Title", t("buttonAnnotate"))}</h2>
          </header>
          {onFirefoxAndroid ? (
            <MobileBrowserMock
              mode="popup"
              url="github.com/fixicelo/pinyin-annotator"
              href={REPO_URL}>
              {demoContent}
            </MobileBrowserMock>
          ) : (
            <BrowserMock
              mode="popup"
              tab={t("welcomeMockTab")}
              url="github.com/fixicelo/pinyin-annotator"
              href={REPO_URL}
              promo={chineseFindPromo}>
              {demoContent}
            </BrowserMock>
          )}
        </article>
      </section>

      <section className="feature-tour">
        <div className="section-head">
          <h2>{t("welcomeMoreTitle")}</h2>
          <p>{t("welcomeMoreBody")}</p>
        </div>

        <div className="feature-grid">
          <article className="feature-card">
            <h3>{t("welcomeCardCaptionsTitle")}</h3>
            <p>{t("welcomeCardCaptionsBody")}</p>
            <div className="mini-demo">
              <div className="caption-stage is-mini">
                <span
                  className="caption-cue"
                  dangerouslySetInnerHTML={{ __html: captionHtml[0] }}
                />
              </div>
            </div>
          </article>

          <article className="feature-card">
            <h3>{t("welcomeCardStyleTitle")}</h3>
            <p>{t("welcomeCardStyleBody")}</p>
            <div className="mini-chips">
              <span>pīn yīn</span>
              <span>pin yin</span>
              <span>ㄆㄧㄣ ㄧㄣ</span>
              <span>{t("welcomeChipScale")}</span>
            </div>
          </article>

          {/* Firefox for Android has neither a hardware shortcut nor a
              right-click menu, so this card would describe two gestures the
              reader cannot make. */}
          {!onFirefoxAndroid && (
            <article className="feature-card">
              <h3>{t("welcomeCardShortcutTitle")}</h3>
              <p>{t("welcomeCardShortcutBody")}</p>
              <div className="mini-demo">
                <div className="ctx-mock">
                  <div className="ctx-menu">
                    <div className="ctx-item is-muted">
                      {t("welcomeCtxBack")}
                    </div>
                    <div className="ctx-item is-muted">
                      {t("welcomeCtxReload")}
                    </div>
                    <div className="ctx-sep"></div>
                    {/* The extension adds one item, under its own icon. */}
                    <div className="ctx-item is-active">
                      <img className="ctx-icon" src={iconUrl} alt="" />
                      <span>{t("contextMenuToggle")}</span>
                    </div>
                  </div>
                </div>
              </div>
              <p className="mini-shortcut">
                <span>{t("welcomeShortcutLabel")}</span>
                <span className="mini-shortcut-keys">
                  {shortcutParts.length > 0 ? (
                    shortcutParts.map((part) => <kbd key={part}>{part}</kbd>)
                  ) : (
                    <kbd>{t("welcomeShortcutUnset")}</kbd>
                  )}
                </span>
              </p>
            </article>
          )}

          <article className="feature-card">
            <h3>{t("welcomeCardPolyphoneTitle")}</h3>
            <p>{t("welcomeCardPolyphoneBody")}</p>
            <div className="mini-demo mini-pairs">
              <span
                className="mini-annotated"
                dangerouslySetInnerHTML={{ __html: bankHtml[0] }}
              />
              <span
                className="mini-annotated"
                dangerouslySetInnerHTML={{ __html: bankHtml[1] }}
              />
            </div>
          </article>
        </div>

        <a
          className="feedback"
          href={FEEDBACK_URL}
          target="_blank"
          rel="noopener">
          <svg
            className="feedback-icon"
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.4 7.4 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          <span className="feedback-copy">
            <span className="feedback-title">{t("welcomeFeedbackTitle")}</span>
            <span className="feedback-sub">{t("welcomeFeedbackBody")}</span>
          </span>
          <svg
            className="feedback-arrow"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true">
            <path d="M7 17 17 7" />
            <path d="M9 7h8v8" />
          </svg>
        </a>
      </section>

      <footer className="onboarding-footer">
        <p>{t("welcomeFooterBody")}</p>
        <div className="onboarding-footer-actions">
          <button
            className="button secondary"
            type="button"
            onClick={() => void openOptionsPage()}>
            {t("welcomeOpenOptions")}
          </button>
          <button
            className="button primary"
            type="button"
            onClick={() => void closeGuide()}>
            {t("welcomeStart")}
          </button>
        </div>
      </footer>
    </main>
  )
}

export default Welcome
