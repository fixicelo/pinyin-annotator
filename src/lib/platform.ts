/**
 * Firefox for Android is the one mobile browser that runs this extension. Its
 * Extensions screen replaces the desktop puzzle piece and pin, so the guide and
 * the options page have to speak a different language there.
 */
export function isFirefoxAndroid(userAgent: string): boolean {
  return /Android/i.test(userAgent) && /Firefox\//i.test(userAgent)
}

/** A user agent the popup should lay itself out for as a phone panel. */
export function isMobileBrowser(userAgent: string): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)
}
