"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { start3DPowerUpSequence, PowerUpStage, PowerUpStageValues } from "@/animations/powerUpSequence";
import Loader from "@/components/ui/Loader";
import WelcomeText from "@/components/ui/WelcomeText";
import CinematicHUD from "@/components/ui/CinematicHUD";
import CinematicJourney from "@/components/ui/CinematicJourney";
import AudioToggle from "@/components/ui/AudioToggle";
import { setStoryProgress } from "@/lib/audio";
import { useActFourSequence } from "@/hooks/useActFourSequence";

const Scene = dynamic(() => import("@/components/canvas/Scene"), {
  ssr: false,
  loading: () => null,
});

gsap.registerPlugin(ScrollTrigger);

export default function Home() {
  const [loaderComplete, setLoaderComplete] = useState(false);
  const [showWelcomeText, setShowWelcomeText] = useState(false);

  const [powerUpStage, setPowerUpStage] = useState<PowerUpStage>("idle");
  const [powerUpValues, setPowerUpValues] = useState<PowerUpStageValues>({
    sceneOpacity: 0,
    starsOpacity: 0,
    cubesOpacity: 0,
  });

  const [scrollProgress, setScrollProgress] = useState(0);
  const scrollProgressRef = useRef(0);
  const warpCharge = useRef(0);
  const actFour = useActFourSequence(scrollProgress, warpCharge);
  const lenisRef = useRef<Lenis | null>(null);

  // Scroll progress — derived from window.scrollY through the cinematic hero track.
  // CSS sticky (on the inner element) provides the pinned experience.
  // No GSAP DOM manipulation = no React reconciliation conflict.
  const heroRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;
    // ScrollTrigger maps the pinned portfolio track to one deterministic
    // camera timeline, including the Act V → Act VI warp and roll.
    const trigger = ScrollTrigger.create({
      trigger: hero,
      start: "top top",
      end: "bottom bottom",
      onUpdate: (self) => {
        const nextProgress = self.progress;
        scrollProgressRef.current = nextProgress;
        setStoryProgress(nextProgress);
        document.documentElement.dataset.storyProgress = nextProgress.toFixed(4);
        setScrollProgress(nextProgress);
      },
    });
    const onActNavigate = (event: Event) => {
      const progress = (event as CustomEvent<{ progress?: number }>).detail?.progress;
      if (typeof progress !== "number" || !Number.isFinite(progress)) return;
      const targetProgress = Math.max(0, Math.min(1, progress));
      const targetY = trigger.start + targetProgress * (trigger.end - trigger.start);
      if (lenisRef.current) {
        lenisRef.current.scrollTo(targetY, { duration: 1.25 });
      } else {
        window.scrollTo({ top: targetY, behavior: "smooth" });
      }
    };
    window.addEventListener("portfolio-act-navigate", onActNavigate);
    ScrollTrigger.refresh();
    scrollProgressRef.current = trigger.progress;
    setStoryProgress(trigger.progress);
    setScrollProgress(trigger.progress);
    return () => {
      window.removeEventListener("portfolio-act-navigate", onActNavigate);
      trigger.kill();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    window.scrollTo(0, 0);

    const lenis = new Lenis({
      duration: 1.25,
      easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.08,
      virtualScroll: (data) => {
        const progress = scrollProgressRef.current;
        if (data.event.type === "wheel" && progress > 0.55 && progress < 0.83) {
          data.deltaY = Math.max(-80, Math.min(80, data.deltaY));
        }
        return true;
      },
    });
    lenisRef.current = lenis;
    const wheelOptions = lenis.options as typeof lenis.options & { wheelMultiplier: number };
    const updateActThreeWheelWeight = () => {
      const progress = scrollProgressRef.current;
      const ramp = (value: number) => value * value * (3 - 2 * value);
      if (progress <= 0.54 || progress >= 0.83) {
        wheelOptions.wheelMultiplier = 1;
      } else if (progress < 0.55) {
        wheelOptions.wheelMultiplier = 1 - 0.75 * ramp((progress - 0.54) / 0.01);
      } else if (progress <= 0.76) {
        wheelOptions.wheelMultiplier = 0.25;
      } else if (progress < 0.825) {
        wheelOptions.wheelMultiplier = 0.25 + 0.17 * ramp((progress - 0.76) / 0.065);
      } else {
        wheelOptions.wheelMultiplier = 0.42 + 0.58 * ramp((progress - 0.825) / 0.005);
      }
    };
    updateActThreeWheelWeight();
    document.addEventListener("wheel", updateActThreeWheelWeight, { capture: true, passive: true });
    const syncScrollTrigger = () => ScrollTrigger.update();
    lenis.on("scroll", syncScrollTrigger);

    const onActFourScrollLock = (event: Event) => {
      const locked = (event as CustomEvent<{ locked?: boolean }>).detail?.locked;
      if (locked) lenis.stop();
      else lenis.start();
    };
    const onActFourSetScroll = (event: Event) => {
      const top = (event as CustomEvent<{ top?: number }>).detail?.top;
      if (typeof top !== "number" || !Number.isFinite(top)) return;
      lenis.scrollTo(top, { immediate: true });
      ScrollTrigger.update();
    };
    window.addEventListener("act-four-scroll-lock", onActFourScrollLock);
    window.addEventListener("act-four-set-scroll", onActFourSetScroll);

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };

    rafId = requestAnimationFrame(raf);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("act-four-scroll-lock", onActFourScrollLock);
      window.removeEventListener("act-four-set-scroll", onActFourSetScroll);
      document.removeEventListener("wheel", updateActThreeWheelWeight, { capture: true });
      lenis.off("scroll", syncScrollTrigger);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const handleLoaderComplete = () => {
    setLoaderComplete(true);
    setShowWelcomeText(true);
    setPowerUpStage("welcome");
  };

  const handleWelcomeComplete = () => {
    setShowWelcomeText(false);

    start3DPowerUpSequence({
      onStageChange: setPowerUpStage,
      onValuesUpdate: (vals) => setPowerUpValues(vals),
      onComplete: () => {},
    });
  };

  const isPowerUpActive = loaderComplete && powerUpStage !== "complete" && powerUpStage !== "idle";
  const storyVisible =
    powerUpStage === "stars" ||
    powerUpStage === "cubes" ||
    powerUpStage === "ui" ||
    powerUpStage === "complete";

  return (
    <main className="relative w-full bg-[#000000]" onDragStart={(event) => event.preventDefault()}>
      {/* LOADER */}
      {!loaderComplete && <Loader onComplete={handleLoaderComplete} />}

      {/* WELCOME TEXT */}
      {showWelcomeText && (
        <WelcomeText onComplete={handleWelcomeComplete} layoutMode="stacked" />
      )}

      {/* PINNED CINEMATIC TRACK — extended so each chapter has room to breathe.
          Inner sticky div stays fixed at top while user scrolls through it.
          CSS sticky = zero DOM mutation = React-safe. */}
        <div ref={heroRef} data-cinematic-track className="relative w-full" style={{ height: "2000vh" }}>
        <div className="sticky top-0 h-screen w-full overflow-hidden">
          {/* 3D SCENE */}
          <div
            className="absolute inset-0 z-0 pointer-events-auto"
            style={{
              opacity: showWelcomeText || powerUpStage === "welcome" ? 0 : powerUpValues.sceneOpacity,
            }}
          >
            <Scene
              scrollProgress={scrollProgress}
              powerUpStage={powerUpStage}
              powerUpValues={powerUpValues}
              isPowerUpActive={isPowerUpActive}
              actFourPhase={actFour.phase}
              actFourProjectIndex={actFour.projectIndex}
              warpCharge={warpCharge}
            />
          </div>

          {/* ═══ CHROMATIC ABERRATION OVERLAY (CSS) — vignette now handled by WebGL PostProcessing ═══ */}
          {storyVisible && (
            <div
              className="absolute inset-0 z-[6] pointer-events-none mix-blend-screen"
              style={{
                background: [
                  "radial-gradient(ellipse at 0% 50%, rgba(255,0,60,0.06) 0%, transparent 40%)",
                  "radial-gradient(ellipse at 100% 50%, rgba(0,220,255,0.05) 0%, transparent 40%)",
                  "radial-gradient(ellipse at 50% 0%, rgba(255,0,60,0.04) 0%, transparent 30%)",
                  "radial-gradient(ellipse at 50% 100%, rgba(0,220,255,0.04) 0%, transparent 30%)",
                ].join(", "),
              }}
            />
          )}

          {/* CINEMATIC HUD OVERLAY */}
          <CinematicJourney
            scrollProgress={scrollProgress}
            visible={storyVisible}
            actFourPhase={actFour.phase}
            actFourProjectIndex={actFour.projectIndex}
            onActFourWarp={actFour.beginWarp}
            onActFourExit={actFour.exitProjectWorld}
            onActFourChargeChange={(progress) => { warpCharge.current = progress; }}
            onActFourSelectProject={actFour.selectProject}
          />
          <CinematicHUD
            visible={storyVisible}
            scrollProgress={scrollProgress}
          />
          {storyVisible && <AudioToggle />}
        </div>
      </div>

      <div className="h-screen bg-black" aria-hidden="true" />
    </main>
  );
}
