/**
 * Shoots the store screenshots from the real extension.
 *
 * Loads the built Chrome target into a headless Chrome over CDP and captures the
 * extension's own pages at the size the stores ask for (1280×800). Nothing is
 * drawn by hand: the guide is the page a new install opens, the popup is the
 * popup, and the article behind it is annotated by the real content script.
 *
 *   pnpm store:screenshots          # build if needed, then shoot
 *   pnpm store:screenshots --build  # rebuild first
 *   pnpm store:screenshots --only page
 *
 * Needs Chrome and ImageMagick. The demo article is served from memory on
 * 127.0.0.1, so there is no network and no fixture on disk.
 */
import { execFileSync, spawn } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const EXT_DIR = resolve("build/chrome-mv3-prod")
const OUT_DIR = resolve("listing")
const WIDTH = 1280
const HEIGHT = 800
const SCALE = 2
const POPUP_SIZE = { width: 396, height: 620 }

const args = process.argv.slice(2)
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null

if (args.includes("--build") || !existsSync(join(EXT_DIR, "manifest.json"))) {
  console.log("Building the Chrome target…")
  execFileSync("pnpm", ["exec", "plasmo", "build", "--target=chrome-mv3"], {
    stdio: "inherit"
  })
}

/** The article the popup is photographed over. */
const DEMO = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8" />
<title>讀一頁書</title>
<style>
  body {
    margin: 0;
    background: #f7f8fa;
    color: #1f2328;
    font: 17px/1.9 "Songti TC", "Noto Serif CJK TC", Georgia, serif;
  }
  main { max-width: 660px; margin: 0 auto; padding: 76px 40px 96px; }
  h1 { font-size: 40px; line-height: 1.45; margin: 0 0 10px; letter-spacing: 0.02em; }
  .rule { width: 76px; height: 3px; background: #2563eb; margin: 0 0 34px; }
  p { margin: 0 0 28px; }
</style>
</head>
<body>
<main>
  <h1>讀一頁書</h1>
  <div class="rule"></div>
  <p>讀音落在字上，一頁書就有了聲音。看得懂讀音，陌生的字不再讓人停下。</p>
  <p>字幕一句一句地出現，每個字上方都有讀音；換句的時候，讀音也跟著換。</p>
  <p>詞語裡的破音字會依上下文讀對音。銀行與行走，同一個「行」，讀法不一樣。</p>
</main>
</body>
</html>`

/** A player drawn in CSS: no film, no channel logo, nothing borrowed. */
const PLAYER = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8" />
<title>Pinyin Annotator · captions</title>
<style>
  html, body { margin: 0; height: 100%; background: #05070a; overflow: hidden }
  .scene {
    position: absolute; inset: 0;
    background:
      radial-gradient(680px 420px at 68% 46%, rgba(255, 186, 92, 0.32), transparent 70%),
      radial-gradient(520px 380px at 24% 58%, rgba(74, 148, 168, 0.26), transparent 72%),
      linear-gradient(160deg, #0a1016 0%, #0c1319 45%, #060a0e 100%);
  }
  .scene::after {
    content: ""; position: absolute; inset: 0;
    background: radial-gradient(120% 90% at 50% 50%, transparent 45%, rgba(0,0,0,0.72) 100%);
  }
  .badge {
    position: absolute; top: 34px; left: 38px;
    color: rgba(255,255,255,0.5);
    font: 600 13px/1 ui-sans-serif, system-ui, sans-serif;
    letter-spacing: 0.18em;
  }
  .cue-wrap { position: absolute; left: 0; right: 0; bottom: 108px; text-align: center }
  .cue {
    display: inline-block;
    padding: 10px 18px 12px;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.42);
    color: #fff;
    font: 34px/1.65 "Songti TC", "Noto Serif CJK TC", "PingFang TC", serif;
    letter-spacing: 0.04em;
    text-shadow: 0 1px 3px rgba(0,0,0,0.6);
  }
  .cue rt { color: #ffd9a3; letter-spacing: 0 }
  .bar {
    position: absolute; left: 0; right: 0; bottom: 0; height: 64px;
    background: linear-gradient(to top, rgba(0,0,0,0.85), transparent);
  }
  .track {
    position: absolute; left: 42px; right: 42px; bottom: 30px; height: 4px;
    border-radius: 999px; background: rgba(255,255,255,0.22);
  }
  .meta {
    position: absolute; left: 42px; bottom: 48px;
    color: rgba(255,255,255,0.66);
    font: 500 12px/1 ui-sans-serif, system-ui, sans-serif;
    letter-spacing: 0.12em;
  }
  .controls {
    position: absolute; right: 42px; bottom: 46px;
    display: flex; gap: 16px; align-items: center;
    color: rgba(255,255,255,0.66);
  }
  .controls svg { width: 17px; height: 17px; fill: currentColor }
  .track span {
    position: absolute; left: 0; top: 0; bottom: 0; width: 38%;
    border-radius: 999px; background: #fff;
  }
  .track b {
    position: absolute; left: 38%; top: 50%; width: 12px; height: 12px;
    border-radius: 50%; background: #fff; transform: translate(-50%, -50%);
  }
</style>
</head>
<body>
  <div class="scene"></div>
  <div class="badge">DEMO</div>
  <div class="cue-wrap"><span class="cue">各組長到會議室參加例會。</span></div>
  <div class="bar">
    <div class="meta">EPISODE 2 · 12:04 / 46:20</div>
    <div class="controls">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 9.5v5l4.5-2.5z"/></svg>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
    </div>
    <div class="track"><span></span><b></b></div>
  </div>
</body>
</html>`

const server = createServer((request, response) => {
  const body = request.url?.startsWith("/player") ? PLAYER : DEMO
  response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
  response.end(body)
})
await new Promise((done) => server.listen(0, "127.0.0.1", done))
const DEMO_URL = `http://127.0.0.1:${server.address().port}/demo`
const PLAYER_URL = `http://127.0.0.1:${server.address().port}/player`

const port = 9400 + Math.floor(Math.random() * 200)
const profile = mkdtempSync(join(tmpdir(), "pya-shots-"))
const chrome = spawn(
  CHROME,
  [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--no-first-run",
    "--disable-breakpad",
    "--disable-crash-reporter",
    "--enable-unsafe-extension-debugging",
    "--hide-scrollbars",
    "about:blank"
  ],
  { stdio: "ignore" }
)

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const sockets = new Set()
const cleanup = () => {
  for (const socket of sockets) {
    try {
      socket.close()
    } catch {}
  }
  chrome.kill("SIGKILL")
  server.close()
  try {
    rmSync(profile, { recursive: true, force: true })
  } catch {
    // Chrome keeps writing into the profile for a moment after it is killed.
  }
}

let version
for (let attempt = 0; attempt < 60; attempt++) {
  try {
    version = await (
      await fetch(`http://127.0.0.1:${port}/json/version`)
    ).json()
    break
  } catch {}
  await sleep(150)
}
if (!version) {
  cleanup()
  throw new Error("Chrome did not start")
}

/** A one-client CDP session over the WebSocket Node already ships. */
async function connect(webSocketDebuggerUrl) {
  const socket = new WebSocket(webSocketDebuggerUrl)
  sockets.add(socket)
  await new Promise((done) => socket.addEventListener("open", done))

  let nextId = 1
  const pending = new Map()
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message)
      pending.delete(message.id)
    }
  })

  return {
    send: (method, params = {}) =>
      new Promise((done) => {
        const id = nextId++
        pending.set(id, done)
        socket.send(JSON.stringify({ id, method, params }))
      }),
    close: () => socket.close()
  }
}

