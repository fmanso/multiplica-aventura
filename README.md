# Multiplica Aventura

A browser (WebGL) game **in Spanish** that teaches 7-year-olds multiplication: they **see** it, **build** it, then **beat** it.

- **Language:** Spanish (es-ES), kid-level copy, optional spoken prompts (neural TTS clips with Web Speech API fallback)
- **Target devices:** phones and tablets, touch-first (portrait and landscape); also fine on desktop
- **Stack:** Vite + TypeScript + Three.js, static build → GitHub Pages
- **Live URL:** https://fmanso.github.io/multiplica-aventura/
- **Status:** **M3.6 "Reparte los huevos"** live — **Construir is now a one-tap sharing game** (no dragging, no tiny targets): a big nest holds all `a × b` eggs and the child taps one of `a` large crates to send the next egg hopping in with a plop + rising xylophone note; the crate wiggles, its count badge increments, and at exactly `b` eggs it glows with a "¡Lista!" badge and a little sparkle (never blocked there — the child decides how many go in each crate). Tapping an egg inside a crate or the big **Deshacer** button returns it to the nest. When the nest empties the game auto-checks: exact → celebration with the filled `a × b = total` equation; short/over → gentle per-crate badges ("falta 1" / "sobran 2") and friendly voice hints (per-crate for crates 1–3, generic for any crate count) with no red X, and the child fixes it by returning eggs. Construir runs up to 3 facts per session (lowest boxes first, rotating all buildable facts); Dominar stays 7 questions. All M3/M3.5 features remain: **Ver is a lively 3-beat mini-story** (dragon mascot hook → count-together with rising xylophone notes → "¡Cuenta tú!" pause with drumroll → reveal with confetti → row-by-row array) rotating 2–3 scripted variants per fact with an "Otra vez" replay button; expressive narrator + a separate playful dragon voice (`es-ES-XimenaNeural`); procedural background music and musical SFX; livelier 3D stage (per-table light mood, dragon cheer/comfort reactions, wiggling crates, blinking egg faces); a winding-path map, collectible dragon cards in the Guardería, varied praise, a "¡Racha!" moment at 3 in a row, high-five at session end and a dragon card/sticker reward on hatch; **all ten tables ×1..×10 playable** through **Ver → Construir → Dominar → eclosión**, schema v2 with lossless v1 migration, settings (voice, sound, reduced motion, reset), responsive portrait/landscape/tablet layouts and automatic quality scaling.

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

## Playing (M3 + M3.5 + M3.6)

