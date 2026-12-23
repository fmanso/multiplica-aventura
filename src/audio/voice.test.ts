import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { es } from '../i18n/es';
import {
  CRATE_VOICE_KEYS,
  FACT_VOICE_KEYS,
  FIXED_VOICE_KEYS,
  createVoicePlayer,
  normalizeBase,
  parseVoiceManifest,
  resolveVoiceLine,
  voiceAssetUrl,
  voiceManifestUrl,
  type VoiceKey,
} from './voice';
import {
  DEFAULT_PROVIDER,
  DEFAULT_VOICE,
  EDGE_DRAGON_VOICE,
  EDGE_STYLES,
  buildCatalog,
  createEdgeWorker,
  edgeHelperEnv,
  resolveEdgeLauncher,
  synthesizeSpeech,
} from '../../scripts/generate-voice.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PUBLIC_VOICE_DIR = join(ROOT, 'public', 'voice', 'es');
const MANIFEST_PATH = join(PUBLIC_VOICE_DIR, 'manifest.json');

const ALL_BASE_KEYS = new Set<string>([
  ...FIXED_VOICE_KEYS,
  ...FACT_VOICE_KEYS,
  ...CRATE_VOICE_KEYS,
  'hatch',
]);

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('catálogo de voz: resolución de claves y textos', () => {
  it('frases fijas coinciden con es.ts', () => {
    expect(resolveVoiceLine('praise.correct')).toMatchObject({
      key: 'praise.correct',
      text: es.dominar.correct,
    });
    expect(resolveVoiceLine('retry.tryAgain')).toMatchObject({
      key: 'retry.tryAgain',
      text: es.dominar.retry,
    });
    expect(resolveVoiceLine('settings.voiceOn')).toMatchObject({
      key: 'settings.voiceOn',
      text: es.settings.voiceOnConfirm,
    });
    expect(resolveVoiceLine('settings.preview')).toMatchObject({
      key: 'settings.preview',
      text: es.settings.previewSpeak,
    });
    expect(resolveVoiceLine('summary.complete')).toMatchObject({
      key: 'summary.complete',
      text: es.resumen.speak,
    });
    expect(resolveVoiceLine('build.howto')).toMatchObject({
      key: 'build.howto',
      text: es.construir.howto,
    });
    expect(es.construir.howto).toContain('Toca una caja para repartir los huevos');
    expect(es.construir.howto).toContain('devolverlo al nido');
    expect(resolveVoiceLine('build.crateReady')).toMatchObject({
      key: 'build.crateReady',
      text: '¡Caja lista!',
    });
    expect(resolveVoiceLine('build.hintAnyShort')).toMatchObject({
      key: 'build.hintAnyShort',
      text: 'A alguna caja le faltan huevos.',
    });
    expect(resolveVoiceLine('build.hintAnyOver')).toMatchObject({
      key: 'build.hintAnyOver',
      text: 'A alguna caja le sobran huevos.',
    });
    expect(resolveVoiceLine('build.returnEgg')).toMatchObject({
      key: 'build.returnEgg',
      text: 'Toca un huevo para devolverlo al nido.',
    });
  });

  it('question.3x4 resuelve clave, archivo y texto esperados', () => {
    const line = resolveVoiceLine('question', { a: 3, b: 4 });
    expect(line).toEqual({
      key: 'question.3x4',
      text: '¿Cuánto es tres por cuatro?',
      base: 'question',
      params: { a: 3, b: 4 },
    });
    expect(`${line?.key}.mp3`).toBe('question.3x4.mp3');
  });

  it('líneas de la tabla del 3 por hecho', () => {
    const expected: Array<[VoiceKey, Record<string, number>, string, string]> = [
      ['groups', { a: 3, b: 4 }, 'groups.3x4', 'Tres grupos de cuatro…'],
      ['exclaim', { a: 3, b: 4 }, 'exclaim.3x4', '¡Doce!'],
      ['array', { a: 3, b: 4 }, 'array.3x4', 'Tres filas de cuatro columnas: doce'],
      ['array', { a: 3, b: 1 }, 'array.3x1', 'Tres filas de una columna: tres'],
      ['build.instruction', { a: 3, b: 4 }, 'build.instruction.3x4', 'Pon cuatro huevos en cada caja'],
      ['build.instruction', { a: 3, b: 1 }, 'build.instruction.3x1', 'Pon uno huevo en cada caja'],
      ['build.success', { a: 3, b: 4 }, 'build.success.3x4', '¡Muy bien! Tres por cuatro es doce'],
      [
        'build.hintEven',
        { a: 3, b: 4 },
        'build.hintEven.3x4',
        'Casi: todas las cajas necesitan 4 huevos.',
      ],
      ['hint.groups', { a: 3, b: 4 }, 'hint.groups.3x4', 'Mira: tres grupos de cuatro'],
      [
        'hint.count',
        { a: 3, b: 4 },
        'hint.count.3x4',
        'Cuenta conmigo: uno, dos, tres, cuatro, cinco, seis, siete, ocho, nueve, diez, once, doce',
      ],
      ['hint.solution', { a: 3, b: 4 }, 'hint.solution.3x4', 'Tres por cuatro es doce'],
      ['question', { a: 3, b: 10 }, 'question.3x10', '¿Cuánto es tres por diez?'],
    ];
    for (const [key, params, fullKey, text] of expected) {
      const line = resolveVoiceLine(key, params);
      expect(line?.key).toBe(fullKey);
      expect(line?.text).toBe(text);
    }
  });

  it('pistas por caja y eclosión', () => {
    expect(resolveVoiceLine('build.hintShort', { crate: 2, n: 1 })).toMatchObject({
      key: 'build.hintShort.2.1',
      text: 'En la caja 2 falta 1 huevo.',
    });
    expect(resolveVoiceLine('build.hintShort', { crate: 3, n: 4 })).toMatchObject({
      key: 'build.hintShort.3.4',
      text: 'En la caja 3 faltan 4 huevos.',
    });
    expect(resolveVoiceLine('build.hintOver', { crate: 1, n: 1 })).toMatchObject({
      key: 'build.hintOver.1.1',
      text: 'En la caja 1 sobra 1 huevo.',
    });
    expect(resolveVoiceLine('build.hintOver', { crate: 2, n: 3 })).toMatchObject({
      key: 'build.hintOver.2.3',
      text: 'En la caja 2 sobran 3 huevos.',
    });
    expect(resolveVoiceLine('hatch', { table: 3 })).toMatchObject({
      key: 'hatch.3',
      text: '¡Nació Trío! Es el de los tríos. ¡Lo has cuidado genial!',
    });
  });

  it('prepara las demás tablas ×1..×10 sin cambiar textos del ×3', () => {
    expect(resolveVoiceLine('question', { a: 5, b: 7 })).toMatchObject({
      key: 'question.5x7',
      text: '¿Cuánto es cinco por siete?',
    });
    expect(resolveVoiceLine('groups', { a: 1, b: 4 })).toMatchObject({
      key: 'groups.1x4',
      text: 'Un grupo de cuatro…',
    });
    expect(resolveVoiceLine('array', { a: 1, b: 4 })).toMatchObject({
      key: 'array.1x4',
      text: 'Una fila de cuatro columnas: cuatro',
    });
    expect(resolveVoiceLine('hint.solution', { a: 7, b: 8 })).toMatchObject({
      key: 'hint.solution.7x8',
      text: 'Siete por ocho es cincuenta y seis',
    });
    expect(resolveVoiceLine('exclaim', { a: 10, b: 10 })).toMatchObject({
      key: 'exclaim.10x10',
      text: '¡Cien!',
    });
    // El texto de ×3 no cambia al generalizar las funciones.
    expect(resolveVoiceLine('question', { b: 4 })?.text).toBe('¿Cuánto es tres por cuatro?');
    expect(resolveVoiceLine('hint.groups', { b: 4 })?.text).toBe('Mira: tres grupos de cuatro');
  });

  it('parámetros inválidos o claves desconocidas devuelven null', () => {
    expect(resolveVoiceLine('question', {})).toBeNull();
    expect(resolveVoiceLine('question', { a: 3, b: 0 })).toBeNull();
    expect(resolveVoiceLine('question', { a: 3, b: 11 })).toBeNull();
    expect(resolveVoiceLine('question', { a: 11, b: 4 })).toBeNull();
    expect(resolveVoiceLine('hatch', { table: 0 })).toBeNull();
    expect(resolveVoiceLine('hatch', { table: 11 })).toBeNull();
    // Las pistas habladas por caja existen para las cajas 1–3 (catalogo edge-tts);
    // las cajas 4–10 usan las pistas genéricas build.hintAnyShort / build.hintAnyOver.
    expect(resolveVoiceLine('build.hintShort', { crate: 4, n: 1 })).toBeNull();
    expect(resolveVoiceLine('build.hintShort', { crate: 1, n: 11 })).toBeNull();
    expect(resolveVoiceLine('build.hintOver', { crate: 1, n: 6 })).toBeNull();
    expect(resolveVoiceLine('no.existe' as VoiceKey)).toBeNull();
  });
});