const browser = await connect(version.webSocketDebuggerUrl)
const loaded = await browser.send("Extensions.loadUnpacked", { path: EXT_DIR })
const extensionId = loaded.result?.id
if (!extensionId) {
  cleanup()
  throw new Error(`The extension did not load: ${JSON.stringify(loaded)}`)
}

const listTargets = async () =>
  await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()

/** Opens a URL in its own tab and hands back a session for it. */
async function open(url) {
  const target = await (
    await fetch(
      `http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`,
      {
        method: "PUT"
      }
    )
  ).json()
  const session = await connect(target.webSocketDebuggerUrl)
  sockets.add(session)
  await session.send("Page.enable")
  await session.send("Runtime.enable")
  return { session, targetId: target.id }
}

/** Closes the tab; the socket is closed separately. */
const closeTarget = async (targetId) => {
  await fetch(`http://127.0.0.1:${port}/json/close/${targetId}`).catch(() => {})
}

const attach = async (target) => {
  const session = await connect(target.webSocketDebuggerUrl)
  await session.send("Page.enable")
  await session.send("Runtime.enable")
  return { session, targetId: target.id }
}

const evaluate = async (session, expression) => {
  const result = await session.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true
  })
  return result.result?.result?.value
}

/**
 * A background tab does not tick its animations, and the guide's popup slides in
 * with one. Bringing the tab to the front and telling the page it has focus is
 * what makes a capture look like a window someone is looking at.
 */
