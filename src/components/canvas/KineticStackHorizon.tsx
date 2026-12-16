"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const PLANET_RADIUS = 2.86;
const RING_INNER_RADIUS = PLANET_RADIUS * 1.36;
const RING_OUTER_RADIUS = PLANET_RADIUS * 2.42;
const FOCUS_DISTANCE = 11.2;
const REFERENCE_ASPECT = 16 / 9;
const BASE_CAMERA_POSITION = new THREE.Vector3(0, 2.717304, 7.6);
const BASE_CAMERA_FORWARD = new THREE.Vector3(0, -0.139, -0.990).normalize();
const BASE_CAMERA_UP = new THREE.Vector3(0, 0.990, -0.139).normalize();
const BASE_CAMERA_RIGHT = new THREE.Vector3(1, 0, 0);
const SCREEN_HEIGHT_AT_FOCUS = 2 * FOCUS_DISTANCE * Math.tan(THREE.MathUtils.degToRad(23) * 0.5);
const PLANET_SCREEN_OFFSET = -0.725 * SCREEN_HEIGHT_AT_FOCUS;
const MAJOR_AXIS_ROLL = THREE.MathUtils.degToRad(10.5);
const RING_GRAZING_ELEVATION = THREE.MathUtils.degToRad(13);
const RING_MAJOR_AXIS = BASE_CAMERA_RIGHT.clone().multiplyScalar(Math.cos(MAJOR_AXIS_ROLL))
  .addScaledVector(BASE_CAMERA_UP, Math.sin(MAJOR_AXIS_ROLL)).normalize();
const RING_SCREEN_PERPENDICULAR = BASE_CAMERA_RIGHT.clone().multiplyScalar(-Math.sin(MAJOR_AXIS_ROLL))
  .addScaledVector(BASE_CAMERA_UP, Math.cos(MAJOR_AXIS_ROLL)).normalize();
const RING_MINOR_AXIS = BASE_CAMERA_FORWARD.clone().multiplyScalar(Math.cos(RING_GRAZING_ELEVATION))
  .addScaledVector(RING_SCREEN_PERPENDICULAR, Math.sin(RING_GRAZING_ELEVATION)).normalize();
const RING_NORMAL = RING_MAJOR_AXIS.clone().cross(RING_MINOR_AXIS).normalize();
const RING_FRAME = new THREE.Matrix4().makeBasis(RING_MAJOR_AXIS, RING_MINOR_AXIS, RING_NORMAL);
const BASE_RING_QUATERNION = new THREE.Quaternion().setFromRotationMatrix(RING_FRAME);
const PORTRAIT_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.5);
const PORTRAIT_RING_QUATERNION = BASE_RING_QUATERNION.clone().multiply(PORTRAIT_TURN);
const BASE_PLANET_POSITION = new THREE.Vector3()
  .copy(BASE_CAMERA_POSITION)
  .addScaledVector(BASE_CAMERA_FORWARD, FOCUS_DISTANCE)
  .addScaledVector(BASE_CAMERA_RIGHT, PLANET_SCREEN_OFFSET);
const PORTRAIT_PLANET_POSITION = new THREE.Vector3()
  .copy(BASE_CAMERA_POSITION)
  .addScaledVector(BASE_CAMERA_FORWARD, FOCUS_DISTANCE);
// Keep the key light behind-left, slightly above the annulus frame. Its
// anti-light projection carries the planetary shadow down across the right arm.
const SUN_DIRECTION = RING_MAJOR_AXIS.clone().multiplyScalar(-0.77)
  .addScaledVector(RING_MINOR_AXIS, 0.73).normalize();
const TEXTURE_WIDTH = 2048;
const TEXTURE_HEIGHT = 512;

const EMERGENCE_ELEVATION_DEG = 25;
const EMERGENCE_ELEVATION_PORTRAIT_DEG = 32.5;
const ATMOSPHERE_SHELL_SCALE = 1.024;
const LIMB_GAIN = 0.92;
const HALO_GAIN = 0.48;
const FLARE_GAIN = 1.65;
const FLARE_HALF_SIZE = 2.15;

