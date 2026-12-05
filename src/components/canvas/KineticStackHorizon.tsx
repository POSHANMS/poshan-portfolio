"use client";

import React, { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const IDLE_AMPLITUDE = 0.02;
const IDLE_FREQUENCY = 0.18;
const HORIZON_ELEVATION = 0.08;
const DECK_DEPTH_SCALE = 0.65;
type PlateLayer = "titanium" | "smoked" | "foundation" | "glass";

interface PlateSpec {
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  thickness: number;
  layer: PlateLayer;
}

function plateGeometry(width: number, depth: number, thickness: number, maxBevel = 0.014) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -depth / 2);
  shape.lineTo(width / 2, -depth / 2);
  shape.lineTo(width / 2, depth / 2);
  shape.lineTo(-width / 2, depth / 2);
  shape.closePath();
  const bevel = Math.min(maxBevel, thickness * 0.2, width * 0.025, depth * 0.025);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelThickness: bevel,
    bevelSize: bevel,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -thickness / 2);
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const uvs = geometry.getAttribute("uv");
  // Use world-unit planar UVs on upward-facing caps so grain density stays consistent across plate sizes.
  for (let index = 0; index < positions.count; index += 1) {
    if (normals.getY(index) > 0.92) uvs.setXY(index, positions.getX(index), positions.getZ(index));
  }
  uvs.needsUpdate = true;
  return geometry;
}

function wallGeometry(width: number, height: number, depth: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -height / 2);
  shape.lineTo(width / 2, -height / 2);
  shape.lineTo(width / 2, height / 2);
  shape.lineTo(-width / 2, height / 2);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    curveSegments: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function brushedMaps(anisotropy: number) {
  const size = 1024;
  const colorCanvas = document.createElement("canvas");
  const roughnessCanvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  for (const canvas of [colorCanvas, roughnessCanvas, bumpCanvas]) {
    canvas.width = size;
    canvas.height = size;
  }
  const colorContext = colorCanvas.getContext("2d", { willReadFrequently: true });
  const roughnessContext = roughnessCanvas.getContext("2d", { willReadFrequently: true });
  const bumpContext = bumpCanvas.getContext("2d", { willReadFrequently: true });
  if (!colorContext || !roughnessContext || !bumpContext) throw new Error("Unable to create brushed titanium maps.");
  const colorPixels = colorContext.createImageData(size, size);
  const roughnessPixels = roughnessContext.createImageData(size, size);
  const bumpPixels = bumpContext.createImageData(size, size);
  let seed = 741103;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };

  for (let y = 0; y < size; y += 1) {
    const streak = Math.sin(y * 1.73) * 0.15 + Math.sin(y * 0.47) * 0.065;
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const fine = random() - 0.5;
      // Horizontal CNC grain modulates roughness across the specified 0.18–0.48 range.
      const rough = Math.round(46 + (0.5 + 0.5 * Math.sin(y * 1.91 + fine * 0.8)) * 76);
      const bump = Math.round(127 + streak * 72 + fine * 16);
      const warmCool = Math.sin(y * 0.12) * 3 + fine * 3;
      const tone = Math.round(238 + streak * 30 + fine * 8);
      colorPixels.data[offset] = Math.max(0, Math.min(255, tone + warmCool + 2));
      colorPixels.data[offset + 1] = Math.max(0, Math.min(255, tone));
      colorPixels.data[offset + 2] = Math.max(0, Math.min(255, tone - warmCool - 8));
      colorPixels.data[offset + 3] = 255;
      roughnessPixels.data[offset] = rough;
      roughnessPixels.data[offset + 1] = rough;
      roughnessPixels.data[offset + 2] = rough;
      roughnessPixels.data[offset + 3] = 255;
      bumpPixels.data[offset] = bump;
      bumpPixels.data[offset + 1] = bump;
      bumpPixels.data[offset + 2] = bump;
      bumpPixels.data[offset + 3] = 255;
    }
  }
  colorContext.putImageData(colorPixels, 0, 0);
  roughnessContext.putImageData(roughnessPixels, 0, 0);
  bumpContext.putImageData(bumpPixels, 0, 0);

  const configure = (canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace) => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = colorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 0.7);
    texture.anisotropy = Math.min(anisotropy, 8);
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  };
  return {
    color: configure(colorCanvas, THREE.SRGBColorSpace),
    roughness: configure(roughnessCanvas, THREE.NoColorSpace),
    bump: configure(bumpCanvas, THREE.NoColorSpace),
  };
}

