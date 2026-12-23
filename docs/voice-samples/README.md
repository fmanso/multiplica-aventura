# Voice samples (M3.5)

Short clips generated with free Microsoft Edge neural voices (`edge-tts` 7.4.2), 24 kHz mono 32 kbps mp3 (trimmed). M3.5 makes the narrator livelier and gives the mascot dragon its own playful voice (`es-ES-XimenaNeural`). Listen to these to choose the energy level.

| File | Role | Voice | Style (rate / pitch) | Says |
|---|---|---|---|---|
| `narrator-elvira.mp3` | Narrator (questions, hints, settings preview) | `es-ES-ElviraNeural` | narrator: `+2%` / `+8Hz` | ¡Hola! Vamos a jugar con los números. Tres cajitas de cuatro huevos… ¡Doce! ¡Lo has clavado! |
| `story-elvira.mp3` | Narrator telling the Ver mini-story | `es-ES-ElviraNeural` | story: `+5%` / `+10Hz` | Contamos juntos: tres grupos de cuatro… |
| `celebrate-elvira.mp3` | Narrator celebrating / praise | `es-ES-ElviraNeural` | celebrate: `+8%` / `+13Hz` | ¡Correcto! ¡Eres increíble! |
| `dragon-ximena.mp3` | Mascot dragon hook ("¡Mira, mira!") | `es-ES-XimenaNeural` | dragon: `+8%` / `+10Hz` | ¡Mira, mira! Tres cajitas de cuatro huevos… |
| `dragon-party-ximena.mp3` | Mascot dragon reveal / celebration | `es-ES-XimenaNeural` | dragonParty: `+10%` / `+14Hz` | ¡Doce! ¡Lo has clavado, equipo! |
| `dragon-soft-ximena.mp3` | Mascot dragon gentle retry | `es-ES-XimenaNeural` | dragonSoft: `+2%` / `+6Hz` | ¡Casi! Vamos a intentarlo otra vez. |

Before M3.5 the narrator was `-4%` / `+4Hz` and there was no separate dragon voice; hints now use gentle: `-4%` / `+4Hz`, and every other narrator line uses the livelier styles above.

Other Spanish voices available in the same service (not sampled): `es-ES-AlvaroNeural`, `es-MX-DaliaNeural`, `es-MX-JorgeNeural`, `es-AR-ElenaNeural`, `es-AR-TomasNeural`, `es-CO-SalomeNeural`, `es-CO-GonzaloNeural`, `es-US-PalomaNeural`, `es-US-AlonsoNeural`.

Regenerate with `npm run voice:generate -- --samples --force`; regenerate the whole game voice set (all tables + all styles) with `npm run voice:generate -- --all-tables --force`.
