"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ACT_FOUR_CORE_POSITION } from "@/animations/actFourChoreography";

// ═══════════════════════════════════════════════════════════════════════
// REALISTIC CONSTELLATIONS — Clean stick-figure asterisms
// No messy crossing lines. Recognizable mythological shapes.
// ═══════════════════════════════════════════════════════════════════════
const clusters = [
  {
    // ORION — The Hunter: belt of 3, shoulders, knees
    name: "orion",
    nodes: [
      [-7.0,  9.0, -22.0],  // 0 left shoulder
      [-5.0,  9.0, -22.0],  // 1 belt left
      [-3.0,  9.0, -22.0],  // 2 belt center
      [-1.0,  9.0, -22.0],  // 3 belt right
      [-6.0, 12.5, -23.0],  // 4 right shoulder
      [-4.0, 12.5, -23.0],  // 5 (unused spacer)
      [-5.5,  6.0, -21.0],  // 6 left knee
      [-2.5,  6.0, -21.0],  // 7 right knee
    ] as [number, number, number][],
    connections: [[0,1],[1,2],[2,3],[0,4],[3,4],[1,6],[2,7]] as [number, number][]
  },
  {
    // BIG DIPPER — Handle + bowl
    name: "dipper",
    nodes: [
      [10.0, 11.0, -26.0],  // 0 handle end
      [12.0, 11.5, -26.0],  // 1 handle mid
      [14.0, 11.0, -26.0],  // 2 bowl top-left
      [15.5,  9.0, -26.0],  // 3 bowl top-right
      [15.0,  7.0, -26.0],  // 4 bowl bottom-right
      [13.0,  6.5, -26.0],  // 5 bowl bottom-left
      [11.5,  7.5, -26.0],  // 6 bowl inner-left
    ] as [number, number, number][],
    connections: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,2]] as [number, number][]
  },
  {
    // CASSIOPEIA — Classic W in the sky
    name: "cassiopeia",
    nodes: [
      [-2.0, 13.5, -24.0],  // 0
      [-1.0, 11.0, -24.0],  // 1
      [ 0.0, 12.5, -24.0],  // 2
      [ 1.0, 11.0, -24.0],  // 3
      [ 2.0, 13.5, -24.0],  // 4
    ] as [number, number, number][],
    connections: [[0,1],[1,2],[2,3],[3,4]] as [number, number][]
  },
  {
    // CYGNUS — Northern Cross
    name: "cygnus",
    nodes: [
      [ 6.0, 16.0, -28.0],  // 0 head
      [ 6.0, 13.5, -28.0],  // 1 neck
      [ 6.0, 11.0, -28.0],  // 2 body
      [ 6.0,  8.5, -28.0],  // 3 lower body
      [ 4.5,  7.5, -28.0],  // 4 left wing
      [ 7.5,  7.5, -28.0],  // 5 right wing
    ] as [number, number, number][],
    connections: [[0,1],[1,2],[2,3],[3,4],[3,5]] as [number, number][]
  },
  {
    // LEO — Sickle mane + triangular body
    name: "leo",
    nodes: [
      [-12.0,  7.5, -25.0],  // 0 nose
      [-10.5,  9.0, -25.0],  // 1 mane top
      [-10.0,  6.5, -25.0],  // 2 mane bottom
      [-8.5,  8.0, -25.0],  // 3 neck
      [-8.0,  5.5, -25.0],  // 4 hind
    ] as [number, number, number][],
    connections: [[0,1],[1,2],[2,0],[1,3],[3,4]] as [number, number][]
  },
  {
    // CANIS MAJOR — Winter triangle
    name: "canis",
    nodes: [
      [16.0,  8.5, -30.0],  // 0
      [18.5, 10.0, -30.0],  // 1
      [17.5,  6.5, -30.0],  // 2
    ] as [number, number, number][],
    connections: [[0,1],[1,2],[2,0]] as [number, number][]
  },
  {
    // HERCULES — Keystone box
    name: "hercules",
    nodes: [
      [20.0, 10.5, -32.0],  // 0 top-left
      [22.0, 10.5, -32.0],  // 1 top-right
      [22.0,  8.0, -32.0],  // 2 bottom-right
      [20.0,  8.0, -32.0],  // 3 bottom-left
      [21.0, 13.0, -31.0],  // 4 arm
    ] as [number, number, number][],
    connections: [[0,1],[1,2],[2,3],[3,0],[1,4]] as [number, number][]
  },
];

