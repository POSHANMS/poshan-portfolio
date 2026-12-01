"use client";

import React, { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { ActFourPhase } from "@/types/actFour";

type CubeRole = "SYSTEMS" | "RUNTIME" | "INTERFACE" | "DATA";
type CubeMode = "ambient" | "showcase";

interface CubeConfig {
  role: CubeRole;
  logoPath: string | null;
  accent: string;
  iconTint: string;
  rimShadow: string;
  radius: number;
  phase: number;
  yOffset: number;
  scale: number;
  selfRot: [number, number, number];
}

interface ClampPart {
  mesh: THREE.Mesh;
  base: THREE.Vector3;
  outward: THREE.Vector3;
}

interface CubeVisual {
  wrapper: THREE.Group;
  turntable: THREE.Group;
  clamps: ClampPart[];
  cavityMaterial: THREE.ShaderMaterial;
  iconMaterial: THREE.MeshBasicMaterial;
  armorMaterial: THREE.MeshStandardMaterial;
  clampMaterial: THREE.MeshStandardMaterial;
  glassMaterial: THREE.MeshPhysicalMaterial;
  orbit: THREE.Vector3;
  target: THREE.Vector3;
  stagePosition: THREE.Vector3;
  rotationVelocity: THREE.Vector3;
  expansion: number;
  focusScale: number;
  spinAngle: number;
  spinStartAngle: number;
  spinTarget: number;
  spinElapsed: number;
  spinDuration: number;
  outgoingSpinPending: boolean;
  transitionFrom: THREE.Vector3;
  arcUp: THREE.Vector3;
  arcDepth: THREE.Vector3;
  lastSlot: number;
  transitionElapsed: number;
  transitionDelay: number;
  entryProgress: number;
  settleProgress: number;
  exitStarted: boolean;
  exitAngle: number;
  exitRadius: number;
  baseAccent: THREE.Color;
  goldColor: THREE.Color;
  iconReady: boolean;
}

interface ProjectionScratch {
  cameraPosition: THREE.Vector3;
  cameraRight: THREE.Vector3;
  cameraUp: THREE.Vector3;
  cameraForward: THREE.Vector3;
  pointerX: number;
  pointerY: number;
  exitCenter: THREE.Vector3;
  facingDirection: THREE.Vector3;
}

interface StageDecor {
  aura: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  emitterRing: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  color: THREE.Color;
  targetColor: THREE.Color;
  switchPulse: number;
  lastFocusIndex: number;
}

const CUBES: CubeConfig[] = [
  { role: "SYSTEMS", logoPath: null, accent: "#E6192E", iconTint: "#FF6070", rimShadow: "#060102", radius: 3.8, phase: Math.PI, yOffset: -0.4, scale: 0.67, selfRot: [0.002, 0.0035, 0.0015] },
  { role: "RUNTIME", logoPath: "/icons/node.svg", accent: "#16C77A", iconTint: "#5CF5AE", rimShadow: "#010A05", radius: 4.2, phase: Math.PI / 2, yOffset: 2.0, scale: 0.74, selfRot: [0.0025, 0.002, 0.001] },
  { role: "INTERFACE", logoPath: "/icons/react.svg", accent: "#19B5FE", iconTint: "#75E4FF", rimShadow: "#010710", radius: 3.5, phase: 0, yOffset: 1.4, scale: 0.82, selfRot: [0.0015, 0.003, 0.001] },
  { role: "DATA", logoPath: "/icons/mongodb.svg", accent: "#E59819", iconTint: "#FFD666", rimShadow: "#0B0601", radius: 4.6, phase: (3 * Math.PI) / 2, yOffset: -1.0, scale: 0.71, selfRot: [0.001, 0.0025, 0.0015] },
];

const SHOWCASE_LAYOUT = [
  { x: 29, y: 55, depth: 5.2, diameter: 0.135 },
  { x: 45, y: 31, depth: 7.4, diameter: 0.068 },
  { x: 51, y: 48, depth: 8.8, diameter: 0.063 },
  { x: 56, y: 64, depth: 10.2, diameter: 0.058 },
] as const;

const ACT_THREE_ENTRY_START = 0.548;
const ACT_THREE_ENTRY_END = 0.605;
const ACT_THREE_START = 0.55;
const ACT_THREE_FADE_IN_END = ACT_THREE_ENTRY_START + (ACT_THREE_ENTRY_END - ACT_THREE_ENTRY_START) * 0.45;
const ACT_THREE_STEP_END = 0.76;
const ACT_THREE_EXIT_END = 0.825;
const ACT_THREE_STATION_DEADBAND = 0.008;
const ACT_THREE_SWAP_DURATION = 1.0;

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function quinticEaseOut(value: number) {
  const t = clamp01(value);
  return 1 - Math.pow(1 - t, 5);
}

function normalizeAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function resolveStationStep(progress: number, currentStep: number) {
  const stationWidth = (ACT_THREE_STEP_END - ACT_THREE_START) / 4;
  let step = currentStep;
  while (step < 3 && progress >= ACT_THREE_START + stationWidth * (step + 1) + ACT_THREE_STATION_DEADBAND) step += 1;
  while (step > 0 && progress <= ACT_THREE_START + stationWidth * step - ACT_THREE_STATION_DEADBAND) step -= 1;
  return step;
}

function startSpin(visual: CubeVisual, amount: number) {
  visual.spinStartAngle = visual.spinAngle;
  visual.spinTarget = visual.spinAngle + amount;
  visual.spinElapsed = 0;
  visual.spinDuration = ACT_THREE_SWAP_DURATION;
}

function createBrushedTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the brushed titanium texture canvas.");

  const image = context.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y += 1) {
    const directionalBand = 132 + Math.sin(y * 1.73) * 18 + Math.sin(y * 0.31) * 11;
    for (let x = 0; x < canvas.width; x += 1) {
      const noise = Math.sin(x * 12.9898 + y * 78.233) * 13.0;
      const value = Math.max(82, Math.min(196, directionalBand + noise));
      const offset = (y * canvas.width + x) * 4;
      image.data[offset] = value;
      image.data[offset + 1] = value;
      image.data[offset + 2] = value;
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.5, 3);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createPythonGlyphTexture(tint: string, anisotropy: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the Python glyph canvas.");

  const upperSnake = new Path2D("M 54.918785,9.1927421e-4 C 50.335132,0.02221727 45.957846,0.41313697 42.106285,1.0946693 30.760069,3.0991731 28.700036,7.2947714 28.700035,15.032169 v 10.21875 h 26.8125 v 3.40625 h -26.8125 -10.0625 c -7.792459,0 -14.6157588,4.683717 -16.7499998,13.59375 -2.46181998,10.212966 -2.57101508,16.586023 0,27.25 1.9059283,7.937852 6.4575432,13.593748 14.2499998,13.59375 h 9.21875 v -12.25 c 0,-8.849902 7.657144,-16.656248 16.75,-16.65625 h 26.78125 c 7.454951,0 13.406253,-6.138164 13.40625,-13.625 v -25.53125 c 0,-7.2663386 -6.12998,-12.7247771 -13.40625,-13.9374997 C 64.281548,0.32794397 59.502438,-0.02037903 54.918785,9.1927421e-4 Z m -14.5,8.21875012579 c 2.769547,0 5.03125,2.2986456 5.03125,5.1249996 -2e-6,2.816336 -2.261703,5.09375 -5.03125,5.09375 -2.779476,-1e-6 -5.03125,-2.277415 -5.03125,-5.09375 -10e-7,-2.826353 2.251774,-5.1249996 5.03125,-5.1249996 z");
  const lowerSnake = new Path2D("m 85.637535,28.657169 v 11.90625 c 0,9.230755 -7.825895,16.999999 -16.75,17 h -26.78125 c -7.335833,0 -13.406249,6.278483 -13.40625,13.625 v 25.531247 c 0,7.266344 6.318588,11.540324 13.40625,13.625004 8.487331,2.49561 16.626237,2.94663 26.78125,0 6.750155,-1.95439 13.406253,-5.88761 13.40625,-13.625004 V 86.500919 h -26.78125 v -3.40625 h 26.78125 13.406254 c 7.792461,0 10.696251,-5.435408 13.406241,-13.59375 2.79933,-8.398886 2.68022,-16.475776 0,-27.25 -1.92578,-7.757441 -5.60387,-13.59375 -13.406241,-13.59375 z m -15.0625,64.65625 c 2.779478,3e-6 5.03125,2.277417 5.03125,5.093747 -2e-6,2.826354 -2.251775,5.125004 -5.03125,5.125004 -2.76955,0 -5.03125,-2.29865 -5.03125,-5.125004 2e-6,-2.81633 2.261697,-5.093747 5.03125,-5.093747 z");
  const scale = 4.25;
  context.save();
  context.translate(24, 28);
  context.scale(scale, scale);
  context.fillStyle = tint;
  context.fill(upperSnake, "evenodd");
  context.fill(lowerSnake, "evenodd");
  context.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = anisotropy;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createTintedSvgTexture(path: string, tint: string, anisotropy: number, isCancelled: () => boolean, resolution = 1024) {
  return fetch(path)
    .then((response) => {
      if (!response.ok) throw new Error(`Icon request failed (${response.status}): ${path}`);
      return response.text();
    })
    .then((svgText) => new Promise<THREE.CanvasTexture>((resolve, reject) => {
      const crispSvg = svgText.replace(/\sfilter=(['"])url\([^)]*\)\1/gi, "");
      const objectUrl = URL.createObjectURL(new Blob([crispSvg], { type: "image/svg+xml;charset=utf-8" }));
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        if (isCancelled()) return;
        const canvas = document.createElement("canvas");
        canvas.width = resolution;
        canvas.height = resolution;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error(`Could not rasterize icon: ${path}`));
          return;
        }
        const inset = Math.round(resolution * 0.047);
        context.drawImage(image, inset, inset, resolution - inset * 2, resolution - inset * 2);
        context.globalCompositeOperation = "source-in";
        context.fillStyle = tint;
        context.fillRect(0, 0, canvas.width, canvas.height);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.anisotropy = anisotropy;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        resolve(texture);
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(`Could not load icon: ${path}`));
      };
      image.src = objectUrl;
    }));
}

function createChassisGeometries() {
  return {
    xRail: new RoundedBoxGeometry(0.88, 0.12, 0.12, 4, 0.02),
    yRail: new RoundedBoxGeometry(0.12, 0.88, 0.12, 4, 0.02),
    zRail: new RoundedBoxGeometry(0.12, 0.12, 0.88, 4, 0.02),
    cornerBlock: new RoundedBoxGeometry(0.12, 0.12, 0.12, 4, 0.02),
  };
}

function createCornerClampGeometry(signX: number, signY: number) {
  const shape = new THREE.Shape();
  shape.moveTo(signX * 0.294, signY * 0.294);
  shape.lineTo(signX * 0.494, signY * 0.294);
  shape.lineTo(signX * 0.294, signY * 0.494);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    curveSegments: 1,
    steps: 1,
  });
}

