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
  orbit: THREE.Vector3;
  target: THREE.Vector3;
  stagePosition: THREE.Vector3;
  rotationVelocity: THREE.Vector3;
  lastActive: boolean;
  expansion: number;
  focusScale: number;
  spinAngle: number;
  spinVelocity: number;
  spinTarget: number;
  iconReady: boolean;
}

interface ProjectionScratch {
  cameraPosition: THREE.Vector3;
  cameraRight: THREE.Vector3;
  cameraUp: THREE.Vector3;
  cameraForward: THREE.Vector3;
}

const CUBES: CubeConfig[] = [
  { role: "SYSTEMS", logoPath: null, accent: "#E6192E", iconTint: "#FF6070", rimShadow: "#1E0205", radius: 3.8, phase: Math.PI, yOffset: -0.4, scale: 0.67, selfRot: [0.002, 0.0035, 0.0015] },
  { role: "RUNTIME", logoPath: "/icons/node.svg", accent: "#16C77A", iconTint: "#5CF5AE", rimShadow: "#021B10", radius: 4.2, phase: Math.PI / 2, yOffset: 2.0, scale: 0.74, selfRot: [0.0025, 0.002, 0.001] },
  { role: "INTERFACE", logoPath: "/icons/react.svg", accent: "#19B5FE", iconTint: "#75E4FF", rimShadow: "#021524", radius: 3.5, phase: 0, yOffset: 1.4, scale: 0.82, selfRot: [0.0015, 0.003, 0.001] },
  { role: "DATA", logoPath: "/icons/mongodb.svg", accent: "#E59819", iconTint: "#FFD666", rimShadow: "#1F1202", radius: 4.6, phase: (3 * Math.PI) / 2, yOffset: -1.0, scale: 0.71, selfRot: [0.001, 0.0025, 0.0015] },
];

const SHOWCASE_LAYOUT = [
  { x: 29, y: 55, depth: 5.2, diameter: 0.135 },
  { x: 45, y: 31, depth: 7.4, diameter: 0.068 },
  { x: 51, y: 48, depth: 8.8, diameter: 0.063 },
  { x: 56, y: 64, depth: 10.2, diameter: 0.058 },
] as const;

const ACT_THREE_START = 0.55;
const ACT_THREE_FADE_IN_END = 0.595;
const ACT_THREE_STEP_END = 0.79;
const ACT_THREE_EXIT_END = 0.82;

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function stepForScroll(progress: number) {
  return Math.min(3, Math.floor(clamp01((progress - ACT_THREE_START) / (ACT_THREE_STEP_END - ACT_THREE_START)) * 4));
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
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uAccent;
      uniform vec3 uShadow;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float radius = length(p);
        float edgeDistance = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float edgeVignette = 1.0 - smoothstep(0.015, 0.34, edgeDistance);
        float center = exp(-radius * radius * 3.2);
        float jewel = smoothstep(0.04, 0.72, center) * 0.52;
        vec3 color = mix(uAccent * 0.38, uShadow, edgeVignette * 0.97);
        color = mix(color, uAccent * 0.72, jewel);
        color += uAccent * exp(-pow((edgeDistance - 0.11) * 20.0, 2.0)) * 0.045;
        gl_FragColor = vec4(color * uOpacity, 1.0);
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
  const actThreeOpacity = smoothstep(ACT_THREE_START, ACT_THREE_FADE_IN_END, progress);
  return Math.max(ambientOpacity, actThreeOpacity);
}

