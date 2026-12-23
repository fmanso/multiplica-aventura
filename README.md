# Multiplica Aventura

A browser (WebGL) game **in Spanish** that teaches 7-year-olds multiplication: they **see** it, **build** it, then **beat** it.

- **Language:** Spanish (es-ES), kid-level copy, optional spoken prompts (neural TTS clips with Web Speech API fallback)
- **Target devices:** phones and tablets, touch-first (portrait and landscape); also fine on desktop
- **Stack:** Vite + TypeScript + Three.js, static build → GitHub Pages
- **Live URL:** https://fmanso.github.io/multiplica-aventura/
- **Status:** M3 progression, settings & multi-device polish live — **all ten tables ×1..×10 are playable** through **Ver → Construir → Dominar → eclosión**, with a table map (**Elige tu dragón**), per-table progress (schema v2 with lossless v1 migration), real progress for every Guardería slot, reduced-motion setting, responsive portrait/landscape/tablet layouts and automatic quality scaling.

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

## Playing (M3)

- **Jugar** opens the table map **Elige tu dragón**: all ten tables are playable from the start in the recommended order **×2, ×5, ×10, ×1, ×3, ×4, ×6, ×7, ×8, ×9**, with the **Siguiente recomendado** card highlighted (first table in that order not yet hatched). Each card shows the egg or hatched dragon, its name, egg progress and mastery.
- Each table plays a short session: **Mira y cuenta** (groups of `a` crates of `b` eggs → array of `a` rows × `b` columns, spoken aloud, skippable), **Coloca los huevos** (build `a` crates of `b` eggs; tap a crate to add an egg, tap an egg to remove it, or drag eggs between the tray and crates), and **¿Cuánto es?** (7 adaptive questions with 4 big answers and a gentle hint ladder: groups picture → counting together → solution).
- **Construir scaling rule:** only facts with `a × b ≤ 36` are built egg-by-egg (`a` crates of `b` eggs, up to 10 crates laid out in a wrap grid: up to 5 per row on phones, up to 10 on tablets). Bigger facts skip Construir and are taught in Dominar through the picture hint ladder.
- When all ten facts of a table reach Leitner box ≥ 2 (answered correctly at least once without a hint), that table's egg wobbles, cracks and hatches into its own dragon (×1 Unito … ×10 Diezito), with that table's pre-generated voice lines. The celebration plays once (skippable, reduced-motion friendly).
- **Mi guardería** (from Home, with a dragon counter) shows ten slots, one per table: hatched dragons with a mastery ring (facts mastered at box ≥ 4), and eggs with their ready-egg progress ("Por nacer" / "N de 10 huevos listos"). Tapping a slot opens a 3D viewer card with the dragon or egg, its name and description; **Ver su tabla** lists its ×1..×10 facts for every table, and **Jugar su tabla** starts that table's session.
- **Resumen** shows the table's ready/mastered progress, a shortcut to the next recommended table (or replay), back to the map and back home.
- **Ajustes** (gear) toggles voice, sounds and **reduced motion** (defaults to the OS `prefers-reduced-motion`, persisted), previews the voice, and resets all progress (with confirmation). The speaker button mutes/unmutes voice and sounds in one tap.
- Progress lives under one versioned `localStorage` key (`multiplica-aventura/progress/v2`) with per-table state (facts, attempts/correct, sessions, hatched). Existing `v1` (×3) data under `multiplica-aventura/progress/v1` is migrated losslessly on load; corrupt or missing data falls back to a fresh state.
- Rendering quality scales automatically: DPR is capped at 2, and if sustained FPS drops below 40 the pixel ratio and particle counts step down smoothly (with conservative recovery); reduced motion is respected by the 3D scene, DOM effects and timers.
- Sound effects are procedural with the Web Audio API (egg plop, chime, gentle retry, hatch fanfare, session-complete melody) after the first tap. Voice lines are small mp3 clips generated with a warm es-ES neural voice, listed in `public/voice/es/manifest.json`, lazy-loaded on first use and played through the same `AudioContext` (queued, cancellable, cached). If the manifest is empty or a clip is missing/fails, the game silently falls back to `speechSynthesis` (es-ES), and to no voice if the device has no Spanish voice.
- **Ajustes** includes an **Escuchar voz** preview button (disabled when voice is off).

## Source layout

