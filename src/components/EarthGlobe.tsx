import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { EarthquakeEvent, StationLink } from '../types/seismic';
import {
  createGraticuleGeometry,
  createGreatCircleCurve,
  createPlaceholderEarthTextures,
  createSeismicContourHatchGeometry,
  latLonToVec3,
} from '../utils/earthGeometry';
import { GLOBAL_SEISMIC_STATIONS, SEVERITY_PALETTE } from '../utils/seismicPhysics';
import { useI18n } from '../i18n';

export type EarthRenderMode = 'night' | 'day-night';

export interface EarthGlobeProps {
  events: EarthquakeEvent[];
  selectedEvent: EarthquakeEvent | null;
  stationLinks: StationLink[];
  onSelectEvent: (event: EarthquakeEvent) => void;
  onUserInteract?: () => void;
  autoRotate: boolean;
  cameraMode: 'global' | 'closeup';
  earthMode: EarthRenderMode;
  focusNonce: number;
  resetNonce: number;
  showGrid?: boolean;
  isCompact?: boolean;
}

interface SinglePulseAnim {
  material: THREE.ShaderMaterial;
  phase: number;
  speed: number;
}

interface PulseDotAnim {
  mesh: THREE.Mesh;
  points: THREE.Vector3[];
  speed: number;
  offset: number;
}

interface DebrisAnim {
  points: THREE.Points;
  basePositions: Float32Array;
  phase: number;
}

const GLOBE_RADIUS = 1.0;
const SURFACE_OVERLAY_RADIUS = 1.008;

// Orbital sun direction for Day-Night mode & upper-right cyan crescent for Night mode
const SUN_DIR_WORLD = new THREE.Vector3(0.68, 0.34, 0.65).normalize();
const NIGHT_RIM_VIEW_DIR = new THREE.Vector3(0.55, 0.74, 0.36).normalize();

const _upVec = new THREE.Vector3(0, 0, 1);
const _tempNormal = new THREE.Vector3();
const _tempQuat = new THREE.Quaternion();
const _tempPos = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    // If probing itself fails, treat the device as unable to run the hardware
    // path rather than pretending WebGL works and crashing the whole app.
    return true;
  }
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material.dispose();
      }
    }
  });
}

