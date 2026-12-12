/**
 * The popup's wordmark, 拼音標註工具, with the readings it is drawn with.
 *
 * These do not come from the annotation pipeline — the wordmark is its own
 * little table — so they are kept beside the component that draws them rather
 * than inline, where a test can check both readings against the library.
 */
export const titleChars = [
  { char: "拼", pinyin: "pīn", zhuyin: "ㄆㄧㄣ" },
  { char: "音", pinyin: "yīn", zhuyin: "ㄧㄣ" },
  { char: "標", pinyin: "biāo", zhuyin: "ㄅㄧㄠ" },
  { char: "註", pinyin: "zhù", zhuyin: "ㄓㄨˋ" },
  { char: "工", pinyin: "gōng", zhuyin: "ㄍㄨㄥ" },
  { char: "具", pinyin: "jù", zhuyin: "ㄐㄩˋ" }
]
