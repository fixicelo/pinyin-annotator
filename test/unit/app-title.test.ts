import { pinyin } from "pinyin-pro"
import { describe, expect, it } from "vitest"

import { titleChars } from "~popup/app-title-chars"
import { pinyinToZhuyin } from "~util"

/**
 * The popup's wordmark carries its own readings rather than going through the
 * annotation pipeline, which is why it drifted: four of its six syllables were
 * marked with a third tone in Zhuyin while the pinyin beside them was first
 * tone. Both readings are now checked against the library that produces every
 * other reading in the interface.
 */
describe("popup wordmark", () => {
  it("spells 拼音標註工具 in the order the title draws it", () => {
    expect(titleChars.map(({ char }) => char).join("")).toBe("拼音標註工具")
  })

  it.each(titleChars)("reads $char as $pinyin", ({ char, pinyin: reading }) => {
    expect(reading).toBe(pinyin(char, { toneType: "symbol" }))
  })

  it.each(titleChars)(
    "writes $char in zhuyin as $zhuyin",
    ({ char, zhuyin }) => {
      const numbered = pinyin(char, { toneType: "num" })
      expect(pinyinToZhuyin(numbered)).toBe(zhuyin)
    }
  )
})