describe('catálogo del generador y runtime coinciden', () => {
  const defaultCatalog = buildCatalog();
  const allCatalog = buildCatalog({ allTables: true });

  it('el set por defecto cubre todo lo alcanzable del ×3', () => {
    expect(defaultCatalog).toHaveLength(223);
    const keys = new Set(defaultCatalog.map((entry: { key: string }) => entry.key));
    for (const key of FIXED_VOICE_KEYS) expect(keys.has(key)).toBe(true);
    expect(keys.has('hatch.3')).toBe(true);
    expect(keys.has('hatch.1')).toBe(false);
    for (const base of FACT_VOICE_KEYS) {
      for (let b = 1; b <= 10; b += 1) {
        expect(keys.has(`${base}.3x${b}`)).toBe(true);
        expect(keys.has(`${base}.4x${b}`)).toBe(false);
      }
    }
    for (const base of CRATE_VOICE_KEYS) {
      for (let crate = 1; crate <= 3; crate += 1) {
        const maxN = base === 'build.hintShort' ? 10 : 5;
        for (let n = 1; n <= maxN; n += 1) expect(keys.has(`${base}.${crate}.${n}`)).toBe(true);
      }
    }
  });

  it('cada entrada del generador coincide con resolveVoiceLine', () => {
    for (const catalog of [defaultCatalog, allCatalog]) {
      const keys = new Set<string>();
      for (const entry of catalog) {
        expect(keys.has(entry.key)).toBe(false);
        keys.add(entry.key);
        expect(entry.file).toMatch(/^[A-Za-z0-9._-]+\.mp3$/);
        const resolved = resolveVoiceLine(entry.base as VoiceKey, entry.params);
        expect(resolved, entry.key).not.toBeNull();
        expect(resolved?.key).toBe(entry.key);
        expect(resolved?.text).toBe(entry.text);
        expect(entry.text.length).toBeGreaterThan(0);
      }
    }
  });

  it('textos idénticos comparten mp3 (deduplicación) sin mezclar textos distintos', () => {
    expect(new Set(defaultCatalog.map((entry: { file: string }) => entry.file)).size).toBe(223);
    const texts = new Set(allCatalog.map((entry: { text: string }) => entry.text));
    const files = new Set(allCatalog.map((entry: { file: string }) => entry.file));
    expect(files.size).toBe(texts.size);
    expect(files.size).toBeLessThan(allCatalog.length);
    const fileByText = new Map<string, string>();
    for (const entry of allCatalog) {
      const previous = fileByText.get(entry.text);
      if (previous) expect(entry.file).toBe(previous);
      else fileByText.set(entry.text, entry.file);
    }
    const fileOf = (key: string) => allCatalog.find((entry: { key: string }) => entry.key === key)?.file;
    // El ×3 es la clave canónica cuando el texto coincide con otra tabla.
    expect(fileOf('exclaim.3x4')).toBe('exclaim.3x4.mp3');
    expect(fileOf('exclaim.4x3')).toBe('exclaim.3x4.mp3');
    expect(fileOf('build.instruction.3x4')).toBe('build.instruction.3x4.mp3');
    expect(fileOf('build.instruction.7x4')).toBe('build.instruction.3x4.mp3');
    expect(fileOf('hint.count.3x4')).toBe('hint.count.3x4.mp3');
    expect(fileOf('hint.count.6x8')).toBe(fileOf('hint.count.8x6'));
  });

  it('edge-tts es el proveedor por defecto con Elvira y estilos suaves/vivos', () => {
    expect(DEFAULT_PROVIDER).toBe('edge');
    expect(DEFAULT_VOICE).toBe('es-ES-ElviraNeural');
    // Narradora más viva que en M3 (−4% / +4Hz → +2% / +8Hz) y celebración aún más alegre.
    expect(EDGE_STYLES.narrator.rate).toBe('+2%');
    expect(EDGE_STYLES.narrator.pitch).toBe('+8Hz');
    expect(EDGE_STYLES.story.rate).toBe('+5%');
    expect(EDGE_STYLES.story.pitch).toBe('+10Hz');
    expect(EDGE_STYLES.celebrate.rate).toBe('+8%');
    expect(EDGE_STYLES.celebrate.pitch).toBe('+13Hz');
    expect(EDGE_STYLES.gentle.rate).toBe('-4%');
    // El dragón tiene su propia voz (Ximena, más aguda y juguetona).
    expect(EDGE_DRAGON_VOICE).toBe('es-ES-XimenaNeural');
    expect(EDGE_STYLES.dragon.voice).toBe('es-ES-XimenaNeural');
    expect(EDGE_STYLES.dragonParty.voice).toBe('es-ES-XimenaNeural');
    expect(EDGE_STYLES.dragonSoft.voice).toBe('es-ES-XimenaNeural');
    expect(EDGE_STYLES.narrator.voice).toBe('es-ES-ElviraNeural');
    expect(EDGE_STYLES.celebrate.voice).toBe('es-ES-ElviraNeural');
  });

  it('--all-tables añade ×1..×10 (question/groups incluidas) y todos los dragones', () => {
    expect(allCatalog).toHaveLength(1582);
    const keys = new Set(allCatalog.map((entry: { key: string }) => entry.key));
    for (let a = 1; a <= 10; a += 1) {
      for (let b = 1; b <= 10; b += 1) {
        expect(keys.has(`question.${a}x${b}`)).toBe(true);
        expect(keys.has(`groups.${a}x${b}`)).toBe(true);
        for (const key of ['ver.hook0', 'ver.hook1', 'ver.count1', 'ver.count2', 'ver.total1']) {
          expect(keys.has(`${key}.${a}x${b}`)).toBe(true);
        }
      }
      expect(keys.has(`hatch.${a}`)).toBe(true);
    }
    const q = allCatalog.find((entry: { key: string }) => entry.key === 'question.7x8');
    expect(q?.text).toBe('¿Cuánto es siete por ocho?');
    const g = allCatalog.find((entry: { key: string }) => entry.key === 'groups.5x6');
    expect(g?.text).toBe('Cinco grupos de seis…');
    const hook = allCatalog.find((entry: { key: string }) => entry.key === 'ver.hook0.3x4');
    expect(hook?.text).toBe('¡Mira, mira! Tres cajitas de cuatro huevos…');
    expect(hook?.style).toBe('dragon');
    const hook1 = allCatalog.find((entry: { key: string }) => entry.key === 'ver.hook1.1x1');
    expect(hook1?.text).toBe('¡Hola! Soy Unito. Una cajita de un huevo…');
    const count1 = allCatalog.find((entry: { key: string }) => entry.key === 'ver.count1.1x4');
    expect(count1?.text).toBe('¡A contar! Un grupo de cuatro…');
    const count2 = allCatalog.find((entry: { key: string }) => entry.key === 'ver.count2.10x10');
    expect(count2?.text).toBe('Contamos juntos: diez grupos de diez…');
    const total1 = allCatalog.find((entry: { key: string }) => entry.key === 'ver.total1.3x4');
    expect(total1?.text).toBe('¡Doce! ¡Lo has clavado, equipo!');
    expect(total1?.style).toBe('dragonParty');
  });

  it('todas las claves usadas por la UI existen en el catálogo', () => {
    const source = readFileSync(join(ROOT, 'src', 'ui', 'app.ts'), 'utf8');
    const used = new Set<string>();
    for (const match of source.matchAll(/speakLine\(\s*'([^']+)'/g)) used.add(match[1]);
    for (const match of source.matchAll(/key:\s*'([^']+)'/g)) used.add(match[1]);
    for (const key of used) expect(ALL_BASE_KEYS.has(key), `clave UI desconocida: ${key}`).toBe(true);
    expect([...used].sort()).toEqual(
      [
        'array',
        'build.crateReady',
        'build.hintAnyOver',
        'build.hintAnyShort',
        'build.hintOver',
        'build.hintShort',
        'build.howto',
        'build.instruction',
        'build.returnEgg',
        'build.success',
        'dragon.oops',
        'hatch',
        'hatch.card',
        'hint.count',
        'hint.groups',
        'hint.solution',
        'question',
        'settings.preview',
        'settings.voiceOn',
        'summary.complete',
      ].sort(),
    );
    for (const key of used) {
      expect(defaultCatalog.some((entry: { base: string }) => entry.base === key)).toBe(true);
    }
  });
});

describe('manifiesto y URLs', () => {
  it('construye URLs con la base de Vite', () => {
    expect(voiceAssetUrl('question.3x4.mp3', '/multiplica-aventura/')).toBe(
      '/multiplica-aventura/voice/es/question.3x4.mp3',
    );
    expect(voiceAssetUrl('question.3x4.mp3', '/multiplica-aventura')).toBe(
      '/multiplica-aventura/voice/es/question.3x4.mp3',
    );
    expect(voiceAssetUrl('praise.correct.mp3', '/')).toBe('/voice/es/praise.correct.mp3');
    expect(voiceAssetUrl('praise.correct.mp3', '')).toBe('/voice/es/praise.correct.mp3');
    expect(voiceManifestUrl('/multiplica-aventura/')).toBe(
      '/multiplica-aventura/voice/es/manifest.json',
    );
    expect(normalizeBase('/base')).toBe('/base/');
    expect(normalizeBase('')).toBe('/');
  });

  it('valida y rechaza manifiestos mal formados', () => {
    const valid = parseVoiceManifest({
      version: 1,
      voice: 'coral',
      clips: {
        'question.3x4': { file: 'question.3x4.mp3', text: '¿Cuánto es tres por cuatro?' },
      },
    });
    expect(valid?.clips['question.3x4']?.file).toBe('question.3x4.mp3');
    expect(parseVoiceManifest({ version: 2, clips: {} })).toBeNull();
    expect(parseVoiceManifest({ version: 1 })).toBeNull();
    expect(parseVoiceManifest({ version: 1, clips: { a: { file: '../evil.mp3', text: 'x' } } })).toBeNull();
    expect(parseVoiceManifest({ version: 1, clips: { a: { file: 'a.mp3', text: 3 } } })).toBeNull();
    expect(parseVoiceManifest({ version: 1, clips: {} })?.clips).toEqual({});
  });

  it('manifiesto en disco: válido y, si ya hay clips, completos y no vacíos', () => {
    const raw = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as {
      version?: number;
      voice?: string;
      clips?: Record<string, { file: string; text: string }>;
    };
    const manifest = parseVoiceManifest(raw);
    expect(manifest).not.toBeNull();
    const keys = Object.keys(manifest?.clips ?? {});
    if (keys.length === 0) {
      // Estado pendiente de fuente TTS: la app usa speechSynthesis como fallback.
      expect(raw.voice).toBe('pending');
      return;
    }
    // El set completo ×1..×10 (1060 claves) debe estar en el manifiesto, con su texto exacto.
    const catalogEntries: Array<{ key: string; file: string; text: string }> = buildCatalog({ allTables: true });
    for (const entry of catalogEntries) {
      const clip = manifest?.clips[entry.key];
      expect(clip, `falta ${entry.key}`).toBeDefined();
      expect(clip?.text).toBe(entry.text);
      expect(clip?.file).toBe(entry.file);
    }
    expect(Object.keys(manifest?.clips ?? {})).toHaveLength(catalogEntries.length);
    let totalBytes = 0;
    const checkedFiles = new Set<string>();
    for (const [key, clip] of Object.entries(manifest?.clips ?? {})) {
      const path = join(PUBLIC_VOICE_DIR, clip.file);
      expect(existsSync(path), `no existe ${clip.file} (${key})`).toBe(true);
      expect(clip.text.length, `texto vacío ${key}`).toBeGreaterThan(0);
      if (!checkedFiles.has(clip.file)) {
        checkedFiles.add(clip.file);
        const size = statSync(path).size;
        expect(size, `vacío ${clip.file}`).toBeGreaterThan(0);
        totalBytes += size;
      }
    }
    expect(checkedFiles.size).toBeGreaterThan(0);
  });

  it('cada clave hablada por la UI resuelve a un clip existente y no vacío en todas las tablas', () => {
    const raw = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as unknown;
    const manifest = parseVoiceManifest(raw);
    expect(manifest).not.toBeNull();
    const clips = manifest?.clips ?? {};

    const assertClip = (key: VoiceKey, params: Record<string, number>, label: string): void => {
      const line = resolveVoiceLine(key, params);
      expect(line, `no resuelve ${label}`).not.toBeNull();
      if (!line) return;
      const clip = clips[line.key];
      expect(clip, `falta clip ${line.key} (${label})`).toBeDefined();
      if (!clip) return;
      expect(clip.text, `texto distinto ${line.key}`).toBe(line.text);
      const path = join(PUBLIC_VOICE_DIR, clip.file);
      expect(existsSync(path), `no existe ${clip.file} (${line.key})`).toBe(true);
      expect(statSync(path).size, `clip vacío ${clip.file}`).toBeGreaterThan(0);
    };

    for (const key of FIXED_VOICE_KEYS) assertClip(key, {}, key);
    for (let table = 1; table <= 10; table += 1) {
      assertClip('hatch', { table }, `hatch.${table}`);
      for (let b = 1; b <= 10; b += 1) {
        for (const key of FACT_VOICE_KEYS) {
          assertClip(key, { a: table, b }, `${key}.${table}x${b}`);
        }
      }
    }
    for (let crate = 1; crate <= 3; crate += 1) {
      for (let n = 1; n <= 10; n += 1) {
        assertClip('build.hintShort', { crate, n }, `build.hintShort.${crate}.${n}`);
      }
      for (let n = 1; n <= 5; n += 1) {
        assertClip('build.hintOver', { crate, n }, `build.hintOver.${crate}.${n}`);
      }
    }
  });
});

describe('reproductor de voz: clips, cola, cancelación y fallback', () => {
  it('sin clips en el manifiesto cae a speechSynthesis con el texto exacto', async () => {
    const fallback = vi.fn(async () => undefined);
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ version: 1, voice: 'pending', clips: {} }),
    );
    const player = createVoicePlayer({
      base: '/multiplica-aventura/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      fallbackSpeak: fallback,
      fallbackStop: vi.fn(),
    });
    player.speakLine('question', { a: 3, b: 4 });
    await vi.waitFor(() => expect(fallback).toHaveBeenCalledWith('¿Cuánto es tres por cuatro?'));
    player.speakLine('praise.correct');
    await vi.waitFor(() => expect(fallback).toHaveBeenCalledWith('¡Muy bien!'));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith('/multiplica-aventura/voice/es/manifest.json');
    player.dispose();
  });

  it('clave ausente en el manifiesto o error de red cae en silencio al fallback', async () => {
    const fallback = vi.fn(async () => undefined);
    const player = createVoicePlayer({
      base: '/',
      fetchImpl: vi.fn(async () =>
        jsonResponse({
          version: 1,
          clips: { 'praise.correct': { file: 'praise.correct.mp3', text: '¡Muy bien!' } },
        }),
      ) as unknown as typeof fetch,
      fallbackSpeak: fallback,
      fallbackStop: vi.fn(),
      getContext: () => null,
    });
    player.speakLine('retry.tryAgain');
    await vi.waitFor(() => expect(fallback).toHaveBeenCalledWith('¡Casi! Mira otra vez.'));
    player.dispose();

    const offlineFallback = vi.fn(async () => undefined);
    const offline = createVoicePlayer({
      base: '/',
      fetchImpl: vi.fn(async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch,
      fallbackSpeak: offlineFallback,
      fallbackStop: vi.fn(),
    });
    offline.speakLine('praise.correct');
    await vi.waitFor(() => expect(offlineFallback).toHaveBeenCalledWith('¡Muy bien!'));
    offline.dispose();
  });

  it('clip que no se puede cargar/reproducir cae al fallback sin romper la cola', async () => {
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('manifest.json')) {
        return jsonResponse({
          version: 1,
          clips: {
            'praise.correct': { file: 'praise.correct.mp3', text: '¡Muy bien!' },
            'retry.tryAgain': { file: 'retry.tryAgain.mp3', text: '¡Casi! Mira otra vez.' },
          },
        });
      }
      if (url.endsWith('praise.correct.mp3')) return new Response('no', { status: 404 });
      return new Response(new Uint8Array(1024), { status: 200 });
    });
    const failingContext = {
      state: 'running',
      destination: {},
      resume: vi.fn(async () => undefined),
      async decodeAudioData() {
        throw new Error('decode failed');
      },
    };
    const fallback = vi.fn(async () => undefined);
    const player = createVoicePlayer({
      base: '/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      fallbackSpeak: fallback,
      fallbackStop: vi.fn(),
      getContext: () => failingContext as unknown as AudioContext,
    });
    player.speakLines([{ key: 'praise.correct' }, { key: 'retry.tryAgain' }]);
    await vi.waitFor(() => {
      expect(fallback).toHaveBeenCalledWith('¡Muy bien!');
      expect(fallback).toHaveBeenCalledWith('¡Casi! Mira otra vez.');
    });
    expect(fetchImpl).toHaveBeenCalledWith('/voice/es/praise.correct.mp3');
    expect(fetchImpl).toHaveBeenCalledWith('/voice/es/retry.tryAgain.mp3');
    player.dispose();
  });

  it('reproduce el clip por WebAudio (decode + source) sin usar el fallback', async () => {
    const started: boolean[] = [];
    const connected: unknown[] = [];
    const gain = {};
    const fakeBuffer = { duration: 0.4 } as AudioBuffer;
    const makeSource = () => {
      let onended: (() => void) | null = null;
      return {
        buffer: null as AudioBuffer | null,
        onended: null as null | (() => void),
        connect(node: unknown) {
          connected.push(node);
        },
        start() {
          started.push(true);
          setTimeout(() => onended?.(), 0);
        },
        stop() {
          // ya terminó
        },
        disconnect() {
          // nada
        },
        setOnEnded(fn: () => void) {
          onended = fn;
        },
      };
    };
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('manifest.json')) {
        return jsonResponse({
          version: 1,
          clips: { 'praise.correct': { file: 'praise.correct.mp3', text: '¡Muy bien!' } },
        });
      }
      return new Response(new Uint8Array(1024), { status: 200 });
    });
    const fakeContext = {
      state: 'running',
      destination: {},
      resume: vi.fn(async () => undefined),
      async decodeAudioData() {
        return fakeBuffer;
      },
      createBufferSource() {
        const source = makeSource();
        Object.defineProperty(source, 'onended', {
          get: () => null,
          set: (fn: (() => void) | null) => source.setOnEnded(fn ?? (() => undefined)),
        });
        return source;
      },
    };
    const fallback = vi.fn(async () => undefined);
    const player = createVoicePlayer({
      base: '/multiplica-aventura/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getContext: () => fakeContext as unknown as AudioContext,
      getOutput: () => gain as unknown as AudioNode,
      fallbackSpeak: fallback,
      fallbackStop: vi.fn(),
    });
    player.speakLine('praise.correct');
    await vi.waitFor(() => expect(started.length).toBe(1));
    expect(connected).toEqual([gain]);
    expect(fetchImpl).toHaveBeenCalledWith('/multiplica-aventura/voice/es/praise.correct.mp3');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fallback).not.toHaveBeenCalled();
    player.dispose();
  });

  it('onDone avisa al terminar la tanda y no se dispara si se cancela antes', async () => {
    const calls: string[] = [];
    let resolvers: Array<() => void> = [];
    let doneCount = 0;
    const player = createVoicePlayer({
      base: '/',
      fetchImpl: vi.fn(async () => jsonResponse({ version: 1, clips: {} })) as unknown as typeof fetch,
      fallbackSpeak: (text: string) => {
        calls.push(text);
        return new Promise<void>((resolve) => resolvers.push(resolve));
      },
      fallbackStop: vi.fn(),
    });
    player.speakLine('question', { a: 3, b: 4 }, { onDone: () => { doneCount += 1; } });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(doneCount).toBe(0);
    resolvers[0]();
    await vi.waitFor(() => expect(doneCount).toBe(1));

    calls.length = 0;
    resolvers = [];
    player.speakLine('praise.correct', undefined, { onDone: () => { doneCount += 1; } });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    player.speakLine('retry.tryAgain');
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(doneCount).toBe(1);
    resolvers[resolvers.length - 1]?.();
    player.dispose();
  });

  it('encola líneas secuencialmente y una línea nueva interrumpe y limpia la cola', async () => {
    const calls: string[] = [];
    const resolvers: Array<() => void> = [];
    const fallbackStop = vi.fn();
    const player = createVoicePlayer({
      base: '/',
      fetchImpl: vi.fn(async () => jsonResponse({ version: 1, clips: {} })) as unknown as typeof fetch,
      fallbackSpeak: (text: string) => {
        calls.push(text);
        return new Promise<void>((resolve) => resolvers.push(resolve));
      },
      fallbackStop,
    });

    player.speakLine('question', { a: 3, b: 4 });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    // La segunda línea se encola sin cortar la primera.
    player.speakLine('praise.correct', undefined, { interrupt: false });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(calls).toEqual(['¿Cuánto es tres por cuatro?']);
    resolvers[0]();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls).toEqual(['¿Cuánto es tres por cuatro?', '¡Muy bien!']);
    resolvers[1]();

    // Una línea nueva (interrupt por defecto) cancela lo que sonaba y lo encolado.
    calls.length = 0;
    resolvers.length = 0;
    player.speakLines([
      { key: 'question', params: { a: 3, b: 4 } },
      { key: 'praise.correct' },
    ]);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    player.speakLine('retry.tryAgain');
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls).toEqual(['¿Cuánto es tres por cuatro?', '¡Casi! Mira otra vez.']);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(calls).toHaveLength(2);
    expect(fallbackStop).toHaveBeenCalled();
    resolvers[resolvers.length - 1]?.();
    player.dispose();
  });

  it('un fallo de red del manifiesto no se queda cacheado: reintenta y se recupera', async () => {
    let attempts = 0;
    const fetchImpl = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('offline');
      return jsonResponse({ version: 1, clips: {} });
    });
    const fallback = vi.fn(async () => undefined);
    const player = createVoicePlayer({
      base: '/multiplica-aventura/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      fallbackSpeak: fallback,
      fallbackStop: vi.fn(),
    });
    player.speakLine('retry.tryAgain');
    await vi.waitFor(() => expect(fallback).toHaveBeenCalledTimes(1));
    player.speakLine('retry.tryAgain');
    await vi.waitFor(() => expect(fallback).toHaveBeenCalledTimes(2));
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fallback).toHaveBeenLastCalledWith(es.dominar.retry);
    player.dispose();
  });

  it('un clip que falla puntualmente se vuelve a pedir en la siguiente reproducción', async () => {
    let clipAttempts = 0;
    const started: boolean[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('manifest.json')) {
        return jsonResponse({
          version: 1,
          clips: { 'praise.correct': { file: 'praise.correct.mp3', text: es.praise.correct } },
        });
      }
      clipAttempts += 1;
      if (clipAttempts === 1) return new Response('', { status: 503 });
      return new Response(new Uint8Array(1024), { status: 200 });
    });
    const fakeBuffer = { duration: 0.1 } as AudioBuffer;
    const fakeContext = {
      state: 'running',
      destination: {},
      resume: vi.fn(async () => undefined),
      async decodeAudioData() {
        return fakeBuffer;
      },
      createBufferSource() {
        const source = {
          buffer: null as AudioBuffer | null,
          onended: null as null | (() => void),
          connect() {},
          start() {
            started.push(true);
            setTimeout(() => source.onended?.(), 0);
          },
          stop() {},
          disconnect() {},
        };
        return source;
      },
    };
    const fallback = vi.fn(async () => undefined);
    const player = createVoicePlayer({
      base: '/',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      getContext: () => fakeContext as unknown as AudioContext,
      fallbackSpeak: fallback,
      fallbackStop: vi.fn(),
    });
    player.speakLine('praise.correct');
    await vi.waitFor(() => expect(fallback).toHaveBeenCalledTimes(1));
    expect(clipAttempts).toBe(1);
    player.speakLine('praise.correct');
    await vi.waitFor(() => expect(started.length).toBe(1));
    expect(clipAttempts).toBe(2);
    expect(fallback).toHaveBeenCalledTimes(1);
    player.dispose();
  });
});