function createHairlinePulseMaterial(color: THREE.Color, intensity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: color.clone() },
      uProgress: { value: 0 },
      uIntensity: { value: intensity },
    },
    vertexShader: `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vLocal;
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uIntensity;

      void main() {
        float dist = length(vLocal);
        if (dist > 1.0) discard;

        // Smooth ease-out expansion from small core to outer radius
        float radius = mix(0.08, 0.96, 1.0 - pow(1.0 - uProgress, 2.2));

        // Constant screen-space ~1.2px hairline regardless of zoom or ring scale
        float px = max(fwidth(dist), 0.0035);
        float d = abs(dist - radius);

        float coreLine = 1.0 - smoothstep(px * 0.4, px * 1.35, d);
        float softHalo = (1.0 - smoothstep(px * 0.7, px * 3.0, d)) * 0.26;

        float fadeIn = smoothstep(0.0, 0.14, uProgress);
        float fadeOut = pow(1.0 - uProgress, 1.7);
        float alpha = (coreLine + softHalo) * fadeIn * fadeOut * uIntensity;

        if (alpha < 0.004) discard;
        vec3 col = mix(uColor, vec3(1.0), coreLine * 0.3);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

export function EarthGlobe({
  events,
  selectedEvent,
  stationLinks,
  onSelectEvent,
  onUserInteract,
  autoRotate,
  cameraMode,
  earthMode,
  focusNonce,
  resetNonce,
  showGrid = false,
  isCompact = false,
}: EarthGlobeProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredInfo, setHoveredInfo] = useState<{
    event: EarthquakeEvent;
    x: number;
    y: number;
  } | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [contextTimeout, setContextTimeout] = useState(false);
  const [renderError, setRenderError] = useState(false);
  // Defer the heavy WebGL scene build to an idle slot so the first paint and
  // menu clicks are never blocked by globe initialization.
  const [sceneReady, setSceneReady] = useState(false);

  const onSelectRef = useRef(onSelectEvent);
  onSelectRef.current = onSelectEvent;
  const onUserInteractRef = useRef(onUserInteract);
  onUserInteractRef.current = onUserInteract;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const earthModeRef = useRef<EarthRenderMode>(earthMode);
  earthModeRef.current = earthMode;
  const isCompactRef = useRef(isCompact);
  isCompactRef.current = isCompact;

  const sceneBundleRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    earthGroup: THREE.Group;
    graticuleGroup: THREE.Group;
    epicenterGroup: THREE.Group;
    arcsGroup: THREE.Group;
    earthShaderMat: THREE.ShaderMaterial;
    innerAtmoMat: THREE.ShaderMaterial;
    outerAtmoMat: THREE.ShaderMaterial;
    modeMixCurrent: number;
    singlePulses: SinglePulseAnim[];
    pulses: PulseDotAnim[];
    debris: DebrisAnim[];
    hitMeshes: THREE.Mesh[];
    flyTarget: THREE.Vector3 | null;
    flyActive: boolean;
    isSoftwareGl: boolean;
  } | null>(null);

  // Kick off the heavy scene setup in an idle slot so the initial render and
  // user input stay responsive while data is still loading.
  useEffect(() => {
    const start = () => setSceneReady(true);
    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(start, { timeout: 500 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timeoutId = window.setTimeout(start, 80);
    return () => window.clearTimeout(timeoutId);
  }, []);

  // One-time WebGL + Real NASA 2K/4K Satellite Earth setup
  useEffect(() => {
    if (!sceneReady) return;
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(
      isCompactRef.current ? 42 : 38,
      width / height,
      0.1,
      140,
    );
    // Start facing Asia/Pacific (Japan, China, India, SE Asia)
    latLonToVec3(26, 98, isCompactRef.current ? 2.85 : 2.92, camera.position);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      // No WebGL available: render a static fallback instead of crashing the app.
      setRenderError(true);
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Tuned for the unified ACES + sRGB pipeline so the night globe keeps the
    // deep, dark command-center mood it had before the color pipeline fix.
    renderer.toneMappingExposure = 0.65;
    // Render at native HiDPI/Retina resolution. Mobile keeps a slightly lower
    // cap than desktop to stay within phone GPU budgets while still being sharp.
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isCompactRef.current ? 2.5 : 3),
    );
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    // 4K textures only on desktop GPUs; compact/mobile views always use the 2K
    // tier so a phone never has to hold 4096x2048 RGB(A) textures plus mipmaps.
    const supportsHd = !isCompactRef.current && renderer.capabilities.maxTextureSize >= 8192;

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.38;
    controls.maxDistance = 4.6;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.8;
    controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
    controls.autoRotateSpeed = 0.28;

    const earthGroup = new THREE.Group();
    scene.add(earthGroup);

    // Lightweight placeholder textures while the real WebP satellite maps decode.
    // (The detailed procedural generator costs hundreds of ms on phones.)
    const fallback = createPlaceholderEarthTextures(maxAnisotropy);
    const loadedSatelliteTextures: THREE.Texture[] = [];

    const initialModeMix = earthModeRef.current === 'day-night' ? 1.0 : 0.0;

    // 1. Unified Real NASA 8K Satellite Earth Shader (Night Black Marble <-> Real Day-Night Terminator)
    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 128, 96);
    const earthShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uDayMap: { value: fallback.albedoMap },
        uNightMap: { value: fallback.nightLightsMap },
        uNormalMap: { value: fallback.bumpMap },
        uSpecularMap: { value: fallback.roughnessMap },
        uSunDir: { value: SUN_DIR_WORLD.clone() },
        uRimViewDir: { value: NIGHT_RIM_VIEW_DIR.clone() },
        uModeMix: { value: initialModeMix }, // 0 = Night Orbital (Black Marble), 1 = Real Day-Night Terminator
        uHasNormalMap: { value: 0.0 },
        uHasSpecularMap: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uDayMap;
        uniform sampler2D uNightMap;
        uniform sampler2D uNormalMap;
        uniform sampler2D uSpecularMap;
        uniform vec3 uSunDir;
        uniform vec3 uRimViewDir;
        uniform float uModeMix;
        uniform float uHasNormalMap;
        uniform float uHasSpecularMap;

        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec3 vViewNormal;
        varying vec3 vViewDir;

        // Perturb world normal using real NASA tangent-space earth_normal_2048.jpg
        vec3 computePerturbedNormal(vec3 N, vec2 uv) {
          if (uHasNormalMap < 0.5) return N;
          vec3 mapN = texture2D(uNormalMap, uv, -0.5).xyz * 2.0 - 1.0;
          mapN.xy *= 1.05;
          vec3 up = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 T = normalize(cross(up, N));
          vec3 B = cross(N, T);
          return normalize(T * mapN.x + B * mapN.y + N * mapN.z);
        }

        // Crisp 5-tap unsharp mask on 8K satellite textures to eliminate curved-surface mip softening
        vec3 sampleSharp(sampler2D tex, vec2 uv, float lodBias, float amount) {
          vec3 c = texture2D(tex, uv, lodBias).rgb;
          vec2 d = vec2(1.0 / 4096.0, 1.0 / 2048.0);
          vec3 blur = (
            texture2D(tex, uv + vec2(d.x, 0.0), lodBias).rgb +
            texture2D(tex, uv - vec2(d.x, 0.0), lodBias).rgb +
            texture2D(tex, uv + vec2(0.0, d.y), lodBias).rgb +
            texture2D(tex, uv - vec2(0.0, d.y), lodBias).rgb
          ) * 0.25;
          return clamp(c + (c - blur) * amount, 0.0, 1.6);
        }

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 perturbedN = computePerturbedNormal(N, vUv);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);

          // Sample 8K Day & Night maps with negative mipmap LOD bias + subtle unsharp enhancement
          vec3 dayTex = sampleSharp(uDayMap, vUv, -0.7, 0.42);
          vec3 nightTex = sampleSharp(uNightMap, vUv, -0.85, 0.55);
          float waterMask = uHasSpecularMap > 0.5
            ? texture2D(uSpecularMap, vUv, -0.5).r
            : (1.0 - texture2D(uSpecularMap, vUv).r);

          // =================================================================
          // MODE A (uModeMix = 0): REAL NASA 8K BLACK MARBLE NIGHT ORBITAL EARTH
          // =================================================================
          float viewNdv = clamp(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0, 1.0);
          float nightCrescent = smoothstep(-0.35, 0.85, dot(normalize(vViewNormal), normalize(uRimViewDir)));
          float nightRimLight = pow(1.0 - viewNdv, 2.2) * (0.25 + nightCrescent * 0.95);

          float dayLuma = dot(dayTex, vec3(0.299, 0.587, 0.114));
          vec3 deepOcean = vec3(0.006, 0.032, 0.115) + vec3(0.012, 0.062, 0.165) * (0.32 + nightCrescent * 0.68);
          vec3 deepLand = vec3(0.012, 0.044, 0.13) + dayTex * vec3(0.09, 0.15, 0.29);
          vec3 nightBase = mix(deepLand, deepOcean, waterMask);

          float nightRelief = 0.76 + 0.36 * clamp(dot(perturbedN, normalize(vec3(0.55, 0.72, 0.42))), 0.0, 1.0);
          nightBase *= nightRelief;
          nightBase += vec3(0.04, 0.24, 0.54) * nightRimLight * (0.45 + waterMask * 0.35);

          // Razor-sharp 8K NASA VIIRS golden-white city pinpoints
          float cityLuma = dot(nightTex, vec3(0.3, 0.59, 0.11));
          vec3 boostedLights = pow(max(nightTex, vec3(0.0)), vec3(0.86)) * 1.58;
          boostedLights += vec3(1.0, 0.9, 0.68) * smoothstep(0.4, 0.92, cityLuma) * 0.65;
          float cityMask = smoothstep(0.028, 0.12, cityLuma) * (1.0 - waterMask * 0.85);
          vec3 nightFinal = nightBase + boostedLights * cityMask;

          // =================================================================
          // MODE B (uModeMix = 1): REAL NASA 8K BLUE MARBLE DAY-NIGHT TERMINATOR
          // =================================================================
          float sunDotGeom = dot(N, sunDir);
          float sunDotRelief = dot(perturbedN, sunDir);
          float diffuse = max(sunDotRelief, 0.0);
          float dayFactor = smoothstep(-0.14, 0.18, sunDotGeom);

          // Crisp true-color orbital sunlight with vibrant ocean & continent contrast
          vec3 sunlitSurface = dayTex * (0.04 + diffuse * 1.38);

          // Solar specular glint strictly on real oceans
          vec3 H = normalize(sunDir + V);
          float specAngle = max(dot(perturbedN, H), 0.0);
          float oceanSpec = pow(specAngle, 52.0) * waterMask * smoothstep(0.0, 0.25, sunDotGeom);
          sunlitSurface += vec3(0.94, 0.97, 1.0) * oceanSpec * 0.54;

          // Subtle Rayleigh atmospheric aerial perspective on sunlit horizon
          float limbFactor = pow(1.0 - viewNdv, 3.2) * dayFactor;
          sunlitSurface = mix(sunlitSurface, vec3(0.28, 0.60, 0.98), limbFactor * 0.38);

          // Subtle sunset twilight scatter along solar terminator
          float terminatorBand = exp(-pow((sunDotGeom + 0.02) / 0.10, 2.0));
          vec3 twilightTint = vec3(0.96, 0.42, 0.16) * terminatorBand * 0.18 * (0.6 + dayLuma * 0.6);

          // Dark night hemisphere reveals 8K NASA Black Marble city lights
          vec3 darkHemisphere = dayTex * vec3(0.018, 0.036, 0.085) + boostedLights * cityMask * 1.2;

          vec3 dayNightFinal = mix(darkHemisphere, sunlitSurface, dayFactor) + twilightTint;

          vec3 finalColor = mix(nightFinal, dayNightFinal, uModeMix);
          gl_FragColor = vec4(finalColor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const earthMesh = new THREE.Mesh(earthGeo, earthShaderMat);
    earthGroup.add(earthMesh);

    // 2. Inner Atmospheric Limb Scattering (R = 1.015)
    const innerAtmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.015, 96, 72);
    const innerAtmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: SUN_DIR_WORLD.clone() },
        uRimViewDir: { value: NIGHT_RIM_VIEW_DIR.clone() },
        uModeMix: { value: initialModeMix },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldNormal;
        void main() {
          vNormalView = normalize(normalMatrix * normal);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uRimViewDir;
        uniform float uModeMix;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldNormal;

        void main() {
          float ndv = clamp(dot(normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          float sharpRim = pow(1.0 - ndv, 4.8);
          float softRim = pow(1.0 - ndv, 2.5);

          float nightCrescent = smoothstep(-0.35, 0.75, dot(normalize(vNormalView), normalize(uRimViewDir)));
          vec3 nightCol = mix(vec3(0.01, 0.48, 0.78), vec3(0.10, 0.94, 1.0), nightCrescent * 0.85 + sharpRim * 0.35);
          float nightAlpha = sharpRim * (0.44 + nightCrescent * 0.95) + softRim * nightCrescent * 0.16;

          float sunDot = dot(normalize(vWorldNormal), normalize(uSunDir));
          float dayWeight = smoothstep(-0.35, 0.48, sunDot);
          vec3 dayCol = mix(vec3(0.14, 0.42, 0.88), vec3(0.45, 0.78, 1.0), dayWeight);
          float dayAlpha = sharpRim * (0.10 + dayWeight * 0.80) + softRim * dayWeight * 0.18;

          vec3 col = mix(nightCol, dayCol, uModeMix);
          float alpha = mix(nightAlpha, dayAlpha, uModeMix);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const innerAtmoMesh = new THREE.Mesh(innerAtmoGeo, innerAtmoMat);
    innerAtmoMesh.renderOrder = 2;
    earthGroup.add(innerAtmoMesh);

    // 4. Outer Orbital Rayleigh Halo (R = 1.050, BackSide)
    const outerAtmoGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.050, 96, 72);
    const outerAtmoMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: SUN_DIR_WORLD.clone() },
        uRimViewDir: { value: NIGHT_RIM_VIEW_DIR.clone() },
        uModeMix: { value: initialModeMix },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldNormal;
        void main() {
          vNormalView = normalize(normalMatrix * normal);
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uRimViewDir;
        uniform float uModeMix;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vWorldNormal;

        void main() {
          float ndv = clamp(dot(-normalize(vNormalView), normalize(vViewDir)), 0.0, 1.0);
          float glow = pow(clamp(0.68 - ndv, 0.0, 1.0), 3.8);

          float nightCrescent = smoothstep(-0.45, 0.72, dot(normalize(vNormalView), normalize(uRimViewDir)));
          vec3 nightCol = mix(vec3(0.02, 0.38, 0.72), vec3(0.0, 0.9, 1.0), nightCrescent);
          float nightAlpha = glow * (0.34 + nightCrescent * 0.85);

          float sunDot = dot(normalize(vWorldNormal), normalize(uSunDir));
          float dayWeight = smoothstep(-0.4, 0.55, sunDot);
          vec3 dayCol = mix(vec3(0.08, 0.28, 0.72), vec3(0.32, 0.72, 1.0), dayWeight);
          float dayAlpha = glow * (0.14 + dayWeight * 0.85);

          vec3 col = mix(nightCol, dayCol, uModeMix);
          float alpha = mix(nightAlpha, dayAlpha, uModeMix);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const outerAtmoMesh = new THREE.Mesh(outerAtmoGeo, outerAtmoMat);
    outerAtmoMesh.renderOrder = 2;
    earthGroup.add(outerAtmoMesh);

    // Load locally bundled NASA satellite textures as WebP asynchronously (zero CORS / zero 404).
    // 4K tier for high-resolution GPUs, 2K tier otherwise; WebP keeps the payload ~8x smaller than 8K JPEG.
    const loader = new THREE.TextureLoader();
    let disposed = false;

    const loadLocalSatTex = (
      url: string,
      isColor: boolean,
      onReady: (tex: THREE.Texture) => void,
    ) => {
      loader.load(
        url,
        (tex) => {
          if (disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.anisotropy = maxAnisotropy;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;
          loadedSatelliteTextures.push(tex);
          onReady(tex);
        },
        undefined,
        () => {
          console.warn('[EarthGlobe] texture failed to load:', url);
        },
      );
    };

    const dayUrl = supportsHd ? '/textures/earth/earth_day_8k.webp' : '/textures/earth/earth_day.webp';
    const nightUrl = supportsHd ? '/textures/earth/earth_night_8k.webp' : '/textures/earth/earth_night.webp';

    loadLocalSatTex(dayUrl, true, (tex) => {
      earthShaderMat.uniforms.uDayMap.value = tex;
    });
    loadLocalSatTex(nightUrl, true, (tex) => {
      earthShaderMat.uniforms.uNightMap.value = tex;
    });
    loadLocalSatTex('/textures/earth/earth_normal.webp', false, (tex) => {
      earthShaderMat.uniforms.uNormalMap.value = tex;
      earthShaderMat.uniforms.uHasNormalMap.value = 1.0;
    });
    loadLocalSatTex('/textures/earth/earth_specular.webp', false, (tex) => {
      earthShaderMat.uniforms.uSpecularMap.value = tex;
      earthShaderMat.uniforms.uHasSpecularMap.value = 1.0;
    });

    // 4. Optional Lat/Long Coordinate Graticule (hidden by default)
    const graticuleGroup = new THREE.Group();
    const { regular: gratRegGeo, major: gratMajGeo } = createGraticuleGeometry(GLOBE_RADIUS * 1.005);
    const gratRegMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const gratMajMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    graticuleGroup.add(new THREE.LineSegments(gratRegGeo, gratRegMat));
    graticuleGroup.add(new THREE.LineSegments(gratMajGeo, gratMajMat));
    graticuleGroup.visible = showGrid;
    earthGroup.add(graticuleGroup);

    // 6. Real Global FDSN Station nodes (InstancedMesh)
    const stationGeo = new THREE.OctahedronGeometry(0.0055, 0);
    const stationMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.62,
    });
    const stationInstanced = new THREE.InstancedMesh(
      stationGeo,
      stationMat,
      GLOBAL_SEISMIC_STATIONS.length,
    );
    const dummy = new THREE.Object3D();
    GLOBAL_SEISMIC_STATIONS.forEach((st, idx) => {
      latLonToVec3(st.latitude, st.longitude, SURFACE_OVERLAY_RADIUS, dummy.position);
      dummy.lookAt(0, 0, 0);
      dummy.updateMatrix();
      stationInstanced.setMatrixAt(idx, dummy.matrix);
    });
    stationInstanced.instanceMatrix.needsUpdate = true;
    stationInstanced.computeBoundingSphere();
    earthGroup.add(stationInstanced);

    // 7. Crisp Deep-Space Starfield + Diagonal Milky Way Star Band
    const bgStarCount = 1800;
    const mwStarCount = 1500;
    const totalStars = bgStarCount + mwStarCount;
    const starPos = new Float32Array(totalStars * 3);
    const starColors = new Float32Array(totalStars * 3);

    let sSeed = 918273;
    const rand = () => {
      sSeed = (Math.imul(sSeed, 1664525) + 1013904223) >>> 0;
      return sSeed / 4294967296;
    };

    for (let i = 0; i < bgStarCount; i++) {
      const r = 20 + rand() * 36;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const b = 0.45 + Math.pow(rand(), 2.2) * 0.55;
      const tint = rand();
      starColors[i * 3] = b * (tint > 0.7 ? 1.0 : 0.86);
      starColors[i * 3 + 1] = b * (tint > 0.7 ? 0.96 : 0.92);
      starColors[i * 3 + 2] = b;
    }

    const bandAxis = new THREE.Vector3(0.62, -0.58, 0.52).normalize();
    const uAxis = new THREE.Vector3(1, 0, 0).cross(bandAxis).normalize();
    const vAxis = bandAxis.clone().cross(uAxis).normalize();
    const mwDir = new THREE.Vector3();

    for (let i = 0; i < mwStarCount; i++) {
      const idx = bgStarCount + i;
      const r = 24 + rand() * 28;
      const lon = rand() * Math.PI * 2;
      const u1 = Math.max(0.0001, rand());
      const spread = Math.sqrt(-2 * Math.log(u1)) * Math.cos(rand() * Math.PI * 2) * 0.14;
      mwDir
        .copy(uAxis)
        .multiplyScalar(Math.cos(lon))
        .addScaledVector(vAxis, Math.sin(lon))
        .addScaledVector(bandAxis, spread)
        .normalize();

      starPos[idx * 3] = mwDir.x * r;
      starPos[idx * 3 + 1] = mwDir.y * r;
      starPos[idx * 3 + 2] = mwDir.z * r;

      const b = 0.28 + Math.pow(rand(), 2.6) * 0.72;
      starColors[idx * 3] = b * 0.85;
      starColors[idx * 3 + 1] = b * 0.91;
      starColors[idx * 3 + 2] = b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      vertexColors: true,
      size: 0.085,
      transparent: true,
      opacity: 0.88,
      sizeAttenuation: true,
      depthWrite: false,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    const epicenterGroup = new THREE.Group();
    const arcsGroup = new THREE.Group();
    earthGroup.add(epicenterGroup);
    earthGroup.add(arcsGroup);

    const bundle = {
      scene,
      camera,
      controls,
      earthGroup,
      graticuleGroup,
      epicenterGroup,
      arcsGroup,
      earthShaderMat,
      innerAtmoMat,
      outerAtmoMat,
      modeMixCurrent: initialModeMix,
      singlePulses: [] as SinglePulseAnim[],
      pulses: [] as PulseDotAnim[],
      debris: [] as DebrisAnim[],
      hitMeshes: [] as THREE.Mesh[],
      flyTarget: null as THREE.Vector3 | null,
      flyActive: false,
      isSoftwareGl,
    };
    sceneBundleRef.current = bundle;

    const onControlStart = () => {
      bundle.flyActive = false;
      bundle.flyTarget = null;
    };
    controls.addEventListener('start', onControlStart);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycasting for epicenter hover & click + manual drag/zoom detection
    const raycaster = new THREE.Raycaster();

    // Reject picks that land on the far side of the globe (hidden behind it).
    const pickFrontEvent = (hits: THREE.Intersection[]): EarthquakeEvent | undefined => {
      const camDir = camera.position.clone().normalize();
      for (const hit of hits) {
        const facing = hit.point.clone().normalize().dot(camDir);
        if (facing <= 0.05) continue;
        const eq = hit.object.userData.event as EarthquakeEvent | undefined;
        if (eq) return eq;
      }
      return undefined;
    };
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let pointerDownType = 'mouse';
    let isPointerDown = false;
    let notifiedDragThisGesture = false;
    let lastHoverCheck = 0;

    const getCanvasPointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      return rect;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      pointerDownType = e.pointerType;
      isPointerDown = true;
      notifiedDragThisGesture = false;
    };

    const onPointerUp = (e: PointerEvent) => {
      isPointerDown = false;
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      // Fingers wander more than a mouse cursor; allow a wider tap tolerance.
      const touchTap = pointerDownType === 'touch' || e.pointerType === 'touch';
      if (Math.hypot(dx, dy) > (touchTap ? 12 : 6)) return;

      getCanvasPointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(bundle.hitMeshes, false);
      const eq = pickFrontEvent(hits);
      if (eq) {
        onSelectRef.current(eq);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isPointerDown && !notifiedDragThisGesture) {
        const dx = e.clientX - pointerDownPos.x;
        const dy = e.clientY - pointerDownPos.y;
        if (Math.hypot(dx, dy) > 4) {
          notifiedDragThisGesture = true;
          bundle.flyActive = false;
          bundle.flyTarget = null;
          onUserInteractRef.current?.();
        }
      }

      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;

      const rect = getCanvasPointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(bundle.hitMeshes, false);
      const eq = pickFrontEvent(hits);
      if (eq) {
        renderer.domElement.style.cursor = 'pointer';
        setHoveredInfo({
          event: eq,
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
        return;
      }
      renderer.domElement.style.cursor = 'grab';
      setHoveredInfo(null);
    };

    const onPointerLeave = () => {
      isPointerDown = false;
      renderer.domElement.style.cursor = 'default';
      setHoveredInfo(null);
    };

    const onWheel = () => {
      bundle.flyActive = false;
      bundle.flyTarget = null;
      onUserInteractRef.current?.();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });


    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 1);
        const h = Math.max(Math.floor(entry.contentRect.height), 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // Animation loop with software-WebGL fence pacing
    const timer = new THREE.Timer();
    let frameId = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let attempts = 0;
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        attempts += 1;
        // Bounded wait: a driver that never signals must not wake us at 200Hz.
        if (attempts > 200) {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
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
      // Skip all GPU work while the canvas is hidden (another mobile tab is
      // active, or the page is backgrounded); resume with a cheap timeout.
      if (document.hidden || container.clientWidth === 0 || container.clientHeight === 0) {
        frameId = window.setTimeout(tick, 250);
        return;
      }
      timer.update();
      const delta = Math.min(timer.getDelta(), 0.1);
      const elapsed = timer.getElapsed();

      // Smoothly transition between Night Orbital (0) and Real Day-Night Terminator (1)
      const targetMix = earthModeRef.current === 'day-night' ? 1.0 : 0.0;
      if (Math.abs(bundle.modeMixCurrent - targetMix) > 0.001) {
        bundle.modeMixCurrent = THREE.MathUtils.damp(bundle.modeMixCurrent, targetMix, 5.2, delta);
        bundle.earthShaderMat.uniforms.uModeMix.value = bundle.modeMixCurrent;
        bundle.innerAtmoMat.uniforms.uModeMix.value = bundle.modeMixCurrent;
        bundle.outerAtmoMat.uniforms.uModeMix.value = bundle.modeMixCurrent;
      }

      // Smooth exponential camera fly-to
      if (bundle.flyActive && bundle.flyTarget) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, bundle.flyTarget.x, 4.2, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, bundle.flyTarget.y, 4.2, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, bundle.flyTarget.z, 4.2, delta);
        if (camera.position.distanceTo(bundle.flyTarget) < 0.015) {
          bundle.flyActive = false;
        }
      }

      controls.autoRotate = !isSoftwareGl && autoRotateRef.current && !bundle.flyActive;
      controls.update();

      // Advance ultra-thin single-ring slow pulses
      for (let i = 0; i < bundle.singlePulses.length; i++) {
        const sp = bundle.singlePulses[i];
        sp.material.uniforms.uProgress.value = (elapsed * sp.speed + sp.phase) % 1;
      }

      // Seismic telemetry pulse beads along station arcs
      for (let i = 0; i < bundle.pulses.length; i++) {
        const p = bundle.pulses[i];
        const t = (elapsed * p.speed + p.offset) % 1;
        const idxFloat = t * (p.points.length - 1);
        const i0 = Math.floor(idxFloat);
        const i1 = Math.min(i0 + 1, p.points.length - 1);
        const frac = idxFloat - i0;
        p.mesh.position.lerpVectors(p.points[i0], p.points[i1], frac);
      }

      // Delicate drifting particle debris around selected epicenter
      for (let i = 0; i < bundle.debris.length; i++) {
        const d = bundle.debris[i];
        const posAttr = d.points.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const base = d.basePositions;
        for (let j = 0; j < base.length; j += 3) {
          const pIdx = j / 3;
          const drift = (elapsed * 0.3 + d.phase + pIdx * 0.13) % 1;
          arr[j] = base[j] * (1 + drift * 0.3);
          arr[j + 1] = base[j + 1] * (1 + drift * 0.3);
          arr[j + 2] = base[j + 2] + drift * 0.09;
        }
        posAttr.needsUpdate = true;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    // Pause the render loop while the GPU context is lost, and give the browser
    // a bounded window to restore it before offering a full reload.
    let contextTimer = 0;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      contextTimer = window.setTimeout(() => setContextTimeout(true), 8000);
    };
    const onContextRestored = () => {
      setContextLost(false);
      setContextTimeout(false);
      window.clearTimeout(contextTimer);
      frameId = requestAnimationFrame(tick);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.clearTimeout(contextTimer);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      fallback.albedoMap.dispose();
      fallback.bumpMap.dispose();
      fallback.roughnessMap.dispose();
      fallback.nightLightsMap.dispose();
      fallback.cloudsMap.dispose();
      loadedSatelliteTextures.forEach((t) => t.dispose());
      disposeObject3D(scene);
      renderer.dispose();
      // Release the GPU context immediately instead of waiting for GC; repeated
      // mount/unmount cycles otherwise exhaust the browser's WebGL context pool.
      renderer.forceContextLoss();
      sceneBundleRef.current = null;
    };
  }, [sceneReady]);

  // Toggle optional coordinate grid overlay
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (bundle) {
      bundle.graticuleGroup.visible = showGrid;
    }
  }, [showGrid, sceneReady]);

  // Content signature: identity churn from polling or the scrubber without any
  // content change must not rebuild the whole marker layer.
  const markerSignature = useMemo(() => {
    const ids = events.slice(0, 180).map((ev) => `${ev.id}:${ev.magnitude}:${ev.time}`);
    const stations = stationLinks.map((link) => link.station.id).join(',');
    return `${selectedEvent?.id ?? ''}|${stations}|${ids.join(',')}`;
  }, [events, selectedEvent, stationLinks]);

  // Update dynamic seismic epicenter markers (Ultra-thin single-ring slow pulse) & station telemetry arcs
  useEffect(() => {
    const bundle = sceneBundleRef.current;
    if (!bundle) return;

    let debounceTimer = 0;
    let cancelBuild: (() => void) | undefined;

    const runBuild = () => {
    disposeObject3D(bundle.epicenterGroup);
    bundle.epicenterGroup.clear();
    disposeObject3D(bundle.arcsGroup);
    bundle.arcsGroup.clear();
    bundle.singlePulses = [];
    bundle.pulses = [];
    bundle.debris = [];
    bundle.hitMeshes = [];

    const pulseQuadGeo = new THREE.PlaneGeometry(2, 2);
    const coreDotGeo = new THREE.CircleGeometry(1, 24);
    const hitGeo = new THREE.SphereGeometry(0.028, 10, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const renderedEvents = events.slice(0, 180);

    // Core dots and halos are batched into two InstancedMeshes (2 draw calls
    // instead of up to 360); pulses stay per-event because each animates its
    // own shader uniforms.
    type MarkerInstance = {
      position: THREE.Vector3;
      quaternion: THREE.Quaternion;
      scale: number;
      color: number;
      opacity: number;
    };
    const coreInstances: MarkerInstance[] = [];
    const haloInstances: MarkerInstance[] = [];

    // Build epicenter markers in small batches so a feed update never blocks
    // the main thread long enough to freeze taps/clicks on the menus.
    let markerIndex = 0;
    let batchTimer = 0;
    let cancelled = false;

    const buildMarkerBatch = () => {
      if (cancelled) return;
      const end = Math.min(markerIndex + 30, renderedEvents.length);
      while (markerIndex < end) {
        const eq = renderedEvents[markerIndex++];
        const palette = SEVERITY_PALETTE[eq.severity];
      const isSelected = selectedEvent?.id === eq.id;
      const isMajor = eq.magnitude >= 5.8;
      const color = new THREE.Color(palette.hex);

      latLonToVec3(eq.latitude, eq.longitude, SURFACE_OVERLAY_RADIUS, _tempPos);
      _tempNormal.copy(_tempPos).normalize();
      _tempQuat.setFromUnitVectors(_upVec, _tempNormal);

      const markerGroup = new THREE.Group();
      markerGroup.position.copy(_tempPos);
      markerGroup.quaternion.copy(_tempQuat);

      // Crisp pinpoint epicenter core (highlights exact quake center without clutter)
      const baseSize = isSelected
        ? 0.011
        : eq.magnitude >= 6
          ? 0.0085
          : eq.magnitude >= 5
            ? 0.0068
            : eq.magnitude >= 3.5
              ? 0.0052
              : 0.0038;

      coreInstances.push({
        position: _tempPos.clone(),
        quaternion: _tempQuat.clone(),
        scale: baseSize,
        color: isSelected || isMajor ? 0xffffff : color.getHex(),
        opacity: isSelected || isMajor ? 0.98 : 0.92,
      });

      // Tight subtle epicenter bloom dot
      haloInstances.push({
        position: _tempPos.clone().addScaledVector(_tempNormal, 0.0004),
        quaternion: _tempQuat.clone(),
        scale: baseSize * 2.15,
        color: color.getHex(),
        opacity: isSelected ? 0.55 : 0.34,
      });

      // ULTRA-THIN SINGLE-RING SLOW PULSE (constant ~1.2px hairline at any scale/zoom, reduces overlap)
      const maxPulseRadius = isSelected
        ? 0.095
        : eq.magnitude >= 6
          ? 0.072
          : eq.magnitude >= 5
            ? 0.054
            : eq.magnitude >= 3.5
              ? 0.038
              : 0.026;

      const pulseMat = createHairlinePulseMaterial(
        color,
        isSelected ? 0.95 : isMajor ? 0.85 : 0.72,
      );
      const pulseMesh = new THREE.Mesh(pulseQuadGeo, pulseMat);
      pulseMesh.scale.set(maxPulseRadius, maxPulseRadius, 1);
      pulseMesh.position.z = 0.0008;
      pulseMesh.renderOrder = 4;
      markerGroup.add(pulseMesh);

      bundle.singlePulses.push({
        material: pulseMat,
        phase: ((eq.longitude + 180) / 360 + (eq.latitude + 90) / 180) % 1,
        speed: isSelected ? 0.22 : isMajor ? 0.19 : 0.16,
      });

      // Selected epicenter: slender light pillar + delicate hairline targeting ticks + subtle particle drift
      if (isSelected) {
        const pillarHeight = 0.19;
        const pillarGeo = new THREE.CylinderGeometry(0.0008, 0.0038, pillarHeight, 10, 1, true);
        pillarGeo.rotateX(Math.PI / 2);
        pillarGeo.translate(0, 0, pillarHeight * 0.5);

        const pillarMat = new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: color },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
              float fade = pow(1.0 - vUv.y, 1.9);
              vec3 c = mix(uColor, vec3(1.0), pow(1.0 - vUv.y, 3.0) * 0.65);
              gl_FragColor = vec4(c, fade * 0.78);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }
          `,
          transparent: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
        pillarMesh.renderOrder = 4;
        markerGroup.add(pillarMesh);

        // Ultra-delicate calibrated reticle ticks around the selected epicenter
        const hatchGeo = createSeismicContourHatchGeometry(0.036, 0.044, 36);
        const hatchMat = new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const hatchLines = new THREE.LineSegments(hatchGeo, hatchMat);
        hatchLines.position.z = 0.0012;
        hatchLines.renderOrder = 4;
        markerGroup.add(hatchLines);

        const debrisCount = 24;
        const basePositions = new Float32Array(debrisCount * 3);
        const positions = new Float32Array(debrisCount * 3);
        for (let p = 0; p < debrisCount; p++) {
          const ang = (p / debrisCount) * Math.PI * 2 + (p % 3) * 0.4;
          const rad = 0.01 + (((p * 37) % 100) / 100) * 0.04;
          const z0 = (((p * 19) % 100) / 100) * 0.035;
          basePositions[p * 3] = Math.cos(ang) * rad;
          basePositions[p * 3 + 1] = Math.sin(ang) * rad;
          basePositions[p * 3 + 2] = z0;
          positions[p * 3] = basePositions[p * 3];
          positions[p * 3 + 1] = basePositions[p * 3 + 1];
          positions[p * 3 + 2] = basePositions[p * 3 + 2];
        }
        const dGeo = new THREE.BufferGeometry();
        dGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const dMat = new THREE.PointsMaterial({
          color: 0xffffff,
          size: 0.007,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const dPoints = new THREE.Points(dGeo, dMat);
        dPoints.renderOrder = 4;
        markerGroup.add(dPoints);
        bundle.debris.push({ points: dPoints, basePositions, phase: 0 });
      }

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      // Generous invisible tap target: a finger cannot reliably land on the
      // small visual core, and the pulsing ring is decorative only.
      hitMesh.scale.setScalar((eq.magnitude >= 5 ? 1.35 : 1.0) * (isCompact ? 2.8 : 1.7));
      hitMesh.layers.set(1);
      hitMesh.userData.event = eq;
      markerGroup.add(hitMesh);
      bundle.hitMeshes.push(hitMesh);

        bundle.epicenterGroup.add(markerGroup);
      }

      if (markerIndex < renderedEvents.length) {
        batchTimer = window.setTimeout(buildMarkerBatch, 0);
        return;
      }

      // Finalize batched marker instances: two draw calls for all cores/halos.
      const buildInstanced = (
        items: MarkerInstance[],
        material: THREE.MeshBasicMaterial,
        renderOrder: number,
      ) => {
        const mesh = new THREE.InstancedMesh(coreDotGeo, material, items.length);
        const matrix = new THREE.Matrix4();
        const scaleVec = new THREE.Vector3();
        const tmpColor = new THREE.Color();
        items.forEach((item, index) => {
          scaleVec.set(item.scale, item.scale, 1);
          matrix.compose(item.position, item.quaternion, scaleVec);
          mesh.setMatrixAt(index, matrix);
          tmpColor.setHex(item.color).multiplyScalar(item.opacity);
          mesh.setColorAt(index, tmpColor);
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.renderOrder = renderOrder;
        return mesh;
      };

      bundle.epicenterGroup.add(
        buildInstanced(
          coreInstances,
          new THREE.MeshBasicMaterial({
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
          5,
        ),
      );
      bundle.epicenterGroup.add(
        buildInstanced(
          haloInstances,
          new THREE.MeshBasicMaterial({
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
          4,
        ),
      );

      // Luminous great-circle arcs connecting regional FDSN stations to selected epicenter
      if (selectedEvent && stationLinks.length > 0) {
      const palette = SEVERITY_PALETTE[selectedEvent.severity];
      const arcColor = new THREE.Color(palette.hex);
      const pulseGeo = new THREE.SphereGeometry(0.0065, 8, 8);
      const stGlowGeo = new THREE.RingGeometry(0.008, 0.0115, 24);

      stationLinks.forEach((link, idx) => {
        const { points, geometry } = createGreatCircleCurve(
          selectedEvent.latitude,
          selectedEvent.longitude,
          link.station.latitude,
          link.station.longitude,
          GLOBE_RADIUS,
          48,
        );

        const lineMat = new THREE.LineBasicMaterial({
          color: idx === 0 ? 0x67e8f9 : arcColor,
          transparent: true,
          opacity: idx === 0 ? 0.72 : 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const arcLine = new THREE.Line(geometry, lineMat);
        arcLine.renderOrder = 4;
        bundle.arcsGroup.add(arcLine);

        const pulseMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.92,
        });
        const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
        pulseMesh.position.copy(points[0]);
        pulseMesh.renderOrder = 5;
        bundle.arcsGroup.add(pulseMesh);

        bundle.pulses.push({
          mesh: pulseMesh,
          points,
          speed: 0.25 + (idx % 3) * 0.05,
          offset: idx * 0.21,
        });

        latLonToVec3(link.station.latitude, link.station.longitude, SURFACE_OVERLAY_RADIUS, _tempPos);
        _tempNormal.copy(_tempPos).normalize();
        _tempQuat.setFromUnitVectors(_upVec, _tempNormal);

        const stMat = new THREE.MeshBasicMaterial({
          color: 0x67e8f9,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const stRing = new THREE.Mesh(stGlowGeo, stMat);
        stRing.position.copy(_tempPos);
        stRing.quaternion.copy(_tempQuat);
        stRing.renderOrder = 4;
        bundle.arcsGroup.add(stRing);
      });
    }
    };

    buildMarkerBatch();

    return () => {
      cancelled = true;
      window.clearTimeout(batchTimer);
    };
    };

    // Small debounce smooths rapid scrubber/replay updates into one rebuild.
    debounceTimer = window.setTimeout(() => {
      cancelBuild = runBuild();
    }, 120);

    return () => {
      window.clearTimeout(debounceTimer);
      cancelBuild?.();
    };
  }, [markerSignature, sceneReady]);

  useEffect(() => {
    if (focusNonce === 0) return;
    const bundle = sceneBundleRef.current;
    if (!bundle || !selectedEvent) return;

    const dist = cameraMode === 'closeup' ? 1.64 : isCompact ? 2.65 : 2.68;
    const latOffset = cameraMode === 'closeup' ? -8 : 2;
    const lonOffset = cameraMode === 'closeup' ? -10 : 0;
    const targetLat = THREE.MathUtils.clamp(selectedEvent.latitude + latOffset, -78, 78);
    const targetLon = selectedEvent.longitude + lonOffset;

    latLonToVec3(targetLat, targetLon, dist, _desiredCamPos);
    bundle.flyTarget = _desiredCamPos.clone();
    bundle.flyActive = true;
  }, [focusNonce, cameraMode, isCompact, sceneReady]);

  useEffect(() => {
    if (resetNonce === 0) return;
    const bundle = sceneBundleRef.current;
    if (!bundle) return;
    bundle.flyTarget = latLonToVec3(26, 98, isCompact ? 2.85 : 2.92, new THREE.Vector3());
    bundle.flyActive = true;
  }, [resetNonce, isCompact, sceneReady]);

  return (
    <div className="relative w-full h-full select-none">
      <div
        ref={containerRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label={t('Interactive photorealistic 3D satellite Earth globe')}
      />

      {contextLost && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#04070d]/90 text-slate-300 text-sm">
          <span>{t('Restoring 3D globe rendering context...')}</span>
          {contextTimeout && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3.5 py-1.5 rounded-md border border-slate-400/25 text-xs hover:bg-white/10 cursor-pointer"
            >
              {t('Reload page')}
            </button>
          )}
        </div>
      )}

      {renderError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#04070d] px-6 text-center text-slate-400 text-xs">
          {t('3D globe is unavailable on this device. Seismic data below is still live.')}
        </div>
      )}

      {hoveredInfo && (
        <div
          className="pointer-events-none absolute z-30 px-2.5 py-1.5 rounded-md cmd-panel-dark text-xs"
          style={{
            left: Math.min(hoveredInfo.x + 14, (containerRef.current?.clientWidth ?? 600) - 210),
            top: Math.max(hoveredInfo.y - 44, 12),
          }}
        >
          <div className="flex items-center gap-2">
            <span
              className="font-mono font-semibold tabular-nums"
              style={{ color: SEVERITY_PALETTE[hoveredInfo.event.severity].hex }}
            >
              M{hoveredInfo.event.magnitude.toFixed(1)}
            </span>
            <span className="text-slate-200 font-medium truncate max-w-[165px]">
              {hoveredInfo.event.regionShort}
            </span>
          </div>
          <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5">
            {hoveredInfo.event.depthKm.toFixed(1)} km · {t(SEVERITY_PALETTE[hoveredInfo.event.severity].label)}
          </div>
        </div>
      )}
    </div>
  );
}