const focus = async (session) => {
  await session.send("Page.bringToFront").catch(() => {})
  await session
    .send("Emulation.setFocusEmulationEnabled", {
      enabled: true
    })
    .catch(() => {})
}

/**
 * The extension follows the system theme, so a reader running a dark desktop
 * would otherwise get a dark guide beside a light article. The set is shot in
 * light, which is what the listings already show.
 */
const useLightTheme = async (session) => {
  await session
    .send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "light" }]
    })
    .catch(() => {})
}

/**
 * Cuts the 2× capture down to the store's 1280×800 and drops the alpha channel,
 * which both Chrome and AMO refuse.
 */
const finish = (file) => {
  const temp = `${file}.tmp.png`
  execFileSync("magick", [
    file,
    "-filter",
    "Lanczos",
    "-resize",
    `${WIDTH}x${HEIGHT}!`,
    "-alpha",
    "off",
    "-type",
    "TrueColor",
    temp
  ])
  writeFileSync(file, readFileSync(temp))
  rmSync(temp, { force: true })
  return file
}

const shoot = async (session, name, options = {}) => {
  const { scrollTo = null } = options
  if (scrollTo) {
    await evaluate(
      session,
      `document.querySelector(${JSON.stringify(scrollTo)})?.scrollIntoView({block: "start"}); window.scrollBy(0, -56); 1`
    )
    await sleep(700)
  }
  const shot = await session.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false
  })
  const file = join(OUT_DIR, `${name}.png`)
  writeFileSync(file, Buffer.from(shot.result.data, "base64"))
  return file
}

mkdirSync(OUT_DIR, { recursive: true })

/* ---------------------------------------------------------------- scenes -- */

// The guide opens itself on install, which is the flow the screenshot is for.
let guideTarget = (await listTargets()).find((target) =>
  target.url.includes("/tabs/welcome.html")
)
if (!guideTarget) {
  const opened = await open(
    `chrome-extension://${extensionId}/tabs/welcome.html`
  )
  guideTarget = { webSocketDebuggerUrl: null }
  var guideFallback = opened
}
const guide = guideFallback ?? (await attach(guideTarget))
await useLightTheme(guide.session)
await guide.session.send("Emulation.setDeviceMetricsOverride", {
  width: WIDTH,
  height: HEIGHT,
  deviceScaleFactor: SCALE,
  mobile: false
})
await sleep(900)

