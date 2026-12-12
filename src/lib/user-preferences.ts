import type { Storage } from "@plasmohq/storage"

import {
  PronunciationSystem,
  RubyPosition,
  StorageKey,
  ToneType,
  type UserPreferences
} from "~constants"

type StoredPreferences = UserPreferences & { ignoredNodes: string[] }

const PREFERENCE_KEYS = [
  StorageKey.toneType,
  StorageKey.pronunciationSystem,
  StorageKey.observerEnabled,
  StorageKey.rubyPosition,
  StorageKey.autoAnnotate,
  StorageKey.annotationScale,
  StorageKey.scaleTextTogether,
  StorageKey.scaleTextTogetherTouched,
  StorageKey.ignoredNodes
]

export async function loadUserPreferences(
  storage: Storage
): Promise<StoredPreferences> {
  // One read for the whole set: a content script starts in every frame of
  // every page, and every extra storage round trip is another message to the
  // extension process before the frame can decide to do nothing.
  const stored = await storage.getMany(PREFERENCE_KEYS)

  return {
    toneType: stored[StorageKey.toneType] as ToneType | undefined,
    pronunciationSystem: stored[StorageKey.pronunciationSystem] as
      PronunciationSystem | undefined,
    observerEnabled: stored[StorageKey.observerEnabled] as boolean | undefined,
    rubyPosition: stored[StorageKey.rubyPosition] as RubyPosition | undefined,
    autoAnnotate: stored[StorageKey.autoAnnotate] as boolean | undefined,
    annotationScale: stored[StorageKey.annotationScale] as number | undefined,
    scaleTextTogether: stored[StorageKey.scaleTextTogether] as
      boolean | undefined,
    scaleTextTogetherTouched: stored[StorageKey.scaleTextTogetherTouched] as
      boolean | undefined,
    ignoredNodes:
      (stored[StorageKey.ignoredNodes] as string[] | undefined) || []
  }
}

export async function saveUserPreferences(
  storage: Storage,
  options: UserPreferences
) {
  if (options?.toneType !== undefined) {
    await storage.set(StorageKey.toneType, options.toneType)
  }
  if (options?.pronunciationSystem !== undefined) {
    await storage.set(
      StorageKey.pronunciationSystem,
      options.pronunciationSystem
    )
  }
  if (options?.observerEnabled !== undefined) {
    await storage.set(StorageKey.observerEnabled, options.observerEnabled)
  }
  if (options?.autoAnnotate !== undefined) {
    await storage.set(StorageKey.autoAnnotate, options.autoAnnotate)
  }
  if (options?.rubyPosition !== undefined) {
    await storage.set(StorageKey.rubyPosition, options.rubyPosition)
  }
  if (options?.annotationScale !== undefined) {
    await storage.set(StorageKey.annotationScale, options.annotationScale)
  }
  if (options?.scaleTextTogether !== undefined) {
    await storage.set(StorageKey.scaleTextTogether, options.scaleTextTogether)
  }
  if (options?.scaleTextTogetherTouched !== undefined) {
    await storage.set(
      StorageKey.scaleTextTogetherTouched,
      options.scaleTextTogetherTouched
    )
  }
}