function makeCavityMaterial(accent: string, shadow: string) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAccent: { value: new THREE.Color(accent) },
      uShadow: { value: new THREE.Color(shadow) },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPosition;
      void main() {
        vUv = uv;
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vViewNormal = normalize(normalMatrix * normal);
        vViewPosition = -viewPosition.xyz;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uAccent;
      uniform vec3 uShadow;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vViewNormal;
      varying vec3 vViewPosition;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float radius = length(p);
        float edgeDistance = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float edgeVignette = 1.0 - smoothstep(0.18, 0.39, edgeDistance);
        float center = exp(-radius * radius * 3.8);
        float jewel = smoothstep(0.08, 0.78, center) * 0.64;
        float viewAngle = dot(normalize(vViewNormal), normalize(vViewPosition));
        float fresnel = pow(1.0 - abs(viewAngle), 3.2);
        vec3 color = mix(uAccent * 0.24, uShadow, edgeVignette * 0.995);
        color = mix(color, uAccent * 0.82, jewel);
        color += uAccent * exp(-pow((edgeDistance - 0.105) * 24.0, 2.0)) * 0.065;
        color += vec3(0.92, 0.88, 0.8) * fresnel * 0.18;
        color += uAccent * fresnel * 0.08;
        gl_FragColor = vec4(color, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.FrontSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    toneMapped: true,
  });
}

function stageOpacity(progress: number) {
  const ambientOpacity = 1 - smoothstep(0.16, 0.2, progress);
  const actThreeOpacity = smoothstep(ACT_THREE_ENTRY_START, ACT_THREE_FADE_IN_END, progress);
  return Math.max(ambientOpacity, actThreeOpacity);
}

