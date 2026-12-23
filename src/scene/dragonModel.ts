import * as THREE from 'three';
import type { TableInfo } from '../game/tables';

/**
 * Generador procedural de dragones y huevos (sin modelos ni texturas externas).
 * Todo se construye con primitivas low-poly compartidas por un `ModelKit`,
 * así que varios dragones pueden convivir compartiendo geometrías y materiales.
 */

export class ModelKit {
  readonly geometries: THREE.BufferGeometry[] = [];
  readonly materials: THREE.Material[] = [];
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();
  private readonly matCache = new Map<string, THREE.MeshStandardMaterial>();

  geometry<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    const existing = this.geoCache.get(key);
    if (existing) return existing as T;
    const geometry = make();
    this.geoCache.set(key, geometry);
    this.geometries.push(geometry);
    return geometry;
  }

  material(color: number, options: { roughness?: number; side?: THREE.Side } = {}): THREE.MeshStandardMaterial {
    const roughness = options.roughness ?? 0.95;
    const side = options.side ?? THREE.FrontSide;
    const key = `${color}-${roughness}-${side}`;
    const existing = this.matCache.get(key);
    if (existing) return existing;
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness,
      side,
      metalness: 0,
      flatShading: true,
    });
    this.matCache.set(key, material);
    this.materials.push(material);
    return material;
  }

  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geoCache.clear();
    this.matCache.clear();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}

// -------------------------------------------------------------------- huevo

export const EGG_HEIGHT = 1.5;
export const EGG_RADIUS = 0.58;
const EGG_TAPER = 0.16;
const EGG_ROUNDNESS = 0.72;
const EGG_PROFILE_STEPS = 18;

/** Radio del huevo a la altura normalizada t (0 = base, 1 = punta). */
export function eggRadiusAt(t: number): number {
  return EGG_RADIUS * Math.pow(Math.max(Math.sin(Math.PI * t), 0), EGG_ROUNDNESS) * (1 - EGG_TAPER * t);
}

function makeEggGeometry(kit: ModelKit): THREE.LatheGeometry {
  return kit.geometry('eggShell', () => {
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= EGG_PROFILE_STEPS; i += 1) {
      const t = i / EGG_PROFILE_STEPS;
      profile.push(new THREE.Vector2(Math.max(eggRadiusAt(t), 0.0001), -EGG_HEIGHT / 2 + EGG_HEIGHT * t));
    }
    return new THREE.LatheGeometry(profile, 12);
  });
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function eggSurfacePoint(t: number, theta: number): [number, number, number] {
  const radius = eggRadiusAt(t) * 0.985;
  return [Math.cos(theta) * radius, -EGG_HEIGHT / 2 + EGG_HEIGHT * t, Math.sin(theta) * radius];
}

export interface EggModel {
  root: THREE.Group;
  shell: THREE.Mesh;
  /** Dos grupos de grietas (primero y segundo golpe) ocultos hasta la eclosión. */
  cracks: [THREE.Group, THREE.Group];
}

