/**
 * Shoots the browser-window hero: a real Chrome window with the article
 * annotated in it.
 *
 * The page is served by request interception, so the address bar shows a sane
 * URL and nothing depends on a local server being up. Chrome runs with its own
 * sandbox — that is what a browsing window actually looks like, and it avoids
 * the "unsupported --no-sandbox" bar that would otherwise be in the picture.
 *
 *   pnpm build && pnpm store:window
 *
 * macOS only: it reads the Chrome window id with a small Swift helper and takes
 * the picture with `screencapture -l`, which grabs that window and nothing else.
 * No desktop, no other windows, no bookmarks or accounts: the profile is new.
 */
import { execFileSync, spawn } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const EXT_DIR = resolve("build/chrome-mv3-prod")
const OUT_DIR = resolve("listing")
const WIDTH = 1280
const HEIGHT = 800
const PAGE_URL = "https://example.com/article"
const TITLE = "字上有音"
const PORT = 9700 + Math.floor(Math.random() * 200)

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

const ARTICLE = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8" />
<title>${TITLE}</title>
<style>
  body { margin: 0; background: #f7f8fa; color: #1f2328;
         font: 17px/1.9 "Songti TC", "Noto Serif CJK TC", Georgia, serif }
  main { max-width: 780px; margin: 0 auto; padding: 64px 40px 88px }
  h1 { font-size: 38px; line-height: 1.5; margin: 0 0 10px; letter-spacing: 0.02em }
  .rule { width: 76px; height: 3px; background: #2563eb; margin: 0 0 30px }
  p { margin: 0 0 26px }
</style>
</head>
<body>
<main>
  <h1>字上有音</h1>
  <div class="rule"></div>
  <p>讀音落在字上，一頁書就有了聲音。看得懂讀音，陌生的字不再讓人停下。</p>
  <p>字幕一句一句地出現，每個字上方都有讀音；換句的時候，讀音也跟著換。</p>
  <p>詞語裡的破音字會依上下文讀對音。銀行與行走，同一個「行」，讀法不一樣。</p>
</main>
</body>
</html>`

const helperDir = mkdtempSync(join(tmpdir(), "pya-window-"))
const profile = join(helperDir, "profile")
const helperSource = join(helperDir, "list-windows.swift")
const helper = join(helperDir, "list-windows")

writeFileSync(
  helperSource,
  `import CoreGraphics
import Foundation

let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
guard let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] else { exit(1) }
for window in list {
  let owner = window[kCGWindowOwnerName as String] as? String ?? ""
  guard owner.contains("Chrome"), (window[kCGWindowLayer as String] as? Int ?? -1) == 0 else { continue }
  let name = window[kCGWindowName as String] as? String ?? ""
  if !name.contains(${JSON.stringify(TITLE)}) { continue }
  guard let number = window[kCGWindowNumber as String] as? Int else { continue }
  print(number)
  exit(0)
}
print("none")
`
)
execFileSync("swiftc", ["-O", helperSource, "-o", helper], { stdio: "ignore" })

// A light UI, so the window matches the rest of the listing whatever the
// desktop is set to: Chrome reads this preference at startup, and 1 means
// "light" rather than "follow the system".
mkdirSync(join(profile, "Default"), { recursive: true })
writeFileSync(
  join(profile, "Default", "Preferences"),
  JSON.stringify({ browser: { theme: { color_scheme2: 1 } } })
)

const chrome = spawn(
  CHROME,
  [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--enable-unsafe-extension-debugging",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-breakpad",
    "--disable-features=SigninPromo,DiceWebSigninInterception,ChromeSigninPromo",
    "--disable-crash-reporter",
    `--window-size=${WIDTH},${HEIGHT}`,
    "--window-position=32,32",
    "about:blank"
  ],
  { stdio: "ignore" }
)

const cleanup = () => {
  chrome.kill("SIGKILL")
  try {
    rmSync(helperDir, { recursive: true, force: true })
  } catch {}
}

let version
for (let attempt = 0; attempt < 80; attempt++) {
  try {
    version = await (
      await fetch(`http://127.0.0.1:${PORT}/json/version`)
    ).json()
    break
  } catch {}
  await sleep(200)
}
if (!version) {
  cleanup()
  throw new Error("Chrome did not start")
}

const targets = async () =>
  await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()

async function connect(url) {
  const socket = new WebSocket(url)
  await new Promise((done) => socket.addEventListener("open", done))
  let nextId = 1
  const pending = new Map()
  const listeners = new Map()
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message)
      pending.delete(message.id)
      return
    }
    if (message.method && listeners.has(message.method)) {
      for (const listener of listeners.get(message.method))
        listener(message.params)
    }
  })
  return {
    send: (method, params = {}) =>
      new Promise((done) => {
        const id = nextId++
        pending.set(id, done)
        socket.send(JSON.stringify({ id, method, params }))
      }),
    on: (method, listener) => {
      if (!listeners.has(method)) listeners.set(method, [])
      listeners.get(method).push(listener)
    },
    close: () => socket.close()
  }
}

