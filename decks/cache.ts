import { code, stagger, swap, type Deck } from "../src/slides.ts"

// Reuse the departure board at two scales. Only the number changes.
const train = `<svg viewBox="0 0 60 60" width="56" fill="currentColor" aria-label="Train">
  <rect x="9" y="2" width="42" height="44" rx="11"/>
  <path d="M19 43 8 58h7l2-3h26l2 3h7L41 43h-6l5 8H20l5-8Z"/>
  <g fill="var(--panel)"><rect x="15" y="12" width="30" height="15" rx="3"/>
    <circle cx="19" cy="36" r="3"/><circle cx="41" cy="36" r="3"/></g></svg>`
const board = (label: string, number: string) => `<div class="board">
  <div class="row">${train}${label}</div><div class="flap">${number}</div></div>`
const heading = (steps: Record<string, string>) => swap(Object.fromEntries(
  Object.entries(steps).map(([name, text]) => [name, `<h2>${text}</h2>`])))

// A diagram is just HTML on top of one SVG track. Its addresses are story beats, not array indices.
const route = `<div class="route wide-only">
  <svg viewBox="0 0 1200 80" stroke-width="18" fill="none">
    <path stroke="#d1cfc5" d="M100 40H1100"/>
    <path stroke="var(--accent)" d="M100 40H600"/>
    <path class="draw" pathLength="1" data-from="miss" data-before="hit" stroke="var(--signal)" d="M600 40H1100"/>
  </svg>
  ${stagger(["Display", "Cache", "Timetable"].map(name => `<div class="stop">${name}</div>`))}
  <b class="token" data-from="miss">04</b>
</div>`
const lookup = code("find", {
  read: "const saved = cache.get(train)",
  fast: { text: "if (saved !== undefined) return saved", from: "shortcut" },
  slow: { text: "const platform = await timetable.get(train)", from: "miss" },
  write: { text: "cache.set(train, platform)", from: "store" },
  result: { text: "return platform", from: "store" },
})

export default {
  title: "Which platform? · A guide to caching",
  slides: [
    {
      html: `<div class="row cover">
        <div><div class="eyebrow">A field guide to caching</div>
          <h1>Which<br>platform?</h1><p>The 08:15 to Central</p></div>
        ${board("Platform", "04")}
      </div>`,
      beats: [{ id: "departures", ms: 5000, narration: "Which platform for the eight fifteen? A hundred screens need the same answer." }],
    },
    {
      html: `<div class="row title wide-only">${heading({
        ask: "Check the cache first.", miss: "Nothing there. <em>A miss.</em>", store: "Save a copy.", hit: "Next time: <strong>a hit.</strong>",
      })}<span class="eyebrow">08:15 &nbsp; → &nbsp; Central</span></div>
        ${route}<div id="lookup" class="card">${lookup}</div>`,
      beats: [
        { id: "ask", ms: 4700, narration: "Before we ask the timetable, we check a small store nearby: the cache." },
        { id: "miss", ms: 5400, focus: "#find-slow", narration: "It’s empty. That’s a cache miss. We ask the timetable and get platform four." },
        { id: "store", ms: 4800, focus: "#find-write, #find-result", narration: "We save a copy under the train’s ID, then return the answer." },
        { id: "shortcut", ms: 5200, zoom: "#lookup", focus: "#find-fast", narration: "Here’s the shortcut. If we already have an answer, return it immediately." },
        { id: "hit", ms: 4800, focus: "#find-read, #find-fast", narration: "That’s a hit. The next screen gets platform four without touching the timetable." },
      ],
    },
    {
      html: `<div class="comparison center">
        ${heading({ move: "But the platform changed.", clear: "Invalidate the old entry.", refill: "One miss. Then hits again." })}
        ${stagger([board("Cache", swap({ move: "04", clear: "–", refill: "06" })), board("Timetable", "06")])}
        ${swap({ move: "A fast answer can be wrong.", clear: "<code>cache.delete(train)</code>", refill: "The next lookup saves platform six." })}
      </div>`,
      beats: [
        { id: "move", ms: 5000, narration: "Then the train moves to platform six. Our cached answer is now wrong." },
        { id: "clear", ms: 5000, narration: "One fix is to delete the old entry whenever the timetable changes." },
        { id: "refill", ms: 5100, narration: "The next lookup gets six. Everyone after that takes the short route again." },
      ],
    },
  ],
  css: `
    :root { --bg:#f5f2e8; --fg:#131f32; --panel:#142034; --accent:#204de3; --signal:#e34b1e }
    .cover, .title { justify-content:space-between }
    .eyebrow { font-size:23px; font-weight:600 }
    .cover h1 { font-size:138px; letter-spacing:-.06em; margin:35px 0; line-height:.94 }
    .cover p { font-size:42px }
    .board { width:435px; background:var(--panel); color:white; padding:36px; border-radius:22px; box-shadow:0 13px 0 #091221, 0 28px 36px #17254b22 }
    .board .row { gap:20px; font-size:42px; font-weight:600; margin-bottom:28px }
    .flap { position:relative; background:#26334a; color:#ffd052; border-radius:10px; font:700 252px/1.17 'Helvetica Neue',Arial,sans-serif; letter-spacing:-.055em; padding-right:.05em; text-align:center; box-shadow:inset 0 4px 2px #0006 }
    .flap::after { content:''; position:absolute; inset:50% 0 0; border-top:5px solid var(--panel); background:#0001 }
    .slide:not([inert]) .cover .board { animation:arrive .9s var(--ease) }
    @keyframes arrive { from { opacity:0; transform:translateY(-80px) rotate(-5deg) } }
    .title em { color:var(--signal); font-style:normal }
    .route { width:1200px; align-self:center; position:relative; margin:32px 0 22px }
    .route svg { position:absolute; width:100% }
    .route .row { justify-content:space-between }
    .stop { position:relative; width:200px; text-align:center; font-weight:600; transition:opacity .4s }
    .stop::before { content:''; display:block; margin:4px auto 14px; width:48px; height:48px; border:12px solid; border-radius:100%; background:var(--bg) }
    .token { position:absolute; top:4px; left:1064px; width:72px; line-height:72px; text-align:center; border-radius:50%; background:var(--fg); color:#ffd052; transition:opacity .25s, transform .85s var(--ease) }
    [data-step=miss] .token { transition-delay:.48s }
    [data-reached~=store] .token { transform:translateX(-500px) }
    [data-step=hit] .token { transform:translateX(-1000px); transition-delay:.33s }
    [data-step=hit] .route .row > :last-child { opacity:.3 }
    #lookup { align-self:center; padding:30px 58px; color:#fff; --accent:#a6d9ff }
    .comparison { gap:58px; font-size:38px }
    .comparison > .row { gap:64px }
    .comparison .board { width:376px; padding:30px }
    .comparison .board .row { font-size:36px; margin-bottom:18px }
    .comparison .flap { font-size:190px }
    [data-step=move] .comparison > .row > :first-child .flap { color:#ff815e }
    [data-step=refill] .comparison .flap { color:#92edc8 }
  `,
} satisfies Deck
