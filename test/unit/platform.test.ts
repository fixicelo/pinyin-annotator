import { describe, expect, it } from "vitest"

import { isFirefoxAndroid, isMobileBrowser } from "~lib/platform"

describe("isFirefoxAndroid", () => {
  it("recognises Firefox for Android", () => {
    expect(
      isFirefoxAndroid(
        "Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0"
      )
    ).toBe(true)
    expect(
      isFirefoxAndroid(
        "Mozilla/5.0 (Android 14; Tablet; rv:140.0) Gecko/140.0 Firefox/140.0"
      )
    ).toBe(true)
  })

  it("leaves every other browser alone", () => {
    expect(
      isFirefoxAndroid(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/153.0 Mobile Safari/537.36"
      )
    ).toBe(false)
    expect(
      isFirefoxAndroid(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0"
      )
    ).toBe(false)
    expect(
      isFirefoxAndroid(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 FxiOS/140.0 Mobile/15E148 Safari/605.1.15"
      )
    ).toBe(false)
  })
})

describe("isMobileBrowser", () => {
  it("recognises the phones and tablets the popup styles for", () => {
    expect(isMobileBrowser("Mozilla/5.0 (Android 14; Mobile)")).toBe(true)
    expect(
      isMobileBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")
    ).toBe(true)
    expect(
      isMobileBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")
    ).toBe(false)
  })
})