export default function ObsidianSkillCubes({
  mode,
  cubesOpacity = 1,
  scrollProgress = 0,
  actFourPhase = "act3",
}: {
  mode: CubeMode;
  cubesOpacity?: number;
  scrollProgress?: number;
  actFourPhase?: ActFourPhase;
}) {
  const wrappers = useRef<Array<THREE.Group | null>>([null, null, null, null]);
  const hitboxes = useRef<Array<THREE.Mesh | null>>([null, null, null, null]);
  const visuals = useRef<CubeVisual[]>([]);
  const stageLights = useRef<THREE.Light[]>([]);
  const projectionScratch = useRef<ProjectionScratch | null>(null);
  const stageDecor = useRef<StageDecor | null>(null);
  const pointerRef = useRef({ x: 0, y: 0 });
  const simTimeRef = useRef(0);
  const suppressSwapSpinUntil = useRef(0);
  const selectedRole = useRef<CubeRole | null>(null);
  const hoveredRole = useRef<CubeRole | null>(null);
  const lastScrollStep = useRef(-1);
  const overrideScrollStep = useRef(-1);
  const currentScrollStep = useRef(0);
  const previousFocusIndex = useRef(-1);
  const actThreeArrivalStarted = useRef(false);
  const renderer = useThree((state) => state.gl);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      pointerRef.current.x = THREE.MathUtils.clamp((event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp(1 - (event.clientY / Math.max(window.innerHeight, 1)) * 2, -1, 1);
    };
    const onPointerLeave = () => {
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  useEffect(() => {
    const clearResumeMomentum = () => {
      if (document.hidden) return;
      suppressSwapSpinUntil.current = simTimeRef.current + 0.35;
      for (const visual of visuals.current) {
        visual.rotationVelocity.set(0, 0, 0);
      }
    };
    document.addEventListener("visibilitychange", clearResumeMomentum);
    window.addEventListener("focus", clearResumeMomentum);
    return () => {
      document.removeEventListener("visibilitychange", clearResumeMomentum);
      window.removeEventListener("focus", clearResumeMomentum);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const mountedWrappers = wrappers.current;
    const mountedHitboxes = hitboxes.current;
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const studioGeometries = new Set<THREE.BufferGeometry>();
    const studioMaterials = new Set<THREE.Material>();
    const nextVisuals: CubeVisual[] = [];
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const scratch: ProjectionScratch = {
      cameraPosition: new THREE.Vector3(),
      cameraRight: new THREE.Vector3(),
      cameraUp: new THREE.Vector3(),
      cameraForward: new THREE.Vector3(),
      pointerX: 0,
      pointerY: 0,
      exitCenter: new THREE.Vector3(),
      facingDirection: new THREE.Vector3(),
    };
    projectionScratch.current = scratch;

    const studioScene = new THREE.Scene();
    studioScene.background = new THREE.Color("#020307");
    studioScene.add(new THREE.HemisphereLight("#EDE7DC", "#57514A", 0.32));
    const softboxes = [
      { size: [3.2, 1.45] as [number, number], position: [0.45, 3.0, -0.35] as [number, number, number], rotation: [1.38, 0.14, 0.1] as [number, number, number], color: "#EDE7DC" },
      { size: [0.85, 4.0] as [number, number], position: [-3.0, 0.1, -0.2] as [number, number, number], rotation: [0.08, -Math.PI / 2, -0.06] as [number, number, number], color: "#EDE7DC" },
      { size: [0.62, 3.8] as [number, number], position: [2.8, 0.1, -0.4] as [number, number, number], rotation: [0.04, Math.PI / 2, 0.08] as [number, number, number], color: "#EDE7DC" },
      { size: [2.3, 0.58] as [number, number], position: [-0.25, -2.5, 0.25] as [number, number, number], rotation: [-1.42, -0.1, 0.04] as [number, number, number], color: "#EDE7DC" },
    ];
    softboxes.forEach((box) => {
      const geometry = new THREE.PlaneGeometry(...box.size);
      const material = new THREE.MeshBasicMaterial({ color: box.color, side: THREE.DoubleSide, toneMapped: false });
      const panel = new THREE.Mesh(geometry, material);
      panel.position.set(...box.position);
      panel.rotation.set(...box.rotation);
      studioScene.add(panel);
      studioGeometries.add(geometry);
      studioMaterials.add(material);
    });

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const studioTarget = pmremGenerator.fromScene(studioScene, 0.015);
    const studioEnvironment = studioTarget.texture;
    const brushedTexture = createBrushedTexture();
    textures.add(brushedTexture);

    const chassisGeometries = createChassisGeometries();
    const chamberGeometry = new THREE.BoxGeometry(0.84, 0.84, 0.84);
    const glassGeometry = new THREE.BoxGeometry(0.87, 0.87, 0.87);
    const iconGeometry = new THREE.PlaneGeometry(0.34, 0.34);
    const hitGeometry = new THREE.BoxGeometry(1.16, 1.16, 1.16);
    const cornerClampGeometries = new Map<string, THREE.BufferGeometry>();
    for (const signX of [-1, 1]) {
      for (const signY of [-1, 1]) {
        const geometry = createCornerClampGeometry(signX, signY);
        cornerClampGeometries.set(`${signX}:${signY}`, geometry);
        geometries.add(geometry);
      }
    }
    [...Object.values(chassisGeometries), chamberGeometry, glassGeometry, iconGeometry, hitGeometry].forEach((geometry) => geometries.add(geometry));

    const armorMaterial = new THREE.MeshStandardMaterial({
      color: "#9E9992",
      metalness: 0.78,
      roughness: 0.25,
      roughnessMap: brushedTexture,
      bumpMap: brushedTexture,
      bumpScale: 0.01,
      envMap: studioEnvironment,
      envMapIntensity: 1.15,
      emissive: "#080A10",
      emissiveIntensity: 0.035,
      side: THREE.FrontSide,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      depthTest: true,
      toneMapped: true,
    });
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: "#332C37",
      metalness: 0.04,
      roughness: 0.19,
      clearcoat: 0.42,
      clearcoatRoughness: 0.16,
      envMap: studioEnvironment,
      envMapIntensity: 0.12,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: true,
    });
    materials.add(armorMaterial);
    materials.add(glassMaterial);

    const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false, colorWrite: false });
    materials.add(hitMaterial);

    const cubeRoles = CUBES.map((cube) => cube.role);
    const onCubeHover = (event: Event) => {
      const role = (event as CustomEvent<{ role: CubeRole | null }>).detail?.role ?? null;
      hoveredRole.current = cubeRoles.includes(role as CubeRole) ? role : null;
    };
    const onShowcaseActive = (event: Event) => {
      const role = (event as CustomEvent<{ role: CubeRole | null }>).detail?.role ?? null;
      selectedRole.current = cubeRoles.includes(role as CubeRole) ? role : null;
      overrideScrollStep.current = currentScrollStep.current;
    };
    window.addEventListener("cube-relay-hover", onCubeHover);
    window.addEventListener("cube-showcase-active", onShowcaseActive);

    const lightRig = new THREE.Group();
    const coolKey = new THREE.DirectionalLight("#F1F5FF", 3.4);
    const warmRim = new THREE.PointLight("#E83B1E", 0.72, 14, 2);
    coolKey.position.set(-4.5, 6, 5);
    warmRim.position.set(0.1, -3.8, 2.4);
    lightRig.add(coolKey, warmRim);
    stageLights.current = [coolKey, warmRim];

    const auraMaterial = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(CUBES[0].accent) }, uOpacity: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; void main(){ vec2 p=(vUv-0.5)*2.0; float r=length(p); float haze=exp(-r*r*5.2)*(1.0-smoothstep(0.12,1.0,r)); gl_FragColor=vec4(uColor,haze*uOpacity); }`,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const auraGeometry = new THREE.PlaneGeometry(1, 1);
    const aura = new THREE.Mesh(auraGeometry, auraMaterial);
    aura.renderOrder = -2;
    aura.raycast = () => {};
    geometries.add(auraGeometry);
    materials.add(auraMaterial);

    const emitterRingMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(CUBES[0].accent) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float radius = length((vUv - 0.5) * 2.0) * 0.5;
          float pulse = 1.0 + sin(uTime * 0.82) * 0.06;
          float core = exp(-pow((radius - 0.278) / 0.006, 2.0));
          float hotLine = exp(-pow((radius - 0.278) / 0.0022, 2.0));
          float mist = exp(-pow((radius - 0.29) / 0.075, 2.0)) * (1.0 - smoothstep(0.40, 0.48, radius));
          vec3 ringColor = mix(uColor, vec3(1.0), 0.35);
          float energy = (core * 0.42 + hotLine * 0.18 + mist * 0.11) * pulse * uOpacity;
          gl_FragColor = vec4(ringColor, energy);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    const emitterRingGeometry = new THREE.PlaneGeometry(1, 1);
    const emitterRing = new THREE.Mesh(emitterRingGeometry, emitterRingMaterial);
    emitterRing.rotation.x = -Math.PI / 2 + 0.14;
    emitterRing.visible = false;
    emitterRing.raycast = () => {};
    emitterRing.castShadow = false;
    emitterRing.receiveShadow = false;
    emitterRing.renderOrder = -1;
    geometries.add(emitterRingGeometry);
    materials.add(emitterRingMaterial);

    const decorRoot = mountedWrappers[0]?.parent;
    decorRoot?.add(aura);
    decorRoot?.add(emitterRing);
    stageDecor.current = {
      aura,
      emitterRing,
      color: new THREE.Color(CUBES[0].accent),
      targetColor: new THREE.Color(CUBES[0].accent),
      switchPulse: 0,
      lastFocusIndex: -1,
    };

    CUBES.forEach((config, index) => {
      const wrapper = mountedWrappers[index];
      if (!wrapper) return;
      const turntable = new THREE.Group();
      wrapper.add(turntable);
      const cubeArmorMaterial = armorMaterial.clone();
      cubeArmorMaterial.transparent = false;
      cubeArmorMaterial.opacity = 1;
      materials.add(cubeArmorMaterial);
      const cubeGlassMaterial = glassMaterial.clone();
      materials.add(cubeGlassMaterial);
      const cubeClampMaterial = armorMaterial.clone();
      cubeClampMaterial.color.set("#5A5652");
      cubeClampMaterial.metalness = 0.8;
      cubeClampMaterial.roughness = 0.28;
      cubeClampMaterial.envMapIntensity = 1.15;
      cubeClampMaterial.toneMapped = true;
      cubeClampMaterial.transparent = false;
      cubeClampMaterial.opacity = 1;
      materials.add(cubeClampMaterial);

      const cavityMaterial = makeCavityMaterial(config.accent, config.rimShadow);
      const iconMaterial = new THREE.MeshBasicMaterial({
        color: "#FFFFFF",
        transparent: true,
        opacity: 0,
        alphaTest: 0.05,
        depthWrite: false,
        toneMapped: true,
      });
      materials.add(cavityMaterial);
      materials.add(iconMaterial);

      const addChassisPiece = (geometry: THREE.BufferGeometry, position: [number, number, number]) => {
        const piece = new THREE.Mesh(geometry, cubeArmorMaterial);
        piece.position.set(...position);
        piece.castShadow = false;
        piece.receiveShadow = false;
        piece.raycast = () => {};
        turntable.add(piece);
      };
      for (const y of [-0.44, 0.44]) {
        for (const z of [-0.44, 0.44]) addChassisPiece(chassisGeometries.xRail, [0, y, z]);
      }
      for (const x of [-0.44, 0.44]) {
        for (const z of [-0.44, 0.44]) addChassisPiece(chassisGeometries.yRail, [x, 0, z]);
      }
      for (const x of [-0.44, 0.44]) {
        for (const y of [-0.44, 0.44]) addChassisPiece(chassisGeometries.zRail, [x, y, 0]);
      }
      for (const x of [-0.44, 0.44]) {
        for (const y of [-0.44, 0.44]) {
          for (const z of [-0.44, 0.44]) addChassisPiece(chassisGeometries.cornerBlock, [x, y, z]);
        }
      }

      const clamps: ClampPart[] = [];
      for (const signX of [-1, 1]) {
        for (const signY of [-1, 1]) {
          const clampGeometry = cornerClampGeometries.get(`${signX}:${signY}`);
          if (!clampGeometry) throw new Error(`Missing corner clamp geometry for ${signX}:${signY}.`);
          const clamp = new THREE.Mesh(clampGeometry, cubeClampMaterial);
          clamp.castShadow = false;
          clamp.receiveShadow = false;
          clamp.raycast = () => {};
          clamp.position.set(0, 0, 0.449);
          turntable.add(clamp);
          clamps.push({
            mesh: clamp,
            base: new THREE.Vector3(0, 0, 0.449),
            outward: new THREE.Vector3(signX, signY, 1).normalize(),
          });
        }
      }

      const chamber = new THREE.Mesh(chamberGeometry, cavityMaterial);
      chamber.castShadow = false;
      chamber.receiveShadow = false;
      chamber.raycast = () => {};
      chamber.renderOrder = 1;
      turntable.add(chamber);

      const pane = new THREE.Mesh(glassGeometry, cubeGlassMaterial);
      pane.castShadow = false;
      pane.receiveShadow = false;
      pane.raycast = () => {};
      pane.renderOrder = 2;
      turntable.add(pane);

      const frontIcon = new THREE.Mesh(iconGeometry, iconMaterial);
      frontIcon.castShadow = false;
      frontIcon.receiveShadow = false;
      frontIcon.position.set(0, 0, 0.428);
      frontIcon.renderOrder = 3;
      frontIcon.raycast = () => {};
      turntable.add(frontIcon);
      const sideIcon = new THREE.Mesh(iconGeometry, iconMaterial);
      sideIcon.castShadow = false;
      sideIcon.receiveShadow = false;
      sideIcon.position.set(0.428, 0, 0);
      sideIcon.rotation.y = Math.PI / 2;
      sideIcon.renderOrder = 3;
      sideIcon.raycast = () => {};
      turntable.add(sideIcon);
      const backIcon = new THREE.Mesh(iconGeometry, iconMaterial);
      backIcon.castShadow = false;
      backIcon.receiveShadow = false;
      backIcon.position.set(0, 0, -0.428);
      backIcon.rotation.y = Math.PI;
      backIcon.renderOrder = 3;
      backIcon.raycast = () => {};
      turntable.add(backIcon);
      const leftIcon = new THREE.Mesh(iconGeometry, iconMaterial);
      leftIcon.castShadow = false;
      leftIcon.receiveShadow = false;
      leftIcon.position.set(-0.428, 0, 0);
      leftIcon.rotation.y = -Math.PI / 2;
      leftIcon.renderOrder = 3;
      leftIcon.raycast = () => {};
      turntable.add(leftIcon);

      const hitbox = mountedHitboxes[index];
      if (hitbox) {
        hitbox.geometry = hitGeometry;
        hitbox.material = hitMaterial;
      }

      nextVisuals.push({
        wrapper,
        turntable,
        clamps,
        cavityMaterial,
        iconMaterial,
        armorMaterial: cubeArmorMaterial,
        clampMaterial: cubeClampMaterial,
        glassMaterial: cubeGlassMaterial,
        orbit: new THREE.Vector3(),
        target: new THREE.Vector3(),
        stagePosition: new THREE.Vector3(),
        rotationVelocity: new THREE.Vector3(),
        expansion: 0,
        focusScale: config.scale,
        spinAngle: 0,
        spinStartAngle: 0,
        spinTarget: 0,
        spinElapsed: 0,
        spinDuration: 0,
        outgoingSpinPending: false,
        transitionFrom: new THREE.Vector3(),
        arcUp: new THREE.Vector3(),
        arcDepth: new THREE.Vector3(),
        lastSlot: -1,
        transitionElapsed: 0,
        transitionDelay: index * 0.052,
        entryProgress: 0,
        settleProgress: 0,
        exitStarted: false,
        exitAngle: 0,
        exitRadius: 0,
        baseAccent: new THREE.Color(config.accent),
        goldColor: new THREE.Color("#E59819"),
        iconReady: false,
      });

      if (config.logoPath === null) {
        const texture = createPythonGlyphTexture(config.iconTint, anisotropy);
        textures.add(texture);
        iconMaterial.map = texture;
        iconMaterial.needsUpdate = true;
        nextVisuals[index].iconReady = true;
      } else {
        createTintedSvgTexture(config.logoPath, config.iconTint, anisotropy, () => cancelled).then((texture) => {
          if (cancelled) {
            texture.dispose();
            return;
          }
          textures.add(texture);
          iconMaterial.map = texture;
          iconMaterial.needsUpdate = true;
          const visual = nextVisuals[index];
          if (visual) visual.iconReady = true;
        }).catch((error: unknown) => {
          if (!cancelled) console.error("[ObsidianSkillCubes] Icon texture failed", error);
        });
      }
    });

    visuals.current = nextVisuals;
    mountedWrappers[0]?.parent?.add(lightRig);

    return () => {
      cancelled = true;
      window.removeEventListener("cube-relay-hover", onCubeHover);
      window.removeEventListener("cube-showcase-active", onShowcaseActive);
      nextVisuals.forEach((visual) => visual.turntable.removeFromParent());
      mountedHitboxes.forEach((hitbox) => {
        if (hitbox) {
          hitbox.geometry = null as unknown as THREE.BufferGeometry;
          hitbox.material = null as unknown as THREE.Material;
        }
      });
      lightRig.removeFromParent();
      aura.removeFromParent();
      emitterRing.removeFromParent();
      pmremGenerator.dispose();
      studioTarget.dispose();
      studioScene.clear();
      studioGeometries.forEach((geometry) => geometry.dispose());
      studioMaterials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      materials.forEach((material) => material.dispose());
      geometries.forEach((geometry) => geometry.dispose());
      nextVisuals.length = 0;
      visuals.current = [];
      stageLights.current = [];
      stageDecor.current = null;
      projectionScratch.current = null;
    };
  }, [renderer]);

  useEffect(() => {
    if (mode === "ambient") {
      selectedRole.current = null;
      hoveredRole.current = null;
      visuals.current.forEach((visual) => {
        visual.expansion = 0;
      });
    }
    previousFocusIndex.current = -1;
    for (const visual of visuals.current) {
      const revolutions = Math.trunc(visual.spinAngle / (Math.PI * 2)) * Math.PI * 2;
      visual.spinAngle -= revolutions;
      visual.spinStartAngle -= revolutions;
      visual.spinTarget -= revolutions;
      visual.turntable.rotation.set(
        normalizeAngle(visual.turntable.rotation.x),
        normalizeAngle(visual.turntable.rotation.y),
        normalizeAngle(visual.turntable.rotation.z),
      );
      visual.rotationVelocity.set(0, 0, 0);
    }
  }, [mode, actFourPhase]);

  useFrame((state, delta) => {
    if (document.hidden) return;
    const dt = Math.min(Math.max(delta, 0), 0.033);
    simTimeRef.current += dt;
    const t = simTimeRef.current;
    const step = resolveStationStep(scrollProgress, currentScrollStep.current);
    currentScrollStep.current = step;
    if (lastScrollStep.current !== step) {
      if (lastScrollStep.current >= 0 && overrideScrollStep.current !== step) selectedRole.current = null;
      hoveredRole.current = null;
      lastScrollStep.current = step;
    }

    const entryRaw = clamp01((scrollProgress - ACT_THREE_ENTRY_START) / (ACT_THREE_ENTRY_END - ACT_THREE_ENTRY_START));
    const stageBlend = quinticEaseOut(entryRaw);
    const exitT = clamp01((scrollProgress - ACT_THREE_STEP_END) / (ACT_THREE_EXIT_END - ACT_THREE_STEP_END));
    const collapse = smoothstep(0.1, 1, exitT);
    const exitFade = 1 - smoothstep(0.72, 1, exitT);
    const visibleOpacity = stageOpacity(scrollProgress) * clamp01(cubesOpacity) * exitFade;
    const activePhase = mode === "showcase" && actFourPhase === "act3";
    const focusRole = activePhase
      ? hoveredRole.current ?? selectedRole.current ?? CUBES[step].role
      : null;
    let focusIndex = -1;
    if (focusRole) {
      for (let index = 0; index < CUBES.length; index += 1) {
        if (CUBES[index].role === focusRole) {
          focusIndex = index;
          break;
        }
      }
    }
    if (focusIndex !== previousFocusIndex.current) {
      const previousIndex = previousFocusIndex.current;
      if (previousIndex >= 0 && focusIndex >= 0 && activePhase && !document.hidden && t >= suppressSwapSpinUntil.current) {
        visuals.current[previousIndex].outgoingSpinPending = true;
        startSpin(visuals.current[focusIndex], Math.PI * 2);
      }
      previousFocusIndex.current = focusIndex;
    }
    const scratch = projectionScratch.current;
    const camera = state.camera;
    const decor = stageDecor.current;

    if (scratch) {
      const pointerX = activePhase ? pointerRef.current.x : 0;
      const pointerY = activePhase ? pointerRef.current.y : 0;
      scratch.pointerX = THREE.MathUtils.damp(scratch.pointerX, pointerX, 2.7, dt);
      scratch.pointerY = THREE.MathUtils.damp(scratch.pointerY, pointerY, 2.7, dt);
    }

    if (scratch) {
      camera.updateMatrixWorld();
      camera.getWorldPosition(scratch.cameraPosition);
      camera.getWorldDirection(scratch.cameraForward);
      scratch.cameraRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      scratch.cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    }
    if (stageLights.current.length === 2) {
      const px = scratch?.pointerX ?? 0;
      const py = scratch?.pointerY ?? 0;
      stageLights.current[0].intensity = mode === "showcase" ? 3.4 : 0.18;
      stageLights.current[1].intensity = mode === "showcase" ? 0.72 : 0.12;
      stageLights.current[0].position.set(-4.5 + px * 1.35, 6 + py * 1.1, 5);
      stageLights.current[1].position.set(0.1 + px * 1.05, -3.8 + py * 0.8, 2.4);
    }

    if (activePhase && stageBlend > 0.001 && !actThreeArrivalStarted.current) {
      actThreeArrivalStarted.current = true;
      for (let index = 0; index < visuals.current.length; index += 1) {
        const visual = visuals.current[index];
        visual.outgoingSpinPending = false;
        startSpin(visual, index === 0 ? Math.PI * 2 : Math.PI * (0.75 + index * 0.05));
      }
    } else if (stageBlend <= 0.001 || mode === "ambient") {
      actThreeArrivalStarted.current = false;
    }

    for (let index = 0; index < visuals.current.length; index += 1) {
      const visual = visuals.current[index];
      const config = CUBES[index];
      const orbitAngle = t * 0.075 + config.phase;
      visual.orbit.set(
        Math.max(0.8, state.viewport.width * 0.08) + Math.cos(orbitAngle) * config.radius,
        -0.52 + config.yOffset + Math.sin(t * 0.6 + index) * 0.14,
        -1.34 + Math.sin(orbitAngle) * config.radius,
      );

      const slot = focusIndex < 0 ? index : (index - focusIndex + CUBES.length) % CUBES.length;
      const layout = SHOWCASE_LAYOUT[slot];
      const cameraDistance = layout.depth;
      let viewHeight: number;
      let viewWidth: number;
      if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
        const perspectiveCamera = camera as THREE.PerspectiveCamera;
        viewHeight = 2 * cameraDistance * Math.tan(THREE.MathUtils.degToRad(perspectiveCamera.getEffectiveFOV()) * 0.5);
        viewWidth = viewHeight * perspectiveCamera.aspect;
      } else {
        const orthographicCamera = camera as THREE.OrthographicCamera;
        viewHeight = (orthographicCamera.top - orthographicCamera.bottom) / orthographicCamera.zoom;
        viewWidth = (orthographicCamera.right - orthographicCamera.left) / orthographicCamera.zoom;
      }

      if (scratch) {
        const ndcX = layout.x / 50 - 1;
        const ndcY = 1 - layout.y / 50;
        visual.stagePosition.copy(scratch.cameraPosition)
          .addScaledVector(scratch.cameraForward, cameraDistance)
          .addScaledVector(scratch.cameraRight, ndcX * viewWidth * 0.5)
          .addScaledVector(scratch.cameraUp, ndcY * viewHeight * 0.5);
      }
      const entryDelay = index * 0.04;
      visual.entryProgress = quinticEaseOut(clamp01((entryRaw - entryDelay) / (1 - entryDelay)));

      if (slot !== visual.lastSlot) {
        if (visual.lastSlot < 0) {
          visual.transitionFrom.copy(visual.stagePosition);
          visual.transitionElapsed = 0.72 + visual.transitionDelay;
        } else {
          visual.transitionFrom.copy(visual.wrapper.position);
          visual.transitionElapsed = 0;
          if (scratch) {
            scratch.exitCenter.copy(visual.stagePosition).sub(visual.transitionFrom);
            const chordLengthSq = scratch.exitCenter.lengthSq();
            if (chordLengthSq > 0.0001) {
              visual.arcUp.copy(scratch.cameraUp).addScaledVector(scratch.exitCenter, -scratch.cameraUp.dot(scratch.exitCenter) / chordLengthSq).normalize();
              visual.arcDepth.copy(scratch.cameraForward).addScaledVector(scratch.exitCenter, -scratch.cameraForward.dot(scratch.exitCenter) / chordLengthSq).normalize();
            } else {
              visual.arcUp.copy(scratch.cameraUp);
              visual.arcDepth.copy(scratch.cameraForward);
            }
          }
        }
        visual.lastSlot = slot;
        if (decor && decor.lastFocusIndex !== focusIndex) decor.switchPulse = 1;
      }
      visual.transitionElapsed += dt;
      const pathProgress = clamp01((visual.transitionElapsed - visual.transitionDelay) / 0.72);
      const pathEase = smoothstep(0, 1, pathProgress);
      visual.settleProgress = visual.lastSlot >= 0 && visual.transitionElapsed < 0.72 + visual.transitionDelay
        ? pathEase
        : visual.entryProgress;
      if (mode === "ambient") {
        visual.target.copy(visual.orbit);
      } else if (stageBlend < 1 && scratch) {
        const flankSide = index % 2 === 0 ? -1 : 1;
        const verticalSide = index < 2 ? 1 : -1;
        scratch.exitCenter.copy(visual.stagePosition)
          .addScaledVector(scratch.cameraRight, flankSide * viewWidth * 0.54)
          .addScaledVector(scratch.cameraUp, verticalSide * viewHeight * 0.12)
          .addScaledVector(scratch.cameraForward, 2.1 + index * 0.16);
        visual.target.lerpVectors(scratch.exitCenter, visual.stagePosition, visual.entryProgress);
        const entryArc = Math.sin(Math.PI * visual.entryProgress);
        visual.target.addScaledVector(scratch.cameraUp, entryArc * 0.18 * verticalSide);
        visual.target.addScaledVector(scratch.cameraForward, entryArc * 0.35);
      } else {
        visual.target.copy(visual.stagePosition);
      }
      if (visual.transitionElapsed < 0.72 + visual.transitionDelay && visual.lastSlot >= 0 && stageBlend > 0.92) {
        visual.target.lerpVectors(visual.transitionFrom, visual.stagePosition, pathEase);
        const sling = Math.sin(Math.PI * pathEase);
        visual.target.addScaledVector(visual.arcUp, sling * (index % 2 === 0 ? 0.34 : -0.34));
        visual.target.addScaledVector(visual.arcDepth, sling * 0.19);
      }

      const active = activePhase && config.role === focusRole;

      const depthParallax = Math.max(0, slot) / 3;
      if (scratch && activePhase) {
        const parallax = active ? 0.08 : -0.032 * (0.5 + depthParallax * 0.5);
        visual.target.addScaledVector(scratch.cameraUp, scratch.pointerY * parallax);
        visual.target.addScaledVector(scratch.cameraRight, active ? scratch.pointerX * 0.08 : -scratch.pointerX * 0.032 * (0.5 + depthParallax * 0.5));
      }
      if (scratch && activePhase) {
        scratch.exitCenter.copy(visual.target).sub(scratch.cameraPosition);
        const projectedX = scratch.exitCenter.dot(scratch.cameraRight);
        const rightSafeLimit = viewWidth * 0.18;
        if (projectedX > rightSafeLimit) visual.target.addScaledVector(scratch.cameraRight, rightSafeLimit - projectedX);
      }

      if (exitT <= 0.0001) visual.exitStarted = false;
      if (exitT > 0 && !visual.exitStarted && scratch) {
        visual.exitStarted = true;
        scratch.exitCenter.copy(scratch.cameraPosition).addScaledVector(scratch.cameraForward, cameraDistance);
        visual.transitionFrom.copy(visual.wrapper.position).sub(scratch.exitCenter);
        visual.exitRadius = Math.max(0.001, Math.hypot(visual.transitionFrom.dot(scratch.cameraRight), visual.transitionFrom.dot(scratch.cameraUp)));
        visual.exitAngle = Math.atan2(visual.transitionFrom.dot(scratch.cameraUp), visual.transitionFrom.dot(scratch.cameraRight));
      }
      if (exitT > 0 && scratch) {
        scratch.exitCenter.copy(scratch.cameraPosition).addScaledVector(scratch.cameraForward, cameraDistance);
        const angle = visual.exitAngle + collapse * Math.PI * 3;
        const radius = THREE.MathUtils.lerp(visual.exitRadius, 0, collapse);
        visual.target.copy(scratch.exitCenter)
          .addScaledVector(scratch.cameraRight, Math.cos(angle) * radius)
          .addScaledVector(scratch.cameraUp, Math.sin(angle) * radius)
          .addScaledVector(scratch.cameraForward, Math.sin(collapse * Math.PI) * 0.34);
      }
      if (active && scratch && exitT < 0.15) visual.target.addScaledVector(scratch.cameraUp, scratch.pointerY * 0.018 + Math.sin(t * 0.8) * 0.009);
      const positionBlend = 1 - Math.exp(-8 * dt);
      visual.wrapper.position.lerp(visual.target, positionBlend);

      const targetScale = activePhase ? (layout.diameter * viewWidth) / 1.06 : config.scale;
      visual.focusScale = THREE.MathUtils.damp(visual.focusScale, targetScale, 8, dt);
      const scaleBlend = THREE.MathUtils.lerp(config.scale, visual.focusScale, stageBlend);
      visual.wrapper.scale.setScalar(scaleBlend * THREE.MathUtils.lerp(1, 0.12, collapse) * visibleOpacity);

      const spring = active ? 13 : 2.2;
      const pointerX = activePhase && scratch ? scratch.pointerX : 0;
      const pointerY = activePhase && scratch ? scratch.pointerY : 0;
      const heroPitch = active
        ? THREE.MathUtils.clamp(-pointerY * 0.10 + Math.sin(t * 0.72) * 0.006, -0.10, 0.10)
        : -pointerY * 0.08 * (0.5 + depthParallax * 0.5);
      const entryBank = (index % 2 === 0 ? -1 : 1) * 0.06 * (1 - visual.entryProgress);
      const heroRoll = (active ? Math.sin(t * 0.58) * 0.012 : 0) + entryBank;
      visual.rotationVelocity.x += (heroPitch - visual.turntable.rotation.x) * spring * dt - visual.rotationVelocity.x * (active ? 5.2 : 2.8) * dt;
      visual.rotationVelocity.z += (heroRoll - visual.turntable.rotation.z) * spring * dt - visual.rotationVelocity.z * (active ? 5.2 : 2.8) * dt;
      visual.turntable.rotation.x = normalizeAngle(visual.turntable.rotation.x + visual.rotationVelocity.x * dt + (active ? 0 : config.selfRot[0] * dt * 60));
      visual.turntable.rotation.z = normalizeAngle(visual.turntable.rotation.z + visual.rotationVelocity.z * dt + (active ? 0 : config.selfRot[2] * dt * 60));
      if (visual.spinDuration > 0) {
        visual.spinElapsed = Math.min(visual.spinDuration, visual.spinElapsed + dt);
        const spinProgress = visual.spinElapsed / visual.spinDuration;
        visual.spinAngle = THREE.MathUtils.lerp(visual.spinStartAngle, visual.spinTarget, quinticEaseOut(spinProgress));
      }
      if (visual.spinDuration > 0 && visual.spinElapsed >= visual.spinDuration) {
        visual.spinAngle = 0;
        visual.spinStartAngle = 0;
        visual.spinTarget = 0;
        visual.spinElapsed = 0;
        visual.spinDuration = 0;
        visual.turntable.rotation.x = normalizeAngle(visual.turntable.rotation.x);
        visual.turntable.rotation.y = normalizeAngle(visual.turntable.rotation.y);
        visual.turntable.rotation.z = normalizeAngle(visual.turntable.rotation.z);
      }
      const backgroundCounterTilt = active ? 0 : -pointerX * 0.112 * (0.5 + depthParallax * 0.5);
      let cameraFacingYaw = config.selfRot[1];
      if (active && scratch) {
        scratch.facingDirection.set(
          scratch.cameraPosition.x - visual.wrapper.position.x,
          0,
          scratch.cameraPosition.z - visual.wrapper.position.z,
        );
        cameraFacingYaw = Math.atan2(scratch.facingDirection.x, scratch.facingDirection.z);
      }
      const heroYaw = THREE.MathUtils.clamp(pointerX * 0.14, -0.14, 0.14);
      visual.turntable.rotation.y = normalizeAngle(visual.spinAngle + (active ? cameraFacingYaw + 0.38 + heroYaw + Math.sin(t * 0.52) * 0.018 : config.selfRot[1] + backgroundCounterTilt + collapse * Math.PI * 3));
      const expansion = active && exitT < 0.1 ? 0.08 * smoothstep(0.52, 0.96, visual.settleProgress) : 0;
      visual.expansion = THREE.MathUtils.damp(visual.expansion, expansion, 8, dt);
      if (visual.outgoingSpinPending && visual.expansion < 0.012) {
        startSpin(visual, -Math.PI * 2);
        visual.outgoingSpinPending = false;
      }
      for (let clampIndex = 0; clampIndex < visual.clamps.length; clampIndex += 1) {
        const clamp = visual.clamps[clampIndex];
        clamp.mesh.position.set(
          clamp.base.x + clamp.outward.x * visual.expansion,
          clamp.base.y + clamp.outward.y * visual.expansion,
          clamp.base.z + clamp.outward.z * visual.expansion,
        );
      }

      const dimFactor = 1;
      visual.cavityMaterial.uniforms.uOpacity.value = visibleOpacity * dimFactor;
      visual.cavityMaterial.transparent = visibleOpacity * dimFactor < 0.995;
      visual.cavityMaterial.depthWrite = visibleOpacity * dimFactor >= 0.995;
      visual.armorMaterial.opacity = visibleOpacity * dimFactor;
      visual.armorMaterial.transparent = visibleOpacity * dimFactor < 0.995;
      visual.armorMaterial.depthWrite = visibleOpacity * dimFactor >= 0.995;
      visual.clampMaterial.opacity = visibleOpacity * dimFactor;
      visual.clampMaterial.transparent = visibleOpacity * dimFactor < 0.995;
      visual.clampMaterial.depthWrite = visibleOpacity * dimFactor >= 0.995;
      visual.glassMaterial.opacity = 0.16 * visibleOpacity * dimFactor;
      const accent = visual.cavityMaterial.uniforms.uAccent.value as THREE.Color;
      accent.copy(visual.baseAccent).lerp(visual.goldColor, collapse * 0.72);
      visual.iconMaterial.opacity = visual.iconReady ? visibleOpacity * dimFactor : 0;
    }

    if (decor && scratch) {
      if (decor.lastFocusIndex !== focusIndex && focusIndex >= 0) {
        decor.lastFocusIndex = focusIndex;
        decor.targetColor.set(CUBES[focusIndex].accent);
        decor.switchPulse = 1;
      }
      const heroIndex = focusIndex >= 0 ? focusIndex : step;
      const hero = visuals.current[heroIndex];
      if (hero) {
        const breathing = 0.92 + Math.sin(t * 0.7) * 0.08;
        const auraOpacity = activePhase ? Math.min(0.16, 0.14 * stageBlend * exitFade * (1 - collapse) * breathing) : 0;
        decor.color.lerp(decor.targetColor, 1 - Math.exp(-5.5 * dt));
        decor.aura.material.uniforms.uColor.value.copy(decor.color);
        decor.aura.material.uniforms.uOpacity.value = auraOpacity;
        // Cube bounds stay inside a radius below 1.0x its scale, including the open clamps.
        // Place the camera-facing billboard 1.15x the rendered scale behind that bound.
        decor.aura.position.copy(hero.wrapper.position).addScaledVector(scratch.cameraForward, hero.wrapper.scale.x * 1.15 + 0.02);
        decor.aura.quaternion.copy(camera.quaternion);
        const hazeScale = Math.max(0.2, hero.focusScale) * 3.9;
        decor.aura.scale.set(hazeScale, hazeScale, 1);
        const emitterActive = activePhase && focusIndex >= 0 && scrollProgress >= ACT_THREE_START;
        const emitterIgnition = smoothstep(0.62, 1, hero.settleProgress);
        const emitterSwapFade = 1 - decor.switchPulse;
        const emitterExitFade = 1 - smoothstep(0, 0.25, exitT);
        const emitterOpacity = emitterActive ? emitterIgnition * emitterSwapFade * emitterExitFade : 0;
        decor.emitterRing.visible = emitterActive && emitterOpacity > 0.001;
        decor.emitterRing.material.uniforms.uColor.value.copy(decor.color);
        decor.emitterRing.material.uniforms.uTime.value = t;
        decor.emitterRing.material.uniforms.uOpacity.value = emitterOpacity;
        decor.emitterRing.position.copy(hero.wrapper.position);
        decor.emitterRing.position.y -= hero.wrapper.scale.x * 1.02 + 0.025;
        const emitterScale = hero.wrapper.scale.x * 1.9 * (0.78 + 0.22 * emitterIgnition);
        decor.emitterRing.scale.set(emitterScale, emitterScale, 1);
        const bounceLight = stageLights.current[1];
        if (bounceLight) {
          bounceLight.color.copy(decor.color);
          bounceLight.position.set(
            hero.wrapper.position.x,
            hero.wrapper.position.y - hero.wrapper.scale.x * 0.62,
            hero.wrapper.position.z + hero.wrapper.scale.x * 0.28,
          );
        }
        decor.switchPulse = THREE.MathUtils.damp(decor.switchPulse, 0, 3.2, dt);
      } else {
        decor.aura.material.uniforms.uOpacity.value = 0;
        decor.emitterRing.visible = false;
        decor.emitterRing.material.uniforms.uOpacity.value = 0;
      }
    }
  });

  const onPointerEnter = (role: CubeRole) => (event: { stopPropagation: () => void }) => {
    if (mode !== "showcase") return;
    event.stopPropagation();
    hoveredRole.current = role;
    window.dispatchEvent(new CustomEvent("cube-relay-hover", { detail: { role } }));
    document.body.style.cursor = "pointer";
  };
  const onPointerLeave = (role: CubeRole) => (event: { stopPropagation: () => void }) => {
    if (mode !== "showcase") return;
    event.stopPropagation();
    if (hoveredRole.current === role) {
      hoveredRole.current = null;
      window.dispatchEvent(new CustomEvent("cube-relay-hover", { detail: { role: null } }));
    }
    document.body.style.cursor = "";
  };
  const onPointerClick = (role: CubeRole) => (event: { stopPropagation: () => void }) => {
    if (mode !== "showcase") return;
    event.stopPropagation();
    window.dispatchEvent(new CustomEvent("cube-showcase-active", { detail: { role } }));
  };

  return (
    <group>
      {CUBES.map((cube, index) => (
        <group key={cube.role} ref={(group) => { wrappers.current[index] = group; }}>
          <mesh
            ref={(mesh) => { hitboxes.current[index] = mesh; }}
            dispose={null}
            onPointerOver={onPointerEnter(cube.role)}
            onPointerOut={onPointerLeave(cube.role)}
            onClick={onPointerClick(cube.role)}
          />
        </group>
      ))}
    </group>
  );
}