function makeEmergenceHint(elevationDeg: number) {
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  return BASE_CAMERA_RIGHT.clone()
    .multiplyScalar(Math.cos(elevation))
    .addScaledVector(BASE_CAMERA_UP, Math.sin(elevation))
    .normalize();
}

const EMERGENCE_HINT = makeEmergenceHint(EMERGENCE_ELEVATION_DEG);
const PORTRAIT_EMERGENCE_HINT = makeEmergenceHint(EMERGENCE_ELEVATION_PORTRAIT_DEG);
const LIMB_COMMON_GLSL = /* glsl */ `
  const float LIMB_RAD2DEG = 57.29577951;
  float limbLobe(float az) {
    float angle = az * LIMB_RAD2DEG;
    float width = mix(52.0, 58.0, step(0.0, angle));
    float x = angle / width;
    return exp(-x * x);
  }
  void limbFrame(vec3 center, vec3 hint, out vec3 d, out vec3 u, out vec3 w) {
    d = normalize(cameraPosition - center);
    u = hint - d * dot(hint, d);
    u = normalize(u);
    w = normalize(cross(d, u));
  }
`;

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

const PLANET_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPlanetCenter;
  uniform vec3 uEmergenceHint;
  uniform float uOpacity;
  uniform float uLimbGain;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  ${LIMB_COMMON_GLSL}
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPosition);
    float rho = clamp(length(N - V * max(dot(N, V), 0.0)), 0.0, 1.0);
    float depth = 1.0 - rho;
    float px = max(fwidth(rho), 0.0004);
    vec3 d; vec3 u; vec3 w;
    limbFrame(uPlanetCenter, uEmergenceHint, d, u, w);
    vec3 tangent = N - V * max(dot(N, V), 0.0);
    vec3 direction = tangent / max(length(tangent), 1e-4);
    float azimuth = atan(dot(direction, w), dot(direction, u));
    float lobe = limbLobe(azimuth);
    float coreWidth = max(0.0030, 0.9 * px);
    float midWidth = max(0.0110, 2.0 * px);
    vec3 core = vec3(0.60, 0.57, 0.528) * exp(-depth / coreWidth);
    vec3 mid = vec3(0.40, 0.372, 0.330) * exp(-depth / midWidth);
    vec3 wide = vec3(0.215, 0.145, 0.082) * exp(-depth / 0.070);
    float veilFalloff = exp(-depth / 0.185) * exp(-pow(azimuth * 57.29577951 / 55.0, 2.0));
    vec3 veil = vec3(0.035, 0.025, 0.017) * veilFalloff;
    vec3 voidColor = vec3(0.0015, 0.0015, 0.0020);
    vec3 color = voidColor + (core + mid + wide) * lobe * uLimbGain + veil * uLimbGain;
    gl_FragColor = vec4(color, uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPlanetCenter;
  uniform vec3 uEmergenceHint;
  uniform float uPlanetRadius;
  uniform float uOpacity;
  uniform float uHaloGain;
  varying vec3 vWorldPosition;
  ${LIMB_COMMON_GLSL}
  void main() {
    vec3 ray = normalize(vWorldPosition - cameraPosition);
    vec3 toCenter = uPlanetCenter - cameraPosition;
    float alongRay = dot(toCenter, ray);
    vec3 closest = ray * alongRay - toCenter;
    float impact = length(closest);
    float rho = impact / max(uPlanetRadius, 1e-4);
    float altitude = max(rho - 1.0, 0.0);
    float px = max(fwidth(rho), 0.0004);
    float limbMask = smoothstep(1.0 - px, 1.0 + px, rho);
    vec3 d; vec3 u; vec3 w;
    limbFrame(uPlanetCenter, uEmergenceHint, d, u, w);
    vec3 direction = closest / max(impact, 1e-4);
    float azimuth = atan(dot(direction, w), dot(direction, u));
    float lobe = limbLobe(azimuth);
    float core = exp(-altitude / max(0.0022, 0.8 * px));
    float mid = exp(-altitude / max(0.0065, 1.8 * px));
    float wide = exp(-altitude / max(0.0210, 3.5 * px));
    vec3 halo = (vec3(0.60, 0.57, 0.528) * core
      + vec3(0.40, 0.372, 0.330) * mid
      + vec3(0.215, 0.145, 0.082) * wide) * lobe;
    halo += vec3(0.035, 0.025, 0.017)
      * exp(-altitude / max(0.0210, 3.5 * px))
      * exp(-pow(azimuth * 57.29577951 / 55.0, 2.0));
    halo *= limbMask * (1.0 - smoothstep(0.045, 0.095, altitude));
    gl_FragColor = vec4(halo * uHaloGain, uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FLARE_VERTEX_SHADER = /* glsl */ `
  uniform vec3 uPlanetCenter;
  uniform vec3 uEmergenceHint;
  uniform float uPlanetRadius;
  uniform float uHalfSize;
  uniform float uScale;
  varying vec2 vLocal;
  varying vec3 vWorldPosition;
  ${LIMB_COMMON_GLSL}
  void main() {
    float safeScale = max(uScale, 1e-4);
    vec3 d; vec3 u; vec3 w;
    limbFrame(uPlanetCenter, uEmergenceHint, d, u, w);
    float distanceToCamera = max(length(cameraPosition - uPlanetCenter), uPlanetRadius + 1e-4);
    float k = min(uPlanetRadius / distanceToCamera, 0.999);
    vec3 anchor = uPlanetCenter + d * (uPlanetRadius * k)
      + u * (uPlanetRadius * sqrt(max(1.0 - k * k, 0.0)));
    vec3 cameraRight = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
    vec3 cameraUp = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
    vec2 local = position.xy * (2.0 * uHalfSize * safeScale);
    vec3 world = anchor + cameraRight * local.x + cameraUp * local.y;
    vWorldPosition = world;
    vLocal = local / safeScale;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const FLARE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPlanetCenter;
  uniform float uPlanetRadius;
  uniform float uHalfSize;
  uniform float uScale;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uFlareGain;
  varying vec2 vLocal;
  varying vec3 vWorldPosition;
  float spike(vec2 p, float angle, float lengthPositive, float lengthNegative,
    float amplitude, float width, float root, float beam, float px) {
    vec2 axis = vec2(cos(angle), sin(angle));
    float along = dot(p, axis);
    float distanceAlong = abs(along);
    float limit = along >= 0.0 ? lengthPositive : lengthNegative;
    if (distanceAlong >= limit) return 0.0;
    float across = dot(p, vec2(-axis.y, axis.x));
    float safeWidth = sqrt(width * width + 0.8 * px * px);
    float q = across / safeWidth;
    float profile = pow(1.0 + q * q, -1.35)
      + beam * pow(1.0 + (q * q) / 36.0, -1.2);
    float alongFade = 1.0 / (1.0 + pow(distanceAlong / 0.075, 1.45));
    float taper = 1.0 - smoothstep(0.30 * limit, limit, distanceAlong);
    float rootFade = smoothstep(root, root * 6.0, distanceAlong);
    return amplitude * sqrt(width / safeWidth) * profile * alongFade * taper * rootFade;
  }
  void main() {
    float safeScale = max(uScale, 1e-4);
    vec2 p = vLocal;
    float radius = length(p);
    float px = max(0.5 * (fwidth(p.x) + fwidth(p.y)), 1e-4);
    float halfUnits = max(2.0 * uHalfSize, 1e-4);
    vec2 edge = abs(p) / halfUnits;
    float window = (1.0 - smoothstep(0.78, 1.0, edge.x))
      * (1.0 - smoothstep(0.78, 1.0, edge.y));
    if (window <= 0.001) discard;
    vec3 ray = normalize(vWorldPosition - cameraPosition);
    vec3 toCenter = uPlanetCenter - cameraPosition;
    float alongRay = dot(toCenter, ray);
    float impact = length(ray * alongRay - toCenter);
    float signedDistance = (impact - uPlanetRadius) / safeScale;
    float outside = smoothstep(-1.5 * px, 1.5 * px, signedDistance);
    float core = exp(-radius / 0.010);
    float coreShoulder = 1.0 / (1.0 + pow(radius / 0.025, 2.0));
    vec3 coreColor = vec3(1.0, 0.965, 0.90) * (0.78 * core + 0.22 * coreShoulder);
    float coronaProfile = 0.48 * exp(-radius / 0.055)
      + 0.70 * exp(-radius / 0.19) + 0.14 * exp(-radius / 0.46);
    vec3 coronaColor = mix(vec3(1.0, 0.88, 0.66), vec3(0.76, 0.43, 0.16), smoothstep(0.03, 0.24, radius));
    coronaColor = mix(coronaColor, vec3(0.14, 0.052, 0.012), smoothstep(0.20, 0.72, radius));
    vec3 corona = coronaColor * coronaProfile * mix(0.68, 1.0, outside);
    float arc = 0.26 * exp(-abs(signedDistance) / max(0.016, 1.5 * px)) * exp(-radius / 0.34);
    vec3 arcLight = vec3(1.0, 0.93, 0.79) * arc;
    float rays = 0.0;
    rays += spike(p, 0.3142, 1.26, 0.78, 1.18, 0.0042, 0.012, 0.20, px);
    rays += spike(p, 1.1519, 0.60, 1.00, 0.82, 0.0040, 0.012, 0.18, px);
    rays += spike(p, 1.9373, 0.92, 0.68, 1.02, 0.0044, 0.012, 0.20, px);
    rays += spike(p, 2.7402, 0.76, 1.20, 0.90, 0.0040, 0.012, 0.18, px);
    rays += spike(p, 1.6232, 0.44, 0.38, 0.52, 0.0036, 0.012, 0.15, px);
    float rayFade = smoothstep(0.0, 0.5, radius);
    vec3 rayTint = mix(vec3(1.0, 0.94, 0.81), vec3(1.0, 0.70, 0.38), rayFade);
    float shimmer = 0.985 + 0.015 * sin(uTime * 0.62);
    vec3 rayLight = rayTint * rays * shimmer;
    vec2 streakAxis = vec2(cos(0.2042), sin(0.2042));
    float streakAlong = dot(p, streakAxis);
    float streakAcross = dot(p, vec2(-streakAxis.y, streakAxis.x));
    float streak = 0.065 * exp(-abs(streakAcross) / 0.012)
      * exp(-abs(streakAlong) / 0.62) * (1.0 - smoothstep(0.6, 1.22, abs(streakAlong)));
    vec3 color = coreColor + corona + arcLight + rayLight + vec3(1.0, 0.80, 0.52) * streak;
    color *= window * uFlareGain;
    gl_FragColor = vec4(color, uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const RING_VERTEX_SHADER = /* glsl */ `
  varying vec2 vRingUv;
  varying vec3 vWorldPosition;
  void main() {
    vRingUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const RING_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uDustTexture;
  uniform vec3 uPlanetCenter;
  uniform vec3 uSunDirection;
  uniform float uPlanetRadius;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vRingUv;
  varying vec3 vWorldPosition;

  void main() {
    float radial = clamp(vRingUv.x, 0.0, 1.0);
    float orbitalSpeed = mix(0.0018, 0.00042, radial);
    vec2 dustUv = vec2(radial, fract(vRingUv.y + uTime * orbitalSpeed));
    vec4 dust = texture2D(uDustTexture, dustUv);
    float tau = dust.r;
    float grain = dust.g;
    float crimsonGoldMix = dust.b;
    float scatterMod = dust.a;

    vec3 burgundy = vec3(0.105, 0.012, 0.026);
    vec3 roseOchre = vec3(0.34, 0.105, 0.092);
    vec3 champagne = vec3(0.56, 0.38, 0.22);
    vec3 paleGold = vec3(0.86, 0.68, 0.42);
    vec3 bronze = vec3(0.31, 0.22, 0.13);
    vec3 ringAlbedo = mix(burgundy, roseOchre, smoothstep(0.10, 0.42, crimsonGoldMix));
    ringAlbedo = mix(ringAlbedo, champagne, smoothstep(0.30, 0.66, crimsonGoldMix));
    ringAlbedo = mix(ringAlbedo, paleGold, smoothstep(0.68, 0.92, crimsonGoldMix));
    ringAlbedo = mix(ringAlbedo, bronze, smoothstep(0.90, 1.0, radial) * 0.58);

    vec3 sunDirection = normalize(uSunDirection);
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
    float phaseCosine = clamp(dot(-sunDirection, viewDirection), -1.0, 1.0);
    float forwardScatter = 0.70 + 0.24 * pow(max(phaseCosine, 0.0), 7.0);
    float fineGlint = 0.88 + scatterMod * 0.13 + grain * 0.04;

    vec3 fromPlanet = vWorldPosition - uPlanetCenter;
    float alongSunRay = dot(fromPlanet, sunDirection);
    float impactSquared = max(dot(fromPlanet, fromPlanet) - alongSunRay * alongSunRay, 0.0);
    float impact = sqrt(impactSquared);
    float penumbra = max(fwidth(impact) * 2.0, 0.045);
    float finiteLightEdge = 1.0 - smoothstep(-0.055, 0.055, alongSunRay);
    float blocked = finiteLightEdge
      * (1.0 - smoothstep(uPlanetRadius - penumbra, uPlanetRadius + penumbra, impact));
    // Dense dust behind the planet receives a faint warm bounce; the
    // transmission term below keeps sparse grains and background stars legible.
    float illumination = mix(1.0, 0.085, blocked);

    float opticalAlpha = 1.0 - exp(-tau * 1.45);
    float outerPowder = 1.0 - smoothstep(0.90, 1.0, radial);
    float innerFeather = smoothstep(0.0, 0.045, radial);
    opticalAlpha *= outerPowder * innerFeather;

    vec3 color = ringAlbedo * forwardScatter * fineGlint * illumination;
    color *= mix(0.37, 1.0, smoothstep(0.0, 0.55, crimsonGoldMix));
    float ivoryFilament = smoothstep(0.60, 0.86, crimsonGoldMix)
      * smoothstep(0.56, 0.84, scatterMod)
      * (1.0 - smoothstep(0.84, 0.96, radial));
    color = mix(color, vec3(0.95, 0.79, 0.55), ivoryFilament * 0.56);
    color *= 0.72 + grain * 0.28;
    color = min(color, vec3(0.90));
    float shadowTransmission = mix(1.0, 0.43, blocked);
    float alpha = opticalAlpha * shadowTransmission * uOpacity;
    if (alpha < 0.003) discard;

    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function hash2(x: number, y: number) {
  let value = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y ^ 0xc2b2ae35, 0x27d4eb2f);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, periodY: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const wrappedY0 = ((y0 % periodY) + periodY) % periodY;
  const wrappedY1 = (wrappedY0 + 1) % periodY;
  const a = THREE.MathUtils.lerp(hash2(x0, wrappedY0), hash2(x0 + 1, wrappedY0), sx);
  const b = THREE.MathUtils.lerp(hash2(x0, wrappedY1), hash2(x0 + 1, wrappedY1), sx);
  return THREE.MathUtils.lerp(a, b, sy);
}

function createDustTexture(maxAnisotropy: number) {
  const data = new Uint8Array(TEXTURE_WIDTH * TEXTURE_HEIGHT * 4);
  for (let y = 0; y < TEXTURE_HEIGHT; y += 1) {
    const theta = (y / TEXTURE_HEIGHT) * Math.PI * 2;
    for (let x = 0; x < TEXTURE_WIDTH; x += 1) {
      const radial = x / (TEXTURE_WIDTH - 1);
      const i = (y * TEXTURE_WIDTH + x) * 4;
      const broad = smoothNoise(radial * 18, y / 64, 8);
      const medium = smoothNoise(radial * 92 + broad * 3.2, y / 16, 32);
      const fine = smoothNoise(radial * 410 + medium * 4.5, y / 4, 128);
      const micro = hash2(x, y);
      const warp = (broad - 0.5) * 0.010 + (medium - 0.5) * 0.0032;

      const laneField = 0.5 + 0.5 * Math.sin(radial * 735 + Math.sin(theta * 7 + broad * 5) * 2.3 + medium * 3.8);
      const ringletDensity = 0.28 + 0.72 * Math.pow(laneField, 8.0);
      const inner = THREE.MathUtils.smoothstep(radial, 0.0, 0.075)
        * (1.0 - THREE.MathUtils.smoothstep(radial, 0.276, 0.30));
      const main = THREE.MathUtils.smoothstep(radial, 0.255, 0.30)
        * (1.0 - THREE.MathUtils.smoothstep(radial, 0.745, 0.78));
      const outer = THREE.MathUtils.smoothstep(radial, 0.735, 0.77)
        * (1.0 - THREE.MathUtils.smoothstep(radial, 0.94, 1.0));

      let tau = inner * (0.18 + ringletDensity * 0.62 + medium * 0.16)
        + main * (0.20 + ringletDensity * 0.78 + broad * 0.14)
        + outer * (0.08 + ringletDensity * 0.42 + fine * 0.10);
      const cassini = Math.exp(-Math.pow((radial - (0.432 + warp)) / 0.008, 2.0));
      const encke = Math.exp(-Math.pow((radial - (0.612 - warp * 0.7)) / 0.0045, 2.0));
      const secondary = Math.exp(-Math.pow((radial - (0.695 + warp * 0.45)) / 0.0065, 2.0));
      tau *= 1.0 - Math.min(0.92, cassini * (0.72 + broad * 0.2) + encke * 0.68 + secondary * 0.56);
      tau *= 0.82 + broad * 0.22 + medium * 0.16 + (micro - 0.5) * 0.08;
      tau = THREE.MathUtils.clamp(tau, 0, 1);

      const crimsonBase = 0.08 + 0.23 * THREE.MathUtils.smoothstep(radial, 0.12, 0.30);
      const goldTransition = THREE.MathUtils.smoothstep(radial + (medium - 0.5) * 0.11, 0.18, 0.45);
      const outerTransition = THREE.MathUtils.smoothstep(radial, 0.73, 0.96);
      const crimsonGoldMix = THREE.MathUtils.clamp(crimsonBase + goldTransition * 0.55 + outerTransition * 0.22 + (fine - 0.5) * 0.09, 0, 1);
      const orbitalGrain = 0.5 + 0.5 * Math.sin(radial * 910 + Math.sin(theta * 11 + broad * 4) * 2.1);
      const grain = THREE.MathUtils.clamp(0.46 * orbitalGrain + 0.36 * fine + 0.18 * medium, 0, 1);
      const scatter = THREE.MathUtils.clamp(0.48 * broad + 0.34 * fine + 0.18 * micro, 0, 1);

      data[i] = Math.round(tau * 255); // R = optical depth tau.
      data[i + 1] = Math.round(grain * 255); // G = anisotropic orbital grain.
      data[i + 2] = Math.round(crimsonGoldMix * 255); // B = crimson-to-gold albedo mix.
      data[i + 3] = Math.round(scatter * 255); // A = local scatter modulation.
    }
  }

  const texture = new THREE.DataTexture(data, TEXTURE_WIDTH, TEXTURE_HEIGHT, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

function createAnnulusGeometry() {
  const angularSegments = 256;
  const radialSegments = 32;
  const stride = angularSegments + 1;
  const vertexCount = (radialSegments + 1) * stride;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(radialSegments * angularSegments * 6);
  let vertex = 0;
  for (let ring = 0; ring <= radialSegments; ring += 1) {
    const radialUv = ring / radialSegments;
    const radius = THREE.MathUtils.lerp(RING_INNER_RADIUS, RING_OUTER_RADIUS, radialUv);
    for (let segment = 0; segment <= angularSegments; segment += 1) {
      const thetaUv = segment / angularSegments;
      const theta = thetaUv * Math.PI * 2;
      positions[vertex * 3] = Math.cos(theta) * radius;
      positions[vertex * 3 + 1] = Math.sin(theta) * radius;
      positions[vertex * 3 + 2] = 0;
      uvs[vertex * 2] = radialUv;
      uvs[vertex * 2 + 1] = thetaUv;
      vertex += 1;
    }
  }

  let index = 0;
  for (let ring = 0; ring < radialSegments; ring += 1) {
    for (let segment = 0; segment < angularSegments; segment += 1) {
      const a = ring * stride + segment;
      const b = a + stride;
      indices[index++] = a;
      indices[index++] = b;
      indices[index++] = a + 1;
      indices[index++] = b;
      indices[index++] = b + 1;
      indices[index++] = a + 1;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export default function KineticStackHorizon() {
  const rootRef = useRef<THREE.Group>(null);
  const ringMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const planetMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const atmosphereMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const flareMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const ringMeshRef = useRef<THREE.Mesh>(null);
  const planetMeshRef = useRef<THREE.Mesh>(null);
  const atmosphereMeshRef = useRef<THREE.Mesh>(null);
  const flareMeshRef = useRef<THREE.Mesh>(null);
  const simTimeRef = useRef(0);
  const { gl, size } = useThree();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const dustTexture = createDustTexture(Math.min(16, gl.capabilities.getMaxAnisotropy()));
    const planetGeometry = new THREE.SphereGeometry(PLANET_RADIUS, 128, 96);
    const ringGeometry = createAnnulusGeometry();
    const flareGeometry = new THREE.PlaneGeometry(2, 2);
    const planetMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPlanetCenter: { value: BASE_PLANET_POSITION.clone() },
        uEmergenceHint: { value: EMERGENCE_HINT.clone() },
        uOpacity: { value: 1 },
        uLimbGain: { value: LIMB_GAIN },
      },
      vertexShader: PLANET_VERTEX_SHADER,
      fragmentShader: PLANET_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: true,
      toneMapped: true,
    });
    const atmosphereMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPlanetCenter: { value: BASE_PLANET_POSITION.clone() },
        uEmergenceHint: { value: EMERGENCE_HINT.clone() },
        uPlanetRadius: { value: PLANET_RADIUS },
        uOpacity: { value: 1 },
        uHaloGain: { value: HALO_GAIN },
      },
      vertexShader: ATMOSPHERE_VERTEX_SHADER,
      fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      toneMapped: true,
    });
    const ringMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uDustTexture: { value: dustTexture },
        uPlanetCenter: { value: BASE_PLANET_POSITION.clone() },
        uSunDirection: { value: SUN_DIRECTION.clone() },
        uPlanetRadius: { value: PLANET_RADIUS },
        uTime: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: RING_VERTEX_SHADER,
      fragmentShader: RING_FRAGMENT_SHADER,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    const flareMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPlanetCenter: { value: BASE_PLANET_POSITION.clone() },
        uEmergenceHint: { value: EMERGENCE_HINT.clone() },
        uPlanetRadius: { value: PLANET_RADIUS },
        uHalfSize: { value: FLARE_HALF_SIZE },
        uScale: { value: 1 },
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uFlareGain: { value: FLARE_GAIN },
      },
      vertexShader: FLARE_VERTEX_SHADER,
      fragmentShader: FLARE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    });

    const planet = new THREE.Mesh(planetGeometry, planetMaterial);
    planet.renderOrder = 1;
    const atmosphere = new THREE.Mesh(planetGeometry, atmosphereMaterial);
    atmosphere.scale.setScalar(ATMOSPHERE_SHELL_SCALE);
    atmosphere.renderOrder = 2;
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.renderOrder = 3;
    const flare = new THREE.Mesh(flareGeometry, flareMaterial);
    flare.frustumCulled = false;
    flare.renderOrder = 4;
    root.add(planet, atmosphere, ring, flare);
    root.position.copy(BASE_PLANET_POSITION);
    root.quaternion.copy(BASE_RING_QUATERNION);
    planetMeshRef.current = planet;
    atmosphereMeshRef.current = atmosphere;
    ringMeshRef.current = ring;
    flareMeshRef.current = flare;
    planetMaterialRef.current = planetMaterial;
    atmosphereMaterialRef.current = atmosphereMaterial;
    flareMaterialRef.current = flareMaterial;
    ringMaterialRef.current = ringMaterial;

    return () => {
      root.remove(planet, atmosphere, ring, flare);
      planetGeometry.dispose();
      ringGeometry.dispose();
      flareGeometry.dispose();
      planetMaterial.dispose();
      atmosphereMaterial.dispose();
      ringMaterial.dispose();
      flareMaterial.dispose();
      dustTexture.dispose();
      planetMeshRef.current = null;
      atmosphereMeshRef.current = null;
      ringMeshRef.current = null;
      flareMeshRef.current = null;
      planetMaterialRef.current = null;
      atmosphereMaterialRef.current = null;
      flareMaterialRef.current = null;
      ringMaterialRef.current = null;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const dt = Math.min(Math.max(delta, 0), 1 / 30);
    simTimeRef.current += dt;
    const root = rootRef.current;
    const ring = ringMeshRef.current;
    const planet = planetMeshRef.current;
    const ringMaterial = ringMaterialRef.current;
    const planetMaterial = planetMaterialRef.current;
    const atmosphere = atmosphereMeshRef.current;
    const flare = flareMeshRef.current;
    const atmosphereMaterial = atmosphereMaterialRef.current;
    const flareMaterial = flareMaterialRef.current;
    if (!root || !ring || !planet || !atmosphere || !flare || !ringMaterial || !planetMaterial || !atmosphereMaterial || !flareMaterial) return;

    const aspect = size.width / Math.max(size.height, 1);
    let scale = 1;
    if (aspect < 1.0) {
      scale = THREE.MathUtils.clamp(aspect * 0.70, 0.30, 0.42);
      root.position.copy(PORTRAIT_PLANET_POSITION);
      root.quaternion.copy(PORTRAIT_RING_QUATERNION);
    } else {
      scale = Math.min(1, aspect / REFERENCE_ASPECT);
      root.position.copy(BASE_PLANET_POSITION);
      root.quaternion.copy(BASE_RING_QUATERNION);
    }
    root.scale.setScalar(scale);

    const storyProgress = Number(document.documentElement.dataset.storyProgress ?? 0);
    const opacity = 1 - THREE.MathUtils.smoothstep(storyProgress, 0.10, 0.21);
    const planetRadius = PLANET_RADIUS * scale;
    const emergenceHint = aspect < 1.0 ? PORTRAIT_EMERGENCE_HINT : EMERGENCE_HINT;
    ringMaterial.uniforms.uTime.value = simTimeRef.current;
    ringMaterial.uniforms.uOpacity.value = opacity;
    ringMaterial.uniforms.uPlanetCenter.value.copy(root.position);
    ringMaterial.uniforms.uPlanetRadius.value = planetRadius;
    planetMaterial.uniforms.uOpacity.value = opacity;
    planetMaterial.uniforms.uPlanetCenter.value.copy(root.position);
    planetMaterial.uniforms.uEmergenceHint.value.copy(emergenceHint);
    atmosphereMaterial.uniforms.uOpacity.value = opacity;
    atmosphereMaterial.uniforms.uPlanetCenter.value.copy(root.position);
    atmosphereMaterial.uniforms.uEmergenceHint.value.copy(emergenceHint);
    atmosphereMaterial.uniforms.uPlanetRadius.value = planetRadius;
    flareMaterial.uniforms.uTime.value = simTimeRef.current;
    flareMaterial.uniforms.uOpacity.value = opacity;
    flareMaterial.uniforms.uPlanetCenter.value.copy(root.position);
    flareMaterial.uniforms.uEmergenceHint.value.copy(emergenceHint);
    flareMaterial.uniforms.uPlanetRadius.value = planetRadius;
    flareMaterial.uniforms.uScale.value = scale;
    root.visible = opacity > 0.001;
  });

  return <group ref={rootRef} />;
}