- **Jugar** opens the world map **Elige tu dragón**: a winding trail of ten stops in the recommended order **×2, ×5, ×10, ×1, ×3, ×4, ×6, ×7, ×8, ×9**, all playable from the start. Hatched dragons idle-bob on their pedestals, eggs show 10-dot progress, and the **Siguiente recomendado** stop pulses with a waving flag (vertical serpentine in portrait, 5 + 5 snake in landscape/tablet).
- Each table plays a short session: **Mira y cuenta** (a lively mini-story: the table's dragon mascot hooks with "¡Mira, mira!…", the narrator counts together while crates fill with rising xylophone notes, a **"¡Cuenta tú!"** pause with drumroll lets the child say the total, then pop + confetti reveal and a row-by-row color array with a zoom beat; 2–3 scripted variants per fact rotate on every pass, **Otra vez** replays a different variant, and **Siguiente** / **Saltar** skip ahead), **Reparte los huevos** (a big nest holds all `a × b` eggs and `a` big crates hold the share: tap a whole crate to send the next egg hopping in with a plop + rising xylophone note — no drag, no tiny targets; the crate wiggles, its count badge increments and at exactly `b` it glows with "¡Lista!". Tapping an egg inside a crate or the ≥48 px **Deshacer** button returns it to the nest; when the nest empties it auto-checks — exact → confetti/sparkle, success voice and the filled `a × b = total` equation; short or over → gentle per-crate badges and friendly voice hints, never a red X, then the child fixes it and tries again. Up to 3 facts per session; crates/eggs are real buttons with Spanish aria-labels, keyboard Enter/Space and visible focus, and reduced motion swaps the hop/wiggle/confetti for calm instant placement), and **¿Cuánto es?** (7 adaptive questions with 4 big answers and a gentle hint ladder: groups picture → counting together → solution).
- **Rewards:** Dominar rotates 5 praise lines, celebrates a **¡Racha!** at 3 correct in a row, and ends with the dragon high-fiving you in the **Resumen** (2 high-five lines). On a hatch, the celebration also reveals the dragon's **collectible card** (name + "poder", e.g. "Trío, el dragón que agrupa de 3 en 3").
- **Construir scaling rule:** only facts with `a × b ≤ 36` are built egg-by-egg (`a` crates of `b` eggs, up to 10 crates in a wrap grid of up to 5 per row so every crate stays a big ≥64 px tap target; an egg button is a 30–32 px cell with a 40 px effective hit area). A session builds up to 3 of them, lowest Leitner boxes first, so all buildable facts rotate across sessions. Bigger facts skip Construir and are taught in Dominar through the picture hint ladder.
- When all ten facts of a table reach Leitner box ≥ 2 (answered correctly at least once without a hint), that table's egg wobbles, cracks and hatches into its own dragon (×1 Unito … ×10 Diezito), with that table's pre-generated voice lines. The celebration plays once (skippable, reduced-motion friendly).
- **Mi guardería** (from Home, with a dragon counter) shows ten slots, one per table: hatched dragons with a mastery ring (facts mastered at box ≥ 4), a sticker, their **dragon card** power line, and eggs with their ready-egg progress ("Por nacer" / "N de 10 huevos listos"). Tapping a slot opens a 3D viewer card with the doodling dragon or egg, its name and description, the collectible **Carta de dragón** (name + "Su poder"), and status ring; **Ver su tabla** lists its ×1..×10 facts for every table, and **Jugar su tabla** starts that table's session. Hatched dragons are persisted in progress, so cards stay in the Guardería across reloads.
- **Resumen** shows the table's ready/mastered progress, a dragon **¡Choca esos cinco!** high-five (with rotated lines + gesture sound), a shortcut to the next recommended table (or replay), back to the map and back home.
- **Ajustes** (gear) toggles voice, sounds and **reduced motion** (defaults to the OS `prefers-reduced-motion`, persisted), previews the voice, and resets all progress (with confirmation). The speaker button mutes/unmutes voice and sounds (and music) in one tap; opening Ajustes pauses the music.
- Progress lives under one versioned `localStorage` key (`multiplica-aventura/progress/v2`) with per-table state (facts, attempts/correct, sessions, hatched). Existing `v1` (×3) data under `multiplica-aventura/progress/v1` is migrated losslessly on load; corrupt or missing data falls back to a fresh state.
- Rendering quality scales automatically: DPR is capped at 2, and if sustained FPS drops below 40 the pixel ratio and particle counts step down smoothly (with conservative recovery); reduced motion is respected by the 3D scene, DOM effects, music/SFX density and timers (calm fades, no bouncing/confetti/drumroll spam).
- Sound is procedural with the Web Audio API after the first tap: SFX (egg plop, chime, gentle retry, hatch fanfare, session-complete melody, tick, clap) plus **musical counting** (rising xylophone notes per group/row and per egg, reveal ta-da, drumroll for "¡Cuenta tú!", racha fanfare, high-five) and a gentle **procedural background-music loop** (marimba/ukulele-ish plucks + shaker, per-screen tempo and per-table transposition/flavor, low volume, ducked under voice, stopped on mute/settings/hatch). Voice lines are small mp3 clips generated with lively es-ES neural voices (narrator + dragon mascot), listed in `public/voice/es/manifest.json`, lazy-loaded on first use and played through the same `AudioContext` (queued, cancellable, cached). If the manifest is empty or a clip is missing/fails, the game silently falls back to `speechSynthesis` (es-ES), and to no voice if the device has no Spanish voice.
- **Ajustes** includes an **Escuchar voz** preview button (disabled when voice is off).

## Source layout

- `src/game/` — pure TypeScript learning logic (facts, Leitner boxes, adaptive selection, persistence, session engine), table/dragon metadata incl. each dragon's card "poder" (`tables.ts`), collection derivation (`collection.ts`), the Construir tap-to-share board/evaluation/hints logic (`build.ts`), the Ver mini-story variant/racha logic (`verStory.ts`) + Vitest tests
- `src/scene/stage.ts` — procedural Three.js island, nest, egg/dragon, crates, signpost, shelf, particles, camera moods, per-table light mood, crate wiggles, dragon cheer/comfort reactions, hatch sequence
- `src/scene/dragonModel.ts` — procedural low-poly dragon and egg variant generator (one per table)
- `src/scene/showcase.ts` — cached dragon portraits and the small 3D viewer used by the Guardería card
- `src/audio/audio.ts` — procedural Web Audio SFX + musical counting (xylophone, drumroll, ta-da, tick, racha, high-five), procedural background music loop, gesture unlock and `speechSynthesis` fallback
- `src/audio/voice.ts` — stable voice line catalog, parameter resolution, clip manifest/URLs and the Web Audio clip player (lazy cache, queue, cancel, fallback)
- `scripts/generate-voice.mjs` — voice clip generator (`npm run voice:generate`; edge-tts by default, Azure OpenAI TTS optional)
- `scripts/edge_tts_helper.py` + `scripts/requirements-voice.txt` — persistent free Microsoft Edge TTS worker (pinned `edge-tts==7.4.2`)
- `src/ui/` — DOM overlay screens and icons
- `src/i18n/es.ts` — every player-facing string (including the ten dragon names and descriptions)
- `src/style.css` — responsive portrait/landscape styles, collection grid, safe areas, reduced motion

All user-facing text lives in [`src/i18n/es.ts`](src/i18n/es.ts). Everything else (3D stage, favicon,
styles) is procedural/original: no external assets, CDNs, analytics or trackers.

## Voice generation (M2.5 → M3.6)

Spoken lines live in `src/audio/voice.ts` as stable keys (`question.3x4`, `praise.correct`, `hatch.3`, `ver.hook0.3x4`, …) that resolve to the exact Spanish text in `src/i18n/es.ts`. The generator turns them into small mono mp3 clips under `public/voice/es/` plus `manifest.json` (`key → { file, text }`).

- **Default provider: free Microsoft Edge neural voices (`edge-tts` 7.4.2)** — no Azure resource, account or key. Each style carries its own voice/rate/pitch (all `volume +0%`):
  - `narrator` (`es-ES-ElviraNeural`, `+2%` / `+8Hz`): questions, instructions, settings.
  - `story` (Elvira, `+5%` / `+10Hz`): Ver count-together and array lines (lively storytelling).
  - `celebrate` (Elvira, `+8%` / `+13Hz`): praise, exclaims, session end.
  - `gentle` (Elvira, `-4%` / `+4Hz`): hints, never scolding.
  - `dragon` (`es-ES-XimenaNeural`, `+8%` / `+10Hz`): mascot hooks and "¡Cuenta tú!" prompts.
  - `dragonParty` (Ximena, `+10%` / `+14Hz`): mascot reveal, racha, card reward.
  - `dragonSoft` (Ximena, `+2%` / `+6Hz`): gentle "casi" reaction.
- Identical texts (for example `build.instruction.5x4` and `7x4`, or `hint.count.6x8` and `8x6`) share one mp3; the ×3 key is preferred as the canonical filename.
- When `ffmpeg` is on PATH, edge clips (48 kbps) are re-encoded to 24 kHz mono 32 kbps mp3 for size; otherwise the original 48 kbps files are kept.
- The committed set covers **all ×1..×10 tables** incl. the M3.5 Ver story variants, reward/praise lines and the M3.6 Construir tap-to-share lines: **1582 manifest keys, 1228 unique mp3 files, ~15.54 MB total** (the default ×3 set is 223 keys). All 1060 M2.5/M3 keys still exist and resolve to valid clips. New M3.6 fixed clips: `build.howto`, `build.crateReady` ("¡Caja lista!"), `build.hintAnyShort`, `build.hintAnyOver` and `build.returnEgg`; existing `build.instruction.*`, `build.hintShort.*`, `build.hintOver.*` and `build.success.*` are reused.
- **Optional provider: Azure OpenAI `gpt-4o-mini-tts`** (`--provider azure`, voice `coral`) using generation-time env vars only: `AZURE_API_BASE`, `AZURE_API_KEY`, `AZURE_API_VERSION`, and optionally `AZURE_TTS_DEPLOYMENT` (default `gpt-4o-mini-tts`). Secrets are never written to the repo.

Edge setup (once per machine, pinned version):

```bash
python -m venv .venv-voice
.venv-voice\Scripts\pip install -r scripts/requirements-voice.txt   # macOS/Linux: .venv-voice/bin/pip
# The generator finds .venv-voice, or EDGE_TTS_PYTHON, system python with edge-tts, or uv.
```

```bash
npm run voice:generate                    # reachable ×3 + fixed set (218 keys) → public/voice/es/
npm run voice:generate -- --all-tables    # every table ×1..×10 (1582 keys) → public/voice/es/
npm run voice:generate -- --samples       # narrator/story/celebrate + dragon samples → docs/voice-samples/
npm run voice:generate -- --check         # validates manifest + files offline (--all-tables for all 1582)
npm run voice:check                       # same as --check on the ×3 set
```

Optional flags: `--provider edge|azure`, `--voice es-ES-ElviraNeural|coral|…`, `--force`, `--concurrency 6`, `--deployment <name>`, `--voices a,b,c` (samples). The script keeps modest concurrency, retries failures with backoff, validates that responses are audio, writes files atomically, updates `manifest.json` even after partial failures (so the next run reuses whatever succeeded) and prints clip count + total size. If `manifest.json` is empty/missing or a clip fails, the app silently falls back to `speechSynthesis`. Vitest verifies every UI key resolves to a manifest entry and a non-empty file.

## Deploy

The game is a static site published with GitHub Pages from the **`gh-pages` branch** (repo root).
There is no GitHub Actions workflow on purpose: the local GitHub token lacks the `workflow` scope.

- `npm run deploy` runs `npm run build` and pushes the contents of `dist/` (including `.nojekyll`)
  to `gh-pages` with the `gh-pages` npm package. It clears only the hashed `assets` folder before copying (`--remove assets`): voice clip filenames are stable across releases, and removing the whole 1200+ file tree in one `git rm` exceeds Windows' command-line length limit.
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