const allNodes = clusters.flatMap(c => c.nodes);

export type CardContrastUniforms = {
  uCardCenter: { value: THREE.Vector2 };
  uCardHalfSize: { value: THREE.Vector2 };
  uCardDim: { value: number };
};

const NO_CARD_CONTRAST: CardContrastUniforms = {
  uCardCenter: { value: new THREE.Vector2(0, 0) },
  uCardHalfSize: { value: new THREE.Vector2(0.22, 0.28) },
  uCardDim: { value: 0 },
};

const ACT_ONE_STAR_COUNT = 1_450;
const ACT_ONE_STAR_DISTANCE = 64;
const ACT_ONE_DUST_DISTANCE = 78;
const ACT_ONE_CAMERA_POSITION = new THREE.Vector3(0, 2.717304, 7.6);
const ACT_ONE_CAMERA_TARGET = new THREE.Vector3(0, 1.483356, -1.18);
const ACT_ONE_WORLD_UP = new THREE.Vector3(0, 1, 0);
const ACT_ONE_CAMERA_FORWARD = ACT_ONE_CAMERA_TARGET.clone()
  .sub(ACT_ONE_CAMERA_POSITION)
  .normalize();
const ACT_ONE_CAMERA_FRAME = new THREE.Matrix4().lookAt(
  ACT_ONE_CAMERA_POSITION,
  ACT_ONE_CAMERA_TARGET,
  ACT_ONE_WORLD_UP,
);
const ACT_ONE_CAMERA_QUATERNION = new THREE.Quaternion()
  .setFromRotationMatrix(ACT_ONE_CAMERA_FRAME);
const ACT_ONE_STAR_POSITION = ACT_ONE_CAMERA_POSITION.clone()
  .addScaledVector(ACT_ONE_CAMERA_FORWARD, ACT_ONE_STAR_DISTANCE);
const ACT_ONE_DUST_POSITION = ACT_ONE_CAMERA_POSITION.clone()
  .addScaledVector(ACT_ONE_CAMERA_FORWARD, ACT_ONE_DUST_DISTANCE);

