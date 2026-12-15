"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { CinematicCamera } from "@/animations/scrollCamera";
import { useDeviceSize } from "@/hooks/useDeviceSize";
import { PowerUpStageValues } from "@/animations/powerUpSequence";
import NebulaBackground from "./NebulaBackground";
import StarField from "./StarField";
import ShootingStars from "./ShootingStars";
import VolumetricRays from "./VolumetricRays";
import MagneticParticles from "./MagneticParticles";
import FloatingHexParticles from "./FloatingHexParticles";
import KineticStackHorizon from "./KineticStackHorizon";
import ObsidianSkillCubes from "./ObsidianSkillCubes";
import PostProcessing from "./PostProcessing";
import StoryWorld from "./StoryWorld";
import ActFourWorld from "./ActFourWorld";
import ActFiveWorld from "./ActFiveWorld";
import ActSixWorld from "./ActSixWorld";
import type { ActFourPhase } from "@/types/actFour";
import type { CardContrastUniforms } from "./StarField";
import { ACT_FIVE_TIMING } from "@/animations/actFiveChoreography";

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const ACT_THREE_EXIT_START = 0.76;
const ACT_THREE_EXIT_END = 0.825;

interface SceneProps {
  scrollProgress: number;
  powerUpStage?: string;
  powerUpValues?: PowerUpStageValues;
  isPowerUpActive?: boolean;
  actFourPhase?: ActFourPhase;
  actFourProjectIndex?: number;
  warpCharge?: React.RefObject<number>;
}

function SceneLights({
  powerUpValues,
  isPowerUpActive,
  isProjectCore,
  isActOne,
  isActFive,
  isActSix,
}: {
  powerUpValues?: PowerUpStageValues;
  isPowerUpActive?: boolean;
  isProjectCore: boolean;
  isActOne: boolean;
  isActFive: boolean;
  isActSix: boolean;
}) {
  // Smooth multipliers — direct JSX calculation, no useFrame mutation hacks
  const s = isPowerUpActive && powerUpValues ? powerUpValues.sceneOpacity : 1;
  const st = isPowerUpActive && powerUpValues ? powerUpValues.starsOpacity : 1;
  const actOneLightSuppression = isActOne ? 0 : 1;
  const exteriorLight = (isProjectCore || isActFive || isActSix ? 0.08 : 1) * actOneLightSuppression;

  return (
    <>
      <ambientLight intensity={0.03 * s * exteriorLight} color="#0a0002" />

      {/* General scene lights */}
      <pointLight position={[5, 4, 6]} intensity={2.2 * s * exteriorLight} color="#ff1744" distance={70} decay={2} />
      <pointLight position={[-5, 5, -4]} intensity={1.4 * s * exteriorLight} color="#ff4444" distance={55} decay={2} />
      <pointLight position={[0, -1, 10]} intensity={1.6 * s * exteriorLight} color="#800010" distance={45} decay={2} />
      <pointLight position={[14, 10, -22]} intensity={2.8 * st * exteriorLight} color="#ff1744" distance={90} decay={2} />
      <spotLight position={[4, 7, 5]} angle={0.5} penumbra={0.8} intensity={1.4 * s * exteriorLight} color="#ff1744" distance={55} />

      {/* Red environment fill retained for the surviving story scenes. */}
      <pointLight position={[0.8, -1.0, 0]} intensity={2.2 * s * exteriorLight} color="#ff1744" distance={14} decay={2} />
      <pointLight position={[-2, -0.3, 2]} intensity={1.0 * s * exteriorLight} color="#cc1133" distance={10} decay={2} />
      <pointLight position={[0, -1.5, 5]} intensity={1.5 * s * exteriorLight} color="#660010" distance={20} decay={2} />
      <pointLight position={[2.5, 1.0, 0.5]} intensity={1.4 * s * exteriorLight} color="#ff1744" distance={12} decay={2} />
      <pointLight position={[-1, 1.5, 3]} intensity={0.7 * s * exteriorLight} color="#ff8a80" distance={10} decay={2} />

      {/* Background / star lights */}
      <pointLight position={[0, 8, -30]} intensity={1.0 * st * exteriorLight} color="#ff1744" distance={60} decay={2} />
      <pointLight position={[-8, 3, 2]} intensity={0.4 * st * exteriorLight} color="#ff3355" distance={30} decay={2} />

    </>
  );
}

