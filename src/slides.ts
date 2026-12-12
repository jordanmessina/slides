export type Beat = {
  /** Stable deck-wide name. Used by #links, data-step and visibility ranges. */
  id?: string
  /** Private voiceover copy; exported as timed Markdown, never sent to the viewer. */
  narration?: string
  /** CSS selector to frame with the camera. Omit to show the entire slide. */
  zoom?: string
  /** CSS selector(s) to emphasize by dimming their siblings. */
  focus?: string
  /** Time before the next beat in autoplay only, including the transition. */
  ms?: number
}

export type Slide = {
  html: string
  /** Each beat is a complete view, not a patch to the previous beat. */
  beats?: readonly Beat[]
}

export type Deck = {
  title: string
  slides: readonly (string | Slide)[]
  css?: string
}

export function escape(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;")
}

// Small, line-oriented JS/TS highlighter. Never evaluate a snippet as markup.
const token = /\/\/.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:import|export|from|as|const|let|var|function|async|await|return|if|else|for|of|class|extends|new|type|interface|yield|throw|try|catch|satisfies)\b|\b(?:true|false|null|undefined|\d+(?:\.\d+)?)\b|\b[A-Z]\w*|\b\w+(?=\()/g

function highlight(line: string): string {
  let html = "", cursor = 0
  for (const match of line.matchAll(token)) {
    const word = match[0]
    const kind = word.startsWith("//") ? "comment"
      : /^["'`]/.test(word) ? "string"
      : /^(?:\d|true$|false$|null$|undefined$)/.test(word) ? "literal"
      : /^[A-Z]/.test(word) ? "type"
      : line[match.index + word.length] === "(" ? "call" : "keyword"
    html += escape(line.slice(cursor, match.index)) + `<span class="tok-${kind}">${escape(word)}</span>`
    cursor = match.index + word.length
  }
  return html + escape(line.slice(cursor))
}

type CodeLine = string | { text: string; from?: string; until?: string }

/** A string gives #load-L1, #load-L2, …; an object gives stable #load-read, #load-hit, … */
export function code(id: string, source: string | Record<string, CodeLine>): string {
  const name = escape(id)
  const lines: [string, CodeLine][] = typeof source === "string"
    ? source.replace(/^\r?\n|\r?\n$/g, "").split(/\r?\n/).map((line, i) => [`L${i + 1}`, line])
    : Object.entries(source)
  // Keep the bounding box stable while lines enter or leave, including during a zoom.
  const progressive = lines.some(([, line]) => typeof line !== "string" && (line.from || line.until))
  const space = progressive ? ` style="--lines:${lines.length}"` : ""
  return `<pre class="code${progressive ? " progressive" : ""}" id="${name}"${space}><code>${lines.map(([key, line]) => {
    const { text, from, until } = typeof line === "string" ? { text: line } : line
    if (text.includes("\n")) throw new Error(`${id}-${key}: give each code line its own key`)
    const range = (from !== undefined ? ` data-from="${escape(from)}"` : "") + (until !== undefined ? ` data-until="${escape(until)}"` : "")
    return `<span class="line" id="${name}-${escape(key)}"${range}>${highlight(text)}</span>`
  }).join("")}</code></pre>`
}

/** Crossfade HTML in one stable grid cell. Each entry stays until the next named beat. */
export function swap(views: Record<string, string>): string {
  const keys = Object.keys(views)
  return `<div class="slide-swap">${keys.map((key, i) => {
    const end = keys[i + 1] ? ` data-before="${escape(keys[i + 1])}"` : ""
    return `<div data-from="${escape(key)}"${end}>${views[key]}</div>`
  }).join("")}</div>`
}

/** Stagger a row or stack of HTML fragments on entry or at a particular beat. */
export function stagger(items: string[], { from, gap = 95, layout = "row" }: {
  from?: string; gap?: number; layout?: "row" | "stack"
} = {}): string {
  const when = from ? ` data-from="${escape(from)}"` : ""
  return `<div class="slide-stagger ${layout}"${when}>${items.map((item, i) =>
    `<div style="--delay:${i * gap}ms">${item}</div>`
  ).join("")}</div>`
}
