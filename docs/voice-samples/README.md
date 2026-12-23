# Voice samples (M2.5)

Short clips generated with free Microsoft Edge neural voices (`edge-tts` 7.4.2), 24 kHz mono 32 kbps mp3. All say:

> ¡Hola! Vamos a jugar con los números. Tres grupos de cuatro… ¡doce!

| File | Voice | Style (rate / pitch) |
|---|---|---|
| `es-ES-ElviraNeural.mp3` | `es-ES-ElviraNeural` (es-ES, female) — **chosen narrator** | narrator: `-4%` / `+4Hz` |
| `es-ES-ElviraNeural-lively.mp3` | `es-ES-ElviraNeural` — celebrations | celebrate: `+6%` / `+10Hz` |
| `es-ES-AlvaroNeural.mp3` | `es-ES-AlvaroNeural` (es-ES, male) | narrator: `-4%` / `+4Hz` |
| `es-ES-XimenaNeural.mp3` | `es-ES-XimenaNeural` (es-ES, female) | narrator: `-4%` / `+4Hz` |

Other Spanish voices available in the same service (not sampled): `es-MX-DaliaNeural`, `es-MX-JorgeNeural`, `es-AR-ElenaNeural`, `es-AR-TomasNeural`, `es-CO-SalomeNeural`, `es-CO-GonzaloNeural`, `es-US-PalomaNeural`, `es-US-AlonsoNeural`.

Regenerate with `npm run voice:generate -- --samples --force`; switch the game voice with `npm run voice:generate -- --all-tables --voice <name> --force`.
