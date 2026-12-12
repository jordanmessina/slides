# Using the Slides framework

This file explains how to build and verify a deck. The user's brief determines the subject, scope, depth, audience, structure, style and duration. The examples demonstrate the API, not a format to follow.

For a project-specific request, use the supplied material and verify claims against the relevant code, tests and documentation without changing project data. If asked for a deep dive into one part, stay on that part. Include broader context only where it helps explain the requested detail. Don't assume a short overview or a narrated presentation.

## Build and verify

Use Node 24.2+ from the directory where you want the output. Set `SLIDES` to the absolute path of this checkout (`SLIDES="$PWD"` if already here). No installs, server, external assets or changes to the framework.

Write `<slug>.mts` in the user's project using the portable starter below. `.mts` works even inside a CommonJS project. The builder supplies `code`, `swap`, `stagger` and `escape`; no import path is needed. In this repo, use `decks/<slug>.ts` as the input instead. [decks/cache.ts](decks/cache.ts) shows the alternative typed, direct-import style.

1. Run `node "$SLIDES/src/check.ts" <slug>.mts`. Add `--motion <beat-id>` for a six-frame transition strip or `--quick` to skip screenshots.
2. Inspect `dist/previews/<slug>/overview.jpg` and dense frames at full size. Fix wraps, overlaps, contrast and framing. Recheck after edits. Without Chrome, run `node "$SLIDES/src/build.ts" <slug>.mts` and disclose that visual checks were skipped.
3. Deliver `dist/<slug>.html`, the source and `dist/<slug>.notes.md` if narrated. Never edit generated files.

## Portable API example

```ts
export default ({ code, swap }) => ({
  title: "When does the work start?",
  slides: [{
    html: `<div class="center">
      <div class="wide-only">${swap({
        define: "<h2>Define the work.</h2>",
        answer: "<h2>The answer is <strong>42.</strong></h2>",
      })}</div>
      <div class="card" id="panel">${code("work", {
        lazy: "const work = () => 6 * 7",
        run: { from: "call", text: "const answer = work()" },
      })}</div>
    </div>`,
    beats: [
      { id: "define", ms: 4500, narration: "We defined a function. Nothing has been multiplied yet." },
      { id: "call", zoom: "#panel", focus: "#work-run", narration: "These parentheses call the function. That starts the work." },
      { id: "answer", narration: "Now we have a number, not a function." },
    ],
  }],
})
```

- Beats change the view while keeping the same elements mounted. Use a new slide for a new composition. Each beat is a complete view; `{}` resets the camera and focus. Use unique beat IDs; `#call` or `#2` opens a specific beat.
- `narration` is optional and goes in separate notes. `ms` controls autoplay only (default 4000 including motion). Manual playback waits for input. The last frame holds.
- Visibility: `data-on`, `data-from`, `data-until` (inclusive), `data-before` (exclusive). Use beat names on the same slide. Hidden items keep their space. `swap()` replaces HTML in place; `stagger()` reveals a row or stack.
- In deck `css`, `[data-step=call]` means only now; `[data-reached~=call]` means from now on this slide. Transition transforms or opacity on descendants, never `.slide`. Zoom a stable wrapper. `.wide-only` hides context while zoomed. `focus` dims siblings.
- Design at 1440 × 810 with 108px side and 80px vertical padding. Use inline SVG and the helpers in [src/theme.css](src/theme.css) and [src/slides.ts](src/slides.ts). Keep controls and narration off stage.
