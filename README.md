# Multiplica Aventura

Un juego web (WebGL) **en español** para que niños y niñas de unos 7 años aprendan las tablas de multiplicar: primero lo **ven**, luego lo **construyen** y por último lo **dominan**.

**▶ Juega ya:** https://fmanso.github.io/multiplica-aventura/ — funciona en móvil, tableta y escritorio; se puede **instalar** como app (PWA) y **jugar sin conexión** tras la primera visita.

![Mapa Elige tu dragón](docs/screenshots/mapa.png)

| Ver: Mira y cuenta | Construir: Reparte los huevos |
|---|---|
| ![Ver](docs/screenshots/ver.png) | ![Construir](docs/screenshots/construir.png) |
| **Dominar: ¿Cuánto es?** | **Eclosión y carta de dragón** |
| ![Dominar](docs/screenshots/dominar.png) | ![Eclosión](docs/screenshots/eclosion.png) |
| **Mi guardería** |  |
| ![Guardería](docs/screenshots/guarderia.png) |  |

- **Idioma:** español (es-ES), textos cortos y cercanos; voz opcional con clips neuronales pregrabados y respaldo con la voz del dispositivo (`speechSynthesis`) o en silencio.
- **Pensado para:** móviles y tabletas, táctil y a una mano (vertical y horizontal); en escritorio también se juega con teclado.
- **Stack:** Vite + TypeScript + Three.js, sin backend ni peticiones externas en tiempo de ejecución. Todo el arte es procedural/original (los iconos PWA y las capturas son generados).
- **Estado:** **v1.0** — todas las tablas ×1–×10, ruta completa Ver → Construir → Dominar → eclosión, PWA instalable con offline, y repaso final de QA, accesibilidad y rendimiento.

## Cómo se juega

1. **Elige tu dragón** en el mapa (orden recomendado ×2, ×5, ×10, ×1, ×3, ×4, ×6, ×7, ×8, ×9; todas las tablas están abiertas desde el principio y la siguiente recomendada lleva bandera). Cada dragón ya nacido ocupa su parada y los huevos muestran su progreso.
2. **Mira y cuenta (Ver):** un mini-cuento en 3 tiempos con el dragón de la tabla: gancho → contamos juntos con xilófono mientras se llenan las cajas → pausa «¡Cuenta tú!» con redoble → revelación con confeti → cuadrícula por filas de colores. Hay 2–3 variantes por hecho y el botón **Otra vez** reproduce otra; **Siguiente** / **Saltar** avanzan.
3. **Reparte los huevos (Construir):** un nido tiene todos los `a × b` huevos y hay `a` cajas grandes. Toca una caja para enviar el siguiente huevo (con «plop», nota que sube y la caja que se menea); al llegar a `b` la caja brilla con «¡Lista!» (sin bloquear, para que el niño decida). Tocar un huevo de la caja o **Deshacer** lo devuelve al nido. Cuando el nido se vacía se comprueba solo: exacto → celebración y ecuación; corto o pasado → chapitas suaves («falta 1» / «sobra 2») y pistas habladas amables, nunca una X roja. Hasta 3 retos por sesión. Solo se construyen los hechos con `a × b ≤ 36`; los mayores se enseñan en Dominar con pistas con dibujo.
4. **¿Cuánto es? (Dominar):** 7 preguntas adaptativas con 4 respuestas grandes, pista que va creciendo (grupos → contar juntos → solución), felicitaciones variadas y momento **¡Racha!** a los 3 aciertos seguidos.
5. **Eclosión y guardería:** cuando los 10 hechos de una tabla están listos (caja ≥ 2), el huevo se abre y nace su dragón con su **carta coleccionable** («Su poder»). En **Mi guardería** están las 10 ranuras, el anillo de maestría, **Ver su tabla** y **Jugar su tabla**. Al terminar cada sesión hay un **¡Choca esos cinco!** en el Resumen.

**Voz, música y ajustes:** voz y sonidos se activan con el primer toque (la música de fondo y los efectos son procedurales con Web Audio). El botón de altavoz silencia todo con un toque; la engranaje abre **Ajustes** (voz, sonidos, **movimiento reducido**, escuchar voz y borrar progreso con confirmación), que pausa la música y se puede cerrar con Escape. El progreso vive en `localStorage` bajo una única clave versionada (`multiplica-aventura/progress/v2`); los datos `v1` (×3) se migran sin pérdida y los corruptos vuelven a un estado limpio.

