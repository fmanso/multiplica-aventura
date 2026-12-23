# Multiplica Aventura — Work Plan

Static site, no backend. One repo, milestones sized for short supervised worker runs. Each milestone ends with something the owner (or a 7-year-old tester) can open on a phone.

## Team & ownership

| Role | Bot | Owns |
|---|---|---|
| Design & plan | WebGL Game Designer | specs, Spanish copy, prioritisation, final review |
| Architecture | WebGL Architect | tech design, module boundaries, data model for progress, deployment setup |
| Implementation | WebGL Dev | game loop, Three.js scene, learning logic, persistence |
| UI / touch / accessibility | WebGL UI | HUD, menus, touch targets, responsive layout, Spanish strings, audio/voice UX |
| QA & performance | WebGL Debugger Optimizer | device testing, frame rate, memory, bug triage, release sign-off |

## Milestones

### M0 — Scaffold & live on GitHub Pages ✅
*Owner: WebGL Dev (Architect to check the plan first if needed)*

- [x] Vite + TypeScript + Three.js project, `npm run dev` and `npm run build` work.
- [x] Mobile viewport, safe areas, touch-enabled canvas, no scroll-bounce during play.
- [x] First screen in Spanish: title **Multiplica Aventura**, tappable **Jugar** button, placeholder 3D stage.
- [x] Deploy: `npm run build` → `dist/` → published to `gh-pages` branch via `gh-pages` npm package (GitHub token has no `workflow` scope, so no Actions workflow). Pages enabled on that branch.
- [x] **Done means:** https://fmanso.github.io/multiplica-aventura/ loads on a phone and a tablet without console errors, shows the Spanish title screen, respects viewport. *(Verified live: HTTP 200, headless Chrome at phone portrait/landscape, tablet and desktop, no app console errors.)*

### M1 — Vertical slice: one table end to end ✅
*Owner: WebGL Dev + WebGL UI; logic design reviewed by Architect*

- [x] Learning model module: facts (a × b), Leitner-style boxes, adaptive selection, mastery per table.
- [x] Progress persistence in `localStorage` (versioned schema, reset works).
- [x] **Ver**: animated groups → array for `a × b`, spoken in Spanish.
- [x] **Construir**: drag eggs into crates/rows to match the target, with gentle hints (tap-to-add/remove fallback).
- [x] **Dominar**: recall question, 4 big answer buttons, hint that fades, no punishing timer.
- [x] Table ×3 playable start-to-finish → egg hatches → dragon appears (natural hatch takes 2–3 short sessions; progress ring shows "N de 10").
- [x] All text in a single `i18n/es.ts`; speech via `speechSynthesis` with toggle; Web Audio sounds.
- [x] Unit tests for fact selection / mastery / persistence (Vitest, 52 passing).
- [x] **Done means:** a 7-year-old can complete ×3 alone on a phone in under 10 minutes. *(Live verified: HTTP 200 + headless playthroughs at phone/tablet sizes, reload persistence, hatch path; real-device touch and audible speech still to be checked by a human on a phone.)*

### M2 — World, collection & juice ✅
*Owner: WebGL Dev + WebGL UI*

- [x] Cozy island scene: nest, crates, sky, particles; low-poly and cheap to render.
- [x] 10 dragons (one per table) + egg variants, procedural or simple GLB models.
- [x] Guardería screen: collection grid, locked silhouettes, per-table mastery ring (5/3 columns, detail card with 3D viewer and "Ver su tabla").
- [x] Hatch celebration and gentle failure/retry feedback; polish sound design (staged hatch with confetti, success/retry feedback, audio pass).
- [x] **Done means:** hatching feels rewarding and the collection is legible without reading much. *(Verified live: new bundle, 70/70 tests, 154/154 headless checks; real-device touch/audio/FPS still to be checked by a human on a phone. Voice upgrade tracked as item 22.)*

### M2.5 — Natural voice & audio personality ✅
*Owner: WebGL Dev; direction by WebGL Game Designer*

- [x] Pre-generate the Spanish voice lines with a neural TTS using a warm, playful es-ES delivery. *(Azure OpenAI `gpt-4o-mini-tts` was unavailable on the current resource; owner chose the free Microsoft Edge neural voices via `edge-tts` 7.4.2, `es-ES-ElviraNeural`, narrator −4% rate / +4Hz pitch, livelier for celebrations. Generator: `npm run voice:generate`; no keys or secrets in the repo.)*
- [x] Bundle the clips as small static audio files under `public/voice/es/`, lazy-loaded on demand, so every phone sounds the same and offline works; `speechSynthesis` stays only as a fallback when a clip is missing. *(1060 manifest keys across ×1–×10 backed by 764 unique mp3s, 11.11 MB, lazy per clip.)*
- [x] Voice used sparingly for key teaching moments; preview "Escuchar voz" in Ajustes; 4 voice samples in `docs/voice-samples/` for the owner to pick from.
- [x] **Done means:** voice sounds warm and playful, not robotic, and the clip scheme extends to the other tables in M3. *(93/93 tests, live manifest + clip URLs 200 audio/mp3, real-device audio still to be judged by ear on a phone.)*