export function buildEgg(info: TableInfo, kit: ModelKit): EggModel {
  const p = info.palette;
  const rand = seeded(1000 + info.table * 97);
  const root = new THREE.Group();

  const shellMat = kit.material(p.eggShell, { roughness: 0.55 });
  const shell = new THREE.Mesh(makeEggGeometry(kit), shellMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  root.add(shell);

  const speckleMat = kit.material(p.eggSpeckle, { roughness: 0.7 });
  const speckle2Mat = kit.material(p.eggSpeckle2, { roughness: 0.7 });
  const ico0 = kit.geometry('ico0', () => new THREE.IcosahedronGeometry(1, 0));
  const octa = kit.geometry('octa', () => new THREE.OctahedronGeometry(1, 0));

  const addSpeckle = (
    t: number,
    theta: number,
    size: number,
    mat: THREE.Material,
    geometry: THREE.BufferGeometry = ico0,
    flatten = 0.34,
  ): THREE.Mesh => {
    const [x, y, z] = eggSurfacePoint(t, theta);
    const speckle = new THREE.Mesh(geometry, mat);
    speckle.position.set(x, y, z);
    speckle.lookAt(0, y, 0);
    speckle.scale.set(size, size * 0.85, size * flatten);
    speckle.castShadow = false;
    speckle.receiveShadow = false;
    root.add(speckle);
    return speckle;
  };

  switch (info.eggPattern) {
    case 'dots': {
      const count = 13;
      for (let i = 0; i < count; i += 1) {
        const t = 0.24 + (i / count) * 0.56 + (rand() - 0.5) * 0.03;
        const theta = i * 2.39996 + rand() * 0.4;
        const size = 0.055 + rand() * 0.028;
        addSpeckle(t, theta, size, i % 3 === 2 ? speckle2Mat : speckleMat);
      }
      break;
    }
    case 'patches': {
      const count = 8;
      for (let i = 0; i < count; i += 1) {
        const t = 0.22 + (i / count) * 0.58 + (rand() - 0.5) * 0.04;
        const theta = i * 2.39996 + 0.6 + rand() * 0.3;
        const size = 0.085 + rand() * 0.04;
        addSpeckle(t, theta, size, i % 2 === 0 ? speckleMat : speckle2Mat, ico0, 0.24);
      }
      break;
    }
    case 'zigzag': {
      const count = 12;
      for (let i = 0; i < count; i += 1) {
        const theta = (i / count) * Math.PI * 2 + 0.35;
        const t = i % 2 === 0 ? 0.42 : 0.6;
        addSpeckle(t, theta, 0.052, i % 2 === 0 ? speckleMat : speckle2Mat, ico0, 0.28);
      }
      break;
    }
    case 'diamonds': {
      const count = 9;
      for (let i = 0; i < count; i += 1) {
        const t = 0.25 + (i / count) * 0.54 + (rand() - 0.5) * 0.02;
        const theta = i * 2.39996 + 0.2;
        const size = 0.06 + rand() * 0.022;
        addSpeckle(t, theta, size, i % 2 === 0 ? speckleMat : speckle2Mat, octa, 0.36);
      }
      break;
    }
    case 'stripes': {
      const torus = kit.geometry('eggRing', () => new THREE.TorusGeometry(1, 0.026, 5, 20));
      const bands = [0.3, 0.5, 0.7];
      bands.forEach((t, index) => {
        const radius = eggRadiusAt(t) + 0.008;
        const ring = new THREE.Mesh(torus, index === 1 ? speckle2Mat : speckleMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -EGG_HEIGHT / 2 + EGG_HEIGHT * t;
        ring.scale.set(radius, radius, 1);
        ring.castShadow = false;
        ring.receiveShadow = false;
        root.add(ring);
      });
      break;
    }
  }

  // Grieta en zigzag por delante, en dos tramos para la animación de eclosión.
  const crackMat = kit.material(0x4a2a20, { roughness: 0.8 });
  const crackPoints: Array<[number, number]> = [
    [0.03, 0.36],
    [0.1, 0.26],
    [0.02, 0.16],
    [-0.05, 0.07],
    [0.03, -0.02],
    [-0.03, -0.12],
  ];
  const crackGroups: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  crackPoints.forEach(([x, y], index) => {
    const t = (y + EGG_HEIGHT / 2) / EGG_HEIGHT;
    const z = eggRadiusAt(t) * Math.sqrt(Math.max(0.2, 1 - (x / Math.max(eggRadiusAt(t), 0.01)) ** 2)) + 0.012;
    const segment = new THREE.Mesh(ico0, crackMat);
    segment.position.set(x, y, z);
    segment.scale.set(0.032, 0.075, 0.014);
    segment.rotation.z = index % 2 === 0 ? 0.6 : -0.6;
    crackGroups[index < 3 ? 0 : 1].add(segment);
  });
  root.add(crackGroups[0], crackGroups[1]);
  crackGroups[0].visible = false;
  crackGroups[1].visible = false;

  return { root, shell, cracks: crackGroups };
}

/** Mitad de cáscara rota y trozos alrededor del nido tras la eclosión. */
export function buildHatchShell(info: TableInfo, kit: ModelKit): THREE.Group {
  const p = info.palette;
  const group = new THREE.Group();
  const shellMat = kit.material(p.eggShell, { roughness: 0.55 });
  const shellHalfMat = kit.material(p.eggShell, { roughness: 0.55, side: THREE.DoubleSide });
  const shellHalfGeo = kit.geometry('shellHalf', () => new THREE.CylinderGeometry(0.5, 0.34, 0.34, 9, 1, true));
  const shardGeo = kit.geometry('shard', () => new THREE.ConeGeometry(0.14, 0.16, 4));
  const speckleGeo = kit.geometry('shardDot', () => new THREE.IcosahedronGeometry(1, 0));

  const half = new THREE.Mesh(shellHalfGeo, shellHalfMat);
  half.position.set(0, 0.4, 0);
  group.add(half);

  const shardSpots: Array<[number, number, number]> = [
    [-0.95, 0.42, 0.62],
    [0.72, 0.4, 0.82],
    [1.02, 0.46, -0.3],
  ];
  for (const [x, y, z] of shardSpots) {
    const shard = new THREE.Mesh(shardGeo, shellMat);
    shard.position.set(x, y, z);
    shard.rotation.set(0.5, x, -0.4);
    shard.scale.set(1, 0.7, 1);
    group.add(shard);
  }
  const dotMat = kit.material(p.eggSpeckle, { roughness: 0.7 });
  const shellSpeckles: Array<[number, number, number, number]> = [
    [0.36, 0.62, 0.3, 0.05],
    [-0.3, 0.55, 0.38, 0.04],
    [0.0, 0.68, -0.46, 0.045],
  ];
  for (const [x, y, z, size] of shellSpeckles) {
    const dot = new THREE.Mesh(speckleGeo, dotMat);
    dot.position.set(x, y, z);
    dot.scale.setScalar(size);
    dot.castShadow = false;
    dot.receiveShadow = false;
    group.add(dot);
  }
  return group;
}

// ------------------------------------------------------------------- dragón

export interface DragonModel {
  root: THREE.Group;
  body: THREE.Group;
  wingLeft: THREE.Group;
  wingRight: THREE.Group;
  tail: THREE.Group;
}

type Vec3 = [number, number, number];

function addPart(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: Vec3,
  scale: Vec3,
  rotation: Vec3 = [0, 0, 0],
): THREE.Mesh {
  const item = new THREE.Mesh(geometry, material);
  item.position.set(position[0], position[1], position[2]);
  item.scale.set(scale[0], scale[1], scale[2]);
  item.rotation.set(rotation[0], rotation[1], rotation[2]);
  item.castShadow = true;
  item.receiveShadow = false;
  parent.add(item);
  return item;
}

export function buildDragon(info: TableInfo, kit: ModelKit): DragonModel {
  const p = info.palette;
  const mBody = kit.material(p.body);
  const mBodyLight = kit.material(p.bodyLight);
  const mBelly = kit.material(p.belly, { roughness: 0.8 });
  const mAccent = kit.material(p.accent);
  const mAccentLight = kit.material(p.accentLight, { roughness: 0.8 });
  const mCheek = kit.material(p.cheek, { roughness: 0.8 });
  const mDark = kit.material(0x3b241d, { roughness: 0.5 });
  const mWhite = kit.material(0xffffff, { roughness: 0.35 });

  const ico1 = kit.geometry('ico1', () => new THREE.IcosahedronGeometry(1, 1));
  const ico0 = kit.geometry('ico0', () => new THREE.IcosahedronGeometry(1, 0));
  const cone5 = kit.geometry('cone5', () => new THREE.ConeGeometry(1, 1, 5));
  const cone4 = kit.geometry('cone4', () => new THREE.ConeGeometry(1, 1, 4));
  const octa = kit.geometry('octa', () => new THREE.OctahedronGeometry(1, 0));

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Cuerpo rechoncho, barriga clara y patitas.
  addPart(body, ico1, mBody, [0, 0, 0], [0.42, 0.4, 0.44]);
  addPart(body, ico1, mBelly, [0, -0.05, 0.26], [0.27, 0.3, 0.2]);
  addPart(body, ico1, mBelly, [-0.2, -0.36, 0.16], [0.11, 0.085, 0.14]);
  addPart(body, ico1, mBelly, [0.2, -0.36, 0.16], [0.11, 0.085, 0.14]);
  addPart(body, ico1, mBody, [-0.37, 0.04, 0.14], [0.1, 0.085, 0.11]);
  addPart(body, ico1, mBody, [0.37, 0.04, 0.14], [0.1, 0.085, 0.11]);

  // Cabeza grande con hocico, ojos brillantes y mejillas.
  addPart(body, ico1, mBody, [0, 0.48, 0.12], [0.35, 0.32, 0.33]);
  addPart(body, ico1, mBodyLight, [0, 0.41, 0.36], [0.19, 0.135, 0.17]);
  addPart(body, ico1, mDark, [-0.055, 0.43, 0.515], [0.022, 0.022, 0.022]);
  addPart(body, ico1, mDark, [0.055, 0.43, 0.515], [0.022, 0.022, 0.022]);
  addPart(body, ico1, mDark, [-0.16, 0.56, 0.39], [0.058, 0.068, 0.05]);
  addPart(body, ico1, mDark, [0.16, 0.56, 0.39], [0.058, 0.068, 0.05]);
  addPart(body, ico0, mWhite, [-0.145, 0.588, 0.432], [0.02, 0.02, 0.018]);
  addPart(body, ico0, mWhite, [0.175, 0.588, 0.432], [0.02, 0.02, 0.018]);
  addPart(body, ico1, mCheek, [-0.22, 0.41, 0.345], [0.07, 0.045, 0.035]);
  addPart(body, ico1, mCheek, [0.22, 0.41, 0.345], [0.07, 0.045, 0.035]);

  // Cola con tres segmentos; la punta depende de la seña de identidad.
  const tail = new THREE.Group();
  tail.position.set(0, 0.02, -0.32);
  body.add(tail);
  addPart(tail, ico1, mBody, [0, -0.02, -0.18], [0.17, 0.16, 0.2]);
  addPart(tail, ico1, mBody, [0, 0.06, -0.44], [0.12, 0.115, 0.14]);

  const wingLeft = new THREE.Group();
  wingLeft.position.set(-0.3, 0.2, -0.16);
  body.add(wingLeft);
  addPart(wingLeft, ico0, mAccentLight, [-0.2, 0.1, 0], [0.24, 0.19, 0.05], [0, 0, 0.5]);
  addPart(wingLeft, ico0, mAccent, [-0.19, 0.05, 0.035], [0.16, 0.12, 0.035], [0, 0, 0.5]);

  const wingRight = new THREE.Group();
  wingRight.position.set(0.3, 0.2, -0.16);
  body.add(wingRight);
  addPart(wingRight, ico0, mAccentLight, [0.2, 0.1, 0], [0.24, 0.19, 0.05], [0, 0, -0.5]);
  addPart(wingRight, ico0, mAccent, [0.19, 0.05, 0.035], [0.16, 0.12, 0.035], [0, 0, -0.5]);

  // Seña de identidad de cada dragón.
  switch (info.feature) {
    case 'single-horn': {
      addPart(body, cone5, mAccent, [0, 0.8, 0.12], [0.095, 0.28, 0.095], [-0.15, 0, 0]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'twin-horn': {
      addPart(body, cone5, mAccent, [-0.18, 0.79, 0.05], [0.075, 0.32, 0.075], [-0.25, 0, 0.32]);
      addPart(body, cone5, mAccent, [0.18, 0.79, 0.05], [0.075, 0.32, 0.075], [-0.25, 0, -0.32]);
      addPart(body, cone5, mAccentLight, [0, 0.58, -0.3], [0.05, 0.14, 0.05], [-0.85, 0, 0]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'triple-crest': {
      addPart(body, cone5, mBelly, [-0.17, 0.75, 0.06], [0.065, 0.22, 0.065], [-0.3, 0, 0.38]);
      addPart(body, cone5, mBelly, [0.17, 0.75, 0.06], [0.065, 0.22, 0.065], [-0.3, 0, -0.38]);
      addPart(body, cone5, mAccent, [0, 0.72, -0.1], [0.06, 0.16, 0.06], [-0.35, 0, 0]);
      addPart(body, cone5, mAccent, [0, 0.5, -0.3], [0.055, 0.15, 0.055], [-0.8, 0, 0]);
      addPart(body, cone5, mAccent, [0, 0.22, -0.4], [0.05, 0.14, 0.05], [-1.1, 0, 0]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'four-spikes': {
      addPart(body, cone5, mAccent, [0, 0.74, -0.04], [0.07, 0.17, 0.07], [-0.25, 0, 0]);
      addPart(body, cone5, mAccent, [0, 0.6, -0.22], [0.068, 0.165, 0.068], [-0.55, 0, 0]);
      addPart(body, cone5, mAccent, [0, 0.4, -0.36], [0.062, 0.15, 0.062], [-0.9, 0, 0]);
      addPart(body, cone5, mAccent, [0, 0.16, -0.47], [0.055, 0.14, 0.055], [-1.2, 0, 0]);
      addPart(body, cone4, mAccentLight, [0, 0.79, 0.16], [0.055, 0.12, 0.055], [-0.1, 0, 0]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'star-tail': {
      addPart(body, cone5, mAccentLight, [-0.16, 0.76, 0.08], [0.06, 0.17, 0.06], [-0.25, 0, 0.3]);
      addPart(body, cone5, mAccentLight, [0.16, 0.76, 0.08], [0.06, 0.17, 0.06], [-0.25, 0, -0.3]);
      const star = new THREE.Group();
      star.position.set(0, 0.26, -0.62);
      star.rotation.x = -0.45;
      tail.add(star);
      for (let i = 0; i < 5; i += 1) {
        const angle = (i / 5) * Math.PI * 2;
        const radius = 0.1;
        addPart(
          star,
          cone4,
          mAccent,
          [Math.sin(angle) * radius * 0.62, Math.cos(angle) * radius * 0.62, 0],
          [0.075, 0.2, 0.045],
          [0, 0, -angle],
        );
      }
      addPart(star, ico0, mAccentLight, [0, 0, 0.02], [0.07, 0.07, 0.04]);
      break;
    }
    case 'six-spots': {
      addPart(body, ico0, mAccent, [0, 0.68, 0.3], [0.07, 0.05, 0.03], [-0.55, 0, 0]);
      addPart(body, ico0, mAccent, [-0.19, 0.71, 0.2], [0.055, 0.045, 0.03], [-0.4, 0, 0.5]);
      addPart(body, ico0, mAccent, [0.19, 0.71, 0.2], [0.055, 0.045, 0.03], [-0.4, 0, -0.5]);
      addPart(body, ico0, mAccent, [-0.35, 0.14, 0.06], [0.05, 0.065, 0.045], [0, 0, 0.3]);
      addPart(body, ico0, mAccent, [0.35, 0.14, 0.06], [0.05, 0.065, 0.045], [0, 0, -0.3]);
      addPart(body, ico0, mAccent, [0, 0.2, -0.43], [0.06, 0.06, 0.035], [-0.9, 0, 0]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'big-wings': {
      wingLeft.scale.setScalar(1.45);
      wingRight.scale.setScalar(1.45);
      addPart(body, cone5, mAccent, [0, 0.74, 0.02], [0.065, 0.2, 0.065], [-0.25, 0, 0]);
      addPart(body, cone5, mAccent, [0, 0.44, -0.3], [0.055, 0.15, 0.055], [-0.85, 0, 0]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'round-ears': {
      addPart(body, ico1, mAccentLight, [-0.25, 0.72, 0.03], [0.15, 0.17, 0.075]);
      addPart(body, ico1, mAccentLight, [0.25, 0.72, 0.03], [0.15, 0.17, 0.075]);
      addPart(body, ico0, mAccent, [-0.25, 0.72, 0.09], [0.085, 0.1, 0.035]);
      addPart(body, ico0, mAccent, [0.25, 0.72, 0.09], [0.085, 0.1, 0.035]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'swirl-horn': {
      addPart(body, cone5, mAccentLight, [0, 0.84, 0.1], [0.085, 0.26, 0.085], [0, 0, 0.28]);
      addPart(body, cone5, mAccent, [0.06, 1.0, 0.1], [0.068, 0.2, 0.068], [0, 0, -0.35]);
      addPart(body, cone4, mAccentLight, [0.02, 1.14, 0.1], [0.05, 0.16, 0.05], [0, 0, 0.2]);
      addPart(body, cone5, mAccentLight, [0, 0.56, -0.32], [0.05, 0.14, 0.05], [-0.85, 0, 0]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
    case 'crown': {
      for (let i = 0; i < 5; i += 1) {
        const angle = (i / 5) * Math.PI * 2 + Math.PI / 2;
        const x = Math.cos(angle) * 0.15;
        const z = 0.06 + Math.sin(angle) * 0.13;
        addPart(
          body,
          cone5,
          mAccent,
          [x, 0.78, z],
          [0.052, 0.17, 0.052],
          [Math.sin(angle) * 0.28, 0, -Math.cos(angle) * 0.28],
        );
      }
      addPart(body, octa, mAccentLight, [0, 0.86, 0.06], [0.075, 0.095, 0.075]);
      addPart(tail, cone4, mAccent, [0, 0.16, -0.64], [0.09, 0.18, 0.09], [1.2, 0, 0]);
      break;
    }
  }

  return { root, body, wingLeft, wingRight, tail };
}
