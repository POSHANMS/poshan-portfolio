"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const FOCUS_DISTANCE = 14;
const PLANET_CENTER = new THREE.Vector3(-5.8, 1.45, -1.25);
const PLANET_RADIUS = 5.05;
const RING_INNER_RADIUS = PLANET_RADIUS * 1.44;
const RING_OUTER_RADIUS = PLANET_RADIUS * 2.26;
const SHADOW_SUN = new THREE.Vector3(-0.42, 0.57, 0.70).normalize();

// The camera-aligned basis aims the outer major-axis apex at u≈0.93, v≈0.77.
// The minor axis is raised 22° above the view ray, giving the ring a shallow ellipse.
const INITIAL_CAMERA_FORWARD = new THREE.Vector3(0, -0.139, -0.990).normalize();
const INITIAL_CAMERA_UP = new THREE.Vector3(0, 0.990, -0.139).normalize();
const INITIAL_CAMERA_RIGHT = new THREE.Vector3(1, 0, 0);
const MAJOR_AXIS_TILT = THREE.MathUtils.degToRad(24);
const RING_PLANE_ELEVATION = THREE.MathUtils.degToRad(22);
const RING_AXIS_X = INITIAL_CAMERA_RIGHT.clone().multiplyScalar(Math.cos(MAJOR_AXIS_TILT))
  .addScaledVector(INITIAL_CAMERA_UP, Math.sin(MAJOR_AXIS_TILT)).normalize();
const RING_AXIS_PERPENDICULAR = INITIAL_CAMERA_RIGHT.clone().multiplyScalar(-Math.sin(MAJOR_AXIS_TILT))
  .addScaledVector(INITIAL_CAMERA_UP, Math.cos(MAJOR_AXIS_TILT)).normalize();
const RING_AXIS_Y = RING_AXIS_PERPENDICULAR.clone().multiplyScalar(Math.sin(RING_PLANE_ELEVATION))
  .addScaledVector(INITIAL_CAMERA_FORWARD, Math.cos(RING_PLANE_ELEVATION)).normalize();
