"use client";

import React, { useRef } from "react";
import { Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { ActFourPhase } from "@/types/actFour";

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function phase(progress: number, start: number, end: number) {
  const fade = Math.min(0.07, (end - start) * 0.35);
  return smoothstep(start, start + fade, progress) * (1 - smoothstep(end - fade, end, progress));
}

const projectBeacons = [
  { label: "FINDIT", position: [-3.35, -1.92, -3.65], scale: 1.14 },
  { label: "ZAMINSAATHI", position: [-1.0, -1.92, -4.55], scale: 1.0 },
  { label: "HOSTEL OPS", position: [1.28, -1.92, -4.35], scale: 0.96 },
  { label: "HEALTHGPT", position: [3.42, -1.92, -3.48], scale: 0.9 },
];

function ProjectBeacons({ scrollProgress }: { scrollProgress: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const beaconRefs = useRef<THREE.Group[]>([]);
  const mats = useRef<THREE.Material[]>([]);

  useFrame((state) => {
    const time = state.clock.getElapsedTime();
    const visible = phase(scrollProgress, 0.83, 0.93);
    if (groupRef.current) groupRef.current.rotation.y = Math.sin(time * 0.16) * 0.025;

    beaconRefs.current.forEach((beacon, index) => {
      const base = projectBeacons[index];
      const rise = smoothstep(0.84 + index * 0.014, 0.89 + index * 0.014, scrollProgress);
      beacon.position.y = base.position[1] - (1 - rise) * 0.9 + Math.sin(time * 1.2 + index) * 0.035 * visible;
      beacon.scale.setScalar(base.scale * (0.82 + rise * 0.18));
    });

    mats.current.forEach((mat, index) => {
      const material = mat as THREE.MeshBasicMaterial;
      material.opacity = visible * (0.22 + (index % 3) * 0.1 + Math.sin(time * 1.6 + index) * 0.035);
    });
  });

  return (
    <group ref={groupRef}>
      {projectBeacons.map((beacon, index) => (
        <group
          key={beacon.label}
          ref={(group) => {
            if (group) beaconRefs.current[index] = group;
          }}
          position={beacon.position as [number, number, number]}
          scale={beacon.scale}
        >
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.42, 0.46, 96]} />
            <meshBasicMaterial
              ref={(material) => {
                if (material) mats.current[index * 3] = material;
              }}
              color="#ff1744"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0, 0.62, 0]} rotation={[0, Math.PI / 4, 0]}>
            <boxGeometry args={[0.72, 1.22, 0.018]} />
            <meshBasicMaterial
              ref={(material) => {
                if (material) mats.current[index * 3 + 1] = material;
              }}
              color={index === 1 ? "#ffffff" : "#ff1744"}
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0.62, 0]} rotation={[0, -Math.PI / 4, 0]}>
            <boxGeometry args={[0.72, 1.22, 0.018]} />
            <meshBasicMaterial
              ref={(material) => {
                if (material) mats.current[index * 3 + 2] = material;
              }}
              color="#ff3355"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <Text
            position={[0, 1.38, 0]}
            rotation={[-0.12, 0, 0]}
            fontSize={0.13}
            letterSpacing={0.1}
            anchorX="center"
            anchorY="middle"
            color="#ffe8ec"
            material-transparent
            material-opacity={phase(scrollProgress, 0.85, 0.92)}
          >
            {beacon.label}
          </Text>
        </group>
      ))}
    </group>
  );
}

export default function StoryWorld({ scrollProgress, actFourPhase = "act3" }: { scrollProgress: number; actFourPhase?: ActFourPhase }) {
  return <group>{actFourPhase === "act3" && <ProjectBeacons scrollProgress={scrollProgress} />}</group>;
}
