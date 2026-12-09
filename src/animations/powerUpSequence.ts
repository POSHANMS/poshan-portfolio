"use client";

import gsap from "gsap";

export type PowerUpStage = "idle" | "welcome" | "stars" | "cubes" | "ui" | "complete";

export interface PowerUpStageValues {
  sceneOpacity: number;
  starsOpacity: number;
  cubesOpacity: number;
}

export interface PowerUpCallbacks {
  onStageChange?: (stage: PowerUpStage) => void;
  onValuesUpdate?: (values: PowerUpStageValues) => void;
  onComplete?: () => void;
}

/** Fade in the surviving starfield and reveal the Act III cubes only at their scroll-gated chapter. */
export function start3DPowerUpSequence(callbacks: PowerUpCallbacks) {
  const values: PowerUpStageValues = {
    sceneOpacity: 0,
    starsOpacity: 0,
    cubesOpacity: 0,
  };

  const update = () => callbacks.onValuesUpdate?.({ ...values });
  const timeline = gsap.timeline({
    onComplete: () => {
      callbacks.onStageChange?.("complete");
      callbacks.onComplete?.();
    },
  });

  timeline.to(values, {
    sceneOpacity: 1,
    duration: 1.4,
    ease: "power2.inOut",
    onUpdate: update,
  }, 0);

  timeline.add(() => callbacks.onStageChange?.("stars"), 0.25);
  timeline.to(values, {
    starsOpacity: 1,
    duration: 2.6,
    ease: "power2.inOut",
    onUpdate: update,
  }, 0.25);

  timeline.add(() => callbacks.onStageChange?.("cubes"), 3.1);
  timeline.to(values, {
    cubesOpacity: 1,
    duration: 2.6,
    ease: "power2.inOut",
    onUpdate: update,
  }, 3.1);

  timeline.add(() => callbacks.onStageChange?.("ui"), 5.1);
  return timeline;
}