if (!only || only === "guide") {
  await focus(guide.session)
  // Frame the step so the next section does not peek out from under the sticky
  // footer: the card's bottom is placed just above the bar.
  await evaluate(
    guide.session,
    `(() => {
       const step = document.querySelector(".steps .step:nth-child(3)")
       const bar = document.querySelector(".onboarding-footer")
       if (!step || !bar) return false
       step.scrollIntoView({ block: "start" })
       const barTop = bar.getBoundingClientRect().top
       window.scrollBy(
         0,
         step.getBoundingClientRect().bottom - (barTop - 28)
       )
       return true
     })()`
  )
  await sleep(900)

  // The step's own popup is pressed, so the image shows the demonstration it
  // asks the reader to make: the sample sentences and the headline gain their
  // readings, and the panel says Annotated.
  const pressed = await evaluate(
    guide.session,
    `(() => {
       const root = document.querySelector(".popup-mock")?.shadowRoot
       const button = root && [...root.querySelectorAll("button")].find((candidate) =>
         candidate.className.includes("btn-primary")
       )
       if (!button) return false
       button.click()
       return true
     })()`
  )
  if (!pressed) {
    cleanup()
    throw new Error("The guide's demo popup did not offer its Annotate button")
  }
  await sleep(900)

  console.log("wrote", finish(await shoot(guide.session, "store-1-guide")))
}

// The article, which the popup will annotate.
const page = await open(DEMO_URL)
await useLightTheme(page.session)
await page.session.send("Emulation.setDeviceMetricsOverride", {
  width: WIDTH,
  height: HEIGHT,
  deviceScaleFactor: SCALE,
  mobile: false
})
await sleep(900)

/**
 * Which tab the article ended up in. The extension has no "tabs" permission, so
 * a tab's URL is not visible to it; the content script answers instead, and only
 * the article has one.
 */