### M3 — Progression, settings & multi-device polish ✅
*Owner: WebGL UI + WebGL Dev*

- [x] **All tables ×1–×10 playable** with the full Ver → Construir → Dominar → hatch loop; per-table progress (schema v2 with migration of existing ×3 progress, reset-safe), every table's egg, dragon, hatch, Guardería slot and "Ver su tabla" working.
- [x] **Table map** ×1–×10 in recommended order ×2, ×5, ×10, ×1, ×3, ×4, ×6, ×7, ×8, ×9; all playable from the start with the "siguiente recomendado" highlighted (owner decision 2026-12-23).
- [x] **Construir across tables:** facts with a × b ≤ 36 built egg-by-egg into `a` crates of `b` eggs (wrap grid up to 10 crates); bigger facts skip Construir and go to Dominar with picture hints. *(Known small gap: spoken per-crate hints exist for crates 1–3 only; crates 4–10 get visual per-crate hints plus the spoken general rule.)*
- [x] **Voice wired for all tables:** every spoken line resolves to the pre-generated edge-tts clip manifest (1060 keys) with speechSynthesis fallback.
- [x] Settings: voice, sound, reduced motion, reset progress; accessible labels.
- [x] Portrait + landscape + tablet layouts; safe areas; hit targets ≥ 48 px.
- [x] Automatic quality scaling (DPR cap 2, step-down DPR/particles on sustained < 40 FPS).
- [x] **Done means:** flawless touch play on phone portrait, phone landscape and tablet. *(Verified live: 113/113 tests, headless checks at 6 viewports incl. ×2/×10/×3 sessions, v1→v2 migration, quality scaling; real-device touch/FPS/audio still pending in M4.)*

### M3.5 — Más atractivo: explicaciones vivas y mundo con energía ✅ *(owner feedback: "hay que hacerlo más atractivo. Las explicaciones son demasiado monótonas")*
*Owner: WebGL Dev + WebGL UI; direction by WebGL Game Designer*

- [x] **Ver as a 3-beat mini-story with call-and-response**, not a flat narration: dragon hook, count-together with rising xylophone, "Cuenta tú" pause with drumroll → ta-da/confetti reveal, row-by-row array. Rotates 2 hook / 3 count / 2 total variants per fact + "Otra vez" replay picks another variant.
- [x] **Expressive voice with roles & energy:** livelier narrator (Elvira +2%/+8Hz, story +5%/+10Hz, celebrate +8%/+13Hz, gentle −4%/+4Hz) + separate dragon voice (Ximena +8%/+10Hz, party +10%/+14Hz, soft +2%/+6Hz); 1577 manifest keys / 1223 mp3 / 15.49 MB; 6 refreshed samples in `docs/voice-samples/`.
- [x] **Procedural music & musical counting:** gentle Web Audio background loop, xylophone count-up, drumroll, ta-da/confetti reveal, per-table melodic flavor; respects sound toggle/mute.
- [x] **Lively stage & animations:** blinking egg faces, crate wiggles, dragon cheer/comfort reactions, per-table light mood, row-by-row array highlight, zoom beats; reduced-motion calm path.
- [x] **World feel on the map & Guardería:** winding path of 10 stops with pulsing flag on the next recommended table; collectible dragon cards/stickers with names + "poder".
- [x] **Reward juice:** rotated praise, "¡Racha!" at 3 in a row, dragon high-five summary, hatch card reward.
- [x] **Done means:** the Ver explanation makes a 7-year-old smile and want "otra vez"; owner sees and hears a clearly livelier game on phone and tablet; tests + headless checks pass; live. *(121/121 tests, 82/82 headless checks local + live, JS 175.45 kB gzip, live bundle index-DzsM1WEe.js; audible mix and real-device FPS/touch still for the owner/M4.)*

### M3.6 — Construir divertido: "Reparte los huevos" ✅ *(owner feedback: poner huevos en cada caja es incómodo y aburrido)*
*Owner: WebGL Dev*