function exitOpacity(progress: number) {
  return 1 - smoothstep(ACT_THREE_STEP_END, ACT_THREE_EXIT_END, progress);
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
  const sharedOpacityMaterials = useRef<THREE.Material[]>([]);
  const stageLights = useRef<THREE.Light[]>([]);
  const projectionScratch = useRef<ProjectionScratch | null>(null);
  const selectedRole = useRef<CubeRole | null>(null);
  const hoveredRole = useRef<CubeRole | null>(null);
  const lastScrollStep = useRef(-1);
  const overrideScrollStep = useRef(-1);
  const currentScrollStep = useRef(0);
  const renderer = useThree((state) => state.gl);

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
    };
    projectionScratch.current = scratch;

    const studioScene = new THREE.Scene();
    studioScene.background = new THREE.Color("#020307");
    const softboxes = [
      { size: [3.2, 1.45] as [number, number], position: [0.45, 3.0, -0.35] as [number, number, number], rotation: [1.38, 0.14, 0.1] as [number, number, number], color: "#E4EAF2" },
      { size: [0.85, 4.0] as [number, number], position: [-3.0, 0.1, -0.2] as [number, number, number], rotation: [0.08, -Math.PI / 2, -0.06] as [number, number, number], color: "#B8C5D8" },
      { size: [0.62, 3.8] as [number, number], position: [2.8, 0.1, -0.4] as [number, number, number], rotation: [0.04, Math.PI / 2, 0.08] as [number, number, number], color: "#D1DCEB" },
      { size: [2.3, 0.58] as [number, number], position: [-0.25, -2.5, 0.25] as [number, number, number], rotation: [-1.42, -0.1, 0.04] as [number, number, number], color: "#B9A38E" },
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
    const studioTarget = pmremGenerator.fromScene(studioScene, 0.04);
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
      color: "#DCE4F0",
      metalness: 0.72,
      roughness: 0.25,
      roughnessMap: brushedTexture,
      bumpMap: brushedTexture,
      bumpScale: 0.01,
      envMap: studioEnvironment,
      envMapIntensity: 1.25,
      emissive: "#080A10",
      emissiveIntensity: 0.035,
      side: THREE.FrontSide,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      depthTest: true,
      toneMapped: true,
    });
    const clampMaterial = armorMaterial;
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: "#332C37",
      metalness: 0.04,
      roughness: 0.19,
      clearcoat: 0.42,
      clearcoatRoughness: 0.16,
      envMap: studioEnvironment,
      envMapIntensity: 0.16,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: true,
    });
    materials.add(armorMaterial);
    materials.add(glassMaterial);
    sharedOpacityMaterials.current = [glassMaterial];

    const hitMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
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

    CUBES.forEach((config, index) => {
      const wrapper = mountedWrappers[index];
      if (!wrapper) return;
      const turntable = new THREE.Group();
      wrapper.add(turntable);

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
        const piece = new THREE.Mesh(geometry, armorMaterial);
        piece.position.set(...position);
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
          const clamp = new THREE.Mesh(clampGeometry, clampMaterial);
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
      chamber.raycast = () => {};
      chamber.renderOrder = 1;
      turntable.add(chamber);

      const pane = new THREE.Mesh(glassGeometry, glassMaterial);
      pane.raycast = () => {};
      pane.renderOrder = 2;
      turntable.add(pane);

      const frontIcon = new THREE.Mesh(iconGeometry, iconMaterial);
      frontIcon.position.set(0, 0, 0.428);
      frontIcon.renderOrder = 3;
      frontIcon.raycast = () => {};
      turntable.add(frontIcon);
      const sideIcon = new THREE.Mesh(iconGeometry, iconMaterial);
      sideIcon.position.set(0.428, 0, 0);
      sideIcon.rotation.y = Math.PI / 2;
      sideIcon.renderOrder = 3;
      sideIcon.raycast = () => {};
      turntable.add(sideIcon);
      const topIcon = new THREE.Mesh(iconGeometry, iconMaterial);
      topIcon.position.set(0, 0.428, 0);
      topIcon.rotation.x = -Math.PI / 2;
      topIcon.renderOrder = 3;
      topIcon.raycast = () => {};
      turntable.add(topIcon);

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
        orbit: new THREE.Vector3(),
        target: new THREE.Vector3(),
        stagePosition: new THREE.Vector3(),
        rotationVelocity: new THREE.Vector3(),
        lastActive: false,
        expansion: 0,
        focusScale: config.scale,
        spinAngle: 0,
        spinVelocity: 0,
        spinTarget: 0,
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
      sharedOpacityMaterials.current = [];
      stageLights.current = [];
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
  }, [mode]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const step = stepForScroll(scrollProgress);
    currentScrollStep.current = step;
    if (lastScrollStep.current !== step) {
      if (lastScrollStep.current >= 0 && overrideScrollStep.current !== step) selectedRole.current = null;
      hoveredRole.current = null;
      lastScrollStep.current = step;
    }

    const stageBlend = smoothstep(ACT_THREE_START, ACT_THREE_FADE_IN_END, scrollProgress);
    const visibleOpacity = stageOpacity(scrollProgress) * clamp01(cubesOpacity) * exitOpacity(scrollProgress);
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
    const scratch = projectionScratch.current;
    const camera = state.camera;

    if (sharedOpacityMaterials.current.length > 0) sharedOpacityMaterials.current[0].opacity = 0.16 * visibleOpacity;
    if (scratch) {
      camera.updateMatrixWorld();
      camera.getWorldPosition(scratch.cameraPosition);
      camera.getWorldDirection(scratch.cameraForward);
      scratch.cameraRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      scratch.cameraUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    }
    if (stageLights.current.length === 2) {
      stageLights.current[0].intensity = mode === "showcase" ? 3.4 : 0.18;
      stageLights.current[1].intensity = mode === "showcase" ? 0.72 : 0.12;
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

      visual.target.lerpVectors(visual.orbit, visual.stagePosition, stageBlend);
      const positionBlend = 1 - Math.exp(-8 * delta);
      visual.wrapper.position.lerp(visual.target, positionBlend);

      const active = activePhase && config.role === focusRole;
      const targetScale = activePhase ? (layout.diameter * viewWidth) / 1.06 : config.scale;
      visual.focusScale = THREE.MathUtils.damp(visual.focusScale, targetScale, 8, delta);
      const scaleBlend = THREE.MathUtils.lerp(config.scale, visual.focusScale, stageBlend);
      visual.wrapper.scale.setScalar(scaleBlend * visibleOpacity);

      if (active && !visual.lastActive) visual.spinTarget = visual.spinAngle + Math.PI * 2;
      const spring = active ? 13 : 2.2;
      const heroPitch = active ? 0.16 + Math.sin(t * 0.72) * 0.012 : 0;
      const heroRoll = active ? Math.sin(t * 0.58) * 0.018 : 0;
      visual.rotationVelocity.x += (heroPitch - visual.turntable.rotation.x) * spring * delta - visual.rotationVelocity.x * (active ? 5.2 : 2.8) * delta;
      visual.rotationVelocity.z += (heroRoll - visual.turntable.rotation.z) * spring * delta - visual.rotationVelocity.z * (active ? 5.2 : 2.8) * delta;
      visual.turntable.rotation.x += visual.rotationVelocity.x * delta + (active ? 0 : config.selfRot[0]);
      visual.turntable.rotation.z += visual.rotationVelocity.z * delta + (active ? 0 : config.selfRot[2]);
      const spinAcceleration = (visual.spinTarget - visual.spinAngle) * 34 - visual.spinVelocity * 11;
      visual.spinVelocity += spinAcceleration * delta;
      visual.spinAngle += visual.spinVelocity * delta;
      if (visual.spinTarget > 0 && Math.abs(visual.spinTarget - visual.spinAngle) < 0.006 && Math.abs(visual.spinVelocity) < 0.035) {
        visual.spinAngle = 0;
        visual.spinVelocity = 0;
        visual.spinTarget = 0;
      }
      visual.turntable.rotation.y = visual.spinAngle + (active ? 0.44 + Math.sin(t * 0.52) * 0.018 : config.selfRot[1]);

      const expansion = active ? 0.06 : 0;
      visual.expansion = THREE.MathUtils.damp(visual.expansion, expansion, 8, delta);
      for (let clampIndex = 0; clampIndex < visual.clamps.length; clampIndex += 1) {
        const clamp = visual.clamps[clampIndex];
        clamp.mesh.position.set(
          clamp.base.x + clamp.outward.x * visual.expansion,
          clamp.base.y + clamp.outward.y * visual.expansion,
          clamp.base.z + clamp.outward.z * visual.expansion,
        );
      }

      const dimFactor = activePhase && focusRole && !active ? 0.65 : 1;
      visual.cavityMaterial.uniforms.uOpacity.value = visibleOpacity * dimFactor;
      visual.iconMaterial.opacity = visual.iconReady ? visibleOpacity * dimFactor : 0;
      visual.lastActive = active;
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
