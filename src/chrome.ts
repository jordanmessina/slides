// A private Chrome DevTools pipe, not an HTTP server or the user's open browser.
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Readable, Writable } from "node:stream"
import { pathToFileURL } from "node:url"

export function chromePath() {
  const paths = process.env.CHROME_PATH ? [process.env.CHROME_PATH] : [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium",
    `${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
  ]
  return paths.find(p => existsSync(p))
}

export type Page = {
  open: (path: string) => Promise<void>
  eval: <T = unknown>(expression: string) => Promise<T>
  screenshot: () => Promise<string>
  problems: Set<string>
}

export async function withPage<T>(run: (page: Page) => Promise<T>): Promise<T> {
  const bin = chromePath()
  if (!bin) throw new Error("Set CHROME_PATH to a Chrome or Chromium executable, or use node src/build.ts for a browser-free build.")
  const profile = mkdtempSync(join(tmpdir(), "slides-chrome-"))
  const chrome = spawn(bin, ["--headless", "--remote-debugging-pipe", `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-extensions",
    "--disable-component-update", "--disable-dev-shm-usage", "--disable-sync", "--no-startup-window"],
    { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] })
  const input = chrome.stdio[3] as Writable
  const output = chrome.stdio[4] as Readable
  let log = "", buffer = "", seq = 0, sessionId: string | undefined
  let documentURL = ""
  const problems = new Set<string>()
  const pending = new Map<number, (error: string | undefined, result?: any) => void>()
  chrome.stderr!.on("data", chunk => { log = (log + chunk).slice(-1200) })
  const closed = new Promise<void>(resolve => chrome.once("close", () => {
    for (const done of pending.values()) done(`Chrome exited. ${log}`)
    resolve()
  }))
  chrome.on("error", e => { log = e.message })
  input.on("error", e => { log = e.message })

  function send(method: string, params: object = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = ++seq
      const timeout = setTimeout(() => done(`Chrome timed out: ${method}. ${log}`), 15000)
      function done(error?: string, result?: any) {
        pending.delete(id)
        clearTimeout(timeout)
        if (error) reject(new Error(error))
        else resolve(result)
      }
      pending.set(id, done)
      input.write(JSON.stringify({ id, sessionId, method, params }) + "\0")
    })
  }
  output.setEncoding("utf8").on("data", chunk => {
    buffer += chunk
    let boundary
    while ((boundary = buffer.indexOf("\0")) >= 0) {
      const { id, result, error, method, params } = JSON.parse(buffer.slice(0, boundary))
      buffer = buffer.slice(boundary + 1)
      if (id) pending.get(id)?.(error?.message, result)
      if (method === "Runtime.exceptionThrown") problems.add(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
      if (method === "Runtime.consoleAPICalled" && params.type === "error") {
        problems.add(params.args.map((a: any) => a.value ?? a.description).join(" "))
      }
      if (method === "Fetch.requestPaused") {
        const { requestId, request: { url } } = params
        const allow = url === documentURL || url.startsWith("data:")
        if (!allow) problems.add(`Non-inline resource: ${url}`)
        const reply = allow ? send("Fetch.continueRequest", { requestId }) : send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" })
        reply.catch(e => problems.add(e.message))
      }
    }
  })
  async function evaluate<R>(expression: string): Promise<R> {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  try {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" })
    sessionId = (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId
    await send("Runtime.enable")
    await send("Fetch.enable")
    await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 810, deviceScaleFactor: 1, mobile: false })
    return await run({
      problems, eval: evaluate,
      async open(path) {
        problems.clear()
        documentURL = pathToFileURL(path).href
        const { errorText } = await send("Page.navigate", { url: documentURL })
        if (errorText) throw new Error(errorText)
        const deadline = Date.now() + 10000
        while (Date.now() < deadline) {
          await new Promise(r => setTimeout(r, 25))
          if (await evaluate(`location.href === ${JSON.stringify(documentURL)} && document.readyState === 'complete'`)) {
            await evaluate("document.fonts.ready.then(() => true)")
            return
          }
        }
        throw new Error(`Could not load ${documentURL}: ${[...problems].join("; ")}`)
      },
      async screenshot() { return (await send("Page.captureScreenshot", { format: "png" })).data },
    })
  } finally {
    if (chrome.exitCode === null) chrome.kill()
    await closed
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}
