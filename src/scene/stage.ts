import * as THREE from 'three';

/**
 * Escenario 3D de marcador de posición para M0: una islita cálida con un nido
 * y un huevo de dragón. Todo es procedural (sin texturas ni modelos externos).
 */
export interface Stage {
  /** Hace que el huevo se mueva un poquito (feedback al pulsar "Jugar"). */
  celebrate(): void;
  dispose(): void;
}

// Mismo umbral que la media query landscape de style.css (23/20).
const LANDSCAPE_ASPECT = 23 / 20;

const EGG_BASE_Y = 1.04;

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

  // ---------------------------------------------------------------- luces
  const hemi = new THREE.HemisphereLight(0xfff4e2, 0xc98f6b, 1.35);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0d2, 2.5);
  sun.position.set(4.5, 8.5, 5.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  sun.shadow.camera.left = -4.2;
  sun.shadow.camera.right = 4.2;
  sun.shadow.camera.top = 4.2;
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

  const base = new THREE.Mesh(track(new THREE.CylinderGeometry(3.3, 2.5, 0.7, 11, 1)), sandMat);
  base.position.y = -0.35;
  base.castShadow = true;
  base.receiveShadow = true;
  island.add(base);

  const turf = new THREE.Mesh(track(new THREE.CylinderGeometry(3.05, 3.28, 0.16, 11, 1)), grassMat);
  turf.position.y = 0.06;
  turf.receiveShadow = true;
  island.add(turf);

  // Arbustos redondeados para dar profundidad.
  const bushSpots: Array<[number, number, number, number]> = [
    [-2.25, 0.34, -0.95, 0.42],
    [-1.95, 0.26, -1.3, 0.3],
    [2.25, 0.32, -0.75, 0.38],
    [1.85, 0.26, -1.25, 0.28],
  ];
  for (const [x, y, z, r] of bushSpots) {
    const bush = new THREE.Mesh(track(new THREE.IcosahedronGeometry(r, 1)), bushMat);
    bush.position.set(x, y, z);
    bush.scale.y = 0.85;
    bush.castShadow = true;
    bush.receiveShadow = true;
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
  pebbleAngles.forEach((angle, index) => {
    const radius = 2.0 + rand() * 0.65;
    const size = 0.1 + rand() * 0.08;
    const pebble = new THREE.Mesh(track(new THREE.DodecahedronGeometry(size, 0)), pebbleMats[index % pebbleMats.length]);
    pebble.position.set(Math.cos(angle) * radius, 0.14 + size * 0.45, Math.sin(angle) * radius * 0.92 - 0.1);
    pebble.scale.set(1, 0.65, 1);
    pebble.rotation.y = rand() * Math.PI;
    pebble.castShadow = true;
    pebble.receiveShadow = true;
    island.add(pebble);
  });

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
  const nest = new THREE.Mesh(track(new THREE.LatheGeometry(nestProfile, 12)), nestMat);
  nest.position.y = 0.16;
  nest.castShadow = true;
  nest.receiveShadow = true;
  island.add(nest);

  const twigMats = [
    makeStandard({ color: 0x8c5a36 }),
    makeStandard({ color: 0xc28c5c }),
    makeStandard({ color: 0xa66f42 }),
    makeStandard({ color: 0x9a6238 }),
  ];
  for (let i = 0; i < 8; i += 1) {
    const twigGeo = track(new THREE.TorusGeometry(1.34 + rand() * 0.2, 0.055 + rand() * 0.025, 5, 14));
    const twig = new THREE.Mesh(twigGeo, twigMats[i % twigMats.length]);
    twig.rotation.x = Math.PI / 2 + (rand() - 0.5) * 0.55;
    twig.rotation.y = (rand() - 0.5) * 0.4;
    twig.rotation.z = (rand() - 0.5) * 0.35;
    twig.position.set((rand() - 0.5) * 0.1, 0.8 + (rand() - 0.5) * 0.16, (rand() - 0.5) * 0.1);
    twig.castShadow = true;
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
  const eggShell = new THREE.Mesh(track(new THREE.LatheGeometry(eggProfile, 12)), eggMat);
  eggShell.castShadow = true;
  eggShell.receiveShadow = true;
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
  const lookY = 0.72;
  const elevation = THREE.MathUtils.degToRad(17);
  let camDist = 10;
  let camOffsetX = 0;
  let targetDist = 10;
  let targetOffsetX = 0;
  let hasCameraSnapped = false;

  const computeView = (width: number, height: number): void => {
    const aspect = width / Math.max(height, 1);
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distToFitWidth = 2.05 / (tanHalfFov * aspect);
    const distToFitHeight = 2.3 / tanHalfFov;
    const dist = Math.max(distToFitWidth, distToFitHeight);
    targetDist = dist;
    if (aspect > LANDSCAPE_ASPECT) {
      // En horizontal el panel va a la derecha: desplazamos el nido a la izquierda.
      const halfWidth = dist * tanHalfFov * aspect;
      targetOffsetX = halfWidth * 0.3;
    } else {
      targetOffsetX = 0;
    }
  };

  const applyCamera = (): void => {
    const horizontal = Math.cos(elevation) * camDist;
    camera.position.set(camOffsetX, lookY + Math.sin(elevation) * camDist, horizontal);
    camera.lookAt(camOffsetX, lookY, 0);
  };

  const resize = (): void => {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || window.innerWidth));
    const height = Math.max(1, Math.round(rect.height || window.innerHeight));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    computeView(width, height);
    if (!hasCameraSnapped) {
      camDist = targetDist;
      camOffsetX = targetOffsetX;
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

  const update = (dt: number): void => {
    if (!hasCameraSnapped) {
      camDist = targetDist;
      camOffsetX = targetOffsetX;
      hasCameraSnapped = true;
    } else if (reduceMotion) {
      camDist = targetDist;
      camOffsetX = targetOffsetX;
    } else {
      const k = 1 - Math.exp(-dt * 7);
      camDist += (targetDist - camDist) * k;
      camOffsetX += (targetOffsetX - camOffsetX) * k;
    }
    applyCamera();

    const sinceWiggle = elapsed - wiggleAt;
    let wiggle = 0;
    let hop = 0;
    if (sinceWiggle >= 0 && sinceWiggle < 1.2) {
      const decay = 1 - sinceWiggle / 1.2;
      wiggle = Math.sin(sinceWiggle * 17) * decay;
      hop = Math.abs(Math.sin(sinceWiggle * 8.5)) * 0.14 * decay;
    }

    if (reduceMotion) {
      egg.position.y = EGG_BASE_Y + hop;
      egg.rotation.z = 0.07;
    } else {
      const idleBob = Math.sin(elapsed * 1.35) * 0.03;
      egg.position.y = EGG_BASE_Y + idleBob + hop;
      egg.rotation.z = 0.07 + Math.sin(elapsed * 0.85) * 0.03 + wiggle * 0.17;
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
    // Algunos navegadores móviles actualizan las medidas un poco más tarde.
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