function studioCycloramaTexture() {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Unable to create the studio cyclorama texture.");
  const image = context.createImageData(width, height);
  const stops = [
    [255, 248, 238], // Champagne-platinum core.
    [90, 85, 78],
    [18, 21, 28],
  ] as const;
  for (let y = 0; y < height; y += 1) {
    const v = y / (height - 1);
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      // Sphere UV u=0.75 faces -Z; v>0.5 rises toward the overhead studio.
      const wrappedX = Math.min(Math.abs(u - 0.75), 1 - Math.abs(u - 0.75));
      const dx = wrappedX / 0.47;
      const dy = (v - 0.57) / 0.64;
      const radius = Math.min(1, Math.sqrt(dx * dx + dy * dy));
      const scaled = radius * 2;
      const segment = Math.min(1, Math.floor(scaled));
      const blend = scaled - segment;
      const offset = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        image.data[offset + channel] = Math.round(stops[segment][channel] * (1 - blend) + stops[segment + 1][channel] * blend);
      }
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function contactShadowTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Unable to create architectural contact-shadow texture.");
  const image = context.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1)) * 2 - 1;
      const radius = Math.sqrt(nx * nx + ny * ny);
      const fade = Math.max(0, 1 - radius);
      const alpha = Math.round(220 * fade * fade);
      const offset = (y * size + x) * 4;
      image.data[offset] = 0;
      image.data[offset + 1] = 0;
      image.data[offset + 2] = 0;
      image.data[offset + 3] = alpha;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function glassSheenTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create dark glass reflection gradient.");
  const gradient = context.createLinearGradient(0, 0, size * 0.35, size);
  gradient.addColorStop(0, "rgba(92, 105, 124, 0.46)");
  gradient.addColorStop(0.34, "rgba(46, 54, 68, 0.25)");
  gradient.addColorStop(1, "rgba(5, 7, 11, 0.08)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function addSoftbox(
  scene: THREE.Scene,
  geometries: Set<THREE.BufferGeometry>,
  materials: Set<THREE.Material>,
  width: number,
  height: number,
  color: string,
  intensity: number,
  position: THREE.Vector3,
  rotation?: THREE.Euler,
  target?: THREE.Vector3,
) {
  const geometry = new THREE.PlaneGeometry(width, height);
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 1,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const panel = new THREE.Mesh(geometry, material);
  panel.position.copy(position);
  if (rotation) panel.rotation.copy(rotation);
  else panel.lookAt(target ?? new THREE.Vector3(0, 0, 0));
  scene.add(panel);
  geometries.add(geometry);
  materials.add(material);
}

function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#040508");
  const hemisphere = new THREE.HemisphereLight("#C8C0B4", "#040508", 0.06);
  scene.add(hemisphere);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const cycloramaTexture = studioCycloramaTexture();
  textures.add(cycloramaTexture);
  const cycloramaGeometry = new THREE.SphereGeometry(48, 64, 32);
  const cycloramaMaterial = new THREE.MeshBasicMaterial({
    map: cycloramaTexture,
    // Scale the #FFF8EE core to a reflected luminance of roughly 0.62–0.76 after titanium envMap gain.
    color: new THREE.Color(0xC7C7C7),
    side: THREE.BackSide,
    toneMapped: false,
  });
  const cyclorama = new THREE.Mesh(cycloramaGeometry, cycloramaMaterial);
  cyclorama.userData.role = "studio-reflection-cyclorama";
  scene.add(cyclorama);
  geometries.add(cycloramaGeometry);
  materials.add(cycloramaMaterial);

  // Narrow studio ribbons create reflection lines on bevels instead of broad white panels.
  addSoftbox(scene, geometries, materials, 9.2, 0.055, "#FFF9F0", 0.52,
    new THREE.Vector3(0, 5.2, 5.5), undefined, new THREE.Vector3(0, 0.25, -0.3));
  addSoftbox(scene, geometries, materials, 8.4, 0.045, "#FFF9F0", 0.50,
    new THREE.Vector3(0, 8.2, -3.5), undefined, new THREE.Vector3(0, 0.35, 0.2));
  // Dark-slate reflection ribbon adds a controlled glossy sweep across the near-black glass.
  addSoftbox(scene, geometries, materials, 6.0, 0.14, "#6E7685", 0.16,
    new THREE.Vector3(0, 2.2, 6), undefined, new THREE.Vector3(0, 0.18, 0.48));
  addSoftbox(scene, geometries, materials, 0.28, 0.045, "#F6F0E6", 0.78,
    new THREE.Vector3(-1.75, 4.8, -1.9), undefined, new THREE.Vector3(-1.53, 0.424, -0.28));
  addSoftbox(scene, geometries, materials, 0.28, 0.045, "#F6F0E6", 0.78,
    new THREE.Vector3(1.75, 4.8, -1.9), undefined, new THREE.Vector3(1.53, 0.424, -0.28));
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.025, 0.1, 100);
  return { generator, target, geometries, materials, textures, scene };
}

