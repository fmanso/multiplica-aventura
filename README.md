# Multiplica Aventura

A browser (WebGL) game **in Spanish** that teaches 7-year-olds multiplication: they **see** it, **build** it, then **beat** it.

- **Language:** Spanish (es-ES), kid-level copy, optional spoken prompts (neural TTS clips with Web Speech API fallback)
- **Target devices:** phones and tablets, touch-first (portrait and landscape); also fine on desktop
- **Stack:** Vite + TypeScript + Three.js, static build → GitHub Pages
- **Live URL:** https://fmanso.github.io/multiplica-aventura/
- **Status:** M2 world, collection & juice live — a cozy low-poly island, ten collectible dragons (×1..×10), **Mi guardería** collection screen and a hatch celebration. The **×3** table (Trío) is the playable one end-to-end: **Ver → Construir → Dominar → eclosión del dragón**; the other nine tables are visible as locked slots ("Próximamente").

## Docs

- [Game design](docs/GAME_DESIGN.md)
- [Work plan](docs/PLAN.md)

## Development

Requires Node.js 20.19+ or 22.12+.

```bash
npm install
npm run dev       # local dev server (add -- --host to test on a phone on the same network)
npm test          # unit tests (Vitest) for the learning logic and persistence
npm run build     # type-check + static production build in dist/
npm run preview   # serve the production build locally
npm run deploy    # build and publish dist/ to the gh-pages branch
```

## Playing (M2)

- **Jugar** starts a short ×3 session: **Mira y cuenta** (groups → array, spoken aloud), **Coloca los huevos** (tap a crate to add an egg, tap an egg to remove it, or drag eggs from the tray), and **¿Cuánto es?** (4 big answers with a gentle hint ladder: groups → counting together → solution).
- When all ten ×3 facts have been answered correctly at least once (Leitner box ≥ 2), the egg wobbles, cracks and hatches into **Trío**, the ×3 dragon. The moment plays once (skippable, reduced-motion friendly); Trío then lives in **Mi guardería**.
- **Mi guardería** (from Home, with a dragon counter) shows ten slots, one per table: hatched dragons with a mastery ring (facts mastered at box ≥ 4), the ×3 egg with its ready-egg progress, and the other nine tables as dark egg silhouettes marked *Próximamente*. Tapping a slot opens a small card with the dragon or egg in 3D, its name and description; for a hatched dragon, **Ver su tabla** lists its ×1..×10 facts to review together (read-only, no new gameplay).
- **Ajustes** (gear) toggles voice and sounds and resets progress (with confirmation). The speaker button mutes/unmutes voice and sounds in one tap.
- Progress lives under one versioned `localStorage` key (`multiplica-aventura/progress/v1`, unchanged from M1); corrupt or missing data falls back to a fresh state.
- Sound effects are procedural with the Web Audio API (egg plop, chime, gentle retry, hatch fanfare, session-complete melody) after the first tap. Voice lines are small mp3 clips generated with a warm es-ES neural voice, listed in `public/voice/es/manifest.json`, lazy-loaded on first use and played through the same `AudioContext` (queued, cancellable, cached). If the manifest is empty or a clip is missing/fails, the game silently falls back to `speechSynthesis` (es-ES), and to no voice if the device has no Spanish voice.
- **Ajustes** includes an **Escuchar voz** preview button (disabled when voice is off).

## Source layout

- `src/game/` — pure TypeScript learning logic (facts, Leitner boxes, adaptive selection, persistence, session engine), table/dragon metadata (`tables.ts`) and collection derivation (`collection.ts`) + Vitest tests
- `src/scene/stage.ts` — procedural Three.js island, nest, egg/dragon, crates, signpost, shelf, particles, camera moods, hatch sequence
- `src/scene/dragonModel.ts` — procedural low-poly dragon and egg variant generator (one per table)
- `src/scene/showcase.ts` — cached dragon portraits and the small 3D viewer used by the Guardería card
- `src/audio/audio.ts` — procedural Web Audio SFX, gesture unlock and `speechSynthesis` fallback
- `src/audio/voice.ts` — stable voice line catalog, parameter resolution, clip manifest/URLs and the Web Audio clip player (lazy cache, queue, cancel, fallback)
- `scripts/generate-voice.mjs` — Azure OpenAI TTS clip generator (`npm run voice:generate`)
- `src/ui/` — DOM overlay screens and icons
- `src/i18n/es.ts` — every player-facing string (including the ten dragon names and descriptions)
- `src/style.css` — responsive portrait/landscape styles, collection grid, safe areas, reduced motion

All user-facing text lives in [`src/i18n/es.ts`](src/i18n/es.ts). Everything else (3D stage, favicon,
styles) is procedural/original: no external assets, CDNs, analytics or trackers.

## Voice generation (M2.5)

Spoken lines live in `src/audio/voice.ts` as stable keys (`question.3x4`, `praise.correct`, `hatch.3`, …) that resolve to the exact Spanish text in `src/i18n/es.ts`. The generator turns them into small mono mp3 clips under `public/voice/es/` plus `manifest.json` (`key → { file, text }`) using Azure OpenAI `gpt-4o-mini-tts` (voice `coral` by default, with warm es-ES storyteller instructions; livelier/gentler variants for celebrations and hints).

Generation-time environment variables (**never committed**):

- `AZURE_API_BASE` — e.g. `https://<resource>.openai.azure.com`
- `AZURE_API_KEY` — Azure OpenAI key (secret)
- `AZURE_API_VERSION` — e.g. `2025-01-01-preview`
- `AZURE_TTS_DEPLOYMENT` — optional, defaults to `gpt-4o-mini-tts` (the deployment must exist on that resource)

```bash
npm run voice:generate                    # reachable ×3 set (151 clips) → public/voice/es/
npm run voice:generate -- --all-tables    # adds every table ×1..×10 (1060 clips total)
npm run voice:generate -- --samples       # 3 voice samples (coral, nova, shimmer) → docs/voice-samples/
npm run voice:generate -- --check         # validates manifest + files offline
npm run voice:check                       # same as --check
```

Optional flags: `--force` (regenerate even unchanged clips), `--voice coral|nova|…`, `--concurrency 3`, `--deployment <name>`. The script retries 429/5xx with backoff, validates that responses are audio, writes files atomically and prints clip count + total size.

The repo ships an empty `public/voice/es/manifest.json` (`"voice": "pending"`) until clips are generated; the app keeps working with the `speechSynthesis` fallback in that state. Once clips exist, the Vitest suite automatically verifies that every UI key has a manifest entry and a non-empty file.

## Deploy

The game is a static site published with GitHub Pages from the **`gh-pages` branch** (repo root).
There is no GitHub Actions workflow on purpose: the local GitHub token lacks the `workflow` scope.

- `npm run deploy` runs `npm run build` and pushes the contents of `dist/` (including `.nojekyll`)
  to `gh-pages` with the `gh-pages` npm package.
- `base` in [`vite.config.ts`](vite.config.ts) is `/multiplica-aventura/` so built assets resolve
  under the project-pages URL.
- If Pages ever needs to be (re)enabled for the branch:

  ```bash
  # First time
  gh api -X POST repos/fmanso/multiplica-aventura/pages \
    -f "source[branch]=gh-pages" -f "source[path]=/"

  # If Pages already exists
  gh api -X PATCH repos/fmanso/multiplica-aventura/pages \
    -f "source[branch]=gh-pages" -f "source[path]=/"
  ```

Live site: **https://fmanso.github.io/multiplica-aventura/**