describe('helper edge-tts: tubería UTF-8 de extremo a extremo', () => {
  const edgeHelperReady = (() => {
    try {
      resolveEdgeLauncher();
      return true;
    } catch {
      return false;
    }
  })();

  it('el generador arranca Python con UTF-8 forzado en el entorno', () => {
    expect(edgeHelperEnv({ PATH: 'x' })).toMatchObject({
      PATH: 'x',
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    });
  });

  it.skipIf(!edgeHelperReady)('recibe acentos y signos exactos por la tubería real', async () => {
    const text = '¿Cuánto es tres por cuatro? ¡Ñandú!';
    const worker = await createEdgeWorker();
    try {
      const echoed = await worker.echo(text);
      expect(echoed.text).toBe(text);
      expect(echoed.text).not.toContain('Ã');
      expect(echoed.text).not.toContain('Â');
      expect(echoed.stdinEncoding.toLowerCase()).toContain('utf-8');
    } finally {
      await worker.close();
    }
  });
});

describe('script de generación (sin red real)', () => {
  it('llama al endpoint de audio/speech con voz e instrucciones', async () => {
    const mp3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33]), Buffer.alloc(400, 1)]);
    const fetchImpl = vi.fn(async () => new Response(mp3, { status: 200, headers: { 'content-type': 'audio/mpeg' } }));
    const bytes = await synthesizeSpeech({
      text: '¿Cuánto es tres por cuatro?',
      voice: 'coral',
      instructions: 'Instrucciones de prueba',
      base: 'https://example.openai.azure.com/',
      apiKey: 'test-key-not-real',
      apiVersion: '2025-01-01-preview',
      deployment: 'gpt-4o-mini-tts',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(bytes.byteLength).toBe(403);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://example.openai.azure.com/openai/deployments/gpt-4o-mini-tts/audio/speech?api-version=2025-01-01-preview',
    );
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['api-key']).toBe('test-key-not-real');
    const body = JSON.parse(String(init.body)) as Record<string, string>;
    expect(body).toMatchObject({
      model: 'gpt-4o-mini-tts',
      input: '¿Cuánto es tres por cuatro?',
      voice: 'coral',
      instructions: 'Instrucciones de prueba',
      response_format: 'mp3',
    });
  });

  it('un 404 de deployment falla sin reintentar', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { code: 'DeploymentNotFound', message: 'missing' } }, 404),
    );
    await expect(
      synthesizeSpeech({
        text: 'hola',
        base: 'https://example.openai.azure.com',
        apiKey: 'k',
        apiVersion: 'v',
        deployment: 'gpt-4o-mini-tts',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/TTS 404/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
