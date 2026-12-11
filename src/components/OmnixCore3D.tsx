import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CoreActivityState } from '../types/omnix';

interface OmnixCore3DProps {
  activityState: CoreActivityState;
  voiceEnergy?: number;
  size?: 'hero' | 'compact' | 'backdrop';
  activeZoom?: boolean;
  subtle?: boolean;
  theme?: 'dark' | 'light';
  onPulseClick?: () => void;
}

interface StatePalette {
  blueHex: number;
  violetHex: number;
  speed: number;
  energyBoost: number;
  breathAmp: number;
}

const STATE_PALETTES: Record<CoreActivityState, StatePalette> = {
  IDLE: {
    blueHex: 0x4d7cff,
    violetHex: 0x8b5cf6,
    speed: 0.34,
    energyBoost: 0.78,
    breathAmp: 0.02,
  },
  LISTENING: {
    blueHex: 0x38bdf8,
    violetHex: 0x7c3aed,
    speed: 0.72,
    energyBoost: 1.18,
    breathAmp: 0.045,
  },
  THINKING: {
    blueHex: 0x5d8cff,
    violetHex: 0x9d6bff,
    speed: 1.05,
    energyBoost: 1.28,
    breathAmp: 0.036,
  },
  RESEARCHING: {
    blueHex: 0x38bdf8,
    violetHex: 0x6366f1,
    speed: 1.1,
    energyBoost: 1.22,
    breathAmp: 0.032,
  },
  EXECUTING: {
    blueHex: 0x70a8ff,
    violetHex: 0xa855f7,
    speed: 1.38,
    energyBoost: 1.38,
    breathAmp: 0.04,
  },
  RESPONDING: {
    blueHex: 0x67b6ff,
    violetHex: 0x8b5cf6,
    speed: 0.88,
    energyBoost: 1.3,
    breathAmp: 0.038,
  },
};

const _targetBlue = new THREE.Color();
const _targetViolet = new THREE.Color();