const demoTabId = await evaluate(
  guide.session,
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
if (!demoTabId) {
  cleanup()
  throw new Error(
    "The content script never answered; is the article reachable?"
  )
}

// The popup asks the browser which tab is in front and talks to that tab. In a
// headless window the front tab is the popup itself, so the question is answered
// with the article's tab — same id, same page — and nothing else is touched.
const popup = await open("about:blank")
await popup.session.send("Page.addScriptToEvaluateOnNewDocument", {
  source: `
    const realQuery = chrome.tabs.query.bind(chrome.tabs)
    chrome.tabs.query = async (info, callback) => {
      if (info && info.active && info.currentWindow) {
        const all = await realQuery({})
        const demo = all.find((tab) => tab.id === ${demoTabId})
        const tabs = demo ? [{ ...demo, url: ${JSON.stringify(DEMO_URL)} }] : []
        if (typeof callback === "function") { callback(tabs); return }
        return tabs
      }
      return realQuery(info, callback)
    }
  `
})
await useLightTheme(popup.session)
await popup.session.send("Page.navigate", {
  url: `chrome-extension://${extensionId}/popup.html`
})
await popup.session.send("Emulation.setDeviceMetricsOverride", {
  ...POPUP_SIZE,
  deviceScaleFactor: SCALE,
  mobile: false
})
await focus(popup.session)
await sleep(1800)

// Pressing the popup's own button is what a reader would do, and it is what
// annotates the article behind it.
const pressed = await evaluate(
  popup.session,
  `(() => {
     const button = [...document.querySelectorAll("button")].find((candidate) =>
       candidate.className.includes("btn-primary")
     )
     if (!button) return null
     button.click()
     return button.textContent.trim()
   })()`
)
await sleep(2000)

const annotated = await evaluate(
  page.session,
  "document.querySelectorAll('pya').length"
)
if (!annotated) {
  cleanup()
  throw new Error(`Pressing "${pressed}" did not annotate the article`)
}

// Kept at 2× so the popup can be laid over it at the same scale; the 1× copy is
// what the stores get.
await focus(page.session)
const rawPage = await shoot(page.session, ".raw-page")
if (!only || only === "page") {
  writeFileSync(join(OUT_DIR, "store-2-page.png"), readFileSync(rawPage))
  console.log("wrote", finish(join(OUT_DIR, "store-2-page.png")))
}

if (!only || only === "popup") {
  await focus(popup.session)
  // A popup is exactly as tall as what it holds.
  const popupHeight = await evaluate(
    popup.session,
    "Math.ceil(document.body.getBoundingClientRect().height)"
  )
  if (popupHeight) {
    await popup.session.send("Emulation.setDeviceMetricsOverride", {
      width: POPUP_SIZE.width,
      height: popupHeight,
      deviceScaleFactor: SCALE,
      mobile: false
    })
    await sleep(400)
  }

  const panel = await shoot(popup.session, ".raw-popup")
  // Normalise the panel to its CSS width at 2×, whatever scale the capture came
  // back at, so the card is 396 points wide in the finished image.
  execFileSync("magick", [
    panel,
    "-resize",
    `${POPUP_SIZE.width * SCALE}x`,
    panel
  ])
  const file = join(OUT_DIR, "store-3-popup.png")
  // The shadow is drawn from the panel's silhouette and is a layer of its own:
  // one composite for the shadow, a second for the panel, or the card is lost.
  execFileSync("magick", [
    rawPage,
    "(",
    panel,
    "-background",
    "black",
    "-shadow",
    "46x20+0+8",
    ")",
    "-gravity",
    "northeast",
    "-geometry",
    "+78+94",
    "-composite",
    panel,
    "-gravity",
    "northeast",
    "-geometry",
    "+78+94",
    "-composite",
    file
  ])
  rmSync(panel, { force: true })
  console.log("wrote", finish(file))
}

rmSync(rawPage, { force: true })

/* --------------------------------------------------------------- captions -- */

// The article's tab goes first, so the only page answering the ping below is the
// player — the extension has no "tabs" permission and cannot read URLs itself.
page.session.close()
await closeTarget(page.targetId)
await sleep(600)

const player = await open(PLAYER_URL)
await player.session.send("Emulation.setDeviceMetricsOverride", {
  width: WIDTH,
  height: HEIGHT,
  deviceScaleFactor: SCALE,
  mobile: false
})
await focus(player.session)
await sleep(900)

const playerTabId = await evaluate(
  guide.session,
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
if (!playerTabId) {
  cleanup()
  throw new Error("The player's content script never answered")
}

const captionPopup = await open("about:blank")
await captionPopup.session.send("Page.addScriptToEvaluateOnNewDocument", {
  source: `
    const realQuery = chrome.tabs.query.bind(chrome.tabs)
    chrome.tabs.query = async (info, callback) => {
      if (info && info.active && info.currentWindow) {
        const all = await realQuery({})
        const hit = all.find((tab) => tab.id === ${playerTabId})
        const tabs = hit ? [{ ...hit, url: ${JSON.stringify(PLAYER_URL)} }] : []
        if (typeof callback === "function") { callback(tabs); return }
        return tabs
      }
      return realQuery(info, callback)
    }
  `
})
await captionPopup.session.send("Page.navigate", {
  url: `chrome-extension://${extensionId}/popup.html`
})
await sleep(1800)
await evaluate(
  captionPopup.session,
  `(() => {
     const button = [...document.querySelectorAll("button")].find((candidate) =>
       candidate.className.includes("btn-primary")
     )
     button?.click()
     return Boolean(button)
   })()`
)
await sleep(2000)

const captionReadings = await evaluate(
  player.session,
  "document.querySelectorAll('pya rt').length"
)
if (!captionReadings) {
  cleanup()
  throw new Error("The caption did not take its readings")
}

await captionPopup.session.close()
await closeTarget(captionPopup.targetId)
await focus(player.session)
await sleep(600)
if (!only || only === "captions") {
  console.log("wrote", finish(await shoot(player.session, "store-5-captions")))
}
player.session.close()
await closeTarget(player.targetId)

// The options page: the appearance preview is the part that moved.
const options = await open(`chrome-extension://${extensionId}/options.html`)
await useLightTheme(options.session)
await options.session.send("Emulation.setDeviceMetricsOverride", {
  width: WIDTH,
  height: HEIGHT,
  deviceScaleFactor: SCALE,
  mobile: false
})
await sleep(1000)
if (!only || only === "options") {
  await focus(options.session)
  console.log("wrote", finish(await shoot(options.session, "store-4-options")))
}

cleanup()
console.log(`\n${OUT_DIR}`)
process.exit(0)
