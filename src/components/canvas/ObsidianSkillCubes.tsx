"use client";

import React, { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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
  { role: "SYSTEMS", logoPath: null, accent: "#E6192E", iconTint: "#FF5A66", rimShadow: "#240206", radius: 3.8, phase: Math.PI, yOffset: -0.4, scale: 0.67, selfRot: [0.002, 0.0035, 0.0015] },
  { role: "RUNTIME", logoPath: "/icons/node.svg", accent: "#F2481B", iconTint: "#FF7847", rimShadow: "#290702", radius: 4.2, phase: Math.PI / 2, yOffset: 2.0, scale: 0.74, selfRot: [0.0025, 0.002, 0.001] },
  { role: "INTERFACE", logoPath: "/icons/react.svg", accent: "#FF8C1A", iconTint: "#FFB347", rimShadow: "#2B1100", radius: 3.5, phase: 0, yOffset: 1.4, scale: 0.82, selfRot: [0.0015, 0.003, 0.001] },
  { role: "DATA", logoPath: "/icons/mongodb.svg", accent: "#FFBE45", iconTint: "#FFD56B", rimShadow: "#291A00", radius: 4.6, phase: (3 * Math.PI) / 2, yOffset: -1.0, scale: 0.71, selfRot: [0.001, 0.0025, 0.0015] },
];

const FACE_LAYOUTS: Array<{
  position: [number, number, number];
  rotation: [number, number, number];
  normal: [number, number, number];
}> = [
  { position: [0, 0, 0.455], rotation: [0, 0, 0], normal: [0, 0, 1] },
  { position: [0, 0, -0.455], rotation: [0, Math.PI, 0], normal: [0, 0, -1] },
  { position: [0.455, 0, 0], rotation: [0, Math.PI / 2, 0], normal: [1, 0, 0] },
  { position: [-0.455, 0, 0], rotation: [0, -Math.PI / 2, 0], normal: [-1, 0, 0] },
  { position: [0, 0.455, 0], rotation: [-Math.PI / 2, 0, 0], normal: [0, 1, 0] },
  { position: [0, -0.455, 0], rotation: [Math.PI / 2, 0, 0], normal: [0, -1, 0] },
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
  canvas.width = 1024;
  canvas.height = 1024;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the Python glyph canvas.");

  context.fillStyle = tint;
  context.beginPath();
  context.moveTo(512, 98);
  context.bezierCurveTo(372, 98, 286, 128, 286, 254);
  context.lineTo(286, 384);
  context.bezierCurveTo(286, 415, 310, 438, 341, 438);
  context.lineTo(623, 438);
  context.lineTo(623, 479);
  context.lineTo(383, 479);
  context.bezierCurveTo(244, 479, 196, 528, 196, 666);
  context.bezierCurveTo(196, 804, 246, 852, 382, 852);
  context.lineTo(473, 852);
  context.lineTo(473, 724);
  context.bezierCurveTo(473, 666, 515, 626, 573, 626);
  context.lineTo(688, 626);
  context.bezierCurveTo(745, 626, 786, 585, 786, 527);
  context.lineTo(786, 254);
  context.bezierCurveTo(786, 128, 652, 98, 512, 98);
  context.closePath();
  context.fill();
  context.globalCompositeOperation = "destination-out";
  context.beginPath();
  context.arc(604, 220, 29, 0, Math.PI * 2);
  context.fill();

  context.globalCompositeOperation = "source-over";
  context.fillStyle = tint;
  context.beginPath();
  context.moveTo(642, 545);
  context.lineTo(784, 545);
  context.bezierCurveTo(922, 545, 955, 594, 955, 730);
  context.bezierCurveTo(955, 863, 905, 900, 770, 900);
  context.lineTo(512, 900);
  context.bezierCurveTo(382, 900, 333, 854, 333, 724);
  context.lineTo(333, 686);
  context.bezierCurveTo(333, 656, 358, 632, 388, 632);
  context.lineTo(642, 632);
  context.closePath();
  context.fill();
  context.globalCompositeOperation = "destination-out";
  context.beginPath();
  context.arc(420, 786, 28, 0, Math.PI * 2);
  context.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = anisotropy;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createTintedSvgTexture(path: string, tint: string, anisotropy: number, isCancelled: () => boolean) {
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
        canvas.width = 1024;
        canvas.height = 1024;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error(`Could not rasterize icon: ${path}`));
          return;
        }
        context.drawImage(image, 48, 48, 928, 928);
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