function addMesh(
  group: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  spec: PlateSpec,
  geometries: Set<THREE.BufferGeometry>,
) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(spec.x, spec.y, spec.z);
  mesh.userData.plate = spec;
  group.add(mesh);
  geometries.add(geometry);
  return mesh;
}

function addWing(
  group: THREE.Group,
  side: -1 | 1,
  materials: {
    titanium: THREE.MeshPhysicalMaterial;
    outerTitanium: THREE.MeshPhysicalMaterial;
    smoked: THREE.MeshPhysicalMaterial;
    foundation: THREE.MeshPhysicalMaterial;
    glass: THREE.MeshPhysicalMaterial;
    micro: THREE.MeshStandardMaterial;
    bezel: THREE.MeshPhysicalMaterial;
    pier: THREE.MeshPhysicalMaterial;
    pinRing: THREE.MeshPhysicalMaterial;
    contactShadow: THREE.MeshBasicMaterial;
    glassSheen: THREE.MeshBasicMaterial;
  },
  geometries: Set<THREE.BufferGeometry>,
) {
  const add = (magnitude: number, y: number, z: number, width: number, depth: number, thickness: number, layer: PlateLayer, material: THREE.Material) => {
    addMesh(group, plateGeometry(width, depth, thickness), material, { x: side * magnitude, y, z, width, depth, thickness, layer }, geometries);
  };

  // Thirteen major pieces per wing: broad top tiers, one cantilever, two foundation panels,
  // a recessed glass inlay, underplate, rear support, three descending ledges, and one pier.
  add(2.835, 0.36, -1.65, 2.64, 2.6, 0.10, "titanium", materials.titanium);
  add(5.935, 0.36, -1.65, 3.46, 2.6, 0.10, "titanium", materials.titanium);
  add(5.75, 0.16, 0.72, 2.5, 1.8, 0.09, "titanium", materials.outerTitanium);
  add(1.305, 0.17, -0.62, 1.45, 2.6, 0.09, "titanium", materials.titanium);
  add(2.466, -0.14, 1.0, 3.63, 1.6, 0.10, "foundation", materials.foundation);
  add(6.231, -0.14, 1.0, 3.8, 1.6, 0.10, "foundation", materials.foundation);

  // A single proud smoked-glass slab replaces the old raised tray frame.
  const glassSpec = { x: side * 3.425, y: 0.18, z: 0.48, width: 2.35, depth: 2.0, thickness: 0.10, layer: "glass" as const };
  addMesh(group, plateGeometry(glassSpec.width, glassSpec.depth, glassSpec.thickness, 0.012), materials.glass, glassSpec, geometries);
  const glassEdgeY = glassSpec.y + glassSpec.thickness / 2 + 0.011;
  const glassEdgeStrips = [
    { x: side * glassSpec.x, z: glassSpec.z - glassSpec.depth / 2, width: glassSpec.width, depth: 0.008 },
    { x: side * glassSpec.x, z: glassSpec.z + glassSpec.depth / 2, width: glassSpec.width, depth: 0.008 },
    { x: side * (glassSpec.x - glassSpec.width / 2), z: glassSpec.z, width: 0.008, depth: glassSpec.depth },
    { x: side * (glassSpec.x + glassSpec.width / 2), z: glassSpec.z, width: 0.008, depth: glassSpec.depth },
  ];
  for (const strip of glassEdgeStrips) {
    const edge = new THREE.Mesh(plateGeometry(strip.width, strip.depth, 0.008, 0.002), materials.bezel);
    edge.position.set(strip.x, glassEdgeY, strip.z);
    edge.userData.detail = "smoked-glass-hairline-chamfer";
    group.add(edge);
    geometries.add(edge.geometry);
  }
  const glassSheenGeometry = new THREE.PlaneGeometry(glassSpec.width - 0.025, glassSpec.depth - 0.025);
  const glassSheen = new THREE.Mesh(glassSheenGeometry, materials.glassSheen);
  glassSheen.rotation.x = -Math.PI / 2;
  glassSheen.position.set(side * glassSpec.x, glassSpec.y + glassSpec.thickness / 2 + 0.017, glassSpec.z);
  glassSheen.renderOrder = 2;
  glassSheen.userData.detail = "dark-obsidian-grazing-sheen";
  group.add(glassSheen);
  geometries.add(glassSheenGeometry);

  const addContactShadow = (x: number, y: number, z: number, width: number, depth: number, detail: string) => {
    const geometry = new THREE.PlaneGeometry(width, depth);
    const shadow = new THREE.Mesh(geometry, materials.contactShadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(side * x, y, z);
    shadow.renderOrder = 1;
    shadow.userData.detail = detail;
    group.add(shadow);
    geometries.add(geometry);
  };
  // Upper rear lip shadow falls on the glass/cantilever; the next planes ground the layered parts on the lower deck.
  addContactShadow(3.425, glassSpec.y + glassSpec.thickness / 2 + 0.015, -0.20, 2.34, 0.22, "rear-lip-contact-shadow");
  addContactShadow(3.425, -0.073, 0.48, 2.55, 2.05, "glass-to-deck-contact-shadow");
  addContactShadow(5.75, -0.073, 0.72, 2.65, 1.82, "outer-plate-contact-shadow");
  addContactShadow(1.305, -0.073, -0.62, 1.54, 2.60, "cantilever-contact-shadow");
  addContactShadow(2.466, -0.073, 0.22, 3.45, 0.12, "inner-step-seam-contact-shadow");
  addContactShadow(6.231, -0.073, 0.22, 3.55, 0.12, "outer-step-seam-contact-shadow");
  // Thin inset smoked-titanium backing trim under the bright floating shelf.
  add(4.42, -0.255, 0.63, 3.58, 1.30, 0.055, "smoked", materials.smoked);
  add(0.88, 0.20, -1.48, 0.40, 2.35, 0.09, "titanium", materials.titanium);
  add(0.78, 0.08, -0.30, 0.34, 2.35, 0.08, "smoked", materials.smoked);
  add(0.68, -0.04, 0.82, 0.24, 2.05, 0.08, "smoked", materials.smoked);

  const pier = new THREE.Mesh(wallGeometry(0.57, 2.9, 1.8), materials.pier);
  pier.position.set(side * 0.865, -1.77, 0.2);
  pier.userData.structure = "monumental-canyon-pier";
  group.add(pier);
  geometries.add(pier.geometry);

  // Two narrow rails define the open shaft without spanning or lighting its interior.
  for (const y of [0.12, 0.04]) {
    const railGeometry = plateGeometry(0.08, 2.65, 0.055);
    const rail = new THREE.Mesh(railGeometry, materials.micro);
    rail.position.set(side * 0.52, y, 0.12);
    rail.userData.structure = "shaft-rail";
    group.add(rail);
    geometries.add(railGeometry);
  }

  // Recessed channels and restrained countersunk fasteners articulate the large hero plates.
  const channel = new THREE.Mesh(plateGeometry(0.032, 2.30, 0.012), materials.micro);
  // Top face is y=0.229; this trench's top is y=0.204, exactly 0.025 below the plate.
  channel.position.set(side * 0.92, 0.1956, -0.62);
  group.add(channel);
  geometries.add(channel.geometry);
  const innerCatchlight = new THREE.Mesh(plateGeometry(0.035, 2.24, 0.012), materials.titanium);
  innerCatchlight.position.set(side * 1.575, 0.417, -1.65);
  innerCatchlight.userData.detail = "inner-bevel-specular-catchlight";
  group.add(innerCatchlight);
  geometries.add(innerCatchlight.geometry);
  const frontCatchlight = new THREE.Mesh(plateGeometry(2.52, 0.035, 0.012), materials.titanium);
  frontCatchlight.position.set(side * 2.85, 0.417, -0.47);
  frontCatchlight.userData.detail = "front-bevel-specular-catchlight";
  group.add(frontCatchlight);
  geometries.add(frontCatchlight.geometry);
  const fastenerGeometry = new THREE.CylinderGeometry(0.022, 0.022, 0.004, 20, 1);
  const fastenerRingGeometry = new THREE.TorusGeometry(0.032, 0.003, 6, 24);
  fastenerRingGeometry.rotateX(Math.PI / 2);
  for (const x of [1.72, 3.98, 4.42, 7.40]) {
    for (const z of [-2.58, -0.72]) {
      const fastener = new THREE.Mesh(fastenerGeometry, materials.micro);
      fastener.position.set(side * x, 0.418, z);
      group.add(fastener);
      const ring = new THREE.Mesh(fastenerRingGeometry, materials.pinRing);
      ring.position.set(side * x, 0.421, z);
      ring.userData.detail = "flush-recessed-fastener-ring";
      group.add(ring);
    }
  }
  // Matching recessed pin details on the luminous lower shelf.
  for (const x of [0.85, 4.10, 4.52, 7.95]) {
    for (const z of [0.24, 1.76]) {
      const fastener = new THREE.Mesh(fastenerGeometry, materials.micro);
      fastener.position.set(side * x, -0.082, z);
      group.add(fastener);
      const ring = new THREE.Mesh(fastenerRingGeometry, materials.pinRing);
      ring.position.set(side * x, -0.079, z);
      ring.userData.detail = "flush-recessed-fastener-ring";
      group.add(ring);
    }
  }
  geometries.add(fastenerGeometry);
  geometries.add(fastenerRingGeometry);
}

export default function KineticStackHorizon() {
  const { gl } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const leftWingRef = useRef<THREE.Group>(null);
  const rightWingRef = useRef<THREE.Group>(null);
  const simTimeRef = useRef(0);

  useEffect(() => {
    const left = leftWingRef.current;
    const right = rightWingRef.current;
    const bridge = rootRef.current;
    if (!left || !right || !bridge) return;
    left.scale.z = DECK_DEPTH_SCALE;
    right.scale.z = DECK_DEPTH_SCALE;

    const studio = studioEnvironment(gl);
    const anisotropy = gl.capabilities.getMaxAnisotropy();
    const grain = brushedMaps(anisotropy);
    const shadowTexture = contactShadowTexture();
    const glassSheenMap = glassSheenTexture();
    const titanium = new THREE.MeshPhysicalMaterial({
      color: "#BEB4A6", map: grain.color, metalness: 0.86, roughness: 0.32,
      roughnessMap: grain.roughness, bumpMap: grain.bump, bumpScale: 0.022,
      clearcoat: 0.08, clearcoatRoughness: 0.24, toneMapped: true,
      envMap: studio.target.texture, envMapIntensity: 1.15,
    });
    const materials = {
      titanium,
      outerTitanium: new THREE.MeshPhysicalMaterial({
        color: "#918A80", map: grain.color, metalness: 0.86, roughness: 0.36,
        roughnessMap: grain.roughness, bumpMap: grain.bump, bumpScale: 0.022,
        clearcoat: 0.06, clearcoatRoughness: 0.26, toneMapped: true,
        envMap: studio.target.texture, envMapIntensity: 1.0,
      }),
      smoked: new THREE.MeshPhysicalMaterial({
        color: "#2E3138", metalness: 0.80, roughness: 0.42,
        roughnessMap: grain.roughness, bumpMap: grain.bump, bumpScale: 0.016,
        clearcoat: 0, envMap: studio.target.texture, envMapIntensity: 0.65,
      }),
      foundation: new THREE.MeshPhysicalMaterial({
        color: "#ACA396", map: grain.color, metalness: 0.84, roughness: 0.34,
        roughnessMap: grain.roughness, bumpMap: grain.bump, bumpScale: 0.020,
        clearcoat: 0.06, clearcoatRoughness: 0.25, toneMapped: true,
        envMap: studio.target.texture, envMapIntensity: 1.05,
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: "#04060A", metalness: 0.05, roughness: 0.08, clearcoat: 0.28,
        clearcoatRoughness: 0.14, reflectivity: 0.35, envMap: studio.target.texture, envMapIntensity: 0.38,
      }),
      micro: new THREE.MeshStandardMaterial({
        color: "#1A1E26", metalness: 0.80, roughness: 0.42,
        envMap: studio.target.texture, envMapIntensity: 0.65,
      }),
      bezel: new THREE.MeshPhysicalMaterial({
        color: "#3A404D", metalness: 0.55, roughness: 0.22,
        clearcoat: 0, envMap: studio.target.texture, envMapIntensity: 0.38,
      }),
      pier: new THREE.MeshPhysicalMaterial({
        color: "#1A1E26", metalness: 0.80, roughness: 0.42,
        envMap: studio.target.texture, envMapIntensity: 0.65,
      }),
      pinRing: new THREE.MeshPhysicalMaterial({
        color: "#6A645D", metalness: 0.80, roughness: 0.42,
        envMap: studio.target.texture, envMapIntensity: 0.65,
      }),
      contactShadow: new THREE.MeshBasicMaterial({
        map: shadowTexture, color: "#030407", transparent: true, opacity: 0.76,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        side: THREE.DoubleSide, toneMapped: false,
      }),
      glassSheen: new THREE.MeshBasicMaterial({
        map: glassSheenMap, transparent: true, opacity: 0.26, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
        side: THREE.DoubleSide, toneMapped: true,
      }),
    };
    const geometries = new Set<THREE.BufferGeometry>();
    addWing(left, -1, materials, geometries);
    addWing(right, 1, materials, geometries);
    const lintelGeometry = plateGeometry(1.24, 0.16, 0.08);
    const lintel = new THREE.Mesh(lintelGeometry, materials.micro);
    lintel.position.set(0, 0.21, -1.45);
    lintel.userData.structure = "recessed-rear-chasm-lintel";
    bridge.add(lintel);
    geometries.add(lintelGeometry);
    const lintelFrames: THREE.Mesh[] = [];
    for (const side of [-1, 1] as const) {
      const frameGeometry = plateGeometry(0.035, 0.14, 0.018, 0.003);
      const frame = new THREE.Mesh(frameGeometry, materials.smoked);
      frame.position.set(side * 0.58, 0.253, -1.45);
      frame.userData.detail = "recessed-lintel-stepped-side-frame";
      bridge.add(frame);
      geometries.add(frameGeometry);
      lintelFrames.push(frame);
    }

    const focusedLights = ([-1, 1] as const).map((side) => {
      const target = new THREE.Object3D();
      target.position.set(side * 1.6, 0.36, 0);
      const light = new THREE.SpotLight("#FFF4E4", 24, 14, 0.62, 0.85, 1.6);
      light.position.set(side * 2.4, 5.2, 2.8);
      light.target = target;
      bridge.add(target, light);
      return { target, light };
    });

    return () => {
      focusedLights.forEach(({ target, light }) => {
        bridge.remove(target);
        bridge.remove(light);
      });
      lintelFrames.forEach((frame) => bridge.remove(frame));
      bridge.remove(lintel);
      left.clear();
      right.clear();
      geometries.forEach((geometry) => geometry.dispose());
      new Set(Object.values(materials)).forEach((material) => material.dispose());
      grain.color.dispose();
      grain.roughness.dispose();
      grain.bump.dispose();
      shadowTexture.dispose();
      glassSheenMap.dispose();
      studio.target.dispose();
      studio.generator.dispose();
      studio.geometries.forEach((geometry) => geometry.dispose());
      studio.materials.forEach((material) => material.dispose());
      studio.textures.forEach((texture) => texture.dispose());
      studio.scene.clear();
    };
  }, [gl]);

  useFrame((_, delta) => {
    simTimeRef.current += Math.min(Math.max(delta, 0), 0.033);
    if (rootRef.current) rootRef.current.position.y = HORIZON_ELEVATION + Math.sin(simTimeRef.current * IDLE_FREQUENCY) * IDLE_AMPLITUDE;
  });

  return (
    <group ref={rootRef} position={[0, HORIZON_ELEVATION, 0]}>
      <hemisphereLight args={["#C8C0B4", "#040508", 0.06]} />
      <directionalLight position={[0, 1.4, 8.5]} intensity={0.28} color="#D0D9E8" />
      <group ref={leftWingRef} />
      <group ref={rightWingRef} />
    </group>
  );
}