- `src/game/` — pure TypeScript learning logic (facts, Leitner boxes, adaptive selection, persistence, session engine), table/dragon metadata (`tables.ts`) and collection derivation (`collection.ts`) + Vitest tests
- `src/scene/stage.ts` — procedural Three.js island, nest, egg/dragon, crates, signpost, shelf, particles, camera moods, hatch sequence
- `src/scene/dragonModel.ts` — procedural low-poly dragon and egg variant generator (one per table)
- `src/scene/showcase.ts` — cached dragon portraits and the small 3D viewer used by the Guardería card
- `src/audio/audio.ts` — procedural Web Audio SFX, gesture unlock and `speechSynthesis` fallback
- `src/audio/voice.ts` — stable voice line catalog, parameter resolution, clip manifest/URLs and the Web Audio clip player (lazy cache, queue, cancel, fallback)
- `scripts/generate-voice.mjs` — voice clip generator (`npm run voice:generate`; edge-tts by default, Azure OpenAI TTS optional)
- `scripts/edge_tts_helper.py` + `scripts/requirements-voice.txt` — persistent free Microsoft Edge TTS worker (pinned `edge-tts==7.4.2`)
- `src/ui/` — DOM overlay screens and icons
- `src/i18n/es.ts` — every player-facing string (including the ten dragon names and descriptions)
- `src/style.css` — responsive portrait/landscape styles, collection grid, safe areas, reduced motion

All user-facing text lives in [`src/i18n/es.ts`](src/i18n/es.ts). Everything else (3D stage, favicon,
styles) is procedural/original: no external assets, CDNs, analytics or trackers.

## Voice generation (M2.5)

Spoken lines live in `src/audio/voice.ts` as stable keys (`question.3x4`, `praise.correct`, `hatch.3`, …) that resolve to the exact Spanish text in `src/i18n/es.ts`. The generator turns them into small mono mp3 clips under `public/voice/es/` plus `manifest.json` (`key → { file, text }`).

- **Default provider: free Microsoft Edge neural voices (`edge-tts` 7.4.2)** — no Azure resource, account or key. Narrator: `es-ES-ElviraNeural` with `rate -4%`, `pitch +4Hz`; celebrations use a livelier `rate +6%`, `pitch +10Hz`; gentle hints use `rate -6%`, `pitch +2Hz` (all `volume +0%`).
- Identical texts (for example `build.instruction.5x4` and `7x4`, or `hint.count.6x8` and `8x6`) share one mp3; the ×3 key is preferred as the canonical filename.
- When `ffmpeg` is on PATH, edge clips (48 kbps) are re-encoded to 24 kHz mono 32 kbps mp3 for size; otherwise the original 48 kbps files are kept.
- The committed set covers **all ×1..×10 tables**: 1060 manifest keys, 764 unique mp3 files, ~13.8 MB total.
- **Optional provider: Azure OpenAI `gpt-4o-mini-tts`** (`--provider azure`, voice `coral`) using generation-time env vars only: `AZURE_API_BASE`, `AZURE_API_KEY`, `AZURE_API_VERSION`, and optionally `AZURE_TTS_DEPLOYMENT` (default `gpt-4o-mini-tts`). Secrets are never written to the repo.

Edge setup (once per machine, pinned version):

```bash
python -m venv .venv-voice
.venv-voice\Scripts\pip install -r scripts/requirements-voice.txt   # macOS/Linux: .venv-voice/bin/pip
# The generator finds .venv-voice, or EDGE_TTS_PYTHON, system python with edge-tts, or uv.
```

```bash
npm run voice:generate                    # reachable ×3 + fixed set (151 keys) → public/voice/es/
npm run voice:generate -- --all-tables    # every table ×1..×10 (1060 keys) → public/voice/es/
npm run voice:generate -- --samples       # Elvira, Elvira lively, Álvaro, Ximena → docs/voice-samples/
npm run voice:generate -- --check         # validates manifest + files offline (--all-tables for all 1060)
npm run voice:check                       # same as --check on the ×3 set
```

Optional flags: `--provider edge|azure`, `--voice es-ES-ElviraNeural|coral|…`, `--force`, `--concurrency 6`, `--deployment <name>`, `--voices a,b,c` (samples). The script keeps modest concurrency, retries failures with backoff, validates that responses are audio, writes files atomically, updates `manifest.json` even after partial failures (so the next run reuses whatever succeeded) and prints clip count + total size. If `manifest.json` is empty/missing or a clip fails, the app silently falls back to `speechSynthesis`. Vitest verifies every UI key resolves to a manifest entry and a non-empty file.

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
