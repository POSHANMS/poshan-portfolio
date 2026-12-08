"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const PLANET_CENTER = new THREE.Vector3(-4.15, 0.16, -1.25);
const PLANET_RADIUS = 5.05;
const RING_INNER_RADIUS = 5.08;
const RING_OUTER_RADIUS = 12.4;
const SUN_DIRECTION = new THREE.Vector3(0.66, 0.48, 0.58).normalize();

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

// Fragment math: a fifth-power Fresnel isolates the silhouette, gated by the sun-facing normal for a narrow upper-right limb.
const PLANET_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 viewDir = normalize(cameraPosition - vWorldPosition);
    float sunFacing = dot(normal, normalize(uSunDir));
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 5.0);
    float sunGate = smoothstep(-0.08, 0.58, sunFacing);
    float limb = fresnel * sunGate;
    float champagne = smoothstep(0.02, 0.56, sunFacing);
    vec3 warmLimb = mix(vec3(0.29, 0.035, 0.026), vec3(0.72, 0.48, 0.27), champagne);
    vec3 body = vec3(0.0018, 0.0020, 0.0040);
    vec3 color = body + warmLimb * limb * 0.76;
    color = min(color, vec3(0.78));
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Fragment math: normalized ring radius selects the three dust bands; a forward ray/sphere test computes the directional eclipse shadow.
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
  uniform float uInnerRadius;
  uniform float uOuterRadius;
  uniform float uPlanetRadius;
  uniform vec3 uPlanetCenter;
  uniform vec3 uSunDir;
  varying vec2 vRingPosition;
  varying vec3 vWorldPosition;

  float hash21(vec2 point) {
    point = fract(point * vec2(123.34, 456.21));
    point += dot(point, point + 45.32);
    return fract(point.x * point.y);
  }

  void main() {
    float radius = length(vRingPosition);
    float radial = clamp((radius - uInnerRadius) / (uOuterRadius - uInnerRadius), 0.0, 1.0);
    float angle = atan(vRingPosition.y, vRingPosition.x);

    float innerBand = 1.0 - smoothstep(0.23, 0.36, radial);
    float mainBand = smoothstep(0.25, 0.36, radial) * (1.0 - smoothstep(0.69, 0.78, radial));
    float outerBand = smoothstep(0.67, 0.79, radial);
    vec3 ruby = mix(vec3(0.19, 0.025, 0.035), vec3(0.40, 0.095, 0.12), smoothstep(0.0, 0.30, radial));
    vec3 champagne = mix(vec3(0.78, 0.63, 0.43), vec3(0.91, 0.82, 0.68), smoothstep(0.34, 0.67, radial));
    vec3 platinum = mix(vec3(0.49, 0.43, 0.37), vec3(0.25, 0.23, 0.22), smoothstep(0.78, 1.0, radial));
    vec3 baseColor = ruby * innerBand + champagne * mainBand + platinum * outerBand;

    float broadDivision = sin(radial * 238.0 + sin(angle * 4.0) * 0.16);
    float microRinglets = sin(radial * 910.0 + sin(angle * 7.0) * 0.12);
    float division = smoothstep(0.91, 0.995, abs(broadDivision));
    float fineGrain = 0.91 + 0.09 * microRinglets;
    float orbitalSpeed = mix(0.15, 0.045, radial);
    float angularDust = floor(angle * 176.0 - uTime * orbitalSpeed);
    float radialDust = floor(radial * 420.0);
    float dust = hash21(vec2(angularDust, radialDust));
    float sparkle = smoothstep(0.965, 0.998, dust) * (0.25 + 0.75 * mainBand);
    float texture = mix(1.0, 0.47, division) * fineGrain;
    baseColor *= texture * (0.93 + dust * 0.13);
    baseColor += vec3(0.22, 0.15, 0.09) * sparkle * 0.12;

    vec3 toPlanet = uPlanetCenter - vWorldPosition;
    float rayDistance = dot(toPlanet, normalize(uSunDir));
    vec3 closestPoint = vWorldPosition + normalize(uSunDir) * max(rayDistance, 0.0);
    float missDistance = length(closestPoint - uPlanetCenter);
    float penumbra = max(0.035, uPlanetRadius * 0.012);
    float sphereHit = 1.0 - smoothstep(uPlanetRadius - penumbra, uPlanetRadius + penumbra, missDistance);
    float eclipse = sphereHit * step(0.0, rayDistance);
    float illumination = mix(1.0, 0.18, eclipse);
    baseColor *= illumination;
    baseColor = min(baseColor, vec3(0.80));

    float innerFade = smoothstep(0.0, 0.035, radial);
    float outerFade = 1.0 - smoothstep(0.91, 1.0, radial);
    float density = mix(0.32, 0.94, division) * mix(0.88, 1.0, fineGrain);
    float alpha = innerFade * outerFade * density;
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
      uniforms: { uSunDir: { value: SUN_DIRECTION.clone() } },
      vertexShader: PLANET_VERTEX_SHADER,
      fragmentShader: PLANET_FRAGMENT_SHADER,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: true,
      transparent: false,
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
    rings.rotation.set(1.02, 0, 0.18);
    rings.renderOrder = 1;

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
    if (ringMaterialRef.current) ringMaterialRef.current.uniforms.uTime.value = simTimeRef.current;
  });

  return <group ref={rootRef} />;
}