function createRadialGlowTexture(stops: Array<[number, string]>): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 2, 128, 128, 126);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0.5, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.28, 'rgba(215, 232, 255, 0.78)');
    grad.addColorStop(0.65, 'rgba(110, 155, 255, 0.18)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDottedOrbitRing(
  rx: number,
  ry: number,
  dotCount: number,
  colorHex: number,
  size: number,
  opacity: number,
  starTex: THREE.CanvasTexture
): THREE.Points {
  const positions = new Float32Array(dotCount * 3);
  for (let i = 0; i < dotCount; i++) {
    const t = (i / dotCount) * Math.PI * 2;
    positions[i * 3] = Math.cos(t) * rx;
    positions[i * 3 + 1] = Math.sin(t) * ry;
    positions[i * 3 + 2] = 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: colorHex,
    size,
    map: starTex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  return new THREE.Points(geo, mat);
}

export function OmnixCore3D({
  activityState,
  voiceEnergy = 0,
  size = 'backdrop',
  activeZoom = false,
  subtle = false,
  theme = 'dark',
  onPulseClick,
}: OmnixCore3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<CoreActivityState>(activityState);
  const voiceRef = useRef<number>(voiceEnergy);
  const activeZoomRef = useRef<boolean>(activeZoom);
  const subtleRef = useRef<boolean>(subtle);
  const themeRef = useRef<'dark' | 'light'>(theme);
  const attractRef = useRef<boolean>(false);
  const pulseBoostRef = useRef<number>(0);
  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    stateRef.current = activityState;
  }, [activityState]);

  useEffect(() => {
    voiceRef.current = voiceEnergy;
  }, [voiceEnergy]);

  useEffect(() => {
    activeZoomRef.current = activeZoom;
  }, [activeZoom]);

  useEffect(() => {
    subtleRef.current = subtle;
  }, [subtle]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      pointerTargetRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTargetRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, input, textarea, select, a, [role="dialog"]')) {
        return;
      }
      attractRef.current = true;
    };
    const handlePointerUp = () => {
      attractRef.current = false;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = false;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 160);
    camera.position.set(0, 0, size === 'compact' ? 4.4 : 6.9);

    // Subtle Rim & Core Lighting
    const hemiLight = new THREE.HemisphereLight(0xc7ddff, 0x0d0b22, 0.9);
    scene.add(hemiLight);

    const coreLight = new THREE.PointLight(0x5b8cff, 3.4, 14, 2);
    coreLight.position.set(0, 0.5, 0);
    scene.add(coreLight);

    const starTex = createStarTexture();

    // 1. Deep-Space Starfield + Equatorial Nebula Band (only in backdrop / hero)
    const starGroup = new THREE.Group();
    scene.add(starGroup);

    const STAR_COUNT = size === 'compact' ? 90 : isSoftwareGl ? 680 : 1450;
    const starPositions = new Float32Array(STAR_COUNT * 3);
    const starColors = new Float32Array(STAR_COUNT * 3);
    const colWhite = new THREE.Color(0xf1f5ff);
    const colBlue = new THREE.Color(0x5b8cff);
    const colViolet = new THREE.Color(0x9a78ff);

    for (let i = 0; i < STAR_COUNT; i++) {
      const inNebulaBand = i < STAR_COUNT * 0.42;
      const spreadX = inNebulaBand ? 24 : 26;
      const spreadY = inNebulaBand ? 2.4 : 15;
      const x = (Math.random() - 0.5) * spreadX;
      const y = (Math.random() - 0.5) * spreadY + (inNebulaBand ? 0.55 : 0);
      const z = -2 - Math.random() * 24;

      starPositions[i * 3] = x;
      starPositions[i * 3 + 1] = y;
      starPositions[i * 3 + 2] = z;

      const r = Math.random();
      const pick = r < 0.55 ? colWhite : r < 0.85 ? colBlue : colViolet;
      const brightness = inNebulaBand ? 0.65 + Math.random() * 0.35 : 0.75 + Math.random() * 0.25;
      starColors[i * 3] = pick.r * brightness;
      starColors[i * 3 + 1] = pick.g * brightness;
      starColors[i * 3 + 2] = pick.b * brightness;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: size === 'compact' ? 0.08 : 0.14,
      map: starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const starPoints = new THREE.Points(starGeo, starMat);
    starGroup.add(starPoints);

    // 2. Central Volumetric Core Root
    const coreRoot = new THREE.Group();
    if (size === 'backdrop') {
      coreRoot.position.set(0, 0.96, 0);
    }
    scene.add(coreRoot);

    // Outer Indigo/Violet Volumetric Atmospheric Bloom (softly fades to transparent)
    const outerHaloTex = createRadialGlowTexture([
      [0, 'rgba(218, 232, 255, 0.9)'],
      [0.18, 'rgba(130, 168, 255, 0.62)'],
      [0.36, 'rgba(105, 118, 255, 0.34)'],
      [0.6, 'rgba(92, 68, 224, 0.14)'],
      [0.85, 'rgba(40, 38, 120, 0.03)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);
    const outerHaloSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: outerHaloTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.92,
      })
    );
    outerHaloSprite.scale.set(4.1, 4.1, 1);
    coreRoot.add(outerHaloSprite);

    // Crisp Luminous Corona Ring Glow (bright eclipse halo matching omnix-coral-six)
    const coronaTex = createRadialGlowTexture([
      [0, 'rgba(72, 92, 210, 0.04)'],
      [0.34, 'rgba(128, 152, 255, 0.36)'],
      [0.44, 'rgba(228, 240, 255, 0.99)'],
      [0.52, 'rgba(130, 178, 255, 0.85)'],
      [0.68, 'rgba(108, 76, 255, 0.24)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);
    const coronaSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: coronaTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.98,
      })
    );
    coronaSprite.scale.set(1.98, 1.98, 1);
    coreRoot.add(coronaSprite);

    // Inner Cosmic Nebula Sphere (Deep Indigo-Violet swirling plasma + central radiant spark)
    const plasmaGeo = new THREE.SphereGeometry(0.42, 48, 48);
    const plasmaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uBlue: { value: new THREE.Color(0x4d7cff) },
        uViolet: { value: new THREE.Color(0x7c5cff) },
        uEnergy: { value: 0.85 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewDir;
        uniform float uTime;
        uniform float uEnergy;
        void main() {
          vec3 p = position;
          float n = sin(p.x * 6.0 + uTime * 2.1) * cos(p.y * 5.5 - uTime * 1.7) * sin(p.z * 5.2 + uTime * 1.5);
          p += normal * n * 0.04 * uEnergy;
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vPos = p;
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewDir;
        uniform float uTime;
        uniform vec3 uBlue;
        uniform vec3 uViolet;
        uniform float uEnergy;
        void main() {
          float sw1 = sin(vPos.x * 5.5 + uTime * 1.5 + cos(vPos.y * 4.2 - uTime));
          float sw2 = cos(vPos.z * 4.8 - uTime * 1.3 + sin(vPos.x * 3.9 + uTime));
          float swirl = clamp(0.5 + 0.5 * (sw1 * 0.55 + sw2 * 0.45), 0.0, 1.0);
          vec3 deepCore = mix(vec3(0.24, 0.22, 0.58), mix(uViolet, uBlue, swirl), 0.65);
          float ndotv = clamp(dot(vNormal, vViewDir), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 1.85);
          float centerSpark = pow(ndotv, 14.0) * (0.65 + 0.45 * uEnergy);
          vec3 finalCol = deepCore * (0.75 + 0.4 * uEnergy) + vec3(0.75, 0.88, 1.0) * fresnel * 1.15 + vec3(0.92, 0.96, 1.0) * centerSpark;
          gl_FragColor = vec4(finalCol, 0.98);
        }
      `,
      transparent: true,
    });
    const plasmaCore = new THREE.Mesh(plasmaGeo, plasmaMat);
    coreRoot.add(plasmaCore);

    // Inner bright core pinpoint light sprite
    const sparkTex = createRadialGlowTexture([
      [0, 'rgba(255, 255, 255, 1)'],
      [0.24, 'rgba(195, 224, 255, 0.88)'],
      [0.6, 'rgba(110, 145, 255, 0.16)'],
      [1, 'rgba(0, 0, 0, 0)'],
    ]);
    const sparkSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: sparkTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.95,
      })
    );
    sparkSprite.scale.set(0.32, 0.32, 1);
    sparkSprite.position.set(0.01, -0.02, 0.44);
    coreRoot.add(sparkSprite);

    // Soft Subtle Fresnel Mist (no sharp plastic outer sphere edge)
    const glassGeo = new THREE.SphereGeometry(0.7, 48, 48);
    const glassMat = new THREE.ShaderMaterial({
      uniforms: {
        uColorA: { value: new THREE.Color(0x93c5fd) },
        uColorB: { value: new THREE.Color(0xc4b5fd) },
        uEnergy: { value: 0.85 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        uniform float uEnergy;
        void main() {
          float ndotv = clamp(dot(vNormal, vViewDir), 0.0, 1.0);
          float softBand = pow(1.0 - ndotv, 2.2) * smoothstep(0.0, 0.35, ndotv);
          vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * vNormal.y);
          gl_FragColor = vec4(col, clamp(softBand * (0.45 + 0.2 * uEnergy), 0.0, 0.52));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glassShell = new THREE.Mesh(glassGeo, glassMat);
    coreRoot.add(glassShell);

    // 3. Delicate Dotted/Particle Elliptical Orbital Rings + Satellite Nodes
    const orbitGroup = new THREE.Group();
    coreRoot.add(orbitGroup);

    const orbitDots1 = createDottedOrbitRing(1.06, 0.58, 150, 0xd4e2ff, 0.032, 0.62, starTex);
    orbitDots1.rotation.set(0.38, -0.24, 0.68);
    orbitGroup.add(orbitDots1);

    const orbitDots2 = createDottedOrbitRing(1.18, 0.54, 160, 0x9bb6ff, 0.03, 0.52, starTex);
    orbitDots2.rotation.set(-0.46, 0.36, -0.45);
    orbitGroup.add(orbitDots2);

    const orbitDots3 = createDottedOrbitRing(0.98, 0.86, 140, 0xc4b0ff, 0.028, 0.44, starTex);
    orbitDots3.rotation.set(0.82, 0.28, 0.2);
    orbitGroup.add(orbitDots3);

    // Satellite Nodes along the rings
    const nodeGeo = new THREE.SphereGeometry(0.024, 12, 12);
    const nodeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const sat1 = new THREE.Mesh(nodeGeo, nodeMat);
    const sat2 = new THREE.Mesh(nodeGeo, nodeMat);
    const sat3 = new THREE.Mesh(nodeGeo, nodeMat);
    orbitDots1.add(sat1);
    orbitDots2.add(sat2);
    orbitDots3.add(sat3);

    // Orbiting stardust surrounding the core
    const DUST_COUNT = isSoftwareGl ? 90 : 180;
    const dustPositions = new Float32Array(DUST_COUNT * 3);
    const dustColors = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      const r = 1.05 + Math.random() * 1.45;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      dustPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      dustPositions[i * 3 + 1] = r * Math.cos(phi);
      dustPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const pick = i % 3 === 0 ? colBlue : i % 3 === 1 ? colViolet : colWhite;
      dustColors[i * 3] = pick.r;
      dustColors[i * 3 + 1] = pick.g;
      dustColors[i * 3 + 2] = pick.b;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.06,
      map: starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const dustCloud = new THREE.Points(dustGeo, dustMat);
    coreRoot.add(dustCloud);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let smoothSpeed = 0.34;
    let smoothEnergy = 0.78;
    let smoothTiltX = 0;
    let smoothTiltY = 0;
    let smoothCamZ = size === 'compact' ? 4.4 : 6.9;
    let smoothCoreY = size === 'backdrop' ? 0.96 : 0;
    let smoothScale = 1;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const curState = stateRef.current;
      const palette = STATE_PALETTES[curState] ?? STATE_PALETTES.IDLE;
      const motionMult = prefersReducedMotion ? 0.16 : 1;
      const attractBoost = attractRef.current ? 0.65 : 0;

      smoothSpeed = THREE.MathUtils.damp(smoothSpeed, palette.speed + attractBoost, 4.0, dt);
      const targetEnergy =
        palette.energyBoost +
        voiceRef.current * 0.7 +
        pulseBoostRef.current * 0.55 +
        attractBoost * 0.5;
      smoothEnergy = THREE.MathUtils.damp(smoothEnergy, targetEnergy, 5.2, dt);
      pulseBoostRef.current = THREE.MathUtils.damp(pulseBoostRef.current, 0, 3.5, dt);

      elapsed += dt * smoothSpeed * motionMult;

      // Zoom / subtle camera & position choreography
      const targetCamZ =
        size === 'compact'
          ? 4.4
          : subtleRef.current
          ? 7.5
          : activeZoomRef.current
          ? 4.65
          : 6.9;
      const targetCoreY =
        size !== 'backdrop'
          ? 0
          : subtleRef.current
          ? 1.55
          : activeZoomRef.current
          ? 0.55
          : 0.96;
      const targetScale =
        subtleRef.current
          ? 0.62
          : activeZoomRef.current
          ? 1.28
          : attractRef.current
          ? 1.09
          : 1.0;

      smoothCamZ = THREE.MathUtils.damp(smoothCamZ, targetCamZ, 4.2, dt);
      smoothCoreY = THREE.MathUtils.damp(smoothCoreY, targetCoreY, 4.2, dt);
      smoothScale = THREE.MathUtils.damp(smoothScale, targetScale, 4.5, dt);

      camera.position.z = smoothCamZ;

      _targetBlue.setHex(palette.blueHex);
      _targetViolet.setHex(palette.violetHex);

      plasmaMat.uniforms.uTime.value = now * 0.001 * smoothSpeed;
      plasmaMat.uniforms.uEnergy.value = smoothEnergy;
      plasmaMat.uniforms.uBlue.value.lerp(_targetBlue, 0.08);
      plasmaMat.uniforms.uViolet.value.lerp(_targetViolet, 0.08);
      glassMat.uniforms.uEnergy.value = smoothEnergy;

      coreLight.color.lerp(_targetBlue, 0.08);
      coreLight.intensity = 2.8 + smoothEnergy * 1.45 + Math.sin(now * 0.0025) * 0.35;

      const opacityFactor = themeRef.current === 'light' ? 0.55 : subtleRef.current ? 0.65 : 1.0;
      outerHaloSprite.material.opacity = 0.92 * opacityFactor;
      coronaSprite.material.opacity = 0.95 * opacityFactor;

      const breath =
        (1 +
          Math.sin(now * 0.0016) * palette.breathAmp * motionMult +
          voiceRef.current * 0.05 +
          pulseBoostRef.current * 0.04) *
        smoothScale;
      coreRoot.scale.setScalar(breath);
      coreRoot.position.y = smoothCoreY;

      // Move to steer parallax
      const targetTiltX = pointerTargetRef.current.y * 0.22 * motionMult;
      const targetTiltY = pointerTargetRef.current.x * 0.28 * motionMult;
      smoothTiltX = THREE.MathUtils.damp(smoothTiltX, targetTiltX, 4.2, dt);
      smoothTiltY = THREE.MathUtils.damp(smoothTiltY, targetTiltY, 4.2, dt);

      camera.position.x = smoothTiltY * 0.55;
      camera.position.y = -smoothTiltX * 0.35;
      camera.lookAt(0, 0.14, 0);

      starGroup.rotation.y = elapsed * 0.02 + smoothTiltY * 0.08;
      starGroup.rotation.x = smoothTiltX * 0.05;

      coreRoot.rotation.x = smoothTiltX * 0.45;
      coreRoot.rotation.y = elapsed * 0.18 + smoothTiltY * 0.55;

      plasmaCore.rotation.y = elapsed * 0.5;
      orbitDots1.rotation.z = 0.68 + elapsed * 0.35;
      orbitDots2.rotation.z = -0.45 - elapsed * 0.28;
      orbitDots3.rotation.z = 0.2 + elapsed * 0.22;

      const s1 = elapsed * 1.3;
      sat1.position.set(Math.cos(s1) * 1.06, Math.sin(s1) * 0.58, 0);
      const s2 = -elapsed * 1.05 + 2.1;
      sat2.position.set(Math.cos(s2) * 1.18, Math.sin(s2) * 0.54, 0);
      const s3 = elapsed * 0.9 + 4.2;
      sat3.position.set(Math.cos(s3) * 0.98, Math.sin(s3) * 0.86, 0);

      dustCloud.rotation.y = -elapsed * 0.14;
      dustCloud.rotation.x = Math.sin(elapsed * 0.2) * 0.08;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
    });
    ro.observe(container);

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      envTexture.dispose();
      starTex.dispose();
      outerHaloTex.dispose();
      coronaTex.dispose();
      sparkTex.dispose();
      starGeo.dispose();
      starMat.dispose();
      plasmaGeo.dispose();
      plasmaMat.dispose();
      glassGeo.dispose();
      glassMat.dispose();
      orbitDots1.geometry.dispose();
      (orbitDots1.material as THREE.Material).dispose();
      orbitDots2.geometry.dispose();
      (orbitDots2.material as THREE.Material).dispose();
      orbitDots3.geometry.dispose();
      (orbitDots3.material as THREE.Material).dispose();
      nodeGeo.dispose();
      nodeMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [size]);

  const handleInteraction = () => {
    pulseBoostRef.current = 1.0;
    onPulseClick?.();
  };

  const containerClass =
    size === 'backdrop'
      ? 'fixed inset-0 z-0 h-full w-full select-none'
      : size === 'compact'
      ? 'relative h-24 w-24 sm:h-28 sm:w-28 select-none cursor-pointer'
      : 'relative h-[260px] w-[260px] sm:h-[340px] sm:w-[340px] lg:h-[380px] lg:w-[380px] select-none cursor-pointer';

  return (
    <div
      data-testid="omnix-core"
      data-core-state={activityState}
      onClick={handleInteraction}
      className={containerClass}
      title="Move to steer · Hold to attract · Click the core"
    >
      {webglFallback ? (
        <div
          className={`flex h-full w-full items-center justify-center ${
            size === 'backdrop'
              ? theme === 'light'
                ? 'bg-[radial-gradient(circle_at_50%_38%,rgba(77,124,255,0.22),transparent_55%)]'
                : 'bg-[radial-gradient(circle_at_50%_38%,rgba(77,124,255,0.28),rgba(139,92,246,0.12)_35%,#05060b_70%)]'
              : 'rounded-full'
          }`}
        >
          <svg viewBox="0 0 240 240" className="h-64 w-64">
            <defs>
              <radialGradient id="coreCorona" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#6c63ff" stopOpacity="0.6" />
                <stop offset="55%" stopColor="#e0ecff" stopOpacity="0.95" />
                <stop offset="72%" stopColor="#4d7cff" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#05060b" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="120" cy="120" r="88" fill="url(#coreCorona)" />
            <ellipse
              cx="120"
              cy="120"
              rx="104"
              ry="42"
              transform="rotate(-24 120 120)"
              fill="none"
              stroke="#c7d8ff"
              strokeOpacity="0.65"
              strokeDasharray="2 5"
              strokeWidth="1.5"
            />
            <ellipse
              cx="120"
              cy="120"
              rx="46"
              ry="104"
              transform="rotate(-28 120 120)"
              fill="none"
              stroke="#9bb6ff"
              strokeOpacity="0.55"
              strokeDasharray="2 5"
              strokeWidth="1.5"
            />
          </svg>
        </div>
      ) : (
        <div ref={mountRef} className="h-full w-full" />
      )}
    </div>
  );
}