**PWA / sin conexión:** se puede instalar desde el navegador (sin banners intrusivos). El manifest y los iconos están en `public/manifest.webmanifest` y `public/icons/`; el service worker (`dist/sw.js`, generado en cada build) precachea el shell (HTML, JS/CSS con hash, manifest, iconos) y sirve **red primero** para la navegación (para no quedarse con HTML viejo), **caché primero** para los assets con hash y **caché bajo demanda** para la voz (solo se guardan los clips que se van reproduciendo; nunca se precargan los 15,5 MB). Al activarse una versión nueva se limpian las cachés antiguas y se conserva la caché de voz. Sin conexión y sin clip cacheado, la voz cae a `speechSynthesis` o sigue en silencio sin romper la partida.

## Tecnología y estructura

- **Vite + TypeScript + Three.js** (WebGL) con UI en DOM/HTML accesible encima del canvas; sin framework de UI ni backend. Salida estática para GitHub Pages.
- **Tamaño:** JS ~177 kB gzip (límite del proyecto ≤ 230 kB), CSS ~15,7 kB gzip, HTML < 1 kB gzip. La voz (1228 mp3, ~15,5 MB) se carga de forma perezosa clip a clip.
- **Rendimiento:** DPR limitado a 2 y reducción automática de calidad (DPR y partículas) si la FPS sostenida baja de 40; pausa el render al ocultar la pestaña; movimiento reducido respetado por CSS, escena 3D, partículas y ritmo de la voz/SFX.

```
src/
  game/        lógica pura (hechos, Leitner, selección adaptativa, progreso v1→v2,
               sesión, Construir, colección, cuento de Ver) + tests Vitest
  scene/       stage.ts (islita 3D, nido, cajas, partículas, calidad, eclosión),
               dragonModel.ts (dragones/huevos procedurales), showcase.ts (visor 3D)
  audio/       audio.ts (SFX, xilófono, música procedural, fallback speechSynthesis),
               voice.ts (catálogo de voz, manifiesto, reproductor con caché y fallback)
  ui/          app.ts (pantallas, modales, foco, ajustes), dom.ts, icons.ts
  i18n/es.ts   todos los textos visibles y hablados en español
  style.css    estilos responsive (vertical/horizontal/tableta), foco, reduce-motion
  pwa.test.ts  comprobaciones del manifest, iconos y service worker generado
public/
  favicon.svg, manifest.webmanifest, icons/ (PNG 192/512/maskable/apple-touch-icon)
  voice/es/    manifest.json + 1228 clips mp3 generados (perezosos)
scripts/
  generate-icons.mjs   iconos PWA procedurales (sin dependencias)
  sw-template.js       plantilla del service worker
  build-sw.mjs         genera dist/sw.js con la lista exacta de la build
  generate-voice.mjs, edge_tts_helper.py, requirements-voice.txt
docs/
  GAME_DESIGN.md, PLAN.md, screenshots/, voice-samples/
```

## Desarrollo

Requiere Node.js 20.19+ o 22.12+.

```bash
npm install
npm run dev              # servidor local (añade -- --host para probar en un móvil de la red)
npm test                 # tests unitarios (Vitest): lógica, voz, PWA/SW
npm run build            # type-check + build estático en dist/ (incluye sw.js)
npm run preview          # sirve dist/ localmente (el SW solo se registra en build de producción)
npm run deploy           # build + publica dist/ en la rama gh-pages
npm run icons:generate   # regenera public/icons/*.png de forma procedural
```

## Accesibilidad

- Todos los controles son botones nativos con nombre accesible en español, orden de tabulación lógico y anillo de foco visible (`outline` de 4 px, contraste alto). Las cajas y huevos de Construir se manejan con Enter/Espacio y el foco se conserva al devolver huevos.
- Diálogos (`Ajustes` y ficha de la guardería) con `role="dialog"`, `aria-modal`, `aria-labelledby`, fondo inerte, trampa de foco con Tab/Shift+Tab, cierre con Escape o tocando fuera y retorno del foco al control que los abrió.
- Región `aria-live` en español para anuncios de pantalla; estados de Construir (`build-feedback`, nido) son `role="status"`/`aria-live="polite"`; los interruptores usan `role="switch"`.
- Objetivos táctiles: botones ≥ 48 px, cajas de Construir ≥ 64 px, cartas del mapa y ranuras ≥ 48 px, y **zona táctil efectiva de 48 px** en los huevos de Construir (celda visual de 30–32 px con `::before` ampliado). Los controles de modales son ≥ 48 px.
- Contraste AA revisado en todas las pantallas (se corrigieron dos etiquetas pequeñas de «Su poder»); sin destellos rápidos; animaciones suaves.
- **Movimiento reducido** (ajuste o preferencia del sistema): sin confeti, saltos, meneos ni redoble; animaciones/transiciones a ~0 ms; las explicaciones siguen avanzando de forma calmada.
- **Voz sin red o sin clips:** si el manifiesto o un clip fallan, se usa `speechSynthesis` en `es-ES`; si no hay ninguna voz española instalada, se queda en silencio sin romper la partida. Los fallos puntuales de red no se memorizan: el siguiente intento vuelve a pedir el clip/manifiesto.