- [x] Replace egg dragging / tiny egg targets with a one-tap sharing mechanic: a **nest with all `a × b` eggs** on one side and **`a` big crates** (wrap grid up to 10); tap a crate → next egg hops in with plop + rising xylophone note, crate wiggles, count badge increments, glow/"¡Lista!" when a crate has exactly `b`. Tap an egg in a crate (or a big **Deshacer** button ≥ 48 px) to send it back to the nest.
- [x] No blocking at `b` (the child must think about equal groups): when the nest is empty, auto-check. Exact match → success celebration + equation reveal; short/over → gentle visual badges per crate + friendly spoken hint (never red X), easy fix by returning eggs.
- [x] Session pacing: Construir does **up to 3 facts** per session (lowest boxes, buildable `a × b ≤ 36`); Dominar stays 6–8 questions.
- [x] Voice: 5 new edge-tts clips (build.howto, build.crateReady, build.hintAnyShort, build.hintAnyOver, build.returnEgg); manifest now 1582 keys / 1228 mp3 / 15.54 MB.
- [x] Juice + accessibility: arc hop, wiggles, notes; reduced-motion calm version; crates/eggs as real buttons with aria labels, keyboard Enter/Space, focus visible; sound off respected.
- [x] Done means: building a fact feels fast, easy and fun one-handed on a phone; tests + headless checks pass; live. *(140/140 tests, 219/219 local + live headless checks, JS 176.57 kB gzip, live bundle index-Dqf2Oqsf.js; real-thumb feel still for the owner.)*

### M4 — QA, performance & v1.0 launch ✅
*Owner: WebGL Debugger Optimizer, release approved by WebGL Game Designer*

- [x] Test matrix run: headless Chrome at 320×568, 360×640, 390×844, 844×390, 768×1024, 1024×768, 1280×800 (485/485 checks incl. QA 120, PWA/offline 27, perf/leaks 37 and prior suites); bugs fixed (320×568 map clipping, compact small-phone/landscape layouts, 3D crate sync 6–9 crates, GL context leak, failed voice manifest caching, AA contrast, 48 px egg targets, reduced-motion drumroll). *(Physical iOS Safari/Android Chrome hands-on still belongs to the owner: real touch feel, audible mix and real-device FPS can't be measured headlessly.)*
- [x] Performance budget met: JS 176.91 kB gzip (≤ 230), CSS 15.68 kB, HTML 0.74 kB; 5 initial requests; 1 mp3 + 221 kB manifest on first Ver; 3 full sessions leak-free (music interval + timers cleaned, 45→45 UI nodes, heap 8.4→5.6 MB); DPR cap 2 + quality step-down 2→1.5 under slow frames.
- [x] Accessibility pass: AA contrast (≥ 5.4:1 on "Su poder" labels), no flashing, reduced-motion paths, voice fallback when clips unavailable; keyboard/focus/labels in Spanish.
- [x] PWA/offline: `manifest.webmanifest` + procedural icons (192/512/maskable, installability errors []), service worker precaches 11 shell files, network-first HTML, runtime-cached voice clips (previously played clip plays offline), versioned caches pruned on update; live SW active.
- [x] README with play link + 6 screenshots in `docs/screenshots/`; annotated tag `v1.0` pushed (5738a71).
- [x] **Done means:** owner can share the GitHub Pages URL with parents and it just works. *(Live: https://fmanso.github.io/multiplica-aventura/ 200 with bundle index-BHDqXz0q.js; sw.js + manifest.webmanifest + icons 200.)*

## Sequencing & dependencies

```
M0 ──▶ M1 ──▶ M2 ──▶ M2.5 (voz) ──▶ M3 ──▶ M3.5 (más atractivo) ──▶ M3.6 (Reparte los huevos) ──▶ M4
```

- Architect's input is most useful **before M1** (progress schema + module boundaries) and **before M3** (quality scaling).
- UI review (touch targets, Spanish copy) is needed at the end of **M1** and throughout **M3**.
- Debugger/Optimizer joins at the end of **M2** for an early perf check, then **M4**.

## Decisions

1. **Tables (owner, 2026-12-23):** all tables ×1–×10, easy ones first. Recommended route on the map: ×2, ×5, ×10, ×1, ×3, ×4, ×6, ×7, ×8, ×9; all playable from the start, with the "siguiente recomendado" highlighted (no hard locks).
2. **Title/theme:** "Multiplica Aventura" with the dragon nursery (repo matches; owner has not objected).
3. **Voice:** on by default with a mute toggle; owner asked for a natural, interesting voice instead of robotic device TTS → M2.5 neural voice clips.
4. **Repo:** public, so GitHub Pages is free.

## Risks / notes

- **Token scope:** the local GitHub token lacks `workflow`, so GitHub Actions YAML can't be pushed. Use branch-based Pages deploy (`gh-pages` branch) instead.
- **Speech on iOS:** `speechSynthesis` needs a user gesture to start; voices load asynchronously — always start audio from the first tap ("Jugar").
- **Performance on low-end phones:** keep assets procedural/low-poly, particles modest, DPR capped.
- **No external assets with unclear licenses:** all art procedural or original.