function createChassisGeometry() {
  const half = 0.5;
  const cut = 0.085;
  const outer = new THREE.Shape();
  outer.moveTo(-half + cut, -half);
  outer.lineTo(half - cut, -half);
  outer.lineTo(half, -half + cut);
  outer.lineTo(half, half - cut);
  outer.lineTo(half - cut, half);
  outer.lineTo(-half + cut, half);
  outer.lineTo(-half, half - cut);
  outer.lineTo(-half, -half + cut);
  outer.closePath();

  const opening = new THREE.Path();
  opening.moveTo(-0.315, -0.37);
  opening.lineTo(-0.37, -0.315);
  opening.lineTo(-0.37, 0.315);
  opening.lineTo(-0.315, 0.37);
  opening.lineTo(0.315, 0.37);
  opening.lineTo(0.37, 0.315);
  opening.lineTo(0.37, -0.315);
  opening.lineTo(0.315, -0.37);
  opening.closePath();
  outer.holes.push(opening);

  const face = new THREE.ExtrudeGeometry(outer, {
    depth: 0.09,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.025,
    bevelThickness: 0.025,
    curveSegments: 1,
  });
  face.translate(0, 0, -0.045);

  const faceGeometries: THREE.BufferGeometry[] = [];
  FACE_LAYOUTS.forEach((layout) => {
    const transformed = face.clone();
    const position = new THREE.Vector3(...layout.position);
    const rotation = new THREE.Euler(...layout.rotation);
    const quaternion = new THREE.Quaternion().setFromEuler(rotation);
    transformed.applyMatrix4(new THREE.Matrix4().compose(position, quaternion, new THREE.Vector3(1, 1, 1)));
    faceGeometries.push(transformed);
  });
  face.dispose();

  const chassis = mergeGeometries(faceGeometries, false);
  faceGeometries.forEach((geometry) => geometry.dispose());
  if (!chassis) throw new Error("Could not merge the titanium chassis faces.");
  chassis.computeVertexNormals();
  return chassis;
}

function createClampGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.18, 0);
  shape.lineTo(0, 0.18);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    curveSegments: 1,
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
        float center = exp(-radius * radius * 4.4);
        float rimShadow = smoothstep(0.38, 1.12, max(abs(p.x), abs(p.y)));
        float rimLight = exp(-pow((radius - 0.72) * 15.0, 2.0)) * 0.08;
        vec3 color = mix(uAccent * 0.34, uShadow, rimShadow * 0.92);
        color = mix(color, uAccent, center * 0.32);
        color += uAccent * rimLight;
        gl_FragColor = vec4(color, uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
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
      { size: [3.8, 2.1] as [number, number], position: [0, 3.1, 0] as [number, number, number], rotation: [Math.PI / 2, 0, 0] as [number, number, number], color: "#F6F8FF" },
      { size: [1.15, 4.8] as [number, number], position: [-3.2, 0.15, 0] as [number, number, number], rotation: [0, -Math.PI / 2, 0] as [number, number, number], color: "#DCE8FF" },
      { size: [0.72, 4.4] as [number, number], position: [3.0, 0.15, 0] as [number, number, number], rotation: [0, Math.PI / 2, 0] as [number, number, number], color: "#FFFFFF" },
      { size: [2.8, 0.82] as [number, number], position: [0, -2.6, 0.5] as [number, number, number], rotation: [-Math.PI / 2, 0, 0] as [number, number, number], color: "#FFB36C" },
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

    const chassisGeometry = createChassisGeometry();
    const clampGeometry = createClampGeometry();
    const cavityGeometry = new THREE.PlaneGeometry(0.62, 0.62);
    const glassGeometry = new RoundedBoxGeometry(0.62, 0.62, 0.016, 3, 0.035);
    const iconGeometry = new THREE.PlaneGeometry(0.39, 0.39);
    const hitGeometry = new THREE.BoxGeometry(1.16, 1.16, 1.16);
    [chassisGeometry, clampGeometry, cavityGeometry, glassGeometry, iconGeometry, hitGeometry].forEach((geometry) => geometries.add(geometry));

    const armorMaterial = new THREE.MeshStandardMaterial({
      color: "#D6DEE8",
      metalness: 0.9,
      roughness: 0.24,
      roughnessMap: brushedTexture,
      bumpMap: brushedTexture,
      bumpScale: 0.012,
      envMap: studioEnvironment,
      envMapIntensity: 1.45,
      emissive: "#111821",
      emissiveIntensity: 0.13,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: true,
    });
    const clampMaterial = armorMaterial;
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: "#697386",
      metalness: 0.12,
      roughness: 0.24,
      clearcoat: 0.35,
      clearcoatRoughness: 0.12,
      envMap: studioEnvironment,
      envMapIntensity: 0.24,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      toneMapped: true,
    });
    materials.add(armorMaterial);
    materials.add(glassMaterial);
    sharedOpacityMaterials.current = [armorMaterial, glassMaterial];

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

      const chassis = new THREE.Mesh(chassisGeometry, armorMaterial);
      chassis.raycast = () => {};
      turntable.add(chassis);

      const clamps: ClampPart[] = [];
      for (const signX of [-1, 1]) {
        for (const signY of [-1, 1]) {
          const clamp = new THREE.Mesh(clampGeometry, clampMaterial);
          clamp.raycast = () => {};
          clamp.scale.set(signX, signY, 1);
          clamp.position.set(signX * 0.285, signY * 0.285, 0.455);
          turntable.add(clamp);
          clamps.push({
            mesh: clamp,
            base: new THREE.Vector3(signX * 0.285, signY * 0.285, 0.455),
            outward: new THREE.Vector3(signX, signY, 0).normalize(),
          });
        }
      }

      FACE_LAYOUTS.forEach((face) => {
        const facePosition = new THREE.Vector3(...face.position).addScaledVector(new THREE.Vector3(...face.normal), -0.065);
        const faceRotation = new THREE.Euler(...face.rotation);
        const cavity = new THREE.Mesh(cavityGeometry, cavityMaterial);
        cavity.raycast = () => {};
        cavity.position.copy(facePosition);
        cavity.rotation.copy(faceRotation);
        cavity.renderOrder = 1;
        turntable.add(cavity);

        const pane = new THREE.Mesh(glassGeometry, glassMaterial);
        pane.raycast = () => {};
        pane.position.copy(facePosition).addScaledVector(new THREE.Vector3(...face.normal), 0.018);
        pane.rotation.copy(faceRotation);
        pane.renderOrder = 2;
        turntable.add(pane);
      });

      const iconPlane = new THREE.Mesh(iconGeometry, iconMaterial);
      iconPlane.raycast = () => {};
      iconPlane.position.set(0, 0, 0.421);
      iconPlane.renderOrder = 3;
      turntable.add(iconPlane);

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

    if (sharedOpacityMaterials.current.length > 0) sharedOpacityMaterials.current[0].opacity = visibleOpacity;
    if (sharedOpacityMaterials.current.length > 1) sharedOpacityMaterials.current[1].opacity = 0.08 * visibleOpacity;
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
      visual.rotationVelocity.x += (-visual.turntable.rotation.x * spring - visual.rotationVelocity.x * (active ? 5.2 : 2.8)) * delta;
      visual.rotationVelocity.z += (-visual.turntable.rotation.z * spring - visual.rotationVelocity.z * (active ? 5.2 : 2.8)) * delta;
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
      visual.turntable.rotation.y = visual.spinAngle + (active ? 0 : config.selfRot[1]);

      const expansion = active ? 0.125 : 0;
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
