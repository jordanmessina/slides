import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { compile, clock, prepare, save } from "./build.ts"
import { inspect } from "./check.ts"
import { code, swap, type Beat, type Deck } from "./slides.ts"
import { chromePath, withPage } from "./chrome.ts"

function one(html: string, beats: Beat[] = [{}], css = "") {
  return compile({ title: "Test <deck>", slides: [{ html, beats }], css })
}

const sample = {
  title: "Laziness",
  slides: [
    "<h1>Work</h1>",
    {
      html: `<div class="center"><div id="panel" class="card">${code("work", {
        def: "const job = () => 42", run: { from: "call", text: "job()" },
      })}</div>${swap({ define: "Not yet", answer: "Done" })}</div>`,
      beats: [
        { id: "define", ms: 2500 },
        { id: "call", zoom: "#panel", focus: "#work-run", narration: "Private | copy" },
        { id: "answer", ms: 5500 },
      ],
    },
  ],
} satisfies Deck

test("one timeline drives playback and a separate voiceover sheet", () => {
  const { html, notes, cues, duration } = compile(sample)
  assert.deepEqual(cues.map(c => c.start), [0, 4000, 6500, 10500])
  assert.equal(duration, 16000)
  assert.equal(clock(61305), "1:01.305")
  assert.match(notes, /0:06\.5 \| 3 · call/)
  assert.ok(notes.includes("Private \\| copy"))
  assert.match(notes, /0:16/)
  assert.doesNotMatch(html, /Private|narration/)
  assert.match(html, /id="work-run" data-from="call"/)
  assert.match(html, /data-before="answer"/)
  assert.equal(one("test").notes, "")
})

test("literal code stays escaped, with legacy line IDs", () => {
  const { html } = one(code("old", "\r\nlet a = 1\r\n</code><script>bad()</script>\r\n"), [{ focus: "#old-L2" }])
  assert.match(html, /Test &lt;deck&gt;/)
  assert.match(html, /id="old-L2"/)
  assert.doesNotMatch(html, /old-L3|<script>bad/)
  assert.match(html, /&lt;script&gt;/)
})