export default function Scene({
  scrollProgress,
  powerUpStage,
  powerUpValues,
  isPowerUpActive,
  actFourPhase = "act3",
  actFourProjectIndex = 0,
  warpCharge,
}: SceneProps) {
  const [actFourExitProgress, setActFourExitProgress] = useState(0);
  useEffect(() => {
    const onExitProgress = (event: Event) => {
      const progress = (event as CustomEvent<{ progress: number }>).detail?.progress ?? 0;
      setActFourExitProgress(Math.max(0, Math.min(1, progress)));
    };
    window.addEventListener("act-four-exit-progress", onExitProgress);
    return () => window.removeEventListener("act-four-exit-progress", onExitProgress);
  }, []);

  const { deviceTier } = useDeviceSize();
  const isMobile = deviceTier === "mobile";
  const cardContrast = useMemo<CardContrastUniforms>(() => ({
    uCardCenter: { value: new THREE.Vector2(0, 0) },
    uCardHalfSize: { value: new THREE.Vector2(0.22, 0.28) },
    uCardDim: { value: 0 },
  }), []);

  const showStars = !isPowerUpActive || (powerUpValues && powerUpValues.starsOpacity > 0.0001);
  const showCubes = !isPowerUpActive || (powerUpValues && powerUpValues.cubesOpacity > 0.0001);
  const starsOpacity = powerUpValues?.starsOpacity ?? 1;
  const cubesOpacity = powerUpValues?.cubesOpacity ?? 1;
  const actOneHorizonVisible = scrollProgress < 0.36;
  const actThreeExitOpacity = 1 - smoothstep(ACT_THREE_EXIT_START, ACT_THREE_EXIT_END, scrollProgress);
  const hologramVisible = powerUpStage === "ui" || powerUpStage === "complete" || !isPowerUpActive;
  const skillVaultStrength = smoothstep(0.55, 0.62, scrollProgress) * (1 - smoothstep(0.80, 0.85, scrollProgress));
  const exteriorStrength = 1 - skillVaultStrength;
  // Act V is a true location change: retain the stars, but leave the physical desk-world behind.
  const isExitingActFour = actFourPhase === "act4_warp_out";
  const actFiveReveal = isExitingActFour
    ? smoothstep(0.34, 0.85, actFourExitProgress)
    : actFourPhase === "act5" ? 1 : 0;
  const actFiveSceneProgress = isExitingActFour
    ? THREE.MathUtils.lerp(ACT_FIVE_TIMING.revealInStart, ACT_FIVE_TIMING.cameraStart, actFiveReveal)
    : scrollProgress;
  const actFivePresentationPhase = isExitingActFour && actFourExitProgress >= 0.34 ? "act5" : actFourPhase;
  const actFiveStrength = smoothstep(ACT_FIVE_TIMING.revealInStart, ACT_FIVE_TIMING.revealInEnd, actFiveSceneProgress)
    * (1 - smoothstep(ACT_FIVE_TIMING.cameraExitStart, ACT_FIVE_TIMING.sceneExit, actFiveSceneProgress));
  const actFourOwnsScene = actFourPhase === "act4_exterior" || actFourPhase === "act4_warp_in" || actFourPhase === "act4_vault" || actFourPhase === "act4_warp_out";
  const actFourExteriorActive = actFourPhase === "act4_exterior";
  const isActFive = (actFourPhase === "act5" && actFiveStrength > 0.001) || (isExitingActFour && actFiveReveal > 0.001);
  // Let the Act V reactor finish its opacity fade before the Contact galaxy
  // reaches full luminance; the camera is already moving through the exit arc.
  // Crossfade the galaxy into the final Act V fade instead of waiting for the
  // reactor to disappear first; this keeps stars and light present at handoff.
  const actSixStrength = smoothstep(ACT_FIVE_TIMING.cameraExitStart, ACT_FIVE_TIMING.sceneExit, scrollProgress);
  const actSixFlight = THREE.MathUtils.clamp((scrollProgress - ACT_FIVE_TIMING.sceneExit) / (1 - ACT_FIVE_TIMING.sceneExit), 0, 1);
  const actSixWarpProgress = smoothstep(0.02, 0.12, actSixFlight) * (1 - smoothstep(0.46, 0.62, actSixFlight));
  const handoffProgress = Math.max(
    smoothstep(ACT_FIVE_TIMING.cameraExitStart, ACT_FIVE_TIMING.sceneExit, scrollProgress),
    actSixWarpProgress,
  );
  const isActSix = actFourPhase === "act6" && actSixStrength > 0.001;
  const isInsideProjectCore = actFourPhase === "act4_vault" || actFourPhase === "act4_warp_out";
  const showActFourStarfield = actFourPhase === "act4_exterior";
  const showExitStars = isExitingActFour;
  const projectBeaconWindowActive = scrollProgress >= 0.83 && scrollProgress <= 0.93;
  const shouldMountActFiveWorld = isActFive
    || isExitingActFour
    || actFourPhase === "act4_warp_in"
    || actFourPhase === "act4_vault"
    || actFourPhase === "act5";

  return (
    <div className="fixed inset-0 z-0 h-full w-full" style={{ background: "#000000" }}>
      <Canvas
        shadows
        frameloop="always"
        dpr={isMobile ? [1, 1.25] : deviceTier === "tablet" ? [1, 1.35] : [1, 1.5]}
        gl={{
          antialias: true,
          alpha: false,
          powerPreference: isMobile ? "default" : "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        camera={{
          position: [0.5, 0.5, 8],
          fov: 45,
          near: 0.1,
          far: 300,
        }}
      >
        <CinematicCamera scrollProgress={scrollProgress} actFourPhase={actFourPhase} actFourProjectIndex={actFourProjectIndex} actFourExitProgress={actFourExitProgress} warpCharge={warpCharge} />

        <color attach="background" args={["#000000"]} />
        {isActFive && <fogExp2 attach="fog" args={["#040103", 0.026]} />}
        {isInsideProjectCore && <fogExp2 attach="fog" args={["#020308", 0.0038]} />}

        <SceneLights
          powerUpValues={powerUpValues}
          isPowerUpActive={isPowerUpActive}
          isActOne={actOneHorizonVisible}
          isProjectCore={isInsideProjectCore}
          isActFive={isActFive}
          isActSix={isActSix}
        />

        <Suspense fallback={null}>
          {/* Warp owns the starfield during transit so the streaks read as speed, not background noise. */}
          <group visible={(showStars || showExitStars) && ((!actFourOwnsScene && !isInsideProjectCore) || showActFourStarfield || showExitStars)}>
            {!isActFive && !isActSix && !actFourOwnsScene && scrollProgress >= 0.235 && <NebulaBackground />}
            <StarField
              starsOpacity={showExitStars
                ? Math.max(starsOpacity, 0.24) * (0.24 + actFiveReveal * 0.76)
                : starsOpacity * (isActFive || showActFourStarfield ? 1 : 0.24 + exteriorStrength * 0.76)}
              fineStarsOnly={smoothstep(0.5, 0.56, scrollProgress) * (1 - smoothstep(0.84, 0.88, scrollProgress))}
              actOneFineStarsOnly={1 - smoothstep(0.18, 0.235, scrollProgress)}
              actOneProgress={scrollProgress}
              showHeroStars={!isActFive && !isActSix && !actFourOwnsScene}
              cardContrast={cardContrast}
              // Keep the shared starfield filling the camera view through the
              // final contact orbit without increasing its particle count.
              cameraFramed={isActFive || isActSix || showExitStars}
              backdropDepth={showActFourStarfield}
              warpProgress={isActSix ? actSixWarpProgress : 0}
              cameraParallax={isActSix ? 0.24 : 0}
              handoffProgress={handoffProgress}
              blackHoleLensingStrength={showActFourStarfield ? 1 : 0}
            />
            {!isActFive && !isActSix && !actFourOwnsScene && <ShootingStars />}
          </group>

          {!actFourOwnsScene && !isActFive && !isActSix && <VolumetricRays />}
          {!actFourOwnsScene && !isActFive && !isActSix && <MagneticParticles />}
          {!actFourOwnsScene && !isActFive && !isActSix && <FloatingHexParticles />}

          <group visible={actOneHorizonVisible}>
            <KineticStackHorizon />
          </group>

          <group visible={showCubes && scrollProgress >= 0.548 && scrollProgress < 0.825 && !isActFive && !isActSix && (!actFourOwnsScene || actThreeExitOpacity > 0.005)}>
            <ObsidianSkillCubes
              mode={scrollProgress >= 0.55 && scrollProgress <= 0.825 ? "showcase" : "ambient"}
              cubesOpacity={cubesOpacity}
              scrollProgress={scrollProgress}
              actFourPhase={actFourPhase}
            />
          </group>

          {!actFourOwnsScene && !isActFive && !isActSix && projectBeaconWindowActive && <StoryWorld scrollProgress={scrollProgress} actFourPhase={actFourPhase} />}
          <group visible={actFourOwnsScene}><ActFourWorld phase={actFourPhase} projectIndex={actFourProjectIndex} warpCharge={warpCharge ?? { current: 0 }} /></group>
          {shouldMountActFiveWorld && <ActFiveWorld
            scrollProgress={actFiveSceneProgress}
            actFourPhase={actFivePresentationPhase}
            cardContrast={cardContrast}
            prewarm={actFourPhase === "act4_warp_in" || actFourPhase === "act4_vault" || isExitingActFour}
            exitTransition={isExitingActFour}
            exitTransitionProgress={actFourExitProgress}
            actFiveReveal={actFiveReveal}
            particleCount={deviceTier === "mobile" ? 4_200 : deviceTier === "tablet" ? 8_600 : 14_500}
          />}
          <group visible={isActSix && !actFourExteriorActive}><ActSixWorld scrollProgress={scrollProgress} deviceTier={deviceTier} /></group>

          <PostProcessing
            hologramActive={hologramVisible}
            cosmicActive={isActSix}
            reactorActive={isActFive}
            actFourActive={actFourPhase === "act4_vault" || actFourPhase === "act4_warp_out"}
            actFourWarping={actFourPhase === "act4_warp_in" || actFourPhase === "act4_warp_out"}
            actFourProjectIndex={actFourProjectIndex}
            scrollProgress={scrollProgress}
            depthOfFieldEnabled={deviceTier === "desktop"}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}