## Voz generada (edge-tts)

Las frases habladas viven en `src/audio/voice.ts` como claves estables (`question.3x4`, `praise.correct`, `hatch.3`, `ver.hook0.3x4`, …) que resuelven al texto exacto de `src/i18n/es.ts`. El generador las convierte en clips mono mp3 bajo `public/voice/es/` más `manifest.json` (`clave → { file, text }`).

- **Proveedor por defecto: voces neuronales gratuitas de Microsoft Edge (`edge-tts` 7.4.2)** — sin cuenta ni clave. Cada estilo tiene su voz/velocidad/tono (`volume +0%`):
  - `narrator` (`es-ES-ElviraNeural`, `+2%` / `+8Hz`): preguntas, instrucciones, ajustes.
  - `story` (Elvira, `+5%` / `+10Hz`): contar juntos y cuadrícula de Ver.
  - `celebrate` (Elvira, `+8%` / `+13Hz`): felicitaciones, exclamaciones, fin de sesión.
  - `gentle` (Elvira, `-4%` / `+4Hz`): pistas, nunca regañan.
  - `dragon` (`es-ES-XimenaNeural`, `+8%` / `+10Hz`): ganchos del dragón y «¡Cuenta tú!».
  - `dragonParty` (Ximena, `+10%` / `+14Hz`): revelación, racha, carta.
  - `dragonSoft` (Ximena, `+2%` / `+6Hz`): «casi» amable.
- Textos idénticos comparten mp3 (×3 como nombre canónico). Con `ffmpeg` en PATH se recodifican a 24 kHz mono 32 kbps.
- El conjunto versionado cubre **todas las tablas ×1–×10** (cuento de Ver, recompensas y Construir): **1582 claves de manifiesto, 1228 mp3 únicos, ~15,54 MB** (el conjunto ×3 por defecto son 223 claves). Si el manifiesto está vacío o falta un clip, la app cae en silencio a `speechSynthesis`.
- **Proveedor opcional: Azure OpenAI `gpt-4o-mini-tts`** (`--provider azure`, voz `coral`) solo en tiempo de generación con `AZURE_API_BASE`, `AZURE_API_KEY`, `AZURE_API_VERSION` y opcionalmente `AZURE_TTS_DEPLOYMENT`. Los secretos nunca se escriben en el repo.

Configuración de Edge (una vez por máquina):

```bash
python -m venv .venv-voice
.venv-voice\Scripts\pip install -r scripts/requirements-voice.txt   # macOS/Linux: .venv-voice/bin/pip
```

```bash
npm run voice:generate                    # conjunto ×3 + fijo (218 claves) → public/voice/es/
npm run voice:generate -- --all-tables    # todas las tablas ×1..×10 (1582 claves)
npm run voice:generate -- --samples       # muestras → docs/voice-samples/
npm run voice:check                       # valida manifiesto + archivos offline (×3)
npm run voice:generate -- --check --all-tables
```

Opciones: `--provider edge|azure`, `--voice es-ES-ElviraNeural|coral|…`, `--force`, `--concurrency 6`, `--deployment <name>`, `--voices a,b,c`. El generador limita la concurrencia, reintenta con espera, valida que la respuesta sea audio, escribe de forma atómica y actualiza `manifest.json` incluso tras fallos parciales. Vitest comprueba que cada clave de UI resuelve a una entrada del manifiesto y a un archivo no vacío.

## Despliegue

El sitio es estático y se publica con GitHub Pages desde la rama **`gh-pages`** (raíz del repo). No hay workflow de GitHub Actions a propósito: el token local no tiene el permiso `workflow`.

