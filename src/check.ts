import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { parseArgs } from "node:util"
import { clock, example, prepare, save, type Plan } from "./build.ts"
import { withPage, type Page } from "./chrome.ts"

const review = readFileSync(new URL("./review.js", import.meta.url), "utf8")
const pageSize = 20

async function filmstrip(page: Page, previews: string, index: number, label: string) {
  const duration = await page.eval<number>(`isolate(${index})`)
  if (!duration) { console.warn(`  #${label}: no finite CSS motion to sample`); return }
  const samples = [0, .12, .28, .48, .73, 1]
  await page.eval(`startSheet(${samples.length})`)
  for (const [i, fraction] of samples.entries()) {
    const time = Math.round(duration * fraction)
    await page.eval(`seek(${time})`)
    await page.eval(`thumbnail(${i}, '${await page.screenshot()}', ${JSON.stringify(`${label}  +${time}ms`)})`)
  }
  const path = join(previews, `motion-${label}.jpg`)
  writeFileSync(path, await page.eval<string>("sheet()"), "base64")
  console.log(`  ${path}`)
}

/** Exercise the actual player from a fresh file:// URL before replacing a working build. */
export async function inspect(page: Page, plan: Plan, previews?: string, motion?: string) {
  const dir = mkdtempSync(join(tmpdir(), "slides-check-"))
  try {
    const file = join(dir, "index.html")
    writeFileSync(file, plan.html)
    await page.open(file)
    if (page.problems.size) throw new Error([...page.problems].join("\n"))
    const errors = new Set(await page.eval<string[]>(review))
    const { cues } = plan
    const index = motion ? cues.findIndex((cue, i) => cue.id === motion || String(i + 1) === motion) : -1
    if (motion && index < 0) throw new Error(`Unknown --motion beat ${motion}. Use its id or global number.`)
    if (previews) mkdirSync(previews, { recursive: true })
    const sheets: string[] = []
    const visit = async (key: string, i: number) => {
      const { slide, beat, id } = cues[i]
      const results = await page.eval<string[]>(`review('${key}',${slide},${beat},${JSON.stringify(id)})`)
      for (const problem of results) errors.add(`#${id ?? i + 1} (slide ${slide}, beat ${beat}): ${problem}`)
    }
    for (const [i, cue] of cues.entries()) {
      await visit(i === 0 ? "Home" : "ArrowRight", i)
      if (!previews) continue
      const number = String(i + 1).padStart(2, "0")
      const png = await page.screenshot()
      writeFileSync(join(previews, `${number}.png`), png, "base64")
      const n = i % pageSize
      if (n === 0) await page.eval(`startSheet(${Math.min(pageSize, cues.length - i)})`)
      const label = `${number}  ${clock(cue.start)}  ${cue.id ?? `Slide ${cue.slide} · beat ${cue.beat}`}`
      await page.eval(`thumbnail(${n}, '${png}', ${JSON.stringify(label)})`)
      if (n === pageSize - 1 || i === cues.length - 1) {
        const path = join(previews, `overview${sheets.length ? `-${sheets.length + 1}` : ""}.jpg`)
        writeFileSync(path, await page.eval<string>("sheet()"), "base64")
        sheets.push(path)
      }
    }
    if (previews) console.log(`  ${cues.length} PNGs · ${sheets.join(" · ")}`)
    for (let i = cues.length - 2; i >= 0; i--) await visit("ArrowLeft", i)
    if (motion && previews) await filmstrip(page, previews, index, motion)
    for (const error of page.problems) errors.add(error)
    if (errors.size) throw new Error([...errors].join("\n"))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  try {
    const { values, positionals: sources } = parseArgs({ allowPositionals: true, options: {
      quick: { type: "boolean" }, motion: { type: "string" }, help: { type: "boolean", short: "h" },
    } })
    if (values.help) {
      console.log("node src/check.ts [decks/name.ts ...] [--quick | --motion <beat-id-or-number>]")
      process.exit(0)
    }
    if (values.quick && values.motion) throw new Error("Choose --quick or --motion, not both.")
    if (!sources.length) sources.push(example)
    await withPage(async page => {
      for (const source of sources) {
        try {
          const plan = await prepare(source)
          const previews = values.quick ? undefined : join(dirname(plan.output), "previews", basename(plan.output, ".html"))
          await inspect(page, plan, previews, values.motion)
          console.log("  ✓ Forward + reverse · targets · text bounds · inline assets")
          for (const [i, cue] of plan.cues.entries()) {
            const words = cue.narration.split(/\s+/).filter(Boolean).length
            const wpm = Math.round(words * 60000 / cue.ms)
            if (wpm > 190) console.warn(`  #${cue.id ?? i + 1}: fast narration (~${wpm} wpm); try ${words * 400}ms`)
          }
          save(plan)
        } catch (error) {
          console.error(`${source}: ${(error as Error).message}`)
          process.exitCode = 1
        }
      }
    })
  } catch (error) { console.error((error as Error).message); process.exitCode = 1 }
}