// Math before the dust GLSL: normalized UVs define a broad diagonal band;
// warped four-octave value noise modulates its filaments, and smoothstep fades
// both the band edges and the scroll-controlled opacity without hard cutoffs.
const ACT_ONE_DUST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ACT_ONE_DUST_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int octave = 0; octave < 4; octave++) {
      value += amplitude * valueNoise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec2 drift = vec2(uTime * 0.0011, -uTime * 0.0007);
    vec2 warp = vec2(
      fbm(vUv * 4.2 + drift),
      fbm(vUv * 4.2 + vec2(7.3, 3.1) - drift)
    );
    float clouds = fbm(vUv * 8.0 + warp * 1.7);
    float fineDust = fbm(vUv * 19.0 + warp * 3.0 + vec2(2.4, 8.1));

    float diagonalCenter = mix(0.60, 1.04, 1.0 - vUv.y);
    float warpedDistance = abs(vUv.x - diagonalCenter + (warp.x - 0.5) * 0.09);
    float band = 1.0 - smoothstep(0.045, 0.36, warpedDistance);
    float rightFade = smoothstep(0.46, 0.72, vUv.x);
    float verticalFade = smoothstep(0.015, 0.12, vUv.y)
      * (1.0 - smoothstep(0.91, 1.0, vUv.y));
    vec2 apexUv = (vUv - vec2(0.83, 0.70)) * vec2(1.2, 1.0);
    vec2 tailUv = (vUv - vec2(0.84, 0.34)) * vec2(1.3, 0.85);
    float apexCloud = 1.0 - smoothstep(0.10, 0.69, length(apexUv));
    float lowerRightTail = 1.0 - smoothstep(0.12, 0.72, length(tailUv));
    float rightCluster = max(apexCloud, lowerRightTail * 0.32);
    float dustContrast = mix(0.42, 1.0, clouds) * mix(0.82, 1.0, fineDust);
    float veil = max(band * 0.32, rightCluster) * rightFade * verticalFade * dustContrast;
    if (veil < 0.006 || uOpacity <= 0.0001) discard;

    // Linear RGB blends the requested #162640–#294266 slate-blue range.
    // Screen-space dither breaks up quantization without adding visible grain.
    float haze = smoothstep(0.28, 0.78, clouds);
    float dither = (hash21(gl_FragCoord.xy) - 0.5) * 0.0018;
    vec3 dustColor = mix(vec3(0.008, 0.019, 0.045), vec3(0.024, 0.055, 0.12), haze);
    dustColor = max(dustColor + vec3(dither), 0.0);
    gl_FragColor = vec4(dustColor, veil * uOpacity * 0.76);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Math before the star GLSL: point diameter is authored in CSS pixels and
// multiplied by drawing-buffer pixel ratio; brightness and temperature color
// remain independent, while only a minority receives low-amplitude scintillation.
const ACT_ONE_STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aBrightness;
  attribute float aScintillation;
  attribute vec3 aTemperatureColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying float vBrightness;
  varying float vSize;
  varying vec3 vTemperatureColor;
  void main() {
    float microTwinkle = 0.94 + 0.06 * sin(uTime * 0.42 + aPhase);
    vAlpha = mix(1.0, microTwinkle, aScintillation);
    vBrightness = aBrightness * uOpacity;
    vSize = aSize;
    vTemperatureColor = aTemperatureColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const ACT_ONE_STAR_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  varying float vBrightness;
  varying float vSize;
  varying vec3 vTemperatureColor;
  void main() {
    float radius = length(gl_PointCoord - vec2(0.5));
    float core = 1.0 - smoothstep(0.24, 0.5, radius);
    float heroFraction = smoothstep(2.3, 3.2, vSize);
    float whisper = (1.0 - smoothstep(0.06, 0.5, radius)) * heroFraction * 0.045;
    float coverage = core + whisper;
    if (coverage < 0.012) discard;
    gl_FragColor = vec4(vTemperatureColor, coverage * vAlpha * vBrightness);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807 + 0) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export default function StarField({
  starsOpacity = 1,
  fineStarsOnly = 0,
  actOneFineStarsOnly = 0,
  actOneProgress = 0,
  showHeroStars = true,
  cardContrast = NO_CARD_CONTRAST,
  cameraFramed = false,
  warpProgress = 0,
  cameraParallax = 0,
  handoffProgress = 0,
  backdropDepth = false,
  blackHoleLensingStrength = 0,
}: {
  starsOpacity?: number;
  fineStarsOnly?: number;
  actOneFineStarsOnly?: number;
  actOneProgress?: number;
  showHeroStars?: boolean;
  cardContrast?: CardContrastUniforms;
  cameraFramed?: boolean;
  warpProgress?: number;
  cameraParallax?: number;
  handoffProgress?: number;
  backdropDepth?: boolean;
  blackHoleLensingStrength?: number;
}) {
  const fieldRef = useRef<THREE.Group>(null);
  const starsRef = useRef<THREE.Points>(null);
  const heroStarsRef = useRef<THREE.Points>(null);
  const actOneStarsRef = useRef<THREE.Points>(null);
  const actOneDustRef = useRef<THREE.Mesh>(null);
  const horizonWorldCenter = useMemo(() => ACT_FOUR_CORE_POSITION.clone(), []);
  const horizonRightEdge = useMemo(() => new THREE.Vector3(), []);
  const horizonUpEdge = useMemo(() => new THREE.Vector3(), []);
  const horizonCenterNdc = useMemo(() => new THREE.Vector3(), []);
  const horizonRightNdc = useMemo(() => new THREE.Vector3(), []);
  const horizonUpNdc = useMemo(() => new THREE.Vector3(), []);
  const horizonCameraRight = useMemo(() => new THREE.Vector3(), []);
  const horizonCameraUp = useMemo(() => new THREE.Vector3(), []);
  const cameraAnchorScratch = useMemo(() => new THREE.Vector3(), []);
  const cameraRightScratch = useMemo(() => new THREE.Vector3(), []);
  const cameraUpScratch = useMemo(() => new THREE.Vector3(), []);
  const worldOrigin = useMemo(() => new THREE.Vector3(), []);
  const identityQuaternion = useMemo(() => new THREE.Quaternion(), []);
  const actOneDustOpacity = 1 - THREE.MathUtils.smoothstep(actOneProgress, 0.10, 0.21);

  const { positions, colors, sizes, phases } = useMemo(() => {
    const rand = seededRandom(42);
    const count = 5000;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sz = new Float32Array(count);
    const ph = new Float32Array(count);

    const palette = [
      new THREE.Color(1.0, 0.92, 0.92),
      new THREE.Color(1.0, 0.78, 0.78),
      new THREE.Color(1.0, 0.65, 0.65),
      new THREE.Color(1.0, 0.45, 0.45),
      new THREE.Color(1.0, 0.25, 0.30),
      new THREE.Color(0.95, 0.55, 0.55),
    ];

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      pos[i3] = (rand() - 0.5) * 100;
      pos[i3 + 1] = rand() * 20 - 2;
      pos[i3 + 2] = -8 - rand() * 60;

      const color = palette[Math.floor(rand() * palette.length)];
      col[i3] = color.r;
      col[i3 + 1] = color.g;
      col[i3 + 2] = color.b;

      const r = rand();
      if (r > 0.985) sz[i] = 18 + rand() * 12;
      else if (r > 0.92) sz[i] = 8 + rand() * 6;
      else if (r > 0.72) sz[i] = 3 + rand() * 3;
      else sz[i] = 1 + rand() * 2;

      ph[i] = rand() * Math.PI * 2;
    }

    return { positions: pos, colors: col, sizes: sz, phases: ph };
  }, []);

  const {
    actOnePositions,
    actOneSizes,
    actOneBrightness,
    actOneColors,
    actOnePhases,
    actOneScintillation,
  } = useMemo(() => {
    const rand = seededRandom(91827);
    const pos = new Float32Array(ACT_ONE_STAR_COUNT * 3);
    const sz = new Float32Array(ACT_ONE_STAR_COUNT);
    const brightness = new Float32Array(ACT_ONE_STAR_COUNT);
    const col = new Float32Array(ACT_ONE_STAR_COUNT * 3);
    const ph = new Float32Array(ACT_ONE_STAR_COUNT);
    const scintillation = new Float32Array(ACT_ONE_STAR_COUNT);
    const temperaturePalette = [
      new THREE.Color("#F6F8FF"),
      new THREE.Color("#B8D6FF"),
      new THREE.Color("#FFF0D4"),
    ];

    for (let i = 0; i < ACT_ONE_STAR_COUNT; i++) {
      const i3 = i * 3;
      // Seeded uniform sampling preserves natural clusters and dark gaps.
      pos[i3] = (rand() - 0.5) * 0.985;
      pos[i3 + 1] = (rand() - 0.5) * 0.985;

      const magnitude = rand();
      if (magnitude < 0.70) {
        sz[i] = 1.0 + rand() * 0.4;
        brightness[i] = 0.24 + rand() * 0.18;
      } else if (magnitude < 0.93) {
        sz[i] = 1.5 + rand() * 0.7;
        brightness[i] = 0.45 + rand() * 0.25;
      } else {
        sz[i] = 2.2 + rand() * 0.8;
        brightness[i] = 0.82 + rand() * 0.16;
      }

      // Temperature hues stay subtle; apparent brightness is sampled separately.
      const temperature = rand();
      const color = temperature < 0.65
        ? temperaturePalette[0]
        : temperature < 0.90
          ? temperaturePalette[1]
          : temperaturePalette[2];
      col[i3] = color.r;
      col[i3 + 1] = color.g;
      col[i3 + 2] = color.b;
      ph[i] = rand() * Math.PI * 2;
      scintillation[i] = rand() < 0.18 ? 1 : 0;
    }

    return {
      actOnePositions: pos,
      actOneSizes: sz,
      actOneBrightness: brightness,
      actOneColors: col,
      actOnePhases: ph,
      actOneScintillation: scintillation,
    };
  }, []);

  const { heroPositions, heroColors, heroSizes, heroPhases } = useMemo(() => {
    const pos = new Float32Array(allNodes.length * 3);
    const col = new Float32Array(allNodes.length * 3);
    const sz = new Float32Array(allNodes.length);
    const ph = new Float32Array(allNodes.length);

    allNodes.forEach((node, i) => {
      pos[i * 3] = node[0];
      pos[i * 3 + 1] = node[1];
      pos[i * 3 + 2] = node[2];
      col[i * 3] = 1.0;
      col[i * 3 + 1] = 0.55 + Math.random() * 0.25;
      col[i * 3 + 2] = 0.5 + Math.random() * 0.25;
      sz[i] = 6 + Math.random() * 4;
      ph[i] = Math.random() * Math.PI * 2;
    });

    return { heroPositions: pos, heroColors: col, heroSizes: sz, heroPhases: ph };
  }, []);

  const starMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uOpacity: { value: 1.0 }, uWarp: { value: 0 }, uHandoff: { value: 0 }, uFineStars: { value: 0 }, uActOneFineStars: { value: 0 },
        uBackdropDepth: { value: 0 }, uHorizonMask: { value: 0 },
        uBlackHoleLensingStrength: { value: 0 },
        uHorizonCenter: { value: new THREE.Vector2(0.5, 0.5) }, uHorizonRadii: { value: new THREE.Vector2(0.08, 0.08) },
        ...cardContrast,
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying float vAlpha;
        varying vec2 vScreenUv;
        varying vec2 vWarpDirection;
        uniform float uTime;
        uniform float uWarp;
        uniform float uFineStars;
        uniform float uActOneFineStars;
        uniform float uBackdropDepth;
        uniform float uBlackHoleLensingStrength;
        uniform vec2 uHorizonCenter;
        uniform vec2 uHorizonRadii;
        void main() {
          float twinkle = 0.5 + 0.5 * sin(uTime * 1.2 + aPhase);
          vAlpha = twinkle;
          // Push each star toward the lens on the view-space Z axis during the
          // scroll-authored jump; the fragment shader stretches its bright core
          // along the projected flight direction to form a brief warp trail.
          vec3 warpPosition = position;
          warpPosition.z += uWarp * 7.5;
          vec4 mv = modelViewMatrix * vec4(warpPosition, 1.0);
          vec4 clipPosition = projectionMatrix * mv;
          vWarpDirection = normalize(clipPosition.xy + vec2(0.0001));
          clipPosition.xy += vWarpDirection * uWarp * 0.16 * clipPosition.w;
          vec2 sourceScreenUv = clipPosition.xy / clipPosition.w * 0.5 + 0.5;
          vec2 lensVector = (sourceScreenUv - uHorizonCenter) / max(uHorizonRadii, vec2(0.001));
          float lensDistance = length(lensVector);
          float lensField = (1.0 - smoothstep(1.0, 4.5, lensDistance)) * uBlackHoleLensingStrength;
          float einsteinDeflection = 0.035 * lensField / max(lensDistance, 0.72);
          clipPosition.xy += normalize(lensVector + vec2(0.00001)) * einsteinDeflection * uHorizonRadii * 2.0 * clipPosition.w;
          clipPosition.xy += vec2(-lensVector.y, lensVector.x) * (0.0015 * lensField / max(lensDistance, 0.8)) * uHorizonRadii * 2.0 * clipPosition.w;
          // Keep the shared stars behind opaque scene objects in Act IV while
          // preserving their screen-space placement and authored point sizes.
          clipPosition.z = mix(clipPosition.z, clipPosition.w * 0.9999, uBackdropDepth);
          gl_Position = clipPosition;
          // Mask from the star's source location, not its deflected location:
          // otherwise a star starting inside the shadow can bend outside the
          // mask and leak back into the photon rim.
          vScreenUv = sourceScreenUv;
          float authoredPointSize = aSize * (1.0 + uWarp * 3.5);
          // Large authored points read as defocused bokeh during the Act II
          // handoff; keep the same star field but render only fine points there.
          gl_PointSize = mix(authoredPointSize, min(authoredPointSize, 4.0), uFineStars);
          gl_PointSize = mix(gl_PointSize, min(gl_PointSize, 2.2), uActOneFineStars);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vAlpha;
        varying vec2 vScreenUv;
        varying vec2 vWarpDirection;
        uniform vec2 uCardCenter;
        uniform vec2 uCardHalfSize;
        uniform float uCardDim;
        uniform float uWarp;
        uniform float uHandoff;
        uniform float uHorizonMask;
        uniform float uBlackHoleLensingStrength;
        uniform vec2 uHorizonCenter;
        uniform vec2 uHorizonRadii;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          vec2 direction = normalize(vWarpDirection + vec2(0.0001));
          vec2 perpendicular = vec2(-direction.y, direction.x);
          float along = dot(uv, direction);
          float across = abs(dot(uv, perpendicular));
          float trail = (1.0 - smoothstep(0.012, 0.075, across)) * smoothstep(-0.5, 0.12, along);
          float core = mix(smoothstep(0.5, 0.0, d), trail, uWarp);
          float glow = mix(smoothstep(0.5, 0.2, d) * 0.4, trail * 0.3, uWarp);
          if (core + glow < 0.01) discard;
          vec2 cardUv = (vScreenUv - uCardCenter) / max(uCardHalfSize, vec2(0.001));
          float cardRadius = length(cardUv);
          float cardMask = 1.0 - smoothstep(0.92, 1.2, cardRadius);
          float contrast = mix(1.0, 0.4, cardMask * uCardDim);
          vec2 horizonUv = (vScreenUv - uHorizonCenter) / max(uHorizonRadii, vec2(0.001));
          float horizonRadius = length(horizonUv);
          // Fully suppress source stars through the shadow and photon rim,
          // with a short feather immediately outside the rim.
          float shadowClear = smoothstep(1.16, 1.28, horizonRadius);
          float diskAngle = -0.314;
          vec2 diskUv = vec2(cos(diskAngle) * horizonUv.x - sin(diskAngle) * horizonUv.y, sin(diskAngle) * horizonUv.x + cos(diskAngle) * horizonUv.y);
          float denseDiskRadius = length(vec2(diskUv.x / 3.91, diskUv.y / 1.66));
          float denseBelt = smoothstep(0.17, 0.27, denseDiskRadius) * (1.0 - smoothstep(0.78, 1.08, denseDiskRadius));
          // Hard discard guarantees no background point leaks through the
          // opaque shadow/photon rim or the dense projected plasma lanes.
          if (uBlackHoleLensingStrength > 0.5 && (horizonRadius < 1.16 || denseBelt > 0.035)) discard;
          float horizonClear = mix(1.0, shadowClear * (1.0 - denseBelt), uBlackHoleLensingStrength);
          horizonClear = mix(horizonClear, smoothstep(1.04, 1.2, horizonRadius), uHorizonMask * (1.0 - uBlackHoleLensingStrength));
          vec3 crimson = vec3(1.0, 0.08, 0.18);
          vec3 amber = vec3(1.0, 0.56, 0.16);
          vec3 starlight = vec3(0.72, 0.84, 1.0);
          vec3 transferColor = mix(crimson, amber, smoothstep(0.0, 0.52, uHandoff));
          transferColor = mix(transferColor, starlight, smoothstep(0.48, 1.0, uHandoff));
          vec3 starColor = mix(vec3(1.0, 0.75, 0.78), transferColor, uHandoff);
          float lensHalo = exp(-pow((horizonRadius - 1.35) * 2.6, 2.0)) * uBlackHoleLensingStrength * 0.22;
          gl_FragColor = vec4(starColor + transferColor * lensHalo, (core + glow) * vAlpha * uOpacity * contrast * horizonClear * (1.0 + lensHalo));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      depthWrite: false,
    });
  }, [cardContrast]);

  const heroStarMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1.0 }, uHandoff: { value: 0 }, ...cardContrast },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying float vAlpha;
        varying vec2 vScreenUv;
        uniform float uTime;
        void main() {
          float twinkle = 0.6 + 0.4 * sin(uTime * 0.8 + aPhase);
          vAlpha = twinkle;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec4 clipPosition = projectionMatrix * mv;
          gl_Position = clipPosition;
          vScreenUv = clipPosition.xy / clipPosition.w * 0.5 + 0.5;
          float safeDist = max(8.0, -mv.z);
          gl_PointSize = aSize * (60.0 / safeDist);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vAlpha;
        varying vec2 vScreenUv;
        uniform vec2 uCardCenter;
        uniform vec2 uCardHalfSize;
        uniform float uCardDim;
        uniform float uHandoff;
        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          float core = smoothstep(0.5, 0.0, d);
          float glow = smoothstep(0.5, 0.1, d) * 0.6;
          float ring = smoothstep(0.55, 0.45, d) * smoothstep(0.35, 0.45, d) * 0.3;
          if (core + glow + ring < 0.01) discard;
          vec3 color = mix(vec3(1.0, 0.9, 0.9), vec3(1.0, 0.5, 0.5), glow);
          vec2 cardUv = (vScreenUv - uCardCenter) / max(uCardHalfSize, vec2(0.001));
          float cardRadius = length(cardUv);
          float cardMask = 1.0 - smoothstep(0.92, 1.2, cardRadius);
          float contrast = mix(1.0, 0.4, cardMask * uCardDim);
          vec3 transferColor = mix(vec3(1.0, 0.06, 0.14), vec3(0.7, 0.84, 1.0), smoothstep(0.08, 0.92, uHandoff));
          color = mix(color, transferColor, uHandoff * 0.88);
          gl_FragColor = vec4(color, (core + glow + ring) * vAlpha * 0.85 * uOpacity * contrast);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }, [cardContrast]);

  const actOneDustMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: ACT_ONE_DUST_VERTEX_SHADER,
    fragmentShader: ACT_ONE_DUST_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    toneMapped: true,
  }), []);

  const actOneStarMaterial = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: ACT_ONE_STAR_VERTEX_SHADER,
    fragmentShader: ACT_ONE_STAR_FRAGMENT_SHADER,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: true,
  }), []);

  useEffect(() => () => {
    starMaterial.dispose();
    heroStarMaterial.dispose();
  }, [starMaterial, heroStarMaterial]);

  useEffect(() => () => {
    actOneDustMaterial.dispose();
    actOneStarMaterial.dispose();
  }, [actOneDustMaterial, actOneStarMaterial]);

  useFrame((state, delta) => {
    const dt = Math.min(Math.max(delta, 0), 1 / 30);
    const t = state.clock.getElapsedTime();
    starMaterial.uniforms.uTime.value = t;
    starMaterial.uniforms.uOpacity.value = starsOpacity * (1 - actOneFineStarsOnly);
    starMaterial.uniforms.uFineStars.value = fineStarsOnly;
    starMaterial.uniforms.uActOneFineStars.value = actOneFineStarsOnly;
    starMaterial.uniforms.uWarp.value = warpProgress;
    starMaterial.uniforms.uHandoff.value = handoffProgress;
    starMaterial.uniforms.uBackdropDepth.value = backdropDepth ? 1 : 0;
    starMaterial.uniforms.uHorizonMask.value = backdropDepth ? 1 : 0;
    starMaterial.uniforms.uBlackHoleLensingStrength.value = backdropDepth ? blackHoleLensingStrength : 0;
    if (backdropDepth) {
      horizonWorldCenter.set(
        ACT_FOUR_CORE_POSITION.x + Math.sin(t * 0.31) * 0.14,
        ACT_FOUR_CORE_POSITION.y + Math.cos(t * 0.27 + 0.7) * 0.14,
        ACT_FOUR_CORE_POSITION.z + Math.sin(t * 0.18) * 0.035,
      );
      horizonCameraRight.setFromMatrixColumn(state.camera.matrixWorld, 0).normalize();
      horizonCameraUp.setFromMatrixColumn(state.camera.matrixWorld, 1).normalize();
      horizonRightEdge.copy(horizonWorldCenter).addScaledVector(horizonCameraRight, 2.1);
      horizonUpEdge.copy(horizonWorldCenter).addScaledVector(horizonCameraUp, 2.1);
      horizonCenterNdc.copy(horizonWorldCenter).project(state.camera);
      horizonRightNdc.copy(horizonRightEdge).project(state.camera);
      horizonUpNdc.copy(horizonUpEdge).project(state.camera);
      starMaterial.uniforms.uHorizonCenter.value.set(horizonCenterNdc.x * 0.5 + 0.5, horizonCenterNdc.y * 0.5 + 0.5);
      starMaterial.uniforms.uHorizonRadii.value.set(Math.abs(horizonRightNdc.x - horizonCenterNdc.x) * 0.5 * 1.04, Math.abs(horizonUpNdc.y - horizonCenterNdc.y) * 0.5 * 1.04);
    }
    heroStarMaterial.uniforms.uTime.value = t;
    heroStarMaterial.uniforms.uOpacity.value = starsOpacity * (1 - actOneFineStarsOnly);
    heroStarMaterial.uniforms.uHandoff.value = handoffProgress;
    if (starsRef.current) starsRef.current.rotation.y = t * 0.0005;
    if (heroStarsRef.current) heroStarsRef.current.rotation.y = t * 0.0005;

    if (actOneFineStarsOnly > 0.0001 || actOneDustOpacity > 0.0001) {
      actOneDustMaterial.uniforms.uTime.value = t;
      actOneDustMaterial.uniforms.uOpacity.value = actOneDustOpacity;
      actOneStarMaterial.uniforms.uTime.value = t;
      actOneStarMaterial.uniforms.uOpacity.value = starsOpacity * actOneFineStarsOnly;
      actOneStarMaterial.uniforms.uPixelRatio.value = state.gl.getPixelRatio();

      const camera = state.camera as THREE.PerspectiveCamera;
      const halfFovTangent = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
      const aspect = state.size.width / Math.max(state.size.height, 1);
      const starDistance = state.camera.position.distanceTo(ACT_ONE_STAR_POSITION);
      const dustDistance = state.camera.position.distanceTo(ACT_ONE_DUST_POSITION);
      const starPlaneHeight = 2 * starDistance * halfFovTangent;
      const dustPlaneHeight = 2 * dustDistance * halfFovTangent;
      const starPlaneWidth = starPlaneHeight * aspect;
      const dustPlaneWidth = dustPlaneHeight * aspect;
      if (actOneStarsRef.current) {
        actOneStarsRef.current.scale.set(starPlaneWidth * 1.04, starPlaneHeight * 1.04, 1);
      }
      if (actOneDustRef.current) {
        actOneDustRef.current.scale.set(dustPlaneWidth * 1.08, dustPlaneHeight * 1.08, 1);
      }
    }

    if (fieldRef.current) {
      if (cameraFramed) {
        cameraAnchorScratch.copy(state.camera.position).multiplyScalar(0.88);
        cameraAnchorScratch.y -= 7;
        if (cameraParallax > 0) {
          cameraRightScratch.setFromMatrixColumn(state.camera.matrixWorld, 0).normalize();
          cameraUpScratch.setFromMatrixColumn(state.camera.matrixWorld, 1).normalize();
          cameraAnchorScratch.addScaledVector(cameraRightScratch, state.pointer.x * cameraParallax);
          cameraAnchorScratch.addScaledVector(cameraUpScratch, state.pointer.y * cameraParallax);
        }
        fieldRef.current.position.lerp(cameraAnchorScratch, 1 - Math.exp(-3.5 * dt));
        fieldRef.current.quaternion.slerp(state.camera.quaternion, 1 - Math.exp(-3.5 * dt));
      } else {
        fieldRef.current.position.lerp(worldOrigin, 1 - Math.exp(-3.5 * dt));
        fieldRef.current.quaternion.slerp(identityQuaternion, 1 - Math.exp(-3.5 * dt));
      }
    }
  });

  return (
    <>
      <group>
        <mesh
          ref={actOneDustRef}
          position={ACT_ONE_DUST_POSITION}
          quaternion={ACT_ONE_CAMERA_QUATERNION}
          renderOrder={-50}
          visible={actOneDustOpacity > 0.0001}
        >
          <planeGeometry args={[1, 1]} />
          <primitive object={actOneDustMaterial} attach="material" />
        </mesh>

        <points
          ref={actOneStarsRef}
          position={ACT_ONE_STAR_POSITION}
          quaternion={ACT_ONE_CAMERA_QUATERNION}
          renderOrder={0.5}
          visible={actOneFineStarsOnly > 0.0001}
        >
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[actOnePositions, 3]} />
            <bufferAttribute attach="attributes-aSize" args={[actOneSizes, 1]} />
            <bufferAttribute attach="attributes-aBrightness" args={[actOneBrightness, 1]} />
            <bufferAttribute attach="attributes-aTemperatureColor" args={[actOneColors, 3]} />
            <bufferAttribute attach="attributes-aPhase" args={[actOnePhases, 1]} />
            <bufferAttribute attach="attributes-aScintillation" args={[actOneScintillation, 1]} />
          </bufferGeometry>
          <primitive object={actOneStarMaterial} attach="material" />
        </points>
      </group>

      <group ref={fieldRef}>
        <points ref={starsRef} renderOrder={0}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[positions, 3]} />
            <bufferAttribute attach="attributes-color" args={[colors, 3]} />
            <bufferAttribute attach="attributes-aSize" args={[sizes, 1]} />
            <bufferAttribute attach="attributes-aPhase" args={[phases, 1]} />
          </bufferGeometry>
          <primitive object={starMaterial} attach="material" />
        </points>

        {showHeroStars && (
          <points ref={heroStarsRef}>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[heroPositions, 3]} />
              <bufferAttribute attach="attributes-color" args={[heroColors, 3]} />
              <bufferAttribute attach="attributes-aSize" args={[heroSizes, 1]} />
              <bufferAttribute attach="attributes-aPhase" args={[heroPhases, 1]} />
            </bufferGeometry>
            <primitive object={heroStarMaterial} attach="material" />
          </points>
        )}
      </group>
    </>
  );
}