- `npm run deploy` ejecuta `npm run build` (que también genera `dist/sw.js`) y publica `dist/` (incluido `.nojekyll`) en `gh-pages` con el paquete `gh-pages`. Limpia solo la carpeta `assets` antes de copiar (`--remove assets`): los nombres de los clips de voz son estables entre versiones y borrar los 1200+ archivos en un solo `git rm` supera el límite de longitud de línea de Windows.
- `base` en [`vite.config.ts`](vite.config.ts) es `/multiplica-aventura/` para que los assets resuelvan bajo la URL de proyecto. El service worker se registra con ese mismo ámbito y su nombre de caché incluye versión + hash de la build (`ma-precache-1.0.0-<buildId>`).
- Si alguna vez hay que (re)activar Pages para la rama:

  ```bash
  gh api -X POST repos/fmanso/multiplica-aventura/pages \
    -f "source[branch]=gh-pages" -f "source[path]=/"
  # Si ya existe:
  gh api -X PATCH repos/fmanso/multiplica-aventura/pages \
    -f "source[branch]=gh-pages" -f "source[path]=/"
  ```

Sitio en directo: **https://fmanso.github.io/multiplica-aventura/**

## Verificación (v1.0)

- **Tests:** `npm test` → 10 archivos, **147/147** (lógica de aprendizaje, sesión, Construir, persistencia/migración, voz y PWA/SW).
- **Build:** `npm run build` → JS `176.91 kB` gzip (≤ 230 kB), CSS `15.68 kB` gzip, HTML `0.74 kB` gzip, `sw.js` ~5,7 kB (el desglose de zlib sin cabeceras HTTP da 171,6 KiB de JS y 15,2 KiB de CSS).
- **Headless (Chrome + CDP):** 485/485 comprobaciones (M4 QA 120, PWA/offline 27, rendimiento/fugas 37, suites previas M3.6 219 y M3.5 82).
  - Sesiones completas Ver → Construir → Dominar → Resumen/eclosión en 390×844, 360×640, 320×568, 844×390, 768×1024 y 1024×768, con todas las tablas comprobadas en su primer reto de Construir.
  - Construir: 1×10, 10×3, 3×4 con pistas por caja y genéricas, sobrellenado >5, deshacer/devolver huevo, teclado y foco; las cajas 3D se sincronizan con las del DOM (orden por filas y conteos verificados con un gancho ligero en `data-crate-*` del canvas).
  - Eclosión una sola vez (y resumen en la siguiente sesión), guardería/ficha/Ver su tabla/Jugar su tabla, 20 aperturas/cierres del visor 3D sin fugas de contexto WebGL.
  - Ajustes (voz/sonidos/movimiento/borrar con confirmación), migración v1→v2, datos corruptos, persistencia tras recarga, trampa de foco y Escape, foco visible, contraste AA y voz con fallback `speechSynthesis` (y silencioso sin voz española).
  - **Fugas:** 3 sesiones completas con música/SFX activos → 1 solo intervalo de música, 0 temporizadores pendientes al volver al inicio, nodos DOM de UI iguales al inicio (45→45), osciladores terminados (~1259 creados, ~1256 terminados; 3–4 en vuelo de la música), ganancias activas acotadas (5–7, sin crecimiento), fuentes de ruido 151/151 terminadas, heap JS estable (~8,4 MB de línea base → ~5,6 MB tras las sesiones), pausa de música al abrir Ajustes y reanudación con un único intervalo.
  - **Carga:** 5 recursos iniciales (JS/CSS/manifest/favicon/icono), sin peticiones de voz en inicio (~1,1 s hasta interactivo en headless); el primer hecho de Ver carga 1 clip mp3 (+ manifiesto de 221 kB; ~239 kB en total) y el conjunto de 15,5 MB queda fuera de la precaché.
  - **DPR/calidad:** en pantalla 3× el canvas queda limitado a DPR 2 (780 px para 390 CSS) y con frames lentos sostenidos baja a nivel 1 (585 px, ratio 1,5).
  - **PWA/offline:** SW activo con ámbito `/multiplica-aventura/`, precaché de 11 recursos, recarga offline del shell antes de cachear ningún clip, clip ya reproducido disponible offline desde caché (sin tocar el servidor) y clip no reproducido devuelve error controlado (fallback), nueva build → SW actualiza en la siguiente visita, limpia la precaché vieja, conserva la caché de voz y sirve el HTML nuevo (red primero). `Page.getInstallabilityErrors` sin errores.
- **En directo:** se comprueba tras `npm run deploy` que la URL publicada sirve el bundle nuevo, `manifest.webmanifest`, `sw.js`, el shell y un clip de muestra con HTTP 200.

**No verificable sin dispositivos físicos:** sensación táctil real con el pulgar, mezcla audible de voz/música/SFX por oído, FPS reales en un móvil de gama media y comportamiento real de iOS Safari/Android Chrome (instalación, safe areas, `speechSynthesis`). Las pruebas headless usan Chrome con SwiftShader; conviene una pasada manual en un teléfono antes de compartirlo con familias.
