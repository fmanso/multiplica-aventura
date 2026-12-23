# Multiplica Aventura — Game Design (v1, working title)

## 1. Vision

A cozy, pressure-free WebGL game where a 7-year-old runs a **dragon egg nursery**. Every dragon egg is a multiplication fact: to hatch it, the child arranges eggs in rows and crates (arrays and equal groups), counts them, and eventually answers from memory. Each mastered fact family hatches a new dragon for their collection.

The game teaches **multiplication as equal groups and arrays first**, and builds recall second. No ads, no loot boxes, no timers that punish, no endless loops — a natural end after 5–10 minutes.

## 2. Audience & context

- **Player:** 7 years old (≈ 2nd grade), still a developing reader.
- **Language:** Spanish (es-ES). Short sentences, "tú" form, no slang tied to one country. Numbers written normally (e.g. `3 × 4`), read aloud in Spanish when voice is on.
- **Reading level:** minimal text; every instruction is also spoken aloud and represented with an icon.
- **Where they play:** a parent's phone or a tablet, usually held in portrait, sometimes landscape. Touch input only. Parents set it up and may watch.

## 3. Learning design

Three steps for every fact, in order:

1. **Ver (See)** — a concrete picture appears and animates: 3 crates × 4 eggs each, counted aloud one group at a time. Arrays (rows × columns) are shown too, so `3 × 4` and `4 × 3` look related.
2. **Construir (Build) — "Reparte los huevos" (from M3.6):** a nest holds all `a × b` eggs and the child **reparte** them into `a` big crates by tapping a crate: the next egg hops in with a plop and a rising xylophone note, the crate wiggles and glows when it has exactly `b`. No dragging and no tiny targets: whole-crate tap to add, tap an egg in a crate (or the big Deshacer button) to send it back to the nest. Nothing is blocked at `b` — if a crate ends short or over, the game waits until the nest is empty and then gives gentle visual/voice hints (never a red X) and lets the child fix it and try again. Errors are gentle: the game shows where a group is short or over, never a red X. **Scaling rule (M3):** Construir covers facts with `a × b ≤ 36` (up to 36 eggs, at most 10 crates laid out in a wrap grid; a session builds up to 3 facts to keep it snappy); bigger facts skip Construir and go straight to Dominar, where the picture hints teach them (tapping 70–100 eggs is tedious at age 7).
3. **Dominar (Beat it)** — quick recall: "¿Cuánto es 3 × 4?" with 4 big number buttons (or a big number pad). A hint fades out over attempts (picture → array with some cells filled → nothing). A small visible sand-timer is optional and never fails the child.

**Memory:** adaptive review using a simple Leitner-style box system per fact (box 1 = new/weak, box 5 = mastered). Missed facts come back sooner; mastered ones fade. Progress is saved in `localStorage` under one versioned key.

**Mastery:** each fact family (×2, ×3, …) has a small progress ring. Completing it hatches that table's dragon (e.g. "Dragón de los Tríos" for ×3). The collection lives in the **Guardería**.

**Scope of tables (v1 decision):** **all tables ×1 to ×10**, with the easy ones first. Recommended route: ×2, ×5, ×10, ×1, ×3, ×4, then ×6, ×7, ×8, ×9. All tables are playable from the start (no hard locks — avoids frustration and lets a kid follow their class); the map highlights the "siguiente recomendado".

## 4. Core loop

```
Elegir tabla → Ver (10 s demo) → Construir (3–5 tasks) → Dominar (5–8 quick questions)
      ↑                                                                  ↓
   Guardería (collection + mastery)  ←  eggs hatch, dragon appears, gentle celebration
```

A full "sesión" is 1–2 dragons (≈ 5–10 minutes), then a friendly "¡Hasta mañana!" screen.

## 5. World & art direction

- **Setting:** one small, warm low-poly island (Three.js). A nest in the center, crates/shelves around it, a cozy sky gradient, floating pollen particles.
- **Palette:** warm cream, coral, teal, soft purple; high contrast text; no flashing.
- **Dragons:** 10 adorable hatchlings, one per table, easily distinguishable by color and silhouette. Chubby, rounded, toy-like.
- **Eggs:** simple, slightly imperfect ovals with speckles.
- **UI:** chunky, rounded buttons (≥ 48 px hit area), icons + one short Spanish label, safe-area aware, one-thumb reachable on phones.

## 6. Screens

| Screen | Spanish title | Purpose |
|---|---|---|
| Home | **Multiplica Aventura** / *Jugar* | Big play button, Guardería, settings gear |
| Table map | **Elige tu dragón** | 10 dragons; locked ones are silhouettes |
| See | **Mira y cuenta** | Animated groups → array, auto-advance or tap |
| Build | **Coloca los huevos** | Drag-and-drop into crates/arrays |
| Beat it | **¿Cuánto es?** | Recall with answering buttons and fading hint |
| Hatch | **¡Nació un dragón!** | Celebration, new dragon added to collection |
| Guardería | **Mi guardería** | Collection of hatched dragons + progress |
| Settings | **Ajustes** | Voice on/off, sound on/off, motion, reset progress |

## 7. Audio & voice

- **Voice:** `window.speechSynthesis` with `es-ES` voice when available; automatic fallback to text-only if missing. Default ON for a shaky reader; the settings toggle speaks for itself.
- **Sound effects & music:** generated with Web Audio API (plops, soft chimes, a gentle melodic pad). No external audio files required in v1; everything must work offline after first load.
- **Mute** is one tap from every screen.

## 8. Mobile & tablet requirements

- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`, safe-area insets respected, no pinch zoom needed on gameplay, `touch-action: none` on the canvas, `orientation` change handled without reload.
- Works in **portrait and landscape**; layout adapts (portrait = big 3D stage + bottom bar; landscape = stage + side panel).
- Device pixel ratio capped (e.g. `min(devicePixelRatio, 2)`) and lowered automatically if frame rate drops.
- Loads fast on mid-range phones: initial JS+gzip well under 1 MB, low-poly assets, no heavy textures.
- Installable/offline-ready later (PWA manifest + simple service worker) — optional for v1.0.
- Test matrix: iOS Safari (iPhone + iPad), Android Chrome (phone + tablet), desktop Chrome/Firefox.

## 9. Tone & Spanish copy rules

- Encouraging and calm: "¡Casi! Prueba otra vez", "Muy bien", "Mira: 3 grupos de 4".
- Never "mal", "error", "incorrecto" in a scolding way.
- Numbers spoken naturally: "tres por cuatro" (es-ES).
- Avoid idioms that vary by country; keep vocabulary simple (huevos, nido, cajas, grupos, filas).

## 10. Tech direction (for the architect/dev)

- **Vite + TypeScript + Three.js**, static output, deployed to GitHub Pages.
- `base: '/multiplica-aventura/'` for the project-pages URL (or relative `./` + hash routing if simpler).
- No backend. Progress in `localStorage`. No accounts, no analytics, no tracking.
- 2D UI in DOM/HTML over the WebGL canvas (accessible, crisp text, easy touch targets); Three.js handles the 3D island, eggs, dragons and animation.
- Keep game state in a tiny framework-free store (plain TS modules); tests for the learning logic (fact selection, Leitner boxes, progress persistence).

## 11. Non-goals for v1

- Multiplayer, accounts, cloud sync, leaderboards.
- Other operations (addition/subtraction/division) — design leaves room, but don't build.
- In-app purchases, ads, push notifications.
- Languages other than Spanish (structure strings in one `i18n/es.ts` file so it stays possible).
