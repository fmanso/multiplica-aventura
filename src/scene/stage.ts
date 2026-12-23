import * as THREE from 'three';
import { getTableInfo, tableInfo, type TableInfo } from '../game/tables';
import {
  ModelKit,
  buildDragon,
  buildEgg,
  buildHatchShell,
  type DragonModel,
  type EggModel,
} from './dragonModel';

/**
 * Escenario 3D procedural de Multiplica Aventura (sin texturas ni modelos externos):
 * islita cálida con nido, cajas, cartel y estantería, huevo o dragón en el nido
 * según la tabla, polen flotante, confeti de éxito y cámara adaptada a cada pantalla.
 */
export type StageMood = 'home' | 'play' | 'hatch';
export type StageBurst = 'success' | 'sparkle' | 'hatch';

export interface StageGroups {
  /** Huevos que se ven en cada caja (0..10); una entrada por caja (hasta 10). */
  counts: readonly number[];
}

/** Tiempos (ms) de la secuencia de eclosión; la UI los usa para sincronizar sonido y voz. */
export const HATCH_TIMING = {
  crackMs: 480,
  popMs: 980,
} as const;

export interface Stage {
  /** Hace saltar el huevo o el dragón (feedback rápido). */
  celebrate(): void;
  /** Salto alegre del dragón con aleteo (acierto): más energía que `celebrate`. */
  cheer(): void;
  /** Saltito comprensivo y cabeceo amable (fallo): nunca se burla. */
  comfort(): void;
  /** Cambia el encuadre de cámara. */
  setMood(mood: StageMood): void;
  /** Elige la tabla cuyo huevo/dragón vive en el nido (×1..×10). */
  setTable(table: number): void;
  /** Muestra el dragón en el nido en lugar del huevo. Con pop reproduce la eclosión. */
  setHatched(hatched: boolean, options?: { pop?: boolean }): void;
  /** Termina ya la secuencia de eclosión (saltar). */
  finishHatch(): void;
  /** Sincroniza las cajas 3D (tantas como counts.length, hasta 10); null las oculta todas. */
  setGroups(groups: StageGroups | null): void;
  /** Lanza una ráfaga de partículas de colores. */
  burst(kind?: StageBurst): void;
  /** Fuerza movimiento reducido (true) o animación normal (false); la UI lo sincroniza con Ajustes. */
  setReducedMotion(reduced: boolean): void;
  dispose(): void;
}

// Mismo umbral que la media query landscape de style.css (23/20).
const LANDSCAPE_ASPECT = 23 / 20;
const EGG_BASE_Y = 1.04;
const CRATE_COUNT_MAX = 10;
const EGGS_PER_CRATE_MAX = 10;
const CRATE_X_LEGACY = [-1.34, 0, 1.34] as const;
const CRATE_Z = 1.5;
const CRATE_BASE_Y = 0.14;
const DRAGON_BASE_Y = 0.8;
const DEFAULT_TABLE = 3;
/** Escalado de calidad del render (nivel 0 = mejor; baja si la FPS sostenida cae). */
const QUALITY_DPR_CAPS = [2, 1.5, 1.25, 1] as const;
const QUALITY_POLLEN = [1, 0.7, 0.5, 0.3] as const;
const QUALITY_BURST = [1, 0.75, 0.55, 0.4] as const;
const SLOW_FRAME_SECONDS = 1 / 40;
const FAST_FRAME_SECONDS = 1 / 55;

interface MoodConfig {
  fitWidth: number;
  fitHeight: number;
  lookY: number;
  /** Altura relativa en pantalla (0 = arriba, 0.5 = centro) del centro de la escena. */
  portraitCenterY: number;
  landscapeCenterY: number;
  /** Desplazamiento lateral (fracción de media anchura visible) en horizontal. */
  landscapeOffset: number;
}

const MOODS: Record<StageMood, MoodConfig> = {
  home: {
    fitWidth: 2.05,
    fitHeight: 2.3,
    lookY: 0.72,
    portraitCenterY: 0.5,
    landscapeCenterY: 0.5,
    landscapeOffset: 0.3,
  },
  play: {
    fitWidth: 2.6,
    fitHeight: 2.1,
    lookY: 0.86,
    portraitCenterY: 0.2,
    landscapeCenterY: 0.55,
    landscapeOffset: 0.32,
  },
  hatch: {
    fitWidth: 2.0,
    fitHeight: 2.05,
    lookY: 1.08,
    portraitCenterY: 0.23,
    landscapeCenterY: 0.55,
    landscapeOffset: 0.32,
  },
};

const PARTICLE_COUNT = 56;
const POLLEN_COUNT = 34;
const PARTICLE_COLORS = [0xffd45c, 0xff8f75, 0x6fcabb, 0xb79bea, 0xfff3dd].map((hex) => new THREE.Color(hex));
const POLLEN_COLORS = [0xfff6da, 0xffe7a6, 0xd8f3c0].map((hex) => new THREE.Color(hex));

