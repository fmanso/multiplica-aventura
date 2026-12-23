import * as THREE from 'three';
import { tableInfo } from '../game/tables';
import { ModelKit, buildDragon, buildEgg } from './dragonModel';

/**
 * Retratos y visor 3D pequeño para la Guardería:
 * - `getDragonPortrait(table)` renderiza una vez el dragón a un data URL (cacheado).
 * - `createShowcase(canvas, ...)` monta un visor low-poly con giro suave para la ficha.
 * Si WebGL no está disponible devuelve null y la UI usa su alternativa en CSS.
 */

const FOV = 30;

function frameObject(camera: THREE.PerspectiveCamera, root: THREE.Object3D, margin = 1.5): void {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const halfHeight = Math.max(size.y, 0.001) / 2;
  const halfWidth = Math.max(size.x, size.z, 0.001) / 2;
  const distV = halfHeight / tanHalf;
  const distH = halfWidth / (tanHalf * Math.max(camera.aspect, 0.3));
  const dist = Math.max(distV, distH) * margin + Math.min(size.x, size.z) * 0.12;
  camera.position.set(center.x, center.y + dist * 0.1, center.z + dist);
  camera.lookAt(center.x, center.y - size.y * 0.02, center.z);
  camera.near = Math.max(dist * 0.05, 0.1);
  camera.far = dist * 12;
  camera.updateProjectionMatrix();
}

function addLights(scene: THREE.Scene): void {
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0xc98f6b, 1.5));
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.2);
  sun.position.set(2.6, 4.5, 4.5);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xffb9a0, 0.85);
  rim.position.set(-3, 2.2, -3.2);
  scene.add(rim);
}

const portraitCache = new Map<number, string | null>();

/** Retrato PNG (data URL) del dragón de una tabla, o null si no hay WebGL. */
export function getDragonPortrait(table: number): string | null {
  if (portraitCache.has(table)) return portraitCache.get(table) ?? null;
  let url: string | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  const kit = new ModelKit();
  try {
    const size = 192;
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const scene = new THREE.Scene();
    addLights(scene);
    const model = buildDragon(tableInfo(table), kit);
    model.root.rotation.y = 0.3;
    scene.add(model.root);

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
    frameObject(camera, model.root, 1.12);
    model.root.rotation.y = 0.3;
    renderer.render(scene, camera);
    url = renderer.domElement.toDataURL('image/png');
  } catch {
    url = null;
  } finally {
    kit.dispose();
    if (renderer) {
      try {
        renderer.dispose();
        renderer.forceContextLoss();
      } catch {
        // sin WebGL
      }
    }
  }
  portraitCache.set(table, url);
  return url;
}

export type ShowcaseMode = 'dragon' | 'egg' | 'silhouette';

export interface ShowcaseOptions {
  table: number;
  mode: ShowcaseMode;
  /** Si se indica, manda sobre prefers-reduced-motion (ajuste de Ajustes). */
  reducedMotion?: boolean;
}

export interface Showcase {
  dispose(): void;
}

/** Visor 3D pequeño para la ficha de la guardería (dragón, huevo o silueta). */
export function createShowcase(canvas: HTMLCanvasElement, options: ShowcaseOptions): Showcase | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
  } catch {
    return null;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  addLights(scene);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40);
  const kit = new ModelKit();
  const info = tableInfo(options.table);

  let root: THREE.Group;
  let wings: { left: THREE.Group; right: THREE.Group } | null = null;
  if (options.mode === 'dragon') {
    const model = buildDragon(info, kit);
    root = model.root;
    wings = { left: model.wingLeft, right: model.wingRight };
  } else {
    root = buildEgg(info, kit).root;
  }

  if (options.mode === 'silhouette') {
    const silhouette = new THREE.MeshStandardMaterial({
      color: 0x53392e,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    });
    kit.materials.push(silhouette);
    root.traverse((child) => {
      if (child instanceof THREE.Mesh) child.material = silhouette;
    });
  }
  scene.add(root);

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motionOverride = options.reducedMotion;
  let reduceMotion = motionOverride ?? motionQuery.matches;
  const baseRotation = options.mode === 'silhouette' ? 0.35 : 0.28;
  root.rotation.y = baseRotation;
  frameObject(camera, root);
  root.rotation.y = baseRotation;

  let rafId = 0;
  let running = false;
  let elapsed = 0;
  let lastTime = 0;
  let disposed = false;

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || canvas.clientWidth || 200));
    const height = Math.max(1, Math.round(rect.height || canvas.clientHeight || 180));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    frameObject(camera, root);
  };

  const render = (): void => {
    renderer.render(scene, camera);
  };

  const frame = (now: number): void => {
    if (!running || disposed) return;
    const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
    lastTime = now;
    elapsed += dt;
    if (reduceMotion) {
      root.rotation.y = baseRotation;
      root.position.y = 0;
      if (wings) {
        wings.left.rotation.z = 0;
        wings.right.rotation.z = 0;
      }
    } else {
      root.rotation.y = baseRotation + Math.sin(elapsed * 0.8) * 0.55;
      root.position.y = options.mode === 'dragon' ? Math.sin(elapsed * 1.7) * 0.025 : 0;
      if (wings) {
        const flap = Math.sin(elapsed * 4.2) * 0.16;
        wings.left.rotation.z = flap;
        wings.right.rotation.z = -flap;
      }
    }
    render();
    rafId = window.requestAnimationFrame(frame);
  };

  const start = (): void => {
    if (running || disposed) return;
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

  const onVisibility = (): void => {
    if (document.hidden) stop();
    else start();
  };
  const onMotionChange = (event: MediaQueryListEvent): void => {
    if (motionOverride === undefined) reduceMotion = event.matches;
  };

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  motionQuery.addEventListener('change', onMotionChange);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      resize();
      if (!running) render();
    });
    resizeObserver.observe(canvas);
  }

  resize();
  render();
  start();

  return {
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stop();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      motionQuery.removeEventListener('change', onMotionChange);
      resizeObserver?.disconnect();
      kit.dispose();
      try {
        renderer.dispose();
        renderer.forceContextLoss();
      } catch {
        // sin WebGL
      }
    },
  };
}