const browser = await connect(version.webSocketDebuggerUrl)
const evaluate = async (session, expression) =>
  (
    await session.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    })
  ).result?.result?.value

const loaded = await browser.send("Extensions.loadUnpacked", { path: EXT_DIR })
const extensionId = loaded.result?.id
if (!extensionId) {
  cleanup()
  throw new Error("The extension did not load")
}

/* -------------------------------------------------------------- the page -- */

const pageTarget = (await targets()).find((target) => target.type === "page")
const page = await connect(pageTarget.webSocketDebuggerUrl)
await page.send("Page.enable")
await page.send("Runtime.enable")

// Serve the article for a URL worth photographing, and let everything else
// through. The address bar then shows a page someone could have visited.
page.on("Fetch.requestPaused", async ({ requestId, request }) => {
  try {
    if (request.url.startsWith(PAGE_URL)) {
      await page.send("Fetch.fulfillRequest", {
        requestId,
        responseCode: 200,
        responseHeaders: [
          { name: "content-type", value: "text/html; charset=utf-8" }
        ],
        body: Buffer.from(ARTICLE, "utf8").toString("base64")
      })
    } else {
      await page.send("Fetch.continueRequest", { requestId })
    }
  } catch {}
})
await page.send("Fetch.enable", {
  patterns: [{ urlPattern: "*", requestStage: "Request" }]
})
await page.send("Page.navigate", { url: PAGE_URL })
await sleep(2000)
if (!(await evaluate(page, "document.title")).includes("字上有音")) {
  cleanup()
  throw new Error("The article did not load through the interception")
}

const win = await browser.send("Browser.getWindowForTarget", {
  targetId: pageTarget.id
})
await browser.send("Browser.setWindowBounds", {
  windowId: win.result.windowId,
  bounds: {
    left: 32,
    top: 32,
    width: WIDTH,
    height: HEIGHT,
    windowState: "normal"
  }
})
await page.send("Page.bringToFront")

/* ----------------------------------------------------------- annotation ---- */

// The background page sends the same message the popup would, so no second tab
// has to appear in the window being photographed.
const worker = (await targets()).find(
  (target) =>
    target.type === "service_worker" &&
    target.url.startsWith(`chrome-extension://${extensionId}/`)
)
if (!worker) {
  cleanup()
  throw new Error("The extension's service worker is not running")
}
const background = await connect(worker.webSocketDebuggerUrl)
await background.send("Runtime.enable")

// The extension opens its guide on install; that tab is not part of this picture.
await evaluate(
  background,
  `(async () => {
     for (const tab of await chrome.tabs.query({})) {
       if (typeof tab.url === "string" && tab.url.includes("/tabs/welcome.html")) {
         await chrome.tabs.remove(tab.id)
       }
     }
     return true
   })()`
)
await sleep(600)

const articleTabId = await evaluate(
  background,
  `(async () => {
     for (const tab of await chrome.tabs.query({})) {
       try {
         const reply = await chrome.tabs.sendMessage(tab.id, { action: "check" })
         if (reply) return tab.id
       } catch {}
     }
     return null
   })()`
)
if (!articleTabId) {
  cleanup()
  throw new Error(
    "The content script did not answer; the article is not annotated"
  )
}

await evaluate(
  background,
  `chrome.tabs.sendMessage(${articleTabId}, { action: "annotate" }).then(() => true).catch(() => false)`
)
await sleep(2000)
const annotated = await evaluate(
  page,
  "document.querySelectorAll('pya').length"
)
if (!annotated) {
  cleanup()
  throw new Error("The article did not annotate")
}

await page.send("Page.bringToFront")
await evaluate(page, "window.scrollTo(0, 0); 1")
await sleep(1200)

/* ------------------------------------------------------------- the shot ---- */

const windowId = execFileSync(helper, { encoding: "utf8" }).trim()
if (!windowId || windowId === "none") {
  cleanup()
  throw new Error("Could not find the Chrome window to photograph")
}
mkdirSync(OUT_DIR, { recursive: true })
// screencapture will not write to a hidden file next to the output, so the raw
// capture goes to the temp directory and is moved into place.
const raw = join(tmpdir(), `pya-window-${Date.now()}.png`)
execFileSync("screencapture", ["-x", "-o", "-l", windowId, raw])
const file = join(OUT_DIR, "store-0-window.png")
execFileSync("magick", [
  raw,
  "-filter",
  "Lanczos",
  "-resize",
  `${WIDTH}x${HEIGHT}!`,
  "-alpha",
  "off",
  "-type",
  "TrueColor",
  file
])
rmSync(raw, { force: true })
cleanup()
console.log(`wrote ${file}`)
process.exit(0)