test("fail early on typos, missing target IDs, duplicate steps and invalid timings", () => {
  assert.throws(() => one(code("run", "go()"), [{ id: "go", focus: "#run-L1, #run-L99" }]), /Slide 1, beat 1 \(go\).*#run-L99/)
  assert.throws(() => one("<p id='Case'>X</p>", [{ zoom: "#case" }]), /not found/)
  assert.throws(() => one("ok", [{ id: "1" }]), /start with a letter/)
  assert.throws(() => one("ok", [{ ms: 0 }]), /positive/)
  assert.throws(() => one("ok", [{ focsu: "#test" } as Beat]), /unknown beat field/)
  const slide = { html: "ok", beats: [{ id: "copy" }] }
  assert.throws(() => compile({ title: "Duplicate", slides: [slide, slide] }), /Slide 2.*duplicate beat id/)
})

test("only generated notes get replaced or removed", () => {
  const dir = mkdtempSync(join(tmpdir(), "slide-notes-"))
  try {
    const output = join(dir, "dist", "talk.html"), notes = join(dir, "dist", "talk.notes.md")
    const plan = { ...compile(sample), output }
    save(plan)
    assert.equal(readFileSync(notes, "utf8"), plan.notes)
    save({ ...one("no script"), output })
    assert.ok(!existsSync(notes))
    writeFileSync(notes, "personal notes")
    assert.throws(() => save(plan), /handwritten/)
    assert.equal(readFileSync(notes, "utf8"), "personal notes")
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test("both CLIs work outside the checkout with the unmodified starter", () => {
  const dir = mkdtempSync(join(tmpdir(), "slides external project "))
  try {
    const run = (tool: string, ...args: string[]) =>
      execFileSync(process.execPath, [join(import.meta.dirname, tool), ...args], { cwd: dir })
    const instructions = readFileSync(new URL("../AGENTS.md", import.meta.url), "utf8")
    const path = join(dir, "starter.mts")
    writeFileSync(join(dir, "package.json"), '{"type":"commonjs"}')
    writeFileSync(path, instructions.split("```ts\n")[1].split("```")[0])
    run("build.ts")
    assert.ok(existsSync(join(dir, "dist/cache.html")))
    run("build.ts", "starter.mts")
    assert.match(readFileSync(join(dir, "dist/starter.html"), "utf8"), /id="work-run"/)
    assert.match(readFileSync(join(dir, "dist/starter.notes.md"), "utf8"), /3 · answer/)
    if (chromePath()) {
      run("check.ts", path, "--motion", "call")
      for (const image of ["01.png", "02.png", "03.png", "overview.jpg", "motion-call.jpg"]) {
        assert.ok(readFileSync(join(dir, "dist/previews/starter", image)).length > 1000, `Expected preview ${image}`)
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test("real Chromium player", { skip: !chromePath() && "Set CHROME_PATH to run browser checks" }, async t => {
  await withPage(async page => {
    await t.test("named deep links, inserted beats, progressive code, focus and reverse", async () => {
      const deck = structuredClone(sample)
      const slide = deck.slides[1]
      assert.ok(typeof slide !== "string")
      slide.beats.splice(1, 0, { id: "pause", ms: 2000 })
      await inspect(page, compile(deck))
      const jump = (hash: string) => page.eval(`new Promise(resolve => {
        addEventListener('hashchange', () => { settle(); resolve(true) }, { once:true }); location.hash='${hash}'
      })`)
      await jump("call")
      assert.equal(await page.eval(`deck[1].dataset.reached`), "define pause call")
      assert.equal(await page.eval(`document.querySelector('#work-def').hasAttribute('data-dim')`), true)
      assert.equal(await page.eval(`document.querySelector('#work-run').offsetHeight > 0`), true)
      await page.eval(`press('ArrowLeft'); settle()`)
      assert.equal(await page.eval(`document.querySelector('#work-run').offsetHeight`), 0)
      assert.equal(await page.eval(`document.querySelector('.slide-swap > :not([data-off])').textContent`), "Not yet")
      await jump("5")
      assert.equal(await page.eval(`deck[1].dataset.step`), "answer")
      assert.equal(await page.eval(`document.querySelector('.slide-swap > :not([data-off])').textContent`), "Done")
    })
    await t.test("replay advances and stops on the final frame", async () => {
      await inspect(page, one("<h2>Go</h2>", [{ ms: 30 }, { ms: 30 }, { id: "done", ms: 30 }]))
      await page.eval(`press('r')`)
      await new Promise(resolve => setTimeout(resolve, 200))
      assert.equal(await page.eval(`deck[0].dataset.step`), "done")
    })
    await t.test("browser failures identify the broken selector, resource, or content", async () => {
      const broken: [ReturnType<typeof one>, RegExp][] = [
        [one("<div data-from='lost'>X</div>"), /lost/],
        [one("<div data-from='2' data-before='2'>X</div>", [{}, {}]), /empty visibility/],
        [one("<b id='a'>X</b><i id='a'>Y</i>"), /Duplicate HTML id #a/],
        [one("X", [{ focus: ".missing" }]), /no match for .missing/],
        [one("X", [{}], "[data-step=typo] .title {opacity:0}"), /unknown beat/],
        [one("<b id='hide' data-on='2'>X</b>", [{ focus: "#hide" }, {}]), /Hidden or empty target/],
        [one("<p style='position:absolute;top:-80px'>Title</p>"), /Text leaves stage/],
        [one("<img src='missing.png'>"), /Non-inline resource/],
      ]
      for (const [plan, expected] of broken) await assert.rejects(inspect(page, plan), expected)
    })
    await t.test("bundled example and legacy numeric beats", async () => {
      await inspect(page, await prepare())
      await inspect(page, one('<p data-until="1">Before</p><p data-from="2">After</p>', [{}, {}]))
    })
  })
})