export function createStage(canvas: HTMLCanvasElement): Stage | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    console.warn('No se pudo crear el contexto WebGL:', error);
    return null;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);

  // Generador pseudoaleatorio con semilla: la islita se ve igual en cada carga.
  let seed = 20260423;
  const rand = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const makeStandard = (params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, flatShading: true, ...params });
    materials.push(material);
    return material;
  };
  const track = <T extends THREE.BufferGeometry>(geometry: T): T => {
    geometries.push(geometry);
    return geometry;
  };
  const mesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    options: { cast?: boolean; receive?: boolean } = {},
  ): THREE.Mesh => {
    const item = new THREE.Mesh(geometry, material);
    item.castShadow = options.cast ?? true;
    item.receiveShadow = options.receive ?? true;
    return item;
  };

  const kit = new ModelKit();

  // ---------------------------------------------------------------- luces
  const hemi = new THREE.HemisphereLight(0xfff4e2, 0xc98f6b, 1.35);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d2, 2.5);
  sun.position.set(4.5, 8.5, 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  sun.shadow.camera.left = -4.2;
  sun.shadow.camera.right = 4.2;
  sun.shadow.camera.top = 4.4;
  sun.shadow.camera.bottom = -4.2;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 24;
  sun.shadow.bias = -0.0008;
  sun.shadow.radius = 3;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0xffb9a0, 0.7);
  rim.position.set(-5, 3.5, -4);
  scene.add(rim);

  // --------------------------------------------------------------- islita
  const island = new THREE.Group();
  scene.add(island);

  const sandMat = makeStandard({ color: 0xefd2a0 });
  const grassMat = makeStandard({ color: 0xa9d6a4 });
  const bushMat = makeStandard({ color: 0x8cc78f });
  const bushLightMat = makeStandard({ color: 0xb3dfa6 });

  const base = mesh(track(new THREE.CylinderGeometry(3.3, 2.5, 0.7, 11, 1)), sandMat);
  base.position.y = -0.35;
  island.add(base);

  const turf = mesh(track(new THREE.CylinderGeometry(3.05, 3.28, 0.16, 11, 1)), grassMat, { cast: false });
  turf.position.y = 0.06;
  island.add(turf);

  // Arbustos redondeados para dar profundidad y color.
  const bushSpots: Array<[number, number, number, number, boolean]> = [
    [-2.45, 0.34, -0.75, 0.42, false],
    [-2.05, 0.26, -1.1, 0.3, true],
    [2.45, 0.32, -0.55, 0.38, true],
    [2.05, 0.26, -1.05, 0.28, false],
    [0.85, 0.22, -2.05, 0.3, true],
    [-0.95, 0.24, -1.95, 0.32, false],
  ];
  for (const [x, y, z, r, light] of bushSpots) {
    const bush = mesh(track(new THREE.IcosahedronGeometry(r, 1)), light ? bushLightMat : bushMat);
    bush.position.set(x, y, z);
    bush.scale.y = 0.85;
    island.add(bush);
  }

  // Piedrecitas de colores suaves.
  const pebbleMats = [
    makeStandard({ color: 0xf6b6a4 }),
    makeStandard({ color: 0x8ccfc4 }),
    makeStandard({ color: 0xc7b3ea }),
    makeStandard({ color: 0xfff0d4 }),
  ];
  const pebbleAngles = [0.35, 1.25, 2.1, 2.75, 3.5, 4.6, 5.5, 6.15];
  const pebbleGeo = track(new THREE.DodecahedronGeometry(1, 0));
  pebbleAngles.forEach((angle, index) => {
    const radius = 2.35 + rand() * 0.45;
    const size = 0.1 + rand() * 0.08;
    const pebble = mesh(pebbleGeo, pebbleMats[index % pebbleMats.length], { cast: false });
    pebble.position.set(Math.cos(angle) * radius, 0.15 + size * 0.42, Math.sin(angle) * radius * 0.92 - 0.1);
    pebble.scale.set(size, size * 0.62, size);
    pebble.rotation.y = rand() * Math.PI;
    island.add(pebble);
  });

  // Conchitas y estrellas de mar en la arena.
  const shellMats = [
    makeStandard({ color: 0xfff3e0, roughness: 0.7 }),
    makeStandard({ color: 0xffbfa8, roughness: 0.7 }),
    makeStandard({ color: 0xffe1a8, roughness: 0.7 }),
  ];
  const shellGeo = track(new THREE.ConeGeometry(1, 1, 6));
  const shellSpots: Array<[number, number, number, number, number]> = [
    [-0.55, 0.22, 2.48, 0.17, 0.4],
    [0.42, 0.21, 2.58, 0.14, -0.5],
    [1.55, 0.22, 2.28, 0.16, 0.9],
    [-1.7, 0.22, 2.15, 0.15, -0.7],
    [2.78, 0.16, 0.55, 0.13, 0.2],
    [-2.85, 0.16, -0.15, 0.14, -0.4],
  ];
  shellSpots.forEach(([x, y, z, size, rot], index) => {
    const shell = mesh(shellGeo, shellMats[index % shellMats.length], { cast: false });
    shell.position.set(x, y, z);
    shell.scale.set(size, size * 0.5, size * 0.8);
    shell.rotation.set(Math.PI / 2, rot, 0);
    island.add(shell);
  });

  // Rocas cálidas junto a los arbustos.
  const rockMats = [makeStandard({ color: 0xcbb7a3 }), makeStandard({ color: 0xb9a391 })];
  const rockSpots: Array<[number, number, number, number]> = [
    [-2.72, 0.2, 0.62, 0.22],
    [2.62, 0.19, 1.62, 0.19],
    [1.72, 0.16, -2.3, 0.24],
  ];
  rockSpots.forEach(([x, y, z, size], index) => {
    const rock = mesh(track(new THREE.DodecahedronGeometry(size, 0)), rockMats[index % rockMats.length], { cast: false });
    rock.position.set(x, y, z);
    rock.scale.set(1.1, 0.72, 0.95);
    rock.rotation.y = index * 1.3;
    island.add(rock);
  });

  // Matitas de hierba y florecillas.
  const grassBladeGeo = track(new THREE.ConeGeometry(0.055, 0.22, 4));
  const grassBladeMats = [makeStandard({ color: 0x7fbf7c }), makeStandard({ color: 0x95cf8c })];
  const tuftSpots: Array<[number, number, number]> = [
    [-1.95, 0.15, 1.15],
    [1.98, 0.15, -0.55],
    [-1.35, 0.15, -1.75],
    [1.15, 0.15, -1.95],
    [0.2, 0.15, -2.55],
    [-2.35, 0.15, -0.25],
    [2.45, 0.15, 0.35],
    [-0.6, 0.15, 2.2],
  ];
  for (const [x, y, z] of tuftSpots) {
    for (let i = 0; i < 3; i += 1) {
      const bladeMat = grassBladeMats[Math.abs(Math.round(x * 7 + z * 3)) % 2];
      const blade = mesh(grassBladeGeo, bladeMat, {
        cast: false,
        receive: false,
      });
      blade.position.set(x + (i - 1) * 0.07 + (rand() - 0.5) * 0.04, y + 0.05, z + (rand() - 0.5) * 0.06);
      blade.rotation.z = (i - 1) * 0.28 + (rand() - 0.5) * 0.15;
      blade.rotation.x = (rand() - 0.5) * 0.2;
      blade.scale.y = 0.8 + rand() * 0.45;
      island.add(blade);
    }
  }
  const flowerGeo = track(new THREE.IcosahedronGeometry(1, 0));
  const flowerMats = [makeStandard({ color: 0xffe07a }), makeStandard({ color: 0xffb3c4 }), makeStandard({ color: 0xd9c8ff })];
  const flowerSpots: Array<[number, number, number, number]> = [
    [-1.72, 0.3, 1.32, 0],
    [-1.88, 0.29, 1.02, 1],
    [2.12, 0.28, -0.68, 2],
    [0.98, 0.28, -1.82, 0],
    [-1.1, 0.28, -1.82, 1],
    [2.3, 0.26, 0.52, 1],
  ];
  for (const [x, y, z, tone] of flowerSpots) {
    const flower = mesh(flowerGeo, flowerMats[tone], { cast: false, receive: false });
    flower.position.set(x, y, z);
    flower.scale.set(0.075, 0.045, 0.075);
    island.add(flower);
  }

  // --------------------------------------------------- cartel y estantería
  const woodPostMat = makeStandard({ color: 0xb47a48 });
  const woodBoardMat = makeStandard({ color: 0xdca76f });
  const woodDarkMat = makeStandard({ color: 0x9c6638 });
  const signGroup = new THREE.Group();
  signGroup.position.set(1.78, 0.14, 0.86);
  signGroup.rotation.y = -0.42;
  island.add(signGroup);
  const signPost = mesh(track(new THREE.BoxGeometry(0.1, 0.78, 0.1)), woodPostMat);
  signPost.position.y = 0.39;
  signGroup.add(signPost);
  const signBoard = mesh(track(new THREE.BoxGeometry(0.64, 0.32, 0.07)), woodBoardMat);
  signBoard.position.set(0, 0.76, 0.045);
  signBoard.rotation.z = -0.06;
  signGroup.add(signBoard);
  const signEgg = mesh(track(new THREE.SphereGeometry(1, 8, 6)), makeStandard({ color: 0xfff5e4 }), { cast: false });
  signEgg.position.set(-0.08, 0.77, 0.095);
  signEgg.scale.set(0.075, 0.095, 0.035);
  signGroup.add(signEgg);
  const signArrow = mesh(track(new THREE.ConeGeometry(0.06, 0.16, 4)), woodDarkMat, { cast: false });
  signArrow.position.set(0.16, 0.77, 0.095);
  signArrow.rotation.z = -Math.PI / 2;
  signArrow.scale.set(0.7, 1, 0.35);
  signGroup.add(signArrow);

  // Estantería pequeña con dos huevitos de adorno.
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(-1.82, 0.14, 0.94);
  shelfGroup.rotation.y = 0.42;
  island.add(shelfGroup);
  const shelfPostGeo = track(new THREE.BoxGeometry(0.075, 0.66, 0.075));
  const shelfBoardGeo = track(new THREE.BoxGeometry(0.62, 0.065, 0.24));
  for (const x of [-0.25, 0.25]) {
    const post = mesh(shelfPostGeo, woodPostMat);
    post.position.set(x, 0.33, 0);
    shelfGroup.add(post);
  }
  for (const y of [0.3, 0.635]) {
    const board = mesh(shelfBoardGeo, woodBoardMat);
    board.position.set(0, y, 0);
    shelfGroup.add(board);
  }
  const shelfEggGeo = track(new THREE.SphereGeometry(1, 8, 6));
  const shelfEggMats = [makeStandard({ color: 0xfff2dc, roughness: 0.6 }), makeStandard({ color: 0xffb7a3, roughness: 0.7 })];
  const shelfEggA = mesh(shelfEggGeo, shelfEggMats[0], { cast: false });
  shelfEggA.position.set(-0.13, 0.75, 0);
  shelfEggA.scale.set(0.085, 0.11, 0.085);
  shelfGroup.add(shelfEggA);
  const shelfEggB = mesh(shelfEggGeo, shelfEggMats[1], { cast: false });
  shelfEggB.position.set(0.14, 0.745, 0.02);
  shelfEggB.scale.set(0.075, 0.098, 0.075);
  shelfGroup.add(shelfEggB);

  // ------------------------------------------------------------ cajas 3D
  const woodMats = [
    makeStandard({ color: 0xc98d58 }),
    makeStandard({ color: 0xb47a48 }),
    makeStandard({ color: 0xd8a26c }),
  ];
  const crateWindings = makeStandard({ color: 0x9c6638 });
  const crateGeometries = {
    bottom: track(new THREE.BoxGeometry(0.86, 0.07, 0.46)),
    front: track(new THREE.BoxGeometry(0.86, 0.36, 0.055)),
    side: track(new THREE.BoxGeometry(0.06, 0.36, 0.46)),
    slat: track(new THREE.BoxGeometry(0.9, 0.055, 0.075)),
  };
  const eggGeo = track(new THREE.SphereGeometry(1, 8, 6));
  const crateEggMats = [
    makeStandard({ color: 0xfff2dc, roughness: 0.6 }),
    makeStandard({ color: 0xffb7a3, roughness: 0.7 }),
    makeStandard({ color: 0x9ad9cd, roughness: 0.7 }),
    makeStandard({ color: 0xcdbbea, roughness: 0.7 }),
  ];
  const EGG_BASE_SCALE = new THREE.Vector3(0.07, 0.09, 0.07);

  interface CrateRig {
    group: THREE.Group;
    eggs: THREE.Mesh[];
    baseX: number;
    baseZ: number;
    baseRot: number;
    /** Momento (elapsed) del último huevo que cayó en la caja: la hace menearse. */
    wiggleAt: number;
  }
  const crateRigs: CrateRig[] = [];
  const cratesGroup = new THREE.Group();
  cratesGroup.visible = false;
  island.add(cratesGroup);

  for (let c = 0; c < CRATE_COUNT_MAX; c += 1) {
    const crate = new THREE.Group();
    const legacyLane = c === 0 ? 0.05 : c === 2 ? -0.04 : 0.07;
    crate.position.set(CRATE_X_LEGACY[c] ?? 0, CRATE_BASE_Y, CRATE_Z + legacyLane);
    crate.rotation.y = c === 0 ? 0.16 : c === 2 ? -0.16 : 0;
    crate.visible = false;
    cratesGroup.add(crate);

    const wood = woodMats[c % woodMats.length];
    const bottom = mesh(crateGeometries.bottom, wood, { cast: false });
    bottom.position.y = 0.035;
    crate.add(bottom);
    const front = mesh(crateGeometries.front, wood);
    front.position.set(0, 0.2, 0.2);
    crate.add(front);
    const back = mesh(crateGeometries.front, wood);
    back.position.set(0, 0.2, -0.2);
    crate.add(back);
    const left = mesh(crateGeometries.side, wood);
    left.position.set(-0.4, 0.2, 0);
    crate.add(left);
    const right = mesh(crateGeometries.side, wood);
    right.position.set(0.4, 0.2, 0);
    crate.add(right);
    for (const y of [0.12, 0.27]) {
      const slat = mesh(crateGeometries.slat, crateWindings);
      slat.position.set(0, y, 0.232);
      crate.add(slat);
    }

    const eggs: THREE.Mesh[] = [];
    for (let i = 0; i < EGGS_PER_CRATE_MAX; i += 1) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const eggMesh = mesh(eggGeo, crateEggMats[(i + c) % crateEggMats.length], { cast: false, receive: false });
      eggMesh.position.set((col - 2) * 0.15, 0.345 + (i % 2) * 0.03, (row === 0 ? 0.075 : -0.08));
      eggMesh.scale.copy(EGG_BASE_SCALE);
      eggMesh.visible = false;
      eggMesh.userData.popAt = -100;
      crate.add(eggMesh);
      eggs.push(eggMesh);
    }
    crateRigs.push({
      group: crate,
      eggs,
      baseX: CRATE_X_LEGACY[c] ?? 0,
      baseZ: CRATE_Z + legacyLane,
      baseRot: c === 0 ? 0.16 : c === 2 ? -0.16 : 0,
      wiggleAt: -100,
    });
  }

  /**
   * Coloca las cajas visibles según cuántas haya: 1–3 como siempre; 4–5 en una
   * fila; 6–10 en dos filas compactas delante del nido.
   */
  const layoutCrates = (n: number): void => {
    for (let c = 0; c < CRATE_COUNT_MAX; c += 1) {
      const rig = crateRigs[c];
      if (c >= n) {
        rig.group.scale.setScalar(1);
        continue;
      }
      if (n <= 3) {
        rig.group.position.set(rig.baseX, CRATE_BASE_Y, rig.baseZ);
        rig.group.rotation.y = rig.baseRot;
        rig.group.scale.setScalar(1);
      } else if (n <= 5) {
        const spacing = n === 4 ? 1.04 : 0.94;
        const x = (c - (n - 1) / 2) * spacing;
        rig.group.position.set(x, CRATE_BASE_Y, CRATE_Z + (c % 2 === 0 ? 0.04 : -0.03));
        rig.group.rotation.y = c % 2 === 0 ? 0.08 : -0.08;
        rig.group.scale.setScalar(0.9);
      } else {
        // Misma rejilla que el DOM: hasta 5 cajas por fila, fila 1 detrás
        // (z menor, más lejos de cámara) y fila 2 delante, alineadas por columna.
        const cols = Math.min(5, n);
        const row = c < cols ? 0 : 1;
        const col = c < cols ? c : c - cols;
        const spacing = 0.74;
        const scale = 0.68;
        const x = (col - (cols - 1) / 2) * spacing;
        if (row === 0) {
          rig.group.position.set(x, CRATE_BASE_Y, 1.4);
          rig.group.rotation.y = c % 2 === 0 ? 0.06 : -0.06;
        } else {
          rig.group.position.set(x, CRATE_BASE_Y, 1.94);
          rig.group.rotation.y = c % 2 === 0 ? -0.05 : 0.05;
        }
        rig.group.scale.setScalar(scale);
      }
    }
  };

  // ----------------------------------------------------------------- nido
  const nestMat = makeStandard({ color: 0xb27c4e, side: THREE.DoubleSide });
  const nestProfile = [
    new THREE.Vector2(0.05, 0.0),
    new THREE.Vector2(0.65, 0.04),
    new THREE.Vector2(1.0, 0.16),
    new THREE.Vector2(1.32, 0.38),
    new THREE.Vector2(1.52, 0.62),
    new THREE.Vector2(1.43, 0.67),
    new THREE.Vector2(1.2, 0.48),
    new THREE.Vector2(0.88, 0.27),
    new THREE.Vector2(0.45, 0.18),
    new THREE.Vector2(0.0, 0.16),
  ];
  const nest = mesh(track(new THREE.LatheGeometry(nestProfile, 12)), nestMat);
  nest.position.y = 0.16;
  island.add(nest);

  const twigMats = [
    makeStandard({ color: 0x8c5a36 }),
    makeStandard({ color: 0xc28c5c }),
    makeStandard({ color: 0xa66f42 }),
    makeStandard({ color: 0x9a6238 }),
  ];
  for (let i = 0; i < 8; i += 1) {
    const twigGeo = track(new THREE.TorusGeometry(1.34 + rand() * 0.2, 0.055 + rand() * 0.025, 5, 14));
    const twig = mesh(twigGeo, twigMats[i % twigMats.length]);
    twig.rotation.x = Math.PI / 2 + (rand() - 0.5) * 0.55;
    twig.rotation.y = (rand() - 0.5) * 0.4;
    twig.rotation.z = (rand() - 0.5) * 0.35;
    twig.position.set((rand() - 0.5) * 0.1, 0.8 + (rand() - 0.5) * 0.16, (rand() - 0.5) * 0.1);
    island.add(twig);
  }

  // ------------------------------------------------------ huevo y dragón
  const eggGroup = new THREE.Group();
  eggGroup.position.set(0, EGG_BASE_Y, 0);
  eggGroup.rotation.set(0, 0.35, 0.07);
  island.add(eggGroup);

  const shellGroup = new THREE.Group();
  shellGroup.visible = false;
  island.add(shellGroup);

  const dragonGroup = new THREE.Group();
  dragonGroup.position.set(0, DRAGON_BASE_Y, 0.14);
  dragonGroup.visible = false;
  island.add(dragonGroup);

  let currentInfo: TableInfo = tableInfo(DEFAULT_TABLE);
  let eggModel!: EggModel;
  let dragonModel!: DragonModel;
  let hatchShellModel!: THREE.Group;

  // Luz con el color de la tabla activa: cada dragón tiñe su islita.
  const baseHemiSky = new THREE.Color(0xfff4e2);
  const baseHemiGround = new THREE.Color(0xc98f6b);
  const baseSunColor = new THREE.Color(0xfff0d2);
  const baseRimColor = new THREE.Color(0xffb9a0);
  const targetHemiSky = baseHemiSky.clone();
  const targetHemiGround = baseHemiGround.clone();
  const targetSunColor = baseSunColor.clone();
  const targetRimColor = baseRimColor.clone();
  const lightScratch = new THREE.Color();
  const applyTableLighting = (snap: boolean): void => {
    const p = currentInfo.palette;
    targetHemiSky.copy(baseHemiSky).lerp(lightScratch.setHex(p.bodyLight), 0.34);
    targetHemiGround.copy(baseHemiGround).lerp(lightScratch.setHex(p.belly), 0.3);
    targetSunColor.copy(baseSunColor).lerp(lightScratch.setHex(p.accentLight), 0.42);
    targetRimColor.copy(baseRimColor).lerp(lightScratch.setHex(p.accent), 0.52);
    if (snap) {
      hemi.color.copy(targetHemiSky);
      hemi.groundColor.copy(targetHemiGround);
      sun.color.copy(targetSunColor);
      rim.color.copy(targetRimColor);
    }
  };

  const clearGroup = (group: THREE.Group): void => {
    while (group.children.length > 0) group.remove(group.children[0]);
  };

  const mountNestModels = (table: number): void => {
    const info = tableInfo(table);
    currentInfo = info;
    clearGroup(eggGroup);
    clearGroup(shellGroup);
    clearGroup(dragonGroup);
    eggModel = buildEgg(info, kit);
    dragonModel = buildDragon(info, kit);
    hatchShellModel = buildHatchShell(info, kit);
    eggGroup.add(eggModel.root);
    shellGroup.add(hatchShellModel);
    dragonGroup.add(dragonModel.root);
    applyTableLighting(true);
  };
  mountNestModels(DEFAULT_TABLE);

  // ----------------------------------------------------- partículas
  const particlePositions = new Float32Array(PARTICLE_COUNT * 3);
  const particleColors = new Float32Array(PARTICLE_COUNT * 3);
  const particleVelocities = new Float32Array(PARTICLE_COUNT * 3);
  const particleLife = new Float32Array(PARTICLE_COUNT);
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    particlePositions[i * 3 + 1] = -50;
  }
  const particleGeo = track(new THREE.BufferGeometry());
  particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
  particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
  const particleMat = new THREE.PointsMaterial({
    size: 0.13,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
  });
  materials.push(particleMat);
  const particles = new THREE.Points(particleGeo, particleMat);
  particles.frustumCulled = false;
  particles.visible = false;
  scene.add(particles);
  let particleCursor = 0;
  let burstActive = PARTICLE_COUNT;

  const spawnBurst = (kind: StageBurst): void => {
    if (reduceMotion) return;
    const total = kind === 'hatch' ? burstActive : Math.min(burstActive, lowPower ? 14 : 22);
    const origin = kind === 'hatch' ? new THREE.Vector3(0, 1.15, 0.05) : new THREE.Vector3(0, 1.75, 0.35);
    const spread = kind === 'hatch' ? 1.7 : 1.2;
    const speed = kind === 'hatch' ? 2.9 : 2.1;
    for (let n = 0; n < total; n += 1) {
      const i = particleCursor;
      particleCursor = (particleCursor + 1) % burstActive;
      const angle = rand() * Math.PI * 2;
      const rise = 0.85 + rand() * 0.95;
      const radial = 0.25 + rand() * 0.9;
      particlePositions[i * 3] = origin.x + (rand() - 0.5) * spread;
      particlePositions[i * 3 + 1] = origin.y + (rand() - 0.5) * 0.35;
      particlePositions[i * 3 + 2] = origin.z + (rand() - 0.5) * 0.5;
      particleVelocities[i * 3] = Math.cos(angle) * radial * speed * 0.55;
      particleVelocities[i * 3 + 1] = rise * speed;
      particleVelocities[i * 3 + 2] = Math.sin(angle) * radial * speed * 0.35;
      particleLife[i] = 0.85 + rand() * 0.55;
      const color = PARTICLE_COLORS[Math.floor(rand() * PARTICLE_COLORS.length) % PARTICLE_COLORS.length];
      particleColors[i * 3] = color.r * 1.15;
      particleColors[i * 3 + 1] = color.g * 1.15;
      particleColors[i * 3 + 2] = color.b * 1.15;
    }
    particleMat.opacity = 1;
    particles.visible = true;
    (particleGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (particleGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  };

  // ----------------------------------------------------- polen / luciérnagas
  const pollenBase = new Float32Array(POLLEN_COUNT * 3);
  const pollenPhase = new Float32Array(POLLEN_COUNT);
  const pollenSpeed = new Float32Array(POLLEN_COUNT);
  const pollenPositions = new Float32Array(POLLEN_COUNT * 3);
  const pollenColorArray = new Float32Array(POLLEN_COUNT * 3);
  for (let i = 0; i < POLLEN_COUNT; i += 1) {
    pollenBase[i * 3] = (rand() - 0.5) * 7.5;
    pollenBase[i * 3 + 1] = 0.7 + rand() * 3.6;
    pollenBase[i * 3 + 2] = -2.2 + rand() * 4.4;
    pollenPhase[i] = rand() * Math.PI * 2;
    pollenSpeed[i] = 0.35 + rand() * 0.5;
    const color = POLLEN_COLORS[i % POLLEN_COLORS.length];
    pollenColorArray[i * 3] = color.r;
    pollenColorArray[i * 3 + 1] = color.g;
    pollenColorArray[i * 3 + 2] = color.b;
  }
  pollenPositions.set(pollenBase);
  const pollenGeo = track(new THREE.BufferGeometry());
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPositions, 3));
  pollenGeo.setAttribute('color', new THREE.BufferAttribute(pollenColorArray, 3));
  const pollenMat = new THREE.PointsMaterial({
    size: 0.085,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  materials.push(pollenMat);
  const pollen = new THREE.Points(pollenGeo, pollenMat);
  scene.add(pollen);
  let pollenActive = POLLEN_COUNT;

  // ---------------------------------------------------------- cámara/vista
  let mood: StageMood = 'home';
  const elevation = THREE.MathUtils.degToRad(17);
  let camDist = 10;
  let camOffsetX = 0;
  let camLookY = MOODS.home.lookY;
  let targetDist = 10;
  let targetOffsetX = 0;
  let targetLookY = MOODS.home.lookY;
  let hasCameraSnapped = false;
  let viewWidth = 1;
  let viewHeight = 1;
  let lowPower = false;
  let basePollen = POLLEN_COUNT;
  let baseBurst = PARTICLE_COUNT;
  /** 0 = máxima calidad; sube si la FPS sostenida baja de 40. */
  let qualityLevel = 0;
  let slowAccum = 0;
  let fastAccum = 0;
  let qualityCooldown = 0;
  let layoutCrateCount = 3;
  let groupsState: number[] | null = null;

  const computeView = (): void => {
    const aspect = viewWidth / Math.max(viewHeight, 1);
    const config = MOODS[mood];
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distToFitWidth = config.fitWidth / (tanHalfFov * aspect);
    const distToFitHeight = config.fitHeight / tanHalfFov;
    const dist = Math.max(distToFitWidth, distToFitHeight);
    const visibleHeight = 2 * dist * tanHalfFov;
    const visibleWidth = visibleHeight * aspect;
    const landscape = aspect > LANDSCAPE_ASPECT;
    targetDist = dist;
    if (landscape) {
      // En horizontal el panel va a la derecha: desplazamos la escena a la izquierda.
      targetOffsetX = (visibleWidth / 2) * config.landscapeOffset;
    } else {
      targetOffsetX = 0;
    }
    const centerY = landscape ? config.landscapeCenterY : config.portraitCenterY;
    targetLookY = config.lookY - (0.5 - centerY) * visibleHeight;
  };

  const applyCamera = (): void => {
    const horizontal = Math.cos(elevation) * camDist;
    camera.position.set(camOffsetX, camLookY + Math.sin(elevation) * camDist, horizontal);
    camera.lookAt(camOffsetX, camLookY, 0);
  };

  const applyQuality = (): void => {
    const dprCap = QUALITY_DPR_CAPS[qualityLevel] ?? 2;
    renderer.setPixelRatio(Math.max(0.75, Math.min(window.devicePixelRatio || 1, dprCap)));
    pollenActive = Math.max(6, Math.round(basePollen * (QUALITY_POLLEN[qualityLevel] ?? 1)));
    burstActive = Math.max(12, Math.round(baseBurst * (QUALITY_BURST[qualityLevel] ?? 1)));
    if (particleCursor >= burstActive) particleCursor = 0;
    pollenGeo.setDrawRange(0, pollenActive);
    particleGeo.setDrawRange(0, burstActive);
    canvas.dataset.quality = String(qualityLevel);
  };

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    viewWidth = Math.max(1, Math.round(rect.width || window.innerWidth));
    viewHeight = Math.max(1, Math.round(rect.height || window.innerHeight));
    // En pantallas pequeñas bajamos la densidad de partículas (sin cambiar el aspecto).
    lowPower = viewWidth < 600 || viewHeight < 460;
    basePollen = lowPower ? 18 : POLLEN_COUNT;
    baseBurst = lowPower ? 36 : PARTICLE_COUNT;
    applyQuality();
    renderer.setSize(viewWidth, viewHeight, false);
    camera.aspect = viewWidth / viewHeight;
    camera.updateProjectionMatrix();
    computeView();
    if (!hasCameraSnapped) {
      camDist = targetDist;
      camOffsetX = targetOffsetX;
      camLookY = targetLookY;
      hasCameraSnapped = true;
    }
    applyCamera();
  };

  /**
   * Escalado automático de calidad: si durante ~2 s la FPS sostenida baja de
   * 40, baja un escalón (DPR y partículas) sin cambiar el tamaño CSS; si luego
   * se mantiene alta, recupera un escalón con histéresis para no oscilar.
   */
  const updatePerf = (realDt: number): void => {
    if (realDt <= 0 || realDt > 0.5) return;
    qualityCooldown = Math.max(0, qualityCooldown - realDt);
    if (realDt > SLOW_FRAME_SECONDS) {
      slowAccum = Math.min(4, slowAccum + realDt);
      fastAccum = Math.max(0, fastAccum - realDt * 0.5);
    } else if (realDt < FAST_FRAME_SECONDS) {
      fastAccum = Math.min(16, fastAccum + realDt);
      slowAccum = Math.max(0, slowAccum - realDt * 0.5);
    } else {
      slowAccum = Math.max(0, slowAccum - realDt * 0.35);
      fastAccum = Math.max(0, fastAccum - realDt * 0.35);
    }
    if (qualityCooldown > 0) return;
    if (slowAccum >= 2 && qualityLevel < QUALITY_DPR_CAPS.length - 1) {
      qualityLevel += 1;
      applyQuality();
      slowAccum = 0;
      fastAccum = 0;
      qualityCooldown = 12;
    } else if (fastAccum >= 12 && qualityLevel > 0) {
      qualityLevel -= 1;
      applyQuality();
      slowAccum = 0;
      fastAccum = 0;
      qualityCooldown = 18;
    }
  };

  // ------------------------------------------------------------- animación
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motionOverride: boolean | null = null;
  let reduceMotion = motionQuery.matches;
  const snapCameraIfReduced = (): void => {
    if (!reduceMotion) return;
    camDist = targetDist;
    camOffsetX = targetOffsetX;
    camLookY = targetLookY;
    applyCamera();
  };
  const onMotionChange = (event: MediaQueryListEvent): void => {
    if (motionOverride !== null) return;
    reduceMotion = event.matches;
    snapCameraIfReduced();
  };
  motionQuery.addEventListener('change', onMotionChange);

  let rafId = 0;
  let running = false;
  let lastTime = 0;
  let elapsed = 0;
  let wiggleAt = -100;
  let cheerAt = -100;
  let comfortAt = -100;
  let hatchAt = -100;
  let hatched = false;
  let hatchPhase: 'idle' | 'wobble' | 'done' = 'idle';
  let hatchStartedAt = -100;

  const applyHatchedFinal = (): void => {
    hatchPhase = 'done';
    eggGroup.visible = false;
    if (eggModel) {
      eggModel.cracks[0].visible = false;
      eggModel.cracks[1].visible = false;
    }
    shellGroup.visible = true;
    dragonGroup.visible = true;
    dragonGroup.scale.setScalar(1);
    dragonGroup.position.y = DRAGON_BASE_Y;
  };

  const applyUnhatched = (): void => {
    hatchPhase = 'idle';
    eggGroup.visible = true;
    if (eggModel) {
      eggModel.cracks[0].visible = false;
      eggModel.cracks[1].visible = false;
    }
    shellGroup.visible = false;
    dragonGroup.visible = false;
  };

  const update = (dt: number): void => {
    if (!hasCameraSnapped) {
      camDist = targetDist;
      camOffsetX = targetOffsetX;
      camLookY = targetLookY;
      hasCameraSnapped = true;
    } else if (reduceMotion) {
      camDist = targetDist;
      camOffsetX = targetOffsetX;
      camLookY = targetLookY;
    } else {
      const k = 1 - Math.exp(-dt * 6);
      camDist += (targetDist - camDist) * k;
      camOffsetX += (targetOffsetX - camOffsetX) * k;
      camLookY += (targetLookY - camLookY) * k;
    }
    applyCamera();

    // La luz de la islita se tiñe suavemente con el color de la tabla activa.
    if (reduceMotion) {
      hemi.color.copy(targetHemiSky);
      hemi.groundColor.copy(targetHemiGround);
      sun.color.copy(targetSunColor);
      rim.color.copy(targetRimColor);
    } else {
      const lightK = 1 - Math.exp(-dt * 2.4);
      hemi.color.lerp(targetHemiSky, lightK);
      hemi.groundColor.lerp(targetHemiGround, lightK);
      sun.color.lerp(targetSunColor, lightK);
      rim.color.lerp(targetRimColor, lightK);
    }

    // Eclosión: temblor → grietas → ¡pop!
    if (hatchPhase === 'wobble') {
      const sinceHatchStart = elapsed - hatchStartedAt;
      const ms = sinceHatchStart * 1000;
      eggModel.cracks[0].visible = ms >= HATCH_TIMING.crackMs * 0.5;
      eggModel.cracks[1].visible = ms >= HATCH_TIMING.crackMs;
      if (ms >= HATCH_TIMING.popMs) {
        hatchAt = elapsed;
        applyHatchedFinal();
        spawnBurst('hatch');
      }
    }

    const sinceWiggle = elapsed - wiggleAt;
    let wiggle = 0;
    let hop = 0;
    if (sinceWiggle >= 0 && sinceWiggle < 1.2 && !reduceMotion) {
      const decay = 1 - sinceWiggle / 1.2;
      wiggle = Math.sin(sinceWiggle * 17) * decay;
      hop = Math.abs(Math.sin(sinceWiggle * 8.5)) * 0.14 * decay;
    }
    // Reacciones del dragón: salto alegre con aleteo (acierto) y saltito amable (fallo).
    const sinceCheer = elapsed - cheerAt;
    const cheer = !reduceMotion && sinceCheer >= 0 && sinceCheer < 0.95 ? 1 - sinceCheer / 0.95 : 0;
    const sinceComfort = elapsed - comfortAt;
    const comfort = !reduceMotion && sinceComfort >= 0 && sinceComfort < 0.85 ? 1 - sinceComfort / 0.85 : 0;
    const cheerHop = cheer > 0 ? Math.abs(Math.sin(sinceCheer * Math.PI * 2.3)) * 0.34 * cheer : 0;
    const comfortHop = comfort > 0 ? Math.abs(Math.sin(sinceComfort * Math.PI * 1.5)) * 0.085 * comfort : 0;
    let hatchWobble = 0;
    if (hatchPhase === 'wobble' && !reduceMotion) {
      const since = Math.max(0, elapsed - hatchStartedAt);
      const decay = 1 - Math.min(1, since / (HATCH_TIMING.popMs / 1000));
      hatchWobble = Math.sin(since * 25) * (0.5 + 0.9 * decay);
    }

    if (eggGroup.visible) {
      if (reduceMotion) {
        eggGroup.position.y = EGG_BASE_Y + hop;
        eggGroup.rotation.z = 0.07;
      } else {
        const idleBob = hatchPhase === 'wobble' ? 0 : Math.sin(elapsed * 1.35) * 0.03;
        eggGroup.position.y = EGG_BASE_Y + idleBob + hop + cheerHop * 0.45 + comfortHop * 0.5 + Math.abs(hatchWobble) * 0.06;
        eggGroup.rotation.z = 0.07 + Math.sin(elapsed * 0.85) * 0.03 + wiggle * 0.17 + hatchWobble * 0.16;
        eggGroup.rotation.x = hatchWobble * 0.08;
      }
    }

    if (dragonGroup.visible) {
      const sinceHatch = elapsed - hatchAt;
      if (sinceHatch >= 0 && sinceHatch < 0.8 && !reduceMotion) {
        // Aparición con rebote alegre desde dentro de la cáscara.
        const t = sinceHatch / 0.8;
        const back = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
        const scale = Math.max(0.1, 0.35 + 0.65 * back);
        dragonGroup.scale.setScalar(scale);
        dragonGroup.position.y =
          DRAGON_BASE_Y - 0.16 * (1 - Math.min(1, t * 1.4)) + Math.sin(Math.min(1, t) * Math.PI) * 0.14;
      } else {
        dragonGroup.scale.setScalar(1);
        dragonGroup.position.y = DRAGON_BASE_Y;
      }

      if (reduceMotion) {
        dragonModel.body.position.y = hop * 0.6 + cheerHop * 0.6;
        dragonModel.body.rotation.z = 0;
        dragonModel.body.rotation.x = 0;
        dragonModel.wingLeft.rotation.z = 0.35;
        dragonModel.wingRight.rotation.z = -0.35;
        dragonModel.tail.rotation.y = 0;
      } else {
        const breathe = Math.sin(elapsed * 2.1) * 0.025;
        const comfyTilt = comfort > 0 ? Math.sin(sinceComfort * 7.5) * 0.07 * comfort : 0;
        const cheerTilt = cheer > 0 ? Math.sin(sinceCheer * 15) * 0.07 * cheer : 0;
        dragonModel.body.position.y = breathe + hop * 0.7 + cheerHop + comfortHop;
        dragonModel.body.rotation.z = Math.sin(elapsed * 1.2) * 0.04 + wiggle * 0.14 + comfyTilt + cheerTilt;
        dragonModel.body.rotation.x = comfort > 0 ? Math.sin(sinceComfort * 3.2) * 0.08 * comfort : 0;
        const wingScale = currentInfo.feature === 'big-wings' ? 0.8 : 1;
        const baseFlap = Math.sin(elapsed * 5.2) * 0.22;
        const cheerFlap = cheer > 0 ? Math.sin(sinceCheer * 34) * 0.34 * cheer : 0;
        const flap = (baseFlap + cheerFlap) * wingScale;
        const rest = comfort > 0 ? 0.12 * comfort : 0;
        dragonModel.wingLeft.rotation.z = -0.25 + rest + flap;
        dragonModel.wingRight.rotation.z = 0.25 - rest - flap;
        dragonModel.tail.rotation.y = Math.sin(elapsed * 1.7) * 0.22 + (cheer > 0 ? Math.sin(sinceCheer * 20) * 0.3 * cheer : 0);
      }
    }

    // Las cajas se menean un poquito cuando cae un huevo dentro.
    for (const rig of crateRigs) {
      const age = elapsed - rig.wiggleAt;
      if (age >= 0 && age < 0.5 && !reduceMotion) {
        const decay = 1 - age / 0.5;
        rig.group.rotation.z = Math.sin(age * 30) * 0.07 * decay;
        rig.group.position.y = CRATE_BASE_Y + Math.abs(Math.sin(age * 15)) * 0.035 * decay;
      } else {
        rig.group.rotation.z = 0;
        rig.group.position.y = CRATE_BASE_Y;
      }
    }

    // Huevos de las cajas: pequeño rebote al aparecer.
    for (const rig of crateRigs) {
      for (const crateEgg of rig.eggs) {
        if (!crateEgg.visible) continue;
        const popAge = elapsed - ((crateEgg.userData.popAt as number) ?? -100);
        let factor = 1;
        if (popAge >= 0 && popAge < 0.28 && !reduceMotion) {
          const t = popAge / 0.28;
          factor = 1 + Math.sin(t * Math.PI) * 0.22;
        }
        crateEgg.scale.set(EGG_BASE_SCALE.x * factor, EGG_BASE_SCALE.y * factor, EGG_BASE_SCALE.z * factor);
      }
    }

    // Partículas de confeti / éxito.
    let particlesDirty = false;
    let longestLife = 0;
    for (let i = 0; i < burstActive; i += 1) {
      if (particleLife[i] <= 0) continue;
      particlesDirty = true;
      const life = particleLife[i] - dt;
      particleLife[i] = life;
      if (life <= 0) {
        particlePositions[i * 3 + 1] = -50;
        continue;
      }
      longestLife = Math.max(longestLife, life);
      particleVelocities[i * 3 + 1] -= 3.4 * dt;
      particlePositions[i * 3] += particleVelocities[i * 3] * dt;
      particlePositions[i * 3 + 1] += particleVelocities[i * 3 + 1] * dt;
      particlePositions[i * 3 + 2] += particleVelocities[i * 3 + 2] * dt;
    }
    if (particlesDirty) {
      if (longestLife <= 0) {
        particles.visible = false;
        particleMat.opacity = 0;
      } else {
        particleMat.opacity = Math.min(1, longestLife / 0.4);
      }
      (particleGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (particleGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }

    // Polen / luciérnagas flotando.
    if (!reduceMotion) {
      for (let i = 0; i < pollenActive; i += 1) {
        const phase = pollenPhase[i];
        const speed = pollenSpeed[i];
        pollenPositions[i * 3] = pollenBase[i * 3] + Math.sin(elapsed * 0.22 * speed + phase) * 0.4;
        pollenPositions[i * 3 + 1] = pollenBase[i * 3 + 1] + Math.sin(elapsed * 0.55 * speed + phase) * 0.28;
        pollenPositions[i * 3 + 2] = pollenBase[i * 3 + 2] + Math.cos(elapsed * 0.18 * speed + phase) * 0.3;
      }
      (pollenGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }

    renderer.render(scene, camera);
  };

  const frame = (now: number): void => {
    if (!running) return;
    const realDt = (now - lastTime) / 1000;
    lastTime = now;
    updatePerf(realDt);
    const dt = Math.min(Math.max(realDt, 0), 0.05);
    elapsed += dt;
    update(dt);
    rafId = window.requestAnimationFrame(frame);
  };

  const start = (): void => {
    if (running) return;
    running = true;
    lastTime = performance.now();
    rafId = window.requestAnimationFrame(frame);
  };

  const stop = (): void => {
    running = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  // -------------------------------------------------------------- eventos
  let contextLost = false;
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    contextLost = true;
    stop();
  };
  const onContextRestored = (): void => {
    contextLost = false;
    resize();
    start();
  };
  const onOrientationChange = (): void => {
    resize();
    // Algunos navegadores móviles actualizan las medidas un poco después.
    window.setTimeout(resize, 200);
  };
  const onVisibilityChange = (): void => {
    if (document.hidden || contextLost) {
      stop();
    } else {
      start();
    }
  };

  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', onOrientationChange);
  window.visualViewport?.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibilityChange);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas);
  }

  const crateProjection = new THREE.Vector3();
  /**
   * Gancho ligero de verificación (solo datos en el canvas): posición X en
   * pantalla (NDC) de cada caja 3D y huevos visibles en cada una. Permite
   * comprobar en pruebas headless que las cajas 3D no están espejadas respecto
   * a las cajas DOM y que los conteos coinciden.
   */
  const updateCrateDebug = (visibleCount: number): void => {
    try {
      if (visibleCount <= 0) {
        delete canvas.dataset.crateScreenX;
        delete canvas.dataset.crateScreenY;
        delete canvas.dataset.crateEggs;
        return;
      }
      camera.updateMatrixWorld();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      const xs: string[] = [];
      const ys: string[] = [];
      const eggs: string[] = [];
      for (let c = 0; c < visibleCount; c += 1) {
        const rig = crateRigs[c];
        crateProjection.set(rig.group.position.x, rig.group.position.y + 0.2, rig.group.position.z);
        crateProjection.project(camera);
        xs.push(crateProjection.x.toFixed(3));
        ys.push(crateProjection.y.toFixed(3));
        const count = Math.max(0, Math.min(EGGS_PER_CRATE_MAX, Math.round(groupsState?.[c] ?? 0)));
        eggs.push(String(count));
      }
      canvas.dataset.crateScreenX = xs.join(',');
      canvas.dataset.crateScreenY = ys.join(',');
      canvas.dataset.crateEggs = eggs.join(',');
    } catch {
      // sin depuración
    }
  };

  const applyGroups = (): void => {
    const n = groupsState ? Math.min(CRATE_COUNT_MAX, groupsState.length) : 0;
    if (layoutCrateCount !== n) {
      layoutCrates(n);
      layoutCrateCount = n;
    }
    cratesGroup.visible = mood !== 'hatch' && n > 0;
    for (let c = 0; c < CRATE_COUNT_MAX; c += 1) {
      const rig = crateRigs[c];
      rig.group.visible = c < n;
      const rawCount = groupsState?.[c] ?? 0;
      const count = Math.max(0, Math.min(EGGS_PER_CRATE_MAX, Math.round(rawCount)));
      for (let i = 0; i < rig.eggs.length; i += 1) {
        const crateEgg = rig.eggs[i];
        const shouldShow = c < n && i < count;
        if (shouldShow && !crateEgg.visible) {
          crateEgg.userData.popAt = elapsed;
          rig.wiggleAt = elapsed;
        }
        crateEgg.visible = shouldShow;
      }
    }
    updateCrateDebug(cratesGroup.visible ? n : 0);
  };

  resize();
  start();

  return {
    celebrate(): void {
      wiggleAt = elapsed;
    },
    cheer(): void {
      cheerAt = elapsed;
      wiggleAt = elapsed;
      spawnBurst('success');
    },
    comfort(): void {
      comfortAt = elapsed;
    },
    setMood(next: StageMood): void {
      if (mood === next) return;
      mood = next;
      applyGroups();
      computeView();
      snapCameraIfReduced();
    },
    setTable(table: number): void {
      const info = getTableInfo(table);
      if (!info || table === currentInfo.table) return;
      mountNestModels(table);
      applyTableLighting(reduceMotion);
      if (hatched && hatchPhase === 'done') applyHatchedFinal();
      else applyUnhatched();
    },
    setHatched(next: boolean, options?: { pop?: boolean }): void {
      const wasHatched = hatched;
      hatched = next;
      if (!next) {
        applyUnhatched();
        return;
      }
      const staged = options?.pop === true && !reduceMotion;
      if (staged && (!wasHatched || hatchPhase !== 'done')) {
        hatchPhase = 'wobble';
        hatchStartedAt = elapsed;
        wiggleAt = elapsed;
        eggGroup.visible = true;
        eggModel.cracks[0].visible = false;
        eggModel.cracks[1].visible = false;
        shellGroup.visible = false;
        dragonGroup.visible = false;
        return;
      }
      if (options?.pop && wasHatched && hatchPhase === 'done') {
        // Volver a celebrar una eclosión ya vista: pequeño salto y confeti.
        hatchAt = elapsed;
        wiggleAt = elapsed;
        spawnBurst('hatch');
        return;
      }
      applyHatchedFinal();
      if (options?.pop) {
        hatchAt = elapsed;
        wiggleAt = elapsed;
        spawnBurst('hatch');
      }
    },
    finishHatch(): void {
      if (hatchPhase !== 'wobble') return;
      hatchAt = elapsed;
      applyHatchedFinal();
      spawnBurst('hatch');
      wiggleAt = elapsed;
    },
    setGroups(groups: StageGroups | null): void {
      groupsState = groups ? groups.counts.map((count) => Number(count) || 0) : null;
      applyGroups();
    },
    burst(kind: StageBurst = 'success'): void {
      spawnBurst(kind);
    },
    setReducedMotion(reduced: boolean): void {
      motionOverride = reduced;
      reduceMotion = reduced;
      snapCameraIfReduced();
    },
    dispose(): void {
      stop();
      motionQuery.removeEventListener('change', onMotionChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.visualViewport?.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver?.disconnect();
      kit.dispose();
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      sun.shadow.map?.dispose();
      renderer.dispose();
    },
  };
}
