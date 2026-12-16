"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { sampleHarmonicLevels } from "@/lib/audio";
import { useAudio } from "@/hooks/useAudio";

const HINT_STORAGE_KEY = "poshan-portfolio-score-hint-seen";
const BAR_HEIGHTS = [6, 11, 8, 5] as const;
const BAR_COUNT = 4;
const FRAME_INTERVAL_MS = 40;

export default function AudioToggle() {
  const { isPlaying, isLoading, errorMessage, toggle } = useAudio();
  const barsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const levelsRef = useRef<Float32Array>(new Float32Array(BAR_COUNT));
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(HINT_STORAGE_KEY)) return;
      window.localStorage.setItem(HINT_STORAGE_KEY, "true");
    } catch {
      // The invitation still works when storage is unavailable.
    }
    setShowHint(true);
    hintTimerRef.current = setTimeout(() => setShowHint(false), 6500);
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const dismissHint = useCallback(() => {
    setShowHint(false);
    if (hintTimerRef.current) {
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isPlaying || reducedMotion) {
      for (let index = 0; index < BAR_COUNT; index += 1) {
        const bar = barsRef.current[index];
        if (bar) bar.style.transform = "scaleY(1)";
      }
      return;
    }

    let frameId = 0;
    let lastSampleAt = 0;
    const levels = levelsRef.current;
    const animateBars = (time: number) => {
      if (time - lastSampleAt >= FRAME_INTERVAL_MS) {
        lastSampleAt = time;
        sampleHarmonicLevels(levels);
        for (let index = 0; index < BAR_COUNT; index += 1) {
          const bar = barsRef.current[index];
          if (!bar) continue;
          const scale = 0.76 + levels[index] * 0.62 + Math.sin(time / 950 + index * 1.3) * 0.035;
          bar.style.transform = `scaleY(${scale.toFixed(3)})`;
        }
      }
      frameId = requestAnimationFrame(animateBars);
    };

    frameId = requestAnimationFrame(animateBars);
    return () => cancelAnimationFrame(frameId);
  }, [isPlaying, reducedMotion]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "m" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tagName = target.tagName;
        if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT" || target.isContentEditable) return;
      }
      event.preventDefault();
      dismissHint();
      void toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dismissHint, toggle]);

  return (
    <div
      className="fixed z-[70] flex items-center"
      style={{
        bottom: "max(22px, env(safe-area-inset-bottom, 22px))",
        left: "max(22px, env(safe-area-inset-left, 22px))",
      }}
    >
      <button
        type="button"
        aria-pressed={isPlaying}
        aria-label={isPlaying ? "Pause portfolio soundtrack" : "Play portfolio soundtrack"}
        aria-busy={isLoading}
        aria-describedby={errorMessage ? "portfolio-audio-status" : undefined}
        onClick={() => {
          dismissHint();
          void toggle();
        }}
        className="group relative flex h-12 w-12 touch-manipulation items-center justify-center rounded-full border border-[rgba(234,209,170,0.24)] bg-[rgba(10,11,16,0.52)] text-[#F3DFBE] shadow-[0_8px_28px_rgba(0,0,0,0.28)] backdrop-blur-xl transition-[border-color,background-color,box-shadow] duration-300 hover:border-[rgba(243,223,190,0.58)] hover:bg-[rgba(20,19,18,0.72)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3DFBE] focus-visible:ring-offset-2 focus-visible:ring-offset-black md:h-11 md:w-11 motion-reduce:transition-none"
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        <span className="flex h-4 items-center gap-[3px]" aria-hidden="true">
          {BAR_HEIGHTS.map((height, index) => (
            <span
              key={index}
              ref={(element) => { barsRef.current[index] = element; }}
              className="w-[1.5px] origin-bottom rounded-full bg-gradient-to-b from-[#F3DFBE] to-[#D5B488] opacity-70 shadow-[0_0_5px_rgba(243,223,190,0.22)] motion-reduce:transform-none"
              style={{ height, transform: "scaleY(1)" }}
            />
          ))}
        </span>
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-[calc(100%+12px)] whitespace-nowrap font-mono text-[9px] tracking-[0.22em] text-[#E8D5B8]/75 transition-opacity duration-500 motion-reduce:transition-none ${
            showHint ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
          }`}
        >
          SCORE · {isPlaying ? "ON" : "OFF"}
        </span>
      </button>
      <span id="portfolio-audio-status" role="status" aria-live="polite" className="sr-only">
        {errorMessage ?? ""}
      </span>
    </div>
  );
}