const RING_NORMAL = RING_AXIS_X.clone().cross(RING_AXIS_Y).normalize();

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Each pixel creates one camera ray. We solve the sphere quadratic and ring
// plane intersection directly; this avoids tessellation, depth ambiguity, and raymarch loops.
const FRAGMENT_SHADER = /* glsl */ `
  uniform float uAspect;
  uniform float uTanHalfFov;
  uniform float uOpacity;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec3 uPlanetCenter;
  uniform vec3 uRingCenter;
  uniform vec3 uRingAxisX;
  uniform vec3 uRingAxisY;
  uniform vec3 uRingNormal;
  uniform vec3 uSunDirection;
  varying vec2 vUv;

  float hash11(float x) {
    x = fract(x * 0.1031);
    x *= x + 33.33;
    x *= x + x;
    return fract(x);
  }

  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  vec3 starTint(float temperature) {
    vec3 cool = vec3(0.56, 0.68, 0.88);
    vec3 neutral = vec3(0.78, 0.80, 0.82);
    vec3 warm = vec3(0.88, 0.66, 0.45);
    return temperature < 0.56
      ? mix(cool, neutral, temperature / 0.56)
      : mix(neutral, warm, (temperature - 0.56) / 0.44);
  }

  // One hashed star at most per cell; the AA radius is measured in physical pixels.
  vec3 starLayer(vec2 pixel, float cellSize, float probability, float baseRadius, float seed) {
    vec2 grid = pixel / cellSize;
    vec2 cell = floor(grid);
    float selector = hash21(cell + seed);
    if (selector > probability) return vec3(0.0);

    vec2 center = vec2(hash21(cell + seed + 7.13), hash21(cell + seed + 19.71));
    vec2 delta = (fract(grid) - center) * cellSize;
    float distanceToStar = length(delta);
    float starRadius = baseRadius + hash21(cell + seed + 31.9) * baseRadius * 0.5;
    float aa = max(fwidth(distanceToStar), 0.35);
    float core = 1.0 - smoothstep(starRadius - aa, starRadius + aa, distanceToStar);
    float brightness = mix(0.28, 0.82, hash21(cell + seed + 43.7));
    return starTint(hash21(cell + seed + 59.3)) * core * brightness;
  }

  // Six independently filtered radial frequencies form Cassini-like dust filaments.
  float radialFilaments(float radius, float frequency, float seed) {
    float coordinate = radius * frequency;
    float cell = floor(coordinate);
    float phase = fract(coordinate);
    float jitter = hash11(cell + seed);
    float lineCenter = mix(0.18, 0.82, hash11(cell + seed + 13.7));
    float lineWidth = mix(0.035, 0.16, hash11(cell + seed + 29.1));
    float aa = max(fwidth(coordinate), 0.018);
    float strand = 1.0 - smoothstep(lineWidth, lineWidth + aa, abs(phase - lineCenter));
    float keep = 0.42 + 0.58 * jitter;
    float pixelCycles = fwidth(coordinate);
    float antialias = 1.0 - smoothstep(0.38, 0.95, pixelCycles);
    return strand * keep * antialias;
  }

  vec3 starfield(vec2 uv) {
    vec2 pixel = uv * uResolution;
    vec3 stars = starLayer(pixel, 43.0, 0.18, 0.62, 2.0)
      + starLayer(pixel, 101.0, 0.29, 0.88, 17.0);
    return min(stars, vec3(0.72));
  }

  void main() {
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 rayDirection = normalize(vec3(ndc.x * uAspect * uTanHalfFov, ndc.y * uTanHalfFov, -1.0));
    vec3 rayOrigin = vec3(0.0);

    vec3 sphereOffset = rayOrigin - uPlanetCenter;
    float sphereB = dot(sphereOffset, rayDirection);
    float sphereC = dot(sphereOffset, sphereOffset) - ${PLANET_RADIUS.toFixed(2)} * ${PLANET_RADIUS.toFixed(2)};
    float sphereDiscriminant = sphereB * sphereB - sphereC;
    float sphereRoot = sqrt(max(sphereDiscriminant, 0.0));
    float sphereNear = -sphereB - sphereRoot;
    float sphereFar = -sphereB + sphereRoot;
    float planetDistance = sphereNear > 0.0 ? sphereNear : sphereFar;
    bool planetHit = sphereDiscriminant >= 0.0 && planetDistance > 0.0;

    vec3 ringOffset = uRingCenter - rayOrigin;
    float planeDenominator = dot(rayDirection, uRingNormal);
    float ringDistance = abs(planeDenominator) > 0.00001
      ? dot(ringOffset, uRingNormal) / planeDenominator
      : -1.0;
    vec3 ringPoint = rayOrigin + rayDirection * ringDistance;
    vec3 fromRingCenter = ringPoint - uRingCenter;
    vec2 ringCoordinates = vec2(dot(fromRingCenter, uRingAxisX), dot(fromRingCenter, uRingAxisY));
    float ringRadius = length(ringCoordinates);
    bool ringHit = ringDistance > 0.0 && ringRadius >= ${RING_INNER_RADIUS.toFixed(2)} && ringRadius <= ${RING_OUTER_RADIUS.toFixed(2)};
    bool ringInFront = ringHit && (!planetHit || ringDistance < planetDistance);

    vec2 pixel = vUv * uResolution;
    vec3 skyColor = starfield(vUv);
    vec3 planetColor = vec3(0.002, 0.002, 0.003);
    if (planetHit) {
      vec3 surfacePoint = rayOrigin + rayDirection * planetDistance;
      vec3 normal = normalize(surfacePoint - uPlanetCenter);
      vec2 emergence = (vUv - vec2(0.40, 0.78)) * uResolution;
      float localizedLobe = exp(-dot(emergence, emergence) / (2.2 * 2.2));
      float fresnel = pow(1.0 - max(dot(normal, -rayDirection), 0.0), 12.0);
      float sunlitGraze = fresnel * localizedLobe;
      planetColor = min(planetColor + vec3(0.58, 0.39, 0.22) * sunlitGraze * 0.68, vec3(0.68));
    }

    float normalizedRadius = (ringRadius - ${RING_INNER_RADIUS.toFixed(2)})
      / (${RING_OUTER_RADIUS.toFixed(2)} - ${RING_INNER_RADIUS.toFixed(2)});
    float angle = atan(ringCoordinates.y, ringCoordinates.x);
    float octave14 = radialFilaments(normalizedRadius, 14.0, 2.0);
    float octave34 = radialFilaments(normalizedRadius, 34.0, 7.0);
    float octave78 = radialFilaments(normalizedRadius, 78.0, 13.0);
    float octave165 = radialFilaments(normalizedRadius, 165.0, 21.0);
    float octave340 = radialFilaments(normalizedRadius, 340.0, 31.0);
    float octave680 = radialFilaments(normalizedRadius, 680.0, 43.0);
    float filamentDensity = octave14 * 0.20 + octave34 * 0.19 + octave78 * 0.17
      + octave165 * 0.16 + octave340 * 0.15 + octave680 * 0.13;
    float keplerianSpeed = mix(0.045, 0.009, normalizedRadius);
    float orbitalPattern = sin(angle * 16.0 + normalizedRadius * 180.0 + uTime * keplerianSpeed);
    float tangentialStreaks = 0.88 + 0.12 * (0.5 + 0.5 * orbitalPattern);
    float microDust = hash21(floor(pixel * 0.75) + floor(uTime * 0.5)) - 0.5;

    vec3 burgundy = mix(vec3(0.107, 0.008, 0.020), vec3(0.270, 0.024, 0.051), smoothstep(0.0, 0.28, normalizedRadius));
    vec3 champagne = mix(vec3(0.53, 0.39, 0.24), vec3(0.69, 0.59, 0.43), smoothstep(0.30, 0.74, normalizedRadius));
    vec3 umberGroove = vec3(0.045, 0.031, 0.019);
    vec3 taupe = mix(vec3(0.36, 0.30, 0.23), vec3(0.15, 0.125, 0.105), smoothstep(0.74, 1.0, normalizedRadius));
    float innerMask = 1.0 - smoothstep(0.255, 0.30, normalizedRadius);
    float mainMask = smoothstep(0.255, 0.30, normalizedRadius) * (1.0 - smoothstep(0.73, 0.78, normalizedRadius));
    float outerMask = smoothstep(0.73, 0.78, normalizedRadius);
    vec3 bandColor = burgundy * innerMask + champagne * mainMask + taupe * outerMask;
    float groove = 1.0 - smoothstep(0.12, 0.42, filamentDensity);
    vec3 ringColor = mix(umberGroove, bandColor, 0.48 + 0.52 * groove);
    ringColor *= (0.91 + filamentDensity * 0.48 + microDust * 0.018) * tangentialStreaks;

    // The light ray from each ring fragment toward the sun tests the planet sphere analytically.
    vec3 fromPlanet = ringPoint - uPlanetCenter;
    float rayToSun = dot(fromPlanet, normalize(uSunDirection));
    float impactSquared = dot(fromPlanet, fromPlanet) - rayToSun * rayToSun;
    float shadowHit = step(0.0, -rayToSun)
      * step(0.0, ${PLANET_RADIUS.toFixed(2)} * ${PLANET_RADIUS.toFixed(2)} - impactSquared);
    float impact = sqrt(max(impactSquared, 0.0));
    float penumbra = smoothstep(${PLANET_RADIUS.toFixed(2)} - 0.025, ${PLANET_RADIUS.toFixed(2)} + 0.025, impact);
    float sunlight = mix(1.0, 0.15, shadowHit * (1.0 - penumbra));
    ringColor *= sunlight;
    ringColor = min(ringColor, vec3(0.72));

    float edgeWidth = max(fwidth(normalizedRadius), 0.0012);
    float innerEdge = smoothstep(0.0, edgeWidth * 2.0, normalizedRadius);
    float outerEdge = 1.0 - smoothstep(1.0 - edgeWidth * 2.4, 1.0, normalizedRadius);
    float dustyTaper = smoothstep(0.0, 0.025, normalizedRadius) * (1.0 - smoothstep(0.965, 1.0, normalizedRadius));
    float opticalDepth = mix(0.18, 0.92, clamp(0.25 + filamentDensity * 1.55, 0.0, 1.0));
    float sunlitAlpha = opticalDepth * innerEdge * outerEdge * dustyTaper;
    float shadowAlpha = mix(0.38, 0.68, clamp(filamentDensity * 1.7, 0.0, 1.0)) * innerEdge * outerEdge * dustyTaper;
    float ringAlpha = mix(sunlitAlpha, shadowAlpha, shadowHit) * uOpacity;

    vec3 sceneColor = planetHit ? planetColor : skyColor;
    if (ringInFront) sceneColor = mix(sceneColor, ringColor, ringAlpha / max(uOpacity, 0.0001));
    float filmGrain = (hash21(floor(pixel * 0.5)) - 0.5) * 0.024;
    sceneColor = clamp(sceneColor + vec3(filmGrain), vec3(0.0), vec3(0.72));
    gl_FragColor = vec4(sceneColor, uOpacity);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export default function KineticStackHorizon() {
  const rootRef = useRef<THREE.Group>(null);
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const simTimeRef = useRef(0);
  const { camera, size } = useThree();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uAspect: { value: 1 },
        uTanHalfFov: { value: 1 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uPlanetCenter: { value: new THREE.Vector3() },
        uRingCenter: { value: new THREE.Vector3() },
        uRingAxisX: { value: new THREE.Vector3() },
        uRingAxisY: { value: new THREE.Vector3() },
        uRingNormal: { value: new THREE.Vector3() },
        uSunDirection: { value: new THREE.Vector3() },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    const quad = new THREE.Mesh(geometry, material);
    quad.position.z = -FOCUS_DISTANCE;
    quad.frustumCulled = false;
    quad.renderOrder = 10;
    root.add(quad);
    materialRef.current = material;

    return () => {
      root.remove(quad);
      geometry.dispose();
      material.dispose();
      materialRef.current = null;
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(Math.max(delta, 0), 1 / 30);
    simTimeRef.current += dt;
    const root = rootRef.current;
    const material = materialRef.current;
    if (!root || !material) return;

    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);
    const perspectiveCamera = camera as THREE.PerspectiveCamera;
    const fov = THREE.MathUtils.degToRad(perspectiveCamera.fov);
    const quadHeight = 2 * FOCUS_DISTANCE * Math.tan(fov * 0.5);
    const quadWidth = quadHeight * size.width / Math.max(size.height, 1);
    const quad = root.children[0] as THREE.Mesh;
    quad.scale.set(quadWidth * 0.5, quadHeight * 0.5, 1);

    camera.updateMatrixWorld();
    const viewMatrix = camera.matrixWorldInverse;
    const uniforms = material.uniforms;
    uniforms.uAspect.value = size.width / Math.max(size.height, 1);
    uniforms.uTanHalfFov.value = Math.tan(fov * 0.5);
    uniforms.uResolution.value.set(size.width, size.height);
    uniforms.uPlanetCenter.value.copy(PLANET_CENTER).applyMatrix4(viewMatrix);
    uniforms.uRingCenter.value.copy(PLANET_CENTER).applyMatrix4(viewMatrix);
    uniforms.uRingAxisX.value.copy(RING_AXIS_X).transformDirection(viewMatrix);
    uniforms.uRingAxisY.value.copy(RING_AXIS_Y).transformDirection(viewMatrix);
    uniforms.uRingNormal.value.copy(RING_NORMAL).transformDirection(viewMatrix);
    uniforms.uSunDirection.value.copy(SHADOW_SUN).transformDirection(viewMatrix);

    const storyProgress = Number(document.documentElement.dataset.storyProgress ?? 0);
    const opacity = 1 - THREE.MathUtils.smoothstep(storyProgress, 0.10, 0.21);
    uniforms.uOpacity.value = opacity;
    uniforms.uTime.value = simTimeRef.current;
    quad.visible = opacity > 0.001;
  });

  return <group ref={rootRef} />;
}
