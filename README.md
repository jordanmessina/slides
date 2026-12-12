# Slides

Turn a TypeScript deck into one animated HTML file. Works offline, with no server, dependencies or on-screen controls.

**Node 24.2+**. No install step. From the repo root:

```sh
node src/build.ts                   # builds the example → dist/cache.html
node src/check.ts decks/cache.ts    # also validates in Chrome and saves previews
node --test                         # regression tests
```

Open `dist/cache.html` in a browser. Press **F** for fullscreen, **R** to replay automatically, or **Space / ←** to step through manually. **P** toggles autoplay. The final frame holds. Voiceover cues are separate in `dist/cache.notes.md`.

## Make a deck

From any project, point your coding agent to this repo’s [AGENTS.md](AGENTS.md) and describe the presentation you want. You can specify the audience, style and length.

To write the deck yourself, copy the starter from `AGENTS.md` into `talk.mts` in your project. The builder supplies the helpers, so the deck needs no imports.

```sh
SLIDES=/path/to/slides
node "$SLIDES/src/check.ts" talk.mts   # builds and checks → ./dist/talk.html
node "$SLIDES/src/build.ts" talk.mts   # build only, no Chrome needed
```

Both commands accept relative or absolute deck paths. Output goes to `dist/` in the current working directory. With no deck path they build [the bundled example](decks/cache.ts). Only build trusted TypeScript. Visual checks require Chrome or Chromium; set `CHROME_PATH` if needed.
