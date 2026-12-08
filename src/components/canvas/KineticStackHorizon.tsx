"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const PLANET_CENTER = new THREE.Vector3(-5.8, 1.45, -1.25);
const PLANET_RADIUS = 5.05;
const RING_INNER_RADIUS = 5.08;
const RING_OUTER_RADIUS = 12.4;
const SUN_DIRECTION = new THREE.Vector3(0.78, 0.48, 0.4).normalize();

// Vertex math: transform the sphere position and its normal into world space; the planet mesh uses translation only.
const PLANET_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

// Fragment math: an eighth-power Fresnel keeps the body black and confines warm light to the upper-right sunlit limb.
const PLANET_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uSunDir;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float sunFacing = dot(normal, normalize(uSunDir));
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 8.0);
    float sunGate = smoothstep(0.52, 0.88, sunFacing);
    float upperRightGate = smoothstep(-0.08, 0.5, normal.y) * smoothstep(-0.12, 0.42, normal.x);
    float limb = fresnel * sunGate * upperRightGate;
    vec3 body = vec3(0.004, 0.004, 0.006);
    vec3 warmLimb = mix(vec3(0.52, 0.25, 0.14), vec3(0.74, 0.63, 0.46), smoothstep(0.55, 0.92, sunFacing));
    vec3 color = min(body + warmLimb * limb, vec3(0.78));
    gl_FragColor = vec4(color, uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Fragment math: radial band/noise functions create anti-aliased dust lanes; an analytic forward ray/sphere test casts the eclipse.
const RING_VERTEX_SHADER = /* glsl */ `
  varying vec2 vRingPosition;
  varying vec3 vWorldPosition;

  void main() {
    vRingPosition = position.xy;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const RING_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uInnerRadius;
  uniform float uOuterRadius;
  uniform float uPlanetRadius;
  uniform vec3 uPlanetCenter;
  uniform vec3 uSunDir;
  varying vec2 vRingPosition;
  varying vec3 vWorldPosition;

  float hash11(float value) {
    value = fract(value * 0.1031);
    value *= value + 33.33;
    value *= value + value;
    return fract(value);
  }

  float valueNoise1D(float value) {
    float cell = floor(value);
    float fraction = fract(value);
    float blend = fraction * fraction * (3.0 - 2.0 * fraction);
    return mix(hash11(cell), hash11(cell + 1.0), blend);
  }

  void main() {
    float radius = length(vRingPosition);
    float radial = clamp((radius - uInnerRadius) / (uOuterRadius - uInnerRadius), 0.0, 1.0);
    float angle = atan(vRingPosition.y, vRingPosition.x);

    float orbitalDrift = uTime * mix(0.016, 0.005, radial);
    float tangentialStreak = valueNoise1D(angle * 3.0 - orbitalDrift);
    float broadGrain = valueNoise1D(radial * 34.0 + tangentialStreak * 0.35);
    float midGrain = valueNoise1D(radial * 112.0 + tangentialStreak * 0.18);
    float fineCyclesAcrossPixel = fwidth(radial) * 560.0 / 6.2831853;
    float fineFilter = 1.0 - smoothstep(0.22, 0.5, fineCyclesAcrossPixel);
    float fineGrain = sin(radial * 560.0 + tangentialStreak * 0.32) * fineFilter;

    float innerBand = 1.0 - smoothstep(0.265, 0.30, radial);
    float mainBand = smoothstep(0.255, 0.30, radial) * (1.0 - smoothstep(0.79, 0.84, radial));
    float outerBand = smoothstep(0.79, 0.85, radial);
    vec3 ruby = mix(vec3(0.19, 0.035, 0.055), vec3(0.34, 0.075, 0.105), smoothstep(0.0, 0.28, radial));
    vec3 champagne = mix(vec3(0.68, 0.57, 0.42), vec3(0.79, 0.70, 0.56), smoothstep(0.32, 0.78, radial));
    vec3 platinum = mix(vec3(0.48, 0.42, 0.36), vec3(0.25, 0.23, 0.22), smoothstep(0.84, 1.0, radial));
    vec3 baseColor = ruby * innerBand + champagne * mainBand + platinum * outerBand;

    float cassiniGapA = 1.0 - 0.48 * (1.0 - smoothstep(0.006, 0.014, abs(radial - 0.39)));
    float cassiniGapB = 1.0 - 0.32 * (1.0 - smoothstep(0.004, 0.011, abs(radial - 0.585)));
    float cassiniGapC = 1.0 - 0.28 * (1.0 - smoothstep(0.005, 0.013, abs(radial - 0.715)));
    float radialTexture = 0.88 + broadGrain * 0.15 + midGrain * 0.07 + fineGrain * 0.018;
    float divisions = cassiniGapA * cassiniGapB * cassiniGapC;
    float streakLight = 0.985 + tangentialStreak * 0.025;
    baseColor *= radialTexture * divisions * streakLight;

    vec3 rayOrigin = vWorldPosition - uPlanetCenter;
    vec3 rayDirection = normalize(uSunDir);
    float rayProjection = dot(rayOrigin, rayDirection);
    float sphereConstant = dot(rayOrigin, rayOrigin) - uPlanetRadius * uPlanetRadius;
    float discriminant = rayProjection * rayProjection - sphereConstant;
    float farRoot = -rayProjection + sqrt(max(discriminant, 0.0));
    float forwardRay = step(0.0, -rayProjection) * step(0.0, farRoot);
    float exactSphereHit = step(0.0, discriminant) * forwardRay;
    vec3 closestApproach = rayOrigin - rayDirection * rayProjection;
    float impactParameter = length(closestApproach);
    float penumbra = max(0.025, uPlanetRadius * 0.0045);
    float softShadow = 1.0 - smoothstep(uPlanetRadius - penumbra, uPlanetRadius + penumbra, impactParameter);
    float eclipse = forwardRay * max(exactSphereHit, softShadow);
    float illumination = mix(1.0, 0.16, eclipse);
    baseColor *= illumination;
    baseColor = min(baseColor, vec3(0.82));

    float innerFade = smoothstep(0.0, 0.018, radial);
    float outerFade = 1.0 - smoothstep(0.965, 1.0, radial);
    float density = mix(0.36, 0.88, mainBand + innerBand * 0.3 + outerBand * 0.12);
    float alpha = innerFade * outerFade * density * mix(1.0, 0.72, eclipse) * uOpacity;
    gl_FragColor = vec4(baseColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function KineticStackHorizon() {
  const rootRef = useRef<THREE.Group>(null);
  const planetMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const ringMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const simTimeRef = useRef(0);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const planetGeometry = new THREE.SphereGeometry(PLANET_RADIUS, 192, 128);
    const planetMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: SUN_DIRECTION.clone() },
        uOpacity: { value: 1 },
      },
      vertexShader: PLANET_VERTEX_SHADER,
      fragmentShader: PLANET_FRAGMENT_SHADER,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: true,
      transparent: true,
      toneMapped: true,
    });
    const planet = new THREE.Mesh(planetGeometry, planetMaterial);
    planet.position.copy(PLANET_CENTER);
    planet.renderOrder = 0;

    const ringGeometry = new THREE.RingGeometry(RING_INNER_RADIUS, RING_OUTER_RADIUS, 768, 12);
    const ringMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uInnerRadius: { value: RING_INNER_RADIUS },
        uOuterRadius: { value: RING_OUTER_RADIUS },
        uPlanetRadius: { value: PLANET_RADIUS },
        uPlanetCenter: { value: PLANET_CENTER.clone() },
        uSunDir: { value: SUN_DIRECTION.clone() },
        uOpacity: { value: 1 },
      },
      vertexShader: RING_VERTEX_SHADER,
      fragmentShader: RING_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: true,
    });
    const rings = new THREE.Mesh(ringGeometry, ringMaterial);
    rings.position.copy(PLANET_CENTER);
    rings.rotation.set(-0.65, 0, -0.55);
    rings.renderOrder = 0;
    planet.renderOrder = 1;

    root.add(rings, planet);
    planetMaterialRef.current = planetMaterial;
    ringMaterialRef.current = ringMaterial;

    return () => {
      root.remove(rings, planet);
      ringGeometry.dispose();
      ringMaterial.dispose();
      planetGeometry.dispose();
      planetMaterial.dispose();
      planetMaterialRef.current = null;
      ringMaterialRef.current = null;
    };
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(Math.max(delta, 0), 1 / 30);
    simTimeRef.current += dt;
    const storyProgress = typeof document === "undefined"
      ? 0
      : Number(document.documentElement.dataset.storyProgress ?? 0);
    const opacity = 1 - THREE.MathUtils.smoothstep(storyProgress, 0.075, 0.235);
    if (ringMaterialRef.current) {
      ringMaterialRef.current.uniforms.uTime.value = simTimeRef.current;
      ringMaterialRef.current.uniforms.uOpacity.value = opacity;
    }
    if (planetMaterialRef.current) planetMaterialRef.current.uniforms.uOpacity.value = opacity;
  });

  return <group ref={rootRef} />;
}
