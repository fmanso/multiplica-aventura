import * as THREE from 'three';

/**
 * Escenario 3D procedural de Multiplica Aventura (sin texturas ni modelos externos):
 * islita cálida, nido con huevo o dragón recién nacido, tres cajas con huevos,
 * polen flotante, partículas de éxito y cámara que se adapta a cada pantalla.
 */
export type StageMood = 'home' | 'play' | 'hatch';
export type StageBurst = 'success' | 'sparkle' | 'hatch';

export interface StageGroups {
  /** Huevos que se ven en cada una de las 3 cajas (0..10). */
  counts: [number, number, number];
}

export interface Stage {
  /** Hace saltar el huevo o el dragón (feedback rápido). */
  celebrate(): void;
  /** Cambia el encuadre de cámara. */
  setMood(mood: StageMood): void;
  /** Muestra el dragón en el nido en lugar del huevo. */
  setHatched(hatched: boolean, options?: { pop?: boolean }): void;
  /** Sincroniza los huevos de las 3 cajas 3D; null los oculta todos. */
  setGroups(groups: StageGroups | null): void;
  /** Lanza una ráfaga de partículas de colores. */
  burst(kind?: StageBurst): void;
  dispose(): void;
}

// Mismo umbral que la media query landscape de style.css (23/20).
const LANDSCAPE_ASPECT = 23 / 20;
const EGG_BASE_Y = 1.04;
const CRATE_COUNT = 3;
const EGGS_PER_CRATE_MAX = 10;
const CRATE_X = [-1.34, 0, 1.34] as const;
const CRATE_Z = 1.5;
const CRATE_BASE_Y = 0.14;
const DRAGON_BASE_Y = 0.8;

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
const PARTICLE_COLORS = [0xffd45c, 0xff8f75, 0x6fcabb, 0xb79bea, 0xfff3dd].map((hex) => new THREE.Color(hex));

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

  const base = mesh(track(new THREE.CylinderGeometry(3.3, 2.5, 0.7, 11, 1)), sandMat);
  base.position.y = -0.35;
  island.add(base);

  const turf = mesh(track(new THREE.CylinderGeometry(3.05, 3.28, 0.16, 11, 1)), grassMat, { cast: false });
  turf.position.y = 0.06;
  island.add(turf);

  // Arbustos redondeados para dar profundidad.
  const bushSpots: Array<[number, number, number, number]> = [
    [-2.45, 0.34, -0.75, 0.42],
    [-2.05, 0.26, -1.1, 0.3],
    [2.45, 0.32, -0.55, 0.38],
    [2.05, 0.26, -1.05, 0.28],
  ];
  for (const [x, y, z, r] of bushSpots) {
    const bush = mesh(track(new THREE.IcosahedronGeometry(r, 1)), bushMat);
    bush.position.set(x, y, z);
    bush.scale.y = 0.85;
    island.add(bush);
  }

  // Piedrecitas de colores suaves.
  const pebbleMats = [
    makeStandard({ color: 0xf6b6a4 }),
    makeStandard({ color: 0x8ccfc4, }),
    makeStandard({ color: 0xc7b3ea }),
    makeStandard({ color: 0xfff0d4 }),
  ];
  const pebbleAngles = [0.35, 1.25, 2.1, 2.75, 3.5, 4.6, 5.5, 6.15];
  pebbleAngles.forEach((angle, index) => {
    const radius = 2.1 + rand() * 0.55;
    const size = 0.1 + rand() * 0.08;
    const pebble = mesh(track(new THREE.DodecahedronGeometry(size, 0)), pebbleMats[index % pebbleMats.length]);
    pebble.position.set(Math.cos(angle) * radius, 0.14 + size * 0.45, Math.sin(angle) * radius * 0.92 - 0.1);
    pebble.scale.set(1, 0.65, 1);
    pebble.rotation.y = rand() * Math.PI;
    island.add(pebble);
  });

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
  }
  const crateRigs: CrateRig[] = [];
  const cratesGroup = new THREE.Group();
  island.add(cratesGroup);

  for (let c = 0; c < CRATE_COUNT; c += 1) {
    const crate = new THREE.Group();
    const lane = c === 0 ? 0.05 : c === 2 ? -0.04 : 0.07;
    crate.position.set(CRATE_X[c], CRATE_BASE_Y, CRATE_Z + lane);
    crate.rotation.y = c === 0 ? 0.16 : c === 2 ? -0.16 : 0;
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
    crateRigs.push({ group: crate, eggs });
  }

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

  // ----------------------------------------------------------------- huevo
  const egg = new THREE.Group();
  egg.position.set(0, EGG_BASE_Y, 0);
  egg.rotation.set(0, 0.35, 0.07);
  island.add(egg);

  const EGG_HEIGHT = 1.5;
  const EGG_RADIUS = 0.58;
  const EGG_TAPER = 0.16;
  const EGG_ROUNDNESS = 0.72;
  const EGG_PROFILE_STEPS = 18;
  // Perfil de huevo: más ancho abajo y con la punta redondeada.
  const eggRadiusAt = (t: number): number =>
    EGG_RADIUS * Math.pow(Math.max(Math.sin(Math.PI * t), 0), EGG_ROUNDNESS) * (1 - EGG_TAPER * t);
  const eggProfile: THREE.Vector2[] = [];
  for (let i = 0; i <= EGG_PROFILE_STEPS; i += 1) {
    const t = i / EGG_PROFILE_STEPS;
    eggProfile.push(new THREE.Vector2(Math.max(eggRadiusAt(t), 0.0001), -EGG_HEIGHT / 2 + EGG_HEIGHT * t));
  }
  const eggMat = makeStandard({ color: 0xfff2dc, roughness: 0.6 });
  const eggShell = mesh(track(new THREE.LatheGeometry(eggProfile, 12)), eggMat);
  egg.add(eggShell);

  const speckleMats = [
    makeStandard({ color: 0xf28b74 }),
    makeStandard({ color: 0x62b8ab }),
    makeStandard({ color: 0xa78bdb }),
  ];
  const speckleGeo = track(new THREE.IcosahedronGeometry(1, 0));
  const speckleCount = 13;
  for (let i = 0; i < speckleCount; i += 1) {
    // Distribución en espiral alrededor del huevo (evita racimos feos).
    const t = 0.24 + (i / speckleCount) * 0.56 + (rand() - 0.5) * 0.03;
    const theta = i * 2.39996 + rand() * 0.4;
    const radius = eggRadiusAt(t);
    const y = -EGG_HEIGHT / 2 + EGG_HEIGHT * t;
    const size = 0.055 + rand() * 0.028;
    const speckle = new THREE.Mesh(speckleGeo, speckleMats[i % speckleMats.length]);
    speckle.position.set(Math.cos(theta) * radius, y, Math.sin(theta) * radius);
    speckle.lookAt(0, y, 0);
    speckle.scale.set(size, size * 0.8, size * 0.35);
    egg.add(speckle);
  }

  // ------------------------------------------------- cáscara y dragón bebé
  const shellGroup = new THREE.Group();
  shellGroup.position.set(0, 0, 0);
  shellGroup.visible = false;
  island.add(shellGroup);

  const shellMat = makeStandard({ color: 0xfff2dc, roughness: 0.6, side: THREE.DoubleSide });
  const shellHalf = mesh(track(new THREE.CylinderGeometry(0.5, 0.34, 0.34, 9, 1, true)), shellMat);
  shellHalf.position.set(0, 0.16 + 0.24, 0);
  shellGroup.add(shellHalf);
  // Trozos de cáscara alrededor del nido.
  const shardGeo = track(new THREE.ConeGeometry(0.14, 0.16, 4));
  const shardSpots: Array<[number, number, number]> = [
    [-0.95, 0.42, 0.62],
    [0.72, 0.4, 0.82],
    [1.02, 0.46, -0.3],
  ];
  for (const [x, y, z] of shardSpots) {
    const shard = mesh(shardGeo, shellMat);
    shard.position.set(x, y, z);
    shard.rotation.set(0.5, x, -0.4);
    shard.scale.set(1, 0.7, 1);
    shellGroup.add(shard);
  }
  const shellSpeckles = [
    [0.36, 0.62, 0.3, 0.05],
    [-0.3, 0.55, 0.38, 0.04],
    [0.0, 0.68, -0.46, 0.045],
  ] as const;
  for (const [x, y, z, size] of shellSpeckles) {
    const dot = mesh(speckleGeo, speckleMats[1], { cast: false, receive: false });
    dot.position.set(x, y, z);
    dot.scale.setScalar(size);
    shellGroup.add(dot);
  }

  // Dragón de los Tríos: rechoncho, redondeado, tonos agua + coral.
  const dragon = new THREE.Group();
  dragon.position.set(0, DRAGON_BASE_Y, 0.14);
  dragon.visible = false;
  island.add(dragon);

  const dragonTeal = makeStandard({ color: 0x58b9aa });
  const dragonTealLight = makeStandard({ color: 0x7dd3c4 });
  const dragonCream = makeStandard({ color: 0xfff1d6 });
  const dragonCoral = makeStandard({ color: 0xff967c });
  const dragonCoralLight = makeStandard({ color: 0xffb7a1 });
  const dragonDark = makeStandard({ color: 0x3b241d });
  const dragonWhite = makeStandard({ color: 0xffffff, roughness: 0.4 });

  const ico1 = track(new THREE.IcosahedronGeometry(1, 1));
  const ico0 = track(new THREE.IcosahedronGeometry(1, 0));
  const coneGeo = track(new THREE.ConeGeometry(1, 1, 5));
  const cone4Geo = track(new THREE.ConeGeometry(1, 1, 4));

  const part = (
    parent: THREE.Group,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    scale: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
  ): THREE.Mesh => {
    const item = mesh(geometry, material, { receive: false });
    item.position.set(...position);
    item.scale.set(...scale);
    item.rotation.set(...rotation);
    parent.add(item);
    return item;
  };

  const dragonBody = new THREE.Group();
  dragon.add(dragonBody);

  part(dragonBody, ico1, dragonTeal, [0, 0, 0], [0.42, 0.4, 0.44]); // cuerpo
  part(dragonBody, ico1, dragonCream, [0, -0.05, 0.26], [0.27, 0.3, 0.2]); // barriga
  part(dragonBody, ico1, dragonTeal, [0, 0.47, 0.12], [0.31, 0.29, 0.3]); // cabeza
  part(dragonBody, ico1, dragonTealLight, [0, 0.4, 0.35], [0.19, 0.135, 0.17]); // hocico
  part(dragonBody, ico0, dragonDark, [-0.055, 0.425, 0.505], [0.022, 0.022, 0.022]); // fosa nasal
  part(dragonBody, ico0, dragonDark, [0.055, 0.425, 0.505], [0.022, 0.022, 0.022]);
  part(dragonBody, ico1, dragonDark, [-0.155, 0.55, 0.34], [0.055, 0.06, 0.05]); // ojo
  part(dragonBody, ico1, dragonDark, [0.155, 0.55, 0.34], [0.055, 0.06, 0.05]);
  part(dragonBody, ico0, dragonWhite, [-0.165, 0.575, 0.38], [0.018, 0.018, 0.016]);
  part(dragonBody, ico0, dragonWhite, [0.145, 0.575, 0.38], [0.018, 0.018, 0.016]);
  part(dragonBody, coneGeo, dragonCream, [-0.17, 0.75, 0.06], [0.065, 0.22, 0.065], [-0.3, 0, 0.38]); // cuernos
  part(dragonBody, coneGeo, dragonCream, [0.17, 0.75, 0.06], [0.065, 0.22, 0.065], [-0.3, 0, -0.38]);
  part(dragonBody, coneGeo, dragonCoral, [0, 0.72, -0.1], [0.06, 0.16, 0.06], [-0.35, 0, 0]); // cresta
  part(dragonBody, coneGeo, dragonCoral, [0, 0.5, -0.3], [0.055, 0.15, 0.055], [-0.8, 0, 0]);
  part(dragonBody, coneGeo, dragonCoral, [0, 0.22, -0.4], [0.05, 0.14, 0.05], [-1.1, 0, 0]);
  part(dragonBody, ico1, dragonCream, [-0.2, -0.36, 0.16], [0.11, 0.085, 0.14]); // patitas
  part(dragonBody, ico1, dragonCream, [0.2, -0.36, 0.16], [0.11, 0.085, 0.14]);
  part(dragonBody, ico1, dragonCoralLight, [-0.2, 0.12, 0.24], [0.075, 0.055, 0.04]); // mejillas
  part(dragonBody, ico1, dragonCoralLight, [0.2, 0.12, 0.24], [0.075, 0.055, 0.04]);

  // Cola con tres segmentos.
  const tail = new THREE.Group();
  tail.position.set(0, 0.02, -0.32);
  dragonBody.add(tail);
  part(tail, ico1, dragonTeal, [0, -0.02, -0.18], [0.17, 0.16, 0.2]);
  part(tail, ico1, dragonTeal, [0, 0.06, -0.44], [0.12, 0.115, 0.14]);
  part(tail, cone4Geo, dragonCoral, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);

  // Alas con pivote para aletear.
  const wingLeft = new THREE.Group();
  wingLeft.position.set(-0.3, 0.2, -0.16);
  dragonBody.add(wingLeft);
  part(wingLeft, ico0, dragonCoralLight, [-0.2, 0.1, 0], [0.24, 0.19, 0.05], [0, 0, 0.5]);
  part(wingLeft, ico0, dragonCoral, [-0.19, 0.05, 0.035], [0.16, 0.12, 0.035], [0, 0, 0.5]);

  const wingRight = new THREE.Group();
  wingRight.position.set(0.3, 0.2, -0.16);
  dragonBody.add(wingRight);
  part(wingRight, ico0, dragonCoralLight, [0.2, 0.1, 0], [0.24, 0.19, 0.05], [0, 0, -0.5]);
  part(wingRight, ico0, dragonCoral, [0.19, 0.05, 0.035], [0.16, 0.12, 0.035], [0, 0, -0.5]);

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

  const spawnBurst = (kind: StageBurst): void => {
    if (reduceMotion) return;
    const count = kind === 'hatch' ? PARTICLE_COUNT : 22;
    const origin =
      kind === 'hatch' ? new THREE.Vector3(0, 1.15, 0.05) : new THREE.Vector3(0, 1.75, 0.35);
    const spread = kind === 'hatch' ? 1.7 : 1.2;
    const speed = kind === 'hatch' ? 2.9 : 2.1;
    for (let n = 0; n < count; n += 1) {
      const i = particleCursor;
      particleCursor = (particleCursor + 1) % PARTICLE_COUNT;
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

  // ----------------------------------------------------- polen flotante
  const POLLEN_COUNT = 34;
  const pollenBase = new Float32Array(POLLEN_COUNT * 3);
  const pollenPhase = new Float32Array(POLLEN_COUNT);
  const pollenSpeed = new Float32Array(POLLEN_COUNT);
  const pollenPositions = new Float32Array(POLLEN_COUNT * 3);
  for (let i = 0; i < POLLEN_COUNT; i += 1) {
    pollenBase[i * 3] = (rand() - 0.5) * 7.5;
    pollenBase[i * 3 + 1] = 0.7 + rand() * 3.6;
    pollenBase[i * 3 + 2] = -2.2 + rand() * 4.4;
    pollenPhase[i] = rand() * Math.PI * 2;
    pollenSpeed[i] = 0.35 + rand() * 0.5;
  }
  pollenPositions.set(pollenBase);
  const pollenGeo = track(new THREE.BufferGeometry());
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPositions, 3));
  const pollenMat = new THREE.PointsMaterial({
    color: 0xfff6da,
    size: 0.075,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  materials.push(pollenMat);
  const pollen = new THREE.Points(pollenGeo, pollenMat);
  scene.add(pollen);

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

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    viewWidth = Math.max(1, Math.round(rect.width || window.innerWidth));
    viewHeight = Math.max(1, Math.round(rect.height || window.innerHeight));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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

  // ------------------------------------------------------------- animación
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduceMotion = motionQuery.matches;
  const onMotionChange = (event: MediaQueryListEvent): void => {
    reduceMotion = event.matches;
  };
  motionQuery.addEventListener('change', onMotionChange);

  let rafId = 0;
  let running = false;
  let lastTime = 0;
  let elapsed = 0;
  let wiggleAt = -100;
  let hatchAt = -100;
  let hatched = false;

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

    const sinceWiggle = elapsed - wiggleAt;
    let wiggle = 0;
    let hop = 0;
    if (sinceWiggle >= 0 && sinceWiggle < 1.2 && !reduceMotion) {
      const decay = 1 - sinceWiggle / 1.2;
      wiggle = Math.sin(sinceWiggle * 17) * decay;
      hop = Math.abs(Math.sin(sinceWiggle * 8.5)) * 0.14 * decay;
    }

    if (egg.visible) {
      if (reduceMotion) {
        egg.position.y = EGG_BASE_Y + hop;
        egg.rotation.z = 0.07;
      } else {
        const idleBob = Math.sin(elapsed * 1.35) * 0.03;
        egg.position.y = EGG_BASE_Y + idleBob + hop;
        egg.rotation.z = 0.07 + Math.sin(elapsed * 0.85) * 0.03 + wiggle * 0.17;
      }
    }

    if (dragon.visible) {
      const sinceHatch = elapsed - hatchAt;
      if (sinceHatch >= 0 && sinceHatch < 0.95 && !reduceMotion) {
        // Aparición con rebote suave desde dentro de la cáscara.
        const t = sinceHatch / 0.95;
        const back = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
        const scale = Math.max(0.05, 0.15 + 0.85 * back);
        dragon.scale.setScalar(scale);
        dragon.position.y = DRAGON_BASE_Y - 0.28 * (1 - Math.min(1, t * 1.4));
      } else {
        dragon.scale.setScalar(1);
        dragon.position.y = DRAGON_BASE_Y;
      }

      if (reduceMotion) {
        dragonBody.position.y = hop * 0.6;
        dragonBody.rotation.z = 0;
        wingLeft.rotation.z = 0.35;
        wingRight.rotation.z = -0.35;
        tail.rotation.y = 0;
      } else {
        const breathe = Math.sin(elapsed * 2.1) * 0.025;
        dragonBody.position.y = breathe + hop * 0.7;
        dragonBody.rotation.z = Math.sin(elapsed * 1.2) * 0.04 + wiggle * 0.14;
        const flap = Math.sin(elapsed * 5.2) * 0.22;
        wingLeft.rotation.z = -0.25 + flap;
        wingRight.rotation.z = 0.25 - flap;
        tail.rotation.y = Math.sin(elapsed * 1.7) * 0.22;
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

    // Partículas
    let particlesDirty = false;
    let longestLife = 0;
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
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

    if (!reduceMotion) {
      for (let i = 0; i < POLLEN_COUNT; i += 1) {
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
    const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
    lastTime = now;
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

  resize();
  start();

  return {
    celebrate(): void {
      wiggleAt = elapsed;
    },
    setMood(next: StageMood): void {
      if (mood === next) return;
      mood = next;
      cratesGroup.visible = next !== 'hatch';
      computeView();
      if (reduceMotion) {
        camDist = targetDist;
        camOffsetX = targetOffsetX;
        camLookY = targetLookY;
      }
    },
    setHatched(next: boolean, options?: { pop?: boolean }): void {
      const wasHatched = hatched;
      hatched = next;
      egg.visible = !next;
      shellGroup.visible = next;
      dragon.visible = next;
      if (next && (!wasHatched || options?.pop)) {
        hatchAt = elapsed;
        wiggleAt = elapsed;
        if (options?.pop) spawnBurst('hatch');
      }
    },
    setGroups(groups: StageGroups | null): void {
      for (let c = 0; c < crateRigs.length; c += 1) {
        const rig = crateRigs[c];
        const count = groups ? Math.max(0, Math.min(EGGS_PER_CRATE_MAX, groups.counts[c] ?? 0)) : 0;
        for (let i = 0; i < rig.eggs.length; i += 1) {
          const crateEgg = rig.eggs[i];
          const shouldShow = i < count;
          if (shouldShow && !crateEgg.visible) {
            crateEgg.userData.popAt = elapsed;
          }
          crateEgg.visible = shouldShow;
        }
      }
    },
    burst(kind: StageBurst = 'success'): void {
      spawnBurst(kind);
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
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      sun.shadow.map?.dispose();
      renderer.dispose();
    },
  };
}
