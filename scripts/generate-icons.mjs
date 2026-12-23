#!/usr/bin/env node
/**
 * Genera los iconos PNG de la PWA (192, 512, maskable y apple-touch-icon)
 * de forma 100 % procedural, sin dependencias ni recursos externos: huevo de
 * dragón con lunares y chispa sobre fondo crema/cálido, a juego con
 * `public/favicon.svg`. Los PNG resultantes se versionan en `public/icons/`.
 *
 * Uso: npm run icons:generate
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'icons');

const hex = (value) => [
  parseInt(value.slice(1, 3), 16),
  parseInt(value.slice(3, 5), 16),
  parseInt(value.slice(5, 7), 16),
];

const COLORS = {
  bgTop: hex('#ffe9cf'),
  bgBottom: hex('#ffcfa9'),
  glow: hex('#fff6dc'),
  egg: hex('#fff3df'),
  eggShade: hex('#f6e2c8'),
  stroke: hex('#b07a4c'),
  coral: hex('#f28b74'),
  teal: hex('#62b8ab'),
  purple: hex('#a78bdb'),
  sun: hex('#ffcf5c'),
  sunDeep: hex('#e3a02f'),
};

const SPECKLES = [
  { x: -0.24, y: 0.1, r: 0.105, c: COLORS.coral },
  { x: 0.21, y: -0.08, r: 0.09, c: COLORS.teal },
  { x: 0.14, y: 0.4, r: 0.095, c: COLORS.purple },
  { x: -0.26, y: 0.46, r: 0.078, c: COLORS.coral },
  { x: -0.04, y: -0.32, r: 0.07, c: COLORS.teal },
];

const mix = (a, b, t) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Semiancho del huevo para una coordenada vertical local y ∈ [-1, 1]. */
function eggHalfWidth(y) {
  if (y <= -1 || y >= 1) return 0;
  const s = Math.sqrt(1 - y * y);
  // Más estrecho arriba y más redondito abajo, como el huevo del favicon.
  return 0.86 * s * (0.86 + 0.14 * y);
}

/** Color (RGB) de un punto en coordenadas del icono u, v ∈ [-1, 1]. */
function sample(u, v, scale) {
  // Fondo: degradado vertical cálido + sol suave arriba a la derecha.
  let t = Math.min(1, Math.max(0, (v + 1) / 2));
  let color = mix(COLORS.bgTop, COLORS.bgBottom, t);
  const glowD = Math.hypot(u - 0.55, v + 0.62);
  const glow = Math.max(0, 1 - glowD / 1.05) ** 2 * 0.55;
  color = mix(color, COLORS.glow, glow);

  // Sombra suave bajo el huevo.
  const shadow = Math.hypot(u / 0.62, (v - 0.83) / 0.13);
  if (shadow < 1) color = mix(color, [0xc9, 0x8c, 0x5c], (1 - shadow) * 0.22);

  // Huevo centrado (un pelín por encima del centro para dejar sitio a la sombra).
  const ex = u / scale;
  const ey = (v - 0.02) / scale;
  const half = eggHalfWidth(ey);
  if (half > 0 && Math.abs(ex) <= half) {
    const innerHalf = eggHalfWidth(ey / 0.925) * 0.925;
    const insideInner = Math.abs(ey) <= 0.925 && Math.abs(ex) <= innerHalf;
    if (!insideInner) {
      color = COLORS.stroke;
    } else {
      // Sombra cálida en el borde inferior derecho y brillo arriba a la izquierda.
      const light = Math.min(1, Math.max(0, 0.5 - (ex * 0.6 + ey * 0.8) * 0.9));
      color = mix(COLORS.eggShade, COLORS.egg, light * 0.9 + 0.1);
      const hl = Math.hypot(ex + 0.26, ey + 0.42);
      if (hl < 0.34) color = mix(color, [0xff, 0xff, 0xff], (1 - hl / 0.34) * 0.55);
      for (const dot of SPECKLES) {
        const d = Math.hypot(ex - dot.x, ey - dot.y);
        if (d <= dot.r) {
          const edge = Math.min(1, (dot.r - d) * 24);
          color = mix(color, dot.c, Math.min(1, edge));
        }
      }
    }
  }

  // Chispa dorada de cuatro puntas junto al huevo (detalle de magia).
  const sx = Math.abs(u - 0.5);
  const sy = Math.abs(v + 0.44);
  if (sx < 0.15 && sy < 0.15) {
    const star = Math.pow(sx / 0.145, 0.55) + Math.pow(sy / 0.145, 0.55);
    if (star <= 1) {
      color = mix(COLORS.sun, COLORS.sunDeep, Math.min(1, Math.hypot(sx, sy) * 5.5));
    }
  }

  return color;
}

function renderRgba(size, scale) {
  const SS = 3; // supermuestreo para bordes suaves
  const data = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const u = ((px + (sx + 0.5) / SS) / size) * 2 - 1;
          const v = ((py + (sy + 0.5) / SS) / size) * 2 - 1;
          const c = sample(u, v, scale);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const n = SS * SS;
      const i = (py * size + px) * 4;
      data[i] = Math.round(r / n);
      data[i + 1] = Math.round(g / n);
      data[i + 2] = Math.round(b / n);
      data[i + 3] = 255;
    }
  }
  return data;
}

// ---------------------------------------------------------------- PNG
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, payload) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(payload.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), payload]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, rgba) {
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0; // filtro "None"
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const TARGETS = [
  { file: 'icon-192.png', size: 192, scale: 0.72 },
  { file: 'icon-512.png', size: 512, scale: 0.72 },
  { file: 'icon-maskable-192.png', size: 192, scale: 0.6 },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.6 },
  { file: 'apple-touch-icon.png', size: 180, scale: 0.72 },
];

mkdirSync(OUT_DIR, { recursive: true });
for (const target of TARGETS) {
  const rgba = renderRgba(target.size, target.scale);
  const png = encodePng(target.size, rgba);
  writeFileSync(join(OUT_DIR, target.file), png);
  console.log(`✓ public/icons/${target.file} (${target.size}×${target.size}, ${(png.length / 1024).toFixed(1)} kB)`);
}
