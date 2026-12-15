"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Download,
  GraduationCap,
  Mail,
  Radio,
} from "lucide-react";
import { PROFILE, PROJECTS, RESUME_SUMMARY, STATS } from "@/utils/constants";
import { sendContactMessage } from "@/lib/contactDelivery";
import HoldToWarp from "./HoldToWarp";
import type { ActFourPhase } from "@/types/actFour";
import { ACT_FIVE_TIMING } from "@/animations/actFiveChoreography";
import { ACT_FOUR_WARP_IN_DURATION_MS } from "@/animations/scrollCamera";

type ChapterId = "hero" | "about" | "skills" | "projects" | "journey" | "contact";

const ACT_FOUR_PROJECT_ACCENTS = ["#66dcff", "#b69aff", "#ffc56e", "#68e3ad", "#ff718d"] as const;
const ACT_THREE_STATION_START = 0.55;
const ACT_THREE_STATION_END = 0.76;
const ACT_THREE_STATION_DEADBAND = 0.008;
const ACT_THREE_ENTRY_START = 0.548;
const ACT_THREE_ENTRY_LOCK = 0.575;

function TimeSliceProjectMark({ index }: { index: number }) {
  const common = { fill: "none", stroke: "currentColor", strokeLinecap: "round" as const, strokeLinejoin: "round" as const, strokeWidth: 1.25 };
  return (
    <svg className="act-four-time-slice-mark" viewBox="0 0 36 36" aria-hidden="true">
      {index === 0 && <><circle cx="16" cy="18" r="11" {...common} /><circle cx="16" cy="18" r="6" {...common} /><circle cx="16" cy="18" r="1.5" {...common} /><path d="M16 7a11 11 0 0 1 10 6M16 29a11 11 0 0 0 10-6" {...common} /><path d="M24 8v5h-5" {...common} /><circle cx="27.5" cy="8" r="1.7" fill="#ff3554" /></>}
      {index === 1 && <><path d="M5 8 17 5l13 4-2 18-12 4-12-6zM5 8l11 5 14-4M16 13v18M5 8l-1 17M17 5l-1 8M24 7l-1 20" {...common} /><path d="m22 17 3 3 6-7" {...common} /><circle cx="30" cy="13" r="1.6" fill="#ff3554" /></>}
      {index === 2 && <><rect x="5" y="5" width="26" height="26" rx="1" {...common} /><path d="M14 5v26M22 5v26M5 14h26M5 22h26" {...common} /><circle cx="26.5" cy="9.5" r="1.6" fill="#ff3554" /></>}
      {index === 3 && <><circle cx="18" cy="18" r="13" {...common} /><path d="M6 19h6l3-7 5 13 3-7h7" {...common} /><circle cx="27.5" cy="8.5" r="1.6" fill="#ff3554" /></>}
      {index === 4 && <><path d="M9 4.75h12l7 7V31H9zM21 5v7h7" {...common} /><path d="m19 15-4 6h4l-2 6 7-9h-4l2-3z" {...common} /><circle cx="27.5" cy="7.5" r="1.6" fill="#ff3554" /></>}
    </svg>
  );
}

const chapters: { id: ChapterId; act: string; label: string; range: [number, number]; navigationProgress: number; holdUntilEnd?: boolean; persistAtEnd?: boolean }[] = [
  { id: "hero", act: "ACT I", label: "Origin", range: [0.0, 0.17], navigationProgress: 0 },
  { id: "about", act: "ACT II", label: "About", range: [0.18, 0.54], navigationProgress: 0.36 },
  { id: "skills", act: "ACT III", label: "Skills", range: [0.55, 0.825], navigationProgress: 0.66 },
  { id: "projects", act: "ACT IV", label: "Projects", range: [0.825, 0.9], navigationProgress: 0.86 },
  { id: "journey", act: "ACT V", label: "Education", range: [0.89, 0.99], navigationProgress: 0.93, holdUntilEnd: true },
  // Let the galaxy finish its camera-led reveal before Contact arrives, keeping
  // the form from covering the opening shot of the nebula.
  { id: "contact", act: "ACT VI", label: "Contact", range: [ACT_FIVE_TIMING.contactRevealStart, 1.0], navigationProgress: 0.997, persistAtEnd: true },
];

function navigateToAct(progress: number) {
  window.dispatchEvent(new CustomEvent("portfolio-act-navigate", { detail: { progress } }));
}

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function resolveActThreeStation(progress: number, currentStep: number) {
  const stationWidth = (ACT_THREE_STATION_END - ACT_THREE_STATION_START) / 4;
  let step = currentStep;
  while (step < 3 && progress >= ACT_THREE_STATION_START + stationWidth * (step + 1) + ACT_THREE_STATION_DEADBAND) step += 1;
  while (step > 0 && progress <= ACT_THREE_STATION_START + stationWidth * step - ACT_THREE_STATION_DEADBAND) step -= 1;
  return step;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function chapterPresence(progress: number, range: [number, number], holdUntilEnd = false, persistAtEnd = false) {
  const [start, end] = range;
  const fade = Math.min(0.065, (end - start) * 0.34);
  const enter = start <= 0 ? 1 : smoothstep(start, start + fade, progress);
  const exit = persistAtEnd ? 1 : holdUntilEnd ? (progress < end ? 1 : 0) : 1 - smoothstep(end - fade, end, progress);
  return clamp(enter * exit);
}

function localProgress(progress: number, range: [number, number]) {
  return clamp((progress - range[0]) / (range[1] - range[0]));
}

function Panel({
  children,
  presence,
  side = "left",
  className = "",
  verticallyCentered = false,
  interactive = true,
  transitionMs = 0,
  animation,
}: {
  children: React.ReactNode;
  presence: number;
  side?: "left" | "right" | "center";
  className?: string;
  verticallyCentered?: boolean;
  interactive?: boolean;
  transitionMs?: number;
  animation?: string;
}) {
  const x = side === "left" ? -34 : side === "right" ? 34 : 0;
  const baseX = side === "center" ? "-50%" : "0px";

  return (
    <div
      className={`${interactive ? "pointer-events-auto" : "pointer-events-none"} absolute ${className}`}
      inert={!interactive}
      style={{
        opacity: presence,
        transition: transitionMs > 0 ? `opacity ${transitionMs}ms ease, transform ${transitionMs}ms ease` : undefined,
        animation,
        transform: verticallyCentered
          ? `translate3d(calc(${baseX} + ${(1 - presence) * x * 0.7}px), calc(-50% - 12px + ${(1 - presence) * 12}px), 0)`
          : `translate3d(calc(${baseX} + ${(1 - presence) * x * 0.7}px), ${(1 - presence) * 12}px, 0)`,
        scale: verticallyCentered ? 0.94 : undefined,
        filter: "none",
        willChange: "opacity, transform, filter",
      }}
    >
      {children}
    </div>
  );
}

function Kicker({ act, label, className = "mb-4" }: { act: string; label: string; className?: string }) {
  return (
    <div className={`${className} flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.28em] text-white/44`}>
      <span className="text-[#ff1744]">{act}</span>
      <span className="h-px w-10 bg-[#ff1744]/45" />
      <span>{label}</span>
    </div>
  );
}

function HeroChapter({ presence }: { presence: number }) {
  const visible = presence > 0.01;

  return (
    <>
      <div
        aria-hidden={!visible}
        className="pointer-events-none absolute left-[clamp(22px,3.8vw,76px)] top-[clamp(26px,4.3vh,54px)] font-mono text-[11px] uppercase tracking-[0.24em] text-[#d2c9bb]/75 sm:text-xs"
        inert={!visible}
        style={{ opacity: presence, transition: "opacity 180ms linear" }}
      >
        <span className="text-[#e7c6a5]">ACT I</span><span className="mx-3 text-white/38">{"//"}</span><span>ORIGIN</span>
      </div>

      <div
        aria-hidden={!visible}
        className="pointer-events-none absolute left-1/2 top-[49%] flex w-full -translate-x-1/2 -translate-y-1/2 flex-col items-center px-12 text-center"
        inert={!visible}
        style={{
          opacity: presence,
          transform: `translate3d(-50%, calc(-50% - ${(1 - presence) * 17}px), 0) scale(${0.975 + presence * 0.025})`,
          transition: "opacity 180ms linear, transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <h1 className="m-0 flex w-full justify-center">
          <svg
            aria-labelledby="act-one-wordmark-title act-one-wordmark-description"
            className="h-auto w-[clamp(300px,55vw,1180px)] max-[640px]:w-[70vw]"
            fill="none"
            role="img"
            viewBox="0 0 1410 150"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: "drop-shadow(0 0 18px rgba(235, 205, 160, 0.24)) drop-shadow(0 4px 12px rgba(0, 0, 0, 0.65))" }}
          >
            <title id="act-one-wordmark-title">POSHAN M S</title>
            <desc id="act-one-wordmark-description">A thin, architectural champagne-ivory wordmark with a crossbar-less A.</desc>
            <defs>
              <linearGradient id="act-one-champagne" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
                <stop offset="0" stopColor="#FFF5E4" />
                <stop offset="0.56" stopColor="#EAD1AA" />
                <stop offset="1" stopColor="#CFA97A" />
              </linearGradient>
            </defs>
            <g stroke="url(#act-one-champagne)" strokeLinecap="square" strokeLinejoin="round" strokeWidth="2.6" vectorEffect="non-scaling-stroke">
              <path d="M28 134V18H77C112 18 112 76 77 76H28" />
              <path d="M153 76C153 37 177 16 214 16C251 16 275 37 275 76C275 115 251 136 214 136C177 136 153 115 153 76Z" />
              <path d="M424 31C409 20 394 16 375 16C350 16 333 29 333 47C333 65 350 72 375 77C402 82 422 89 422 106C422 125 402 136 376 136C356 136 339 130 326 119" />
              <path d="M483 18V134M607 18V134M483 75H607" />
              <path d="M674 134L734 18L795 134M752 53L795 134" />
              <path d="M838 134V18L970 134V18" />
              <path d="M1046 134V18L1128 87L1210 18V134" />
              <path d="M1366 31C1351 20 1336 16 1317 16C1292 16 1275 29 1275 47C1275 65 1292 72 1317 77C1344 82 1364 89 1364 106C1364 125 1344 136 1318 136C1298 136 1281 130 1268 119" />
            </g>
          </svg>
        </h1>
        <p className="mt-[clamp(14px,1.9vh,24px)] max-w-[86vw] text-balance font-sans text-[clamp(9px,1.05vw,15px)] font-light uppercase leading-[1.8] tracking-[0.28em] text-[#e2dace]/85 drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] max-[640px]:tracking-[0.11em]">
          FULL STACK ENGINEER · AI AGENT DEVELOPER
        </p>
      </div>

      <div
        aria-hidden={!visible}
        className="pointer-events-none absolute bottom-[clamp(22px,4vh,38px)] left-1/2 -translate-x-1/2"
        inert={!visible}
        style={{ opacity: presence, transition: "opacity 180ms linear" }}
      >
        <span
          className="whitespace-nowrap px-4 py-2 font-mono text-[10px] uppercase tracking-[0.34em] text-[#dad4cc]/65 sm:text-[11px]"
          style={{ animation: "act-one-scroll-breathe 5.2s ease-in-out infinite" }}
        >
          SCROLL TO ENTER
        </span>
      </div>
    </>
  );
}

function ActTwoAboutWorld({ presence, progress }: { presence: number; progress: number }) {
  const shardProgress = (index: number) => smoothstep(index * 0.11, index * 0.11 + 0.28, progress);
  const exitPull = smoothstep(0.76, 1, progress);
  const exitFade = 1 - smoothstep(0.72, 0.99, progress);

  return (
    <div
      className="pointer-events-auto absolute inset-0 overflow-hidden"
      style={{
        opacity: presence * exitFade,
        transform: `scale(${1 + exitPull * 0.06}) translateY(${-exitPull * 18}px)`,
        filter: `blur(${exitPull * 2.2}px)`,
        transition: "opacity 180ms linear",
      }}
    >
      <div className="absolute inset-0 bg-[#120002]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,23,68,0.58),rgba(120,0,16,0.72)_38%,rgba(0,0,0,0.96)_82%)]" />
      <div className="act-two-liquid-field absolute inset-0" />
      <div className="act-two-data-rain absolute inset-0" />
      <div className="act-two-circuit-flow absolute inset-0" />
      <div className="absolute inset-0 opacity-45 bg-[linear-gradient(90deg,transparent_0%,rgba(255,255,255,0.12)_48%,transparent_54%)]" />
      <div className="absolute left-1/2 top-[44%] h-[78vh] w-px -translate-x-1/2 -translate-y-1/2 bg-white/35 shadow-[0_0_80px_rgba(255,255,255,0.72)]" />
      <div className="absolute left-1/2 top-[44%] h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/10 opacity-60 shadow-[0_0_80px_rgba(255,23,68,0.35)] act-two-core-pulse" />

      <div className="absolute left-6 top-[11vh] max-w-[34rem] md:left-16">
        <Kicker act="ACT II" label="About Poshan" />
        <h2 className="text-5xl font-black uppercase leading-[0.9] text-white md:text-7xl">About Poshan</h2>
        <p className="mt-5 max-w-xl text-base leading-8 text-white/72">
          {RESUME_SUMMARY}
        </p>
      </div>

      <div className="absolute bottom-[14vh] left-6 grid max-w-[46rem] gap-4 md:left-16 md:grid-cols-4">
        {STATS.map((stat, index) => {
          const reveal = shardProgress(index);
          return (
            <div
              key={stat.label}
              className="border border-white/25 bg-white/[0.08] px-5 py-4 shadow-[0_0_36px_rgba(255,23,68,0.18)] backdrop-blur-sm"
              style={{
                opacity: reveal,
                transform: `translateY(${(1 - reveal) * 30}px) rotate(${index % 2 === 0 ? -1.2 : 1.2}deg)`,
              }}
            >
              <div className="text-4xl font-black text-white">{stat.value}</div>
              <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-white/62">{stat.label}</div>
            </div>
          );
        })}
      </div>

      <div className="absolute right-10 top-[16vh] hidden w-[22rem] pl-6 md:block">
        <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#ffb3bf]">Inside Profile</p>
        <p className="mt-4 text-sm leading-7 text-white/64">
          BE Computer Science graduate from Karnataka, building full-stack systems, AI tools, and practical campus software.
        </p>
      </div>
    </div>
  );
}

type CubeModuleId = "SYSTEMS" | "RUNTIME" | "INTERFACE" | "DATA";

const CUBE_SKILL_MODULES: readonly {
  id: CubeModuleId;
  number: string;
  domain: string;
  title: string;
  color: string;
  description: string;
  skills: readonly string[];
  proofSignal: string;
  proof: readonly string[];
}[] = [
  { id: "SYSTEMS", number: "01", domain: "CORE DOMAIN", title: "AI AGENTS & CORE SYSTEMS", color: "#F22B4C", description: "Multi-agent AI workflows, diagnostic ML pipelines, and strong algorithmic foundations.", skills: ["Python", "Google ADK", "Gemini", "Context Engineering", "Prompt Engineering", "Multi-Agent AI", "ML / CNN", "Java", "C / C++", "DSA & OOP"], proofSignal: "KAGGLE × GOOGLE CAPSTONE · 90%+ ML ACCURACY · 110+ DSA PROBLEMS", proof: ["ZAMINSAATHI", "HEALTHGPT"] },
  { id: "RUNTIME", number: "02", domain: "SERVICE LAYER", title: "BACKEND & REALTIME APIS", color: "#16C77A", description: "Production REST services, realtime event sockets, microservices, and secure access control.", skills: ["Node.js", "Express.js", "Flask", "Spring Boot", "REST APIs", "Socket.io", "WebSockets", "JWT & RBAC", "SQLAlchemy"], proofSignal: "15+ REST ENDPOINTS · JPMORGAN SPRING BOOT SIM · REALTIME ALERTS", proof: ["FINDIT", "HOSTEL MS", "HEALTHGPT"] },
  { id: "INTERFACE", number: "03", domain: "VISUAL LAYER", title: "FRONTEND & 3D INTERFACES", color: "#19B5FE", description: "Interactive React web apps, scroll-choreographed WebGL scenes, and responsive UI systems.", skills: ["React.js", "Next.js", "JavaScript", "TypeScript", "Three.js", "Tailwind CSS", "Framer Motion", "Vite", "Leaflet.js"], proofSignal: "LIVE DEPLOYED APPS · 60 FPS WEBGL · GPS MAP UI", proof: ["FINDIT", "NOTEFLASH", "3D PORTFOLIO"] },
  { id: "DATA", number: "04", domain: "DATA & INFRA LAYER", title: "DATA, DEVOPS & SECURITY", color: "#F5A623", description: "Normalized relational schemas, Redis caching, containerized deploys, and offensive security basics.", skills: ["PostgreSQL", "MySQL", "MongoDB", "Redis", "SQLite3", "SQL & DBMS", "Docker", "Git & GitHub", "Linux", "Cybersecurity"], proofSignal: "TRYHACKME VOYAGER (35+ ROOMS) · DELOITTE CYBER SIM · DOCKER + VERCEL", proof: ["FINDIT", "HOSTEL MS", "ZAMINSAATHI"] },
];

function SkillsChapter({
  presence,
  exitProgress,
  scrollProgress,
  activeModule,
  onSelectModule,
}: {
  presence: number;
  exitProgress: number;
  scrollProgress: number;
  activeModule: CubeModuleId;
  onSelectModule: (module: CubeModuleId) => void;
}) {
  const activeEntry = CUBE_SKILL_MODULES.find((entry) => entry.id === activeModule) ?? CUBE_SKILL_MODULES[0];
  const entryProgress = smoothstep(0.562, 0.592, scrollProgress);
  const cardExitFade = 1 - smoothstep(0, 0.28, exitProgress);
  const cardOffsetX = 20 * (1 - entryProgress) + Math.min(exitProgress / 0.28, 1) * 24;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-visible"
      data-act-three-skills
      aria-hidden={presence <= 0.001}
      style={{ opacity: presence, transform: `translate3d(0, ${exitProgress * 14}px, 0)`, transition: "transform 180ms ease-out", pointerEvents: presence > 0.001 && exitProgress < 0.3 ? "auto" : "none" }}
    >
      <div className="act-three-heading" style={{ "--act-three-accent": activeEntry.color } as React.CSSProperties}>
        <p className="act-three-heading-kicker"><span>ACT III</span><span className="act-three-heading-slashes">{"//"}</span><span className="act-three-heading-label">SKILL SYSTEMS</span></p>
        <h2 className="act-three-heading-title"><span>SKILLS,</span><span className="act-three-heading-accent">IN DEPTH.</span></h2>
        <p className="act-three-heading-subtitle">Scroll to inspect the architecture, or select a module.</p>
        <p className="act-three-heading-status"><span aria-hidden="true" className="act-three-status-light" />MODULE {activeEntry.number} / 04 // SYSTEM LOCKED</p>
      </div>

      <aside
        className="act-three-editorial"
        style={{
          "--act-three-accent": activeEntry.color,
          opacity: entryProgress * cardExitFade,
          pointerEvents: presence > 0.001 && exitProgress < 0.28 ? "auto" : "none",
        } as React.CSSProperties}
        aria-label={`${activeEntry.number} ${activeEntry.title}`}
      >
        <div className="act-three-editorial-scrim" aria-hidden="true" />
        <motion.div
          className="act-three-editorial-content"
          style={{ transform: `translateX(${cardOffsetX}px)` }}
        >
          <AnimatePresence mode="wait" initial={false}>
            {entryProgress > 0.001 && (
              <motion.div
                key={activeEntry.id}
                className="act-three-editorial-copy"
                aria-live="polite"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8, transition: { type: "tween", duration: 0.11, ease: "easeIn" } }}
                transition={{ type: "tween", duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              >
                <motion.div
                  className="act-three-editorial-header"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "tween", duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                >
                  <p className="act-three-editorial-kicker" style={{ color: activeEntry.color }}>{activeEntry.number} {"//"} {activeEntry.domain}</p>
                  <span className="act-three-editorial-counter">{activeEntry.number} / 04</span>
                </motion.div>
                <motion.h3
                  className="act-three-editorial-title"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "tween", duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activeEntry.title}
                </motion.h3>
                <motion.p
                  className="act-three-editorial-description"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "tween", duration: 0.26, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activeEntry.description}
                </motion.p>
                <motion.div
                  className="act-three-editorial-rule"
                  style={{ "--act-three-accent": activeEntry.color } as React.CSSProperties}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ type: "tween", duration: 0.36, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.section
                  className="act-three-editorial-section"
                  aria-label="Stack"
                  initial="hidden"
                  animate="visible"
                >
                  <p className="act-three-editorial-label">STACK</p>
                  <div className="act-three-editorial-skills" aria-label="Technology stack">
                    {activeEntry.skills.map((skill, index) => (
                      <React.Fragment key={skill}>
                        {index > 0 && <span className="act-three-editorial-separator" aria-hidden="true">·</span>}
                        <motion.span
                          className="act-three-editorial-skill"
                          variants={{
                            hidden: { opacity: 0, y: 6 },
                            visible: { opacity: 1, y: 0 },
                          }}
                          transition={{ type: "tween", duration: 0.24, delay: index * 0.018, ease: [0.16, 1, 0.3, 1] }}
                          whileHover={{ color: "#FFFFFF" }}
                        >
                          {skill}
                        </motion.span>
                      </React.Fragment>
                    ))}
                  </div>
                </motion.section>
                <motion.div
                  className="act-three-editorial-rule"
                  style={{ "--act-three-accent": activeEntry.color } as React.CSSProperties}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ type: "tween", duration: 0.36, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.section
                  className="act-three-editorial-section act-three-editorial-signal"
                  aria-label="Signal metrics"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "tween", duration: 0.2, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
                >
                  <p className="act-three-editorial-label">SIGNAL</p>
                  <p className="act-three-editorial-proof-signal">{activeEntry.proofSignal.split(" · ").map((metric, index) => <React.Fragment key={metric}>{index > 0 && <span className="act-three-editorial-separator">·</span>}{metric}</React.Fragment>)}</p>
                </motion.section>
                <motion.div
                  className="act-three-editorial-rule"
                  style={{ "--act-three-accent": activeEntry.color } as React.CSSProperties}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ type: "tween", duration: 0.36, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                />
                <motion.p
                  className="act-three-editorial-proof"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "tween", duration: 0.26, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
                >
                  <span className="act-three-editorial-proof-label" style={{ color: activeEntry.color }}>PROVEN IN →</span>
                  {activeEntry.proof.map((project, index) => <React.Fragment key={project}>{index > 0 && <span className="act-three-proof-separator">·</span>}<span className="act-three-proof-token">{project}</span></React.Fragment>)}
                </motion.p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </aside>

      <nav className="act-three-selector" aria-label="Select skill module" style={{ opacity: cardExitFade, pointerEvents: presence > 0.001 && exitProgress < 0.28 ? "auto" : "none" }}>
        {CUBE_SKILL_MODULES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-label={`Show ${entry.number} ${entry.title}`}
            aria-pressed={activeModule === entry.id}
            className={activeModule === entry.id ? "is-active" : ""}
            style={{ "--module-accent": entry.color } as React.CSSProperties}
            onClick={() => onSelectModule(entry.id)}
          >
            {entry.number}
          </button>
        ))}
      </nav>
    </div>
  );
}

function ProjectsChapter({
  presence,
  phase,
  projectIndex,
  onWarp,
  onExit,
  onCharge,
  onSelectProject,
  warpProgress,
  exitProgress,
}: {
  presence: number;
  phase: ActFourPhase;
  projectIndex: number;
  onWarp: () => void;
  onExit: () => void;
  onCharge: (progress: number) => void;
  onSelectProject: (index: number) => void;
  warpProgress: number;
  exitProgress: number;
}) {
  const [displayProjectIndex, setDisplayProjectIndex] = useState(projectIndex);
  const [copyPhase, setCopyPhase] = useState<"idle" | "folding" | "arriving">("idle");
  const copyPhaseRef = useRef<"idle" | "folding" | "arriving">("idle");
  const previousProjectIndex = useRef(projectIndex);
  const copyTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const project = PROJECTS[displayProjectIndex];
  const accent = ACT_FOUR_PROJECT_ACCENTS[displayProjectIndex] ?? ACT_FOUR_PROJECT_ACCENTS[0];
  const exitFade = phase === "act4_warp_out" ? 1 - smoothstep(0, 0.22, exitProgress) : 1;
  const showDossier = phase === "act4_vault" || (phase === "act4_warp_out" && exitProgress < 0.22);

  const setCopyPhaseNow = useCallback((next: "idle" | "folding" | "arriving") => {
    copyPhaseRef.current = next;
    setCopyPhase(next);
  }, []);

  useEffect(() => {
    const clearCopyTimers = () => {
      copyTimers.current.forEach(clearTimeout);
      copyTimers.current = [];
    };

    if (phase !== "act4_vault") {
      clearCopyTimers();
      previousProjectIndex.current = projectIndex;
      setDisplayProjectIndex(projectIndex);
      setCopyPhaseNow("idle");
      return clearCopyTimers;
    }
    if (previousProjectIndex.current === projectIndex) return clearCopyTimers;

    previousProjectIndex.current = projectIndex;
    clearCopyTimers();
    setCopyPhaseNow("folding");
    copyTimers.current.push(setTimeout(() => setDisplayProjectIndex(projectIndex), 120));
    copyTimers.current.push(setTimeout(() => setCopyPhaseNow("arriving"), 900));
    copyTimers.current.push(setTimeout(() => setCopyPhaseNow("idle"), 1120));
    return clearCopyTimers;
  }, [phase, projectIndex, setCopyPhaseNow]);

  const [gatePulse, setGatePulse] = useState(0);
  const [gateAlert, setGateAlert] = useState(false);
  const alertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onGatePulse = () => {
      setGatePulse((value) => value + 1);
      setGateAlert(true);
      if (alertTimer.current) clearTimeout(alertTimer.current);
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
      pulseTimer.current = setTimeout(() => setGatePulse(0), 370);
      alertTimer.current = setTimeout(() => setGateAlert(false), 2000);
    };
    window.addEventListener("act-four-gate-pulse", onGatePulse);
    return () => {
      window.removeEventListener("act-four-gate-pulse", onGatePulse);
      if (alertTimer.current) clearTimeout(alertTimer.current);
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
    };
  }, []);

  if (phase === "act4_exterior") {
    return (
      <Panel presence={presence} side="left" className="act-four-exterior-hud left-6 top-[17vh] w-[min(27rem,calc(100vw-3rem))] md:left-16">
        <div
          className="relative grid gap-5 py-2 pr-5 [text-shadow:0_2px_16px_rgba(0,0,0,0.9)]"
          style={{ transform: "perspective(1400px) rotateY(5deg) rotateX(1deg)", transformOrigin: "left center" }}
        >
          <div>
            <div className="act-four-exterior-kicker mb-5" aria-label="Act IV // Event Horizon">
              <span>ACT IV</span><span aria-hidden="true">{"//"}</span><span>EVENT HORIZON</span>
            </div>
            <h2 className="max-w-[12ch] text-[clamp(3rem,4.6vw,4.4rem)] font-black uppercase leading-[0.94] tracking-[-0.04em] text-white [text-shadow:0_0_24px_rgba(255,53,84,0.18)]">Project <span className="act-four-brand-accent">Launch</span></h2>
            <p className="mt-4 max-w-sm text-[clamp(0.96rem,1.18vw,1.1rem)] leading-[1.55] text-white/90 [text-shadow:0_0_12px_rgba(255,53,84,0.12)]">Hold to cross the event horizon and enter the project vault.</p>
          </div>
          <div className="flex items-center gap-5 pt-1">
            <div className="act-four-gate-shell relative shrink-0 rounded-full border p-1.5 backdrop-blur-xl">
              {gatePulse > 0 && [0, 1, 2].map((wave) => <span key={`${gatePulse}-${wave}`} className="act-four-gate-wave" style={{ animationDelay: `${wave * 110}ms` }} />)}
              <HoldToWarp onComplete={onWarp} onProgress={onCharge} compact className={`act-four-warp-dial ${gatePulse > 0 ? "act-four-gate-button-pulse" : ""}`} />
            </div>
            <div className="max-w-[16rem]">
              <p className="font-mono text-[10.5px] uppercase leading-[1.6] tracking-[0.14em] text-white/85">Charge the singularity field to enter five live engineering stations.</p>
              <p className="act-four-space-hint mt-2 font-mono text-[9.5px] uppercase tracking-[0.13em]">Hold button or press [Space]</p>
              <p className={`act-four-charge-status mt-2 min-h-8 font-mono text-[9.5px] uppercase leading-[1.5] tracking-[0.1em] transition duration-300 ${gateAlert ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`} role="status" aria-live="polite">Gravity lock active // Hold to warp to enter vault</p>
            </div>
          </div>
        </div>
      </Panel>
    );
  }

  if (phase === "act4_warp_in" && warpProgress < 0.88) {
    const signal = smoothstep(warpProgress, 0.24, 0.3) * (1 - smoothstep(warpProgress, 0.42, 0.52));
    return (
      <>
        <Panel presence={1} side="left" className="act-four-warp-launch left-6 top-[17vh] w-[min(27rem,calc(100vw-3rem))] md:left-16" interactive={false} animation="act-four-launch-fade 180ms ease-out both">
          <div className="grid gap-4 py-2 pr-5 [text-shadow:0_2px_16px_rgba(0,0,0,0.9)]">
            <div className="act-four-exterior-kicker mb-2" aria-label="Act IV // Event Horizon">
              <span>ACT IV</span><span aria-hidden="true">{"//"}</span><span>EVENT HORIZON</span>
            </div>
            <h2 className="max-w-[12ch] text-[clamp(3rem,4.6vw,4.4rem)] font-black uppercase leading-[0.94] tracking-[-0.04em] text-white [text-shadow:0_0_24px_rgba(255,53,84,0.18)]">Project <span className="act-four-brand-accent">Launch</span></h2>
            <p className="max-w-sm text-[clamp(0.96rem,1.18vw,1.1rem)] leading-[1.55] text-white/90 [text-shadow:0_0_12px_rgba(255,53,84,0.12)]">Hold to cross the event horizon and enter the project vault.</p>
          </div>
        </Panel>
        {warpProgress < 0.55 && (
          <Panel presence={signal} side="center" className="left-1/2 top-[43vh]" interactive={false}>
            <div className="whitespace-nowrap text-center font-mono text-[9px] uppercase tracking-[0.34em] text-white/75 drop-shadow-[0_0_12px_rgba(255,190,85,0.28)]">Traversing event horizon</div>
          </Panel>
        )}
      </>
    );
  }

  if (phase === "act4_warp_in" || phase === "act4_vault" || phase === "act4_warp_out") {
    const finalProject = displayProjectIndex === PROJECTS.length - 1;
    return (
      <>
      {showDossier && (
        <div className="act-four-time-slice-layer" aria-label="Act IV project dossier" style={phase === "act4_warp_out" ? { opacity: exitFade, pointerEvents: "none", transition: "none" } : undefined}>
          <section className={`act-four-time-slice-dossier ${copyPhase === "folding" ? "is-folding" : copyPhase === "arriving" ? "is-arriving" : ""}`} data-surface="obsidian-monolith" aria-label={`${String(displayProjectIndex + 1).padStart(2, "0")} of ${String(PROJECTS.length).padStart(2, "0")}: ${project.name}`} aria-live="polite" aria-atomic="true" style={{ "--act-four-accent": accent } as React.CSSProperties}>
            <header className="act-four-time-slice-topline">
              <div className="act-four-time-slice-index"><span>{String(displayProjectIndex + 1).padStart(2, "0")} / {String(PROJECTS.length).padStart(2, "0")}</span><i aria-hidden="true">—</i><span className="act-four-time-slice-category">{project.subtitle}</span></div>
              <TimeSliceProjectMark index={displayProjectIndex} />
            </header>
            <div className="act-four-time-slice-hero">
              <h2 className={project.name.length > 17 ? "is-long-title" : ""}>{project.name}</h2>
              <p>{project.description}</p>
            </div>
            <footer className="act-four-time-slice-footer">
              <div className="act-four-time-slice-stack" aria-label="Technology stack">
                {project.stack.map((item, index) => <React.Fragment key={item}>{index > 0 && <span className="act-four-time-slice-slash" aria-hidden="true">/</span>}<span>{item}</span></React.Fragment>)}
              </div>
              <div className="act-four-time-slice-links">
                {project.githubUrl && <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" onPointerDown={(event) => event.stopPropagation()}>GitHub <span aria-hidden="true">↗</span></a>}
                {project.backendUrl && <a href={project.backendUrl} target="_blank" rel="noopener noreferrer" onPointerDown={(event) => event.stopPropagation()}>Backend <span aria-hidden="true">↗</span></a>}
                {typeof project.href === "string" && project.href.trim() !== "" && <a className="is-live" href={project.href} target="_blank" rel="noopener noreferrer" onPointerDown={(event) => event.stopPropagation()}>Live Demo <span aria-hidden="true">↗</span></a>}
              </div>
              {finalProject && (
                <div className="act-four-primary-exit-wrap">
                  <button type="button" className="act-four-primary-exit" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onExit(); }}>
                    <span className="act-four-primary-beacon" aria-hidden="true">●</span><span>NEXT: EDUCATION · ACT V</span><span className="act-four-primary-exit-arrow" aria-hidden="true">→</span>
                  </button>
                  <span className="act-four-primary-exit-helper">CLICK TO LAUNCH OR KEEP SCROLLING DOWN</span>
                </div>
              )}
            </footer>
          </section>
          <nav className="act-four-time-slice-rail" aria-label="Project stations">
            {PROJECTS.map((item, index) => <React.Fragment key={item.name}>{index > 0 && <span className="act-four-time-slice-rail-separator" aria-hidden="true">—</span>}<button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => onSelectProject(index)} aria-label={`Open station ${String(index + 1).padStart(2, "0")}: ${item.name}`} aria-current={index === displayProjectIndex ? "step" : undefined}>{String(index + 1).padStart(2, "0")}</button></React.Fragment>)}
            <span className="act-four-time-slice-rail-separator" aria-hidden="true">—</span>
            <button type="button" className={`act-four-rail-exit ${displayProjectIndex === PROJECTS.length - 1 ? "is-final-active" : ""}`} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); onExit(); }} aria-label="Continue to Act V">→ V</button>
          </nav>
          {displayProjectIndex < PROJECTS.length - 1 && <p className="act-four-time-slice-hint">SCROLL FOR NEXT PROJECT</p>}
        </div>
      )}
      <button
        type="button"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); onExit(); }}
        className="act-four-exit-control pointer-events-auto absolute right-6 top-6 z-[60]"
        aria-label="Exit vault to Act V. Press Escape"
        style={{ "--act-four-accent": accent, transition: "none", opacity: phase === "act4_vault" ? 1 : phase === "act4_warp_out" ? exitFade : 0, pointerEvents: phase === "act4_vault" ? "auto" : "none", transform: phase === "act4_vault" ? undefined : "translateY(-12px)" } as React.CSSProperties}
      ><span className="act-four-exit-beacon" aria-hidden="true">●</span> EXIT VAULT <span className="act-four-exit-destination" aria-hidden="true">→ ACT V</span><kbd className="act-four-exit-key">ESC</kbd></button>
      </>
    );
  }

  return null;
}

function JourneyChapter({ presence, progress }: { presence: number; progress: number }) {
  // The parent Panel owns the chapter entrance. A second progress-based fade
  // made the HUD remain dim at the first checkpoint after the card was active.
  const intro = 1;
  // Match ActFiveWorld's active-card midpoint during each orbital transfer so
  // the HUD counter changes on the same frame as the glass checkpoint card.
  const checkpoint = progress < 0.145 ? 1 : progress < 0.315 ? 2 : progress < 0.485 ? 3 : 4;
  const inSwoop = (progress >= 0.12 && progress < 0.17)
    || (progress >= 0.29 && progress < 0.34)
    || (progress >= 0.46 && progress < 0.51)
    || (progress >= 0.8 && progress < 1);

  return (
    <Panel presence={presence} side="left" className="left-6 top-[6vh] z-[3] w-[min(30rem,calc(100vw-3rem))] md:left-16">
      <div aria-hidden="true" className="pointer-events-none absolute -inset-x-10 -inset-y-8 -z-10 bg-[radial-gradient(ellipse_at_18%_25%,rgba(0,0,0,0.74),rgba(0,0,0,0.32)_55%,transparent_82%)]" />
      <div className="relative rounded-[4px] border border-[#ff2446]/20 px-4 py-4 shadow-[0_18px_48px_rgba(0,0,0,0.48),inset_0_0_26px_rgba(255,20,55,0.04)] backdrop-blur-[2px]" style={{ background: "rgba(7, 2, 5, 0.64)" }}>
      <div className="flex items-center gap-2.5" style={{ opacity: intro, transform: `translateY(${(1 - intro) * 12}px)`, willChange: "opacity, transform" }}>
        <GraduationCap className="h-5 w-5 shrink-0 text-[#ff6b7f]" />
        <Kicker act="ACT V" label="Education And Practice" />
      </div>
      <div style={{ opacity: intro, transform: `translateX(${(1 - intro) * -22}px)`, willChange: "opacity, transform" }}>
        <h2 className="text-3xl font-black uppercase leading-none text-white md:text-4xl">How The Work Was Built</h2>
        <p className="mt-3 max-w-sm font-mono text-[10px] uppercase tracking-[0.18em] text-white/65">Four milestones orbit the reactor. Scroll to move through the work.</p>
      </div>
      <div className="mt-6 flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-[#ff9cab]" style={{ opacity: intro }}>
        <span>Checkpoint 0{checkpoint} / 04</span>
        <span className="h-px w-16 bg-[#ff1744]/55"><span className="block h-full bg-[#ff4c63] transition-[width] duration-300" style={{ width: `${checkpoint * 25}%` }} /></span>
        <span className={inSwoop ? "text-[#ff7189]" : "text-white/45"}>{inSwoop ? "Orbital transfer" : "Scroll to inspect"}</span>
      </div>
      </div>
    </Panel>
  );
}

function ContactChapter({ presence, progress }: { presence: number; progress: number }) {
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [transmissionSent, setTransmissionSent] = useState(false);
  const [transmissionError, setTransmissionError] = useState<string | null>(null);
  const [emailCopied, setEmailCopied] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const transmitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transmitAbortRef = useRef<AbortController | null>(null);
  const pulse = 0.82 + Math.sin(progress * Math.PI * 4) * 0.18;
  const signal = smoothstep(0.015, 0.17, progress);
  const titleSignal = smoothstep(0.14, 0.34, progress);
  const detailsSignal = smoothstep(0.29, 0.49, progress);
  const formSignal = smoothstep(0.43, 0.68, progress);

  useEffect(() => () => {
    if (transmitTimeoutRef.current) clearTimeout(transmitTimeoutRef.current);
    transmitAbortRef.current?.abort();
  }, []);

  const handleMessageSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isTransmitting) return;
    const formBounds = event.currentTarget.getBoundingClientRect();
    const form = event.currentTarget;
    const values = new FormData(form);
    const controller = new AbortController();
    transmitAbortRef.current = controller;
    setTransmissionError(null);
    setIsTransmitting(true);
    window.dispatchEvent(new CustomEvent("act-six-submit-dissolve", {
      detail: { left: formBounds.left, top: formBounds.top, width: formBounds.width, height: formBounds.height },
    }));

    try {
      await sendContactMessage({
        firstName: String(values.get("firstName") ?? ""),
        lastName: String(values.get("lastName") ?? ""),
        email: String(values.get("email") ?? ""),
        subject: String(values.get("subject") ?? ""),
        message: String(values.get("message") ?? ""),
        website: String(values.get("website") ?? ""),
      }, controller.signal);
      await new Promise<void>((resolve) => {
        transmitTimeoutRef.current = setTimeout(() => {
          transmitTimeoutRef.current = null;
          resolve();
        }, 1450);
      });
      setTransmissionSent(true);
      form.reset();
      transmitTimeoutRef.current = setTimeout(() => {
        transmitTimeoutRef.current = null;
        setTransmissionSent(false);
      }, 3200);
    } catch (error) {
      if (controller.signal.aborted) return;
      setTransmissionError(error instanceof Error ? error.message : "The message could not be sent. Please try again.");
    } finally {
      if (!controller.signal.aborted) setIsTransmitting(false);
      transmitAbortRef.current = null;
    }
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" || !formRef.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const normalizedX = (event.clientX - bounds.left) / Math.max(bounds.width, 1) * 2 - 1;
    const normalizedY = (event.clientY - bounds.top) / Math.max(bounds.height, 1) * 2 - 1;
    formRef.current.style.setProperty("--act-six-tilt-x", `${-normalizedY * 1.5}deg`);
    formRef.current.style.setProperty("--act-six-tilt-y", `${normalizedX * 1.5}deg`);
  };

  const resetStagePointer = () => {
    formRef.current?.style.setProperty("--act-six-tilt-x", "0deg");
    formRef.current?.style.setProperty("--act-six-tilt-y", "0deg");
  };

  return (
    <Panel presence={presence} side="left" className="act-six-contact-panel inset-0">
      <div className="act-six-contact-stage relative grid" onPointerMove={handleStagePointerMove} onPointerLeave={resetStagePointer}>
        <div className="act-six-scene-glow pointer-events-none absolute inset-0" aria-hidden="true" />

        <section
          className="act-six-contact-identity relative flex flex-col justify-center"
          style={{ opacity: signal, transform: `translate3d(${(1 - signal) * -18}px, ${(1 - signal) * 12}px, 0)`, willChange: "opacity, transform" }}
        >
          <div className="mb-5 flex items-center gap-3">
            <Kicker act="ACT VI" label="Open channel" className="mb-0" />
            <Radio className="h-4 w-4 text-[#ff5a66]" style={{ opacity: pulse }} />
          </div>
          <h2
            className="text-5xl font-black uppercase leading-[0.9] tracking-[-0.055em] text-white sm:text-6xl"
            style={{ opacity: titleSignal, transform: `translate3d(0, ${(1 - titleSignal) * 28}px, 0) scale(${0.97 + titleSignal * 0.03})`, filter: `blur(${(1 - titleSignal) * 6}px)`, willChange: "opacity, transform, filter" }}
          >
            Contact<br /><span className="text-[#ff3554]">Poshan</span>
          </h2>
          <p className="mt-5 max-w-[34rem] text-sm leading-6 text-white/80 sm:text-base sm:leading-7" style={{ opacity: detailsSignal, transform: `translateY(${(1 - detailsSignal) * 15}px)`, willChange: "opacity, transform" }}>
            Full Stack and AI Developer · Karnataka, India. Open to roles, ideas, and questions.
          </p>
          <div className="act-six-contact-rail mt-6 grid gap-2" style={{ opacity: detailsSignal }} aria-label="Contact channels">
            <button type="button" onClick={() => { void navigator.clipboard.writeText(PROFILE.email).then(() => setEmailCopied(true)).catch(() => setEmailCopied(false)); }} aria-label="Copy Poshan’s email address" className="act-six-social-link act-six-email-link group">
              <span className="act-six-social-icon"><Mail aria-hidden="true" /></span>
              <span><span className="act-six-social-label">{emailCopied ? "Email copied" : "Email"}</span><span className="act-six-social-value">{PROFILE.email}</span></span>
              <ArrowUpRight className="act-six-social-arrow" aria-hidden="true" />
            </button>
            <a href={PROFILE.github} target="_blank" rel="noopener noreferrer" aria-label="GitHub profile" className="act-six-social-link group">
              <span className="act-six-social-icon"><svg className="act-six-brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.56v-2.17c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.58-.29-5.3-1.29-5.3-5.74 0-1.27.45-2.3 1.19-3.11-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.8 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.77.11 3.06.74.81 1.19 1.84 1.19 3.11 0 4.46-2.73 5.44-5.33 5.73.42.36.78 1.07.78 2.16v3.2c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" /></svg></span>
              <span><span className="act-six-social-label">GitHub</span><span className="act-six-social-value">github.com/POSHANMS</span></span>
              <ArrowUpRight className="act-six-social-arrow" aria-hidden="true" />
            </a>
            <a href={PROFILE.linkedin} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn profile" className="act-six-social-link group">
              <span className="act-six-social-icon"><svg className="act-six-brand-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.447-2.136 2.941v5.665H9.35V9h3.414v1.561h.049c.476-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124ZM7.119 20.452H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.204 0 22.225 0Z" /></svg></span>
              <span><span className="act-six-social-label">LinkedIn</span><span className="act-six-social-value">linkedin.com/in/poshanms</span></span>
              <ArrowUpRight className="act-six-social-arrow" aria-hidden="true" />
            </a>
          </div>
          <div className="act-six-resume-action" style={{ opacity: detailsSignal }}>
            <button type="button" className="act-six-resume-button" disabled aria-label="Resume">
              <Download aria-hidden="true" />
              <span>Resume</span>
            </button>
          </div>
          <div className="act-six-channel-status mt-5" style={{ opacity: detailsSignal }}><span className="act-six-channel-status-light" />Available for work <span className="act-six-status-divider">/</span> Open to conversation</div>
        </section>

        <form
          ref={formRef}
          onSubmit={handleMessageSubmit}
          aria-hidden={formSignal < 0.78}
          aria-busy={isTransmitting}
          className={`act-six-transmission-card act-six-contact-form relative p-0 ${isTransmitting ? "act-six-form-dissolving" : ""} ${transmissionSent ? "act-six-form-sent" : ""}`}
          style={{ opacity: formSignal, transform: `translate3d(0, ${(1 - formSignal) * 24}px, 0) perspective(1200px) rotateY(${(1 - formSignal) * -2.5}deg) rotateX(var(--act-six-tilt-x, 0deg)) rotateY(var(--act-six-tilt-y, 0deg))`, pointerEvents: formSignal > 0.78 ? "auto" : "none", willChange: "opacity, transform" }}
        >
          <div className="act-six-card-sheen pointer-events-none absolute inset-0" aria-hidden="true" />
          <div className="act-six-card-edge" aria-hidden="true"><span /></div>
          <div className="relative z-10 mb-6 border-b border-white/12 pb-5">
            <div className="mb-4 flex items-center justify-between gap-4 font-mono text-[9px] uppercase tracking-[0.2em] text-white/65">
              <span>TRANSMISSION DESK <span className="mx-2 text-[#ff3554]">/</span> ACT VI</span>
              <span className="inline-flex items-center gap-2 text-[#ff8d9d]" aria-live="polite">
                <span className={`h-1.5 w-1.5 rounded-full bg-[#ff3554] ${isTransmitting ? "act-six-signal-active" : "act-six-signal-idle"}`} />
                {transmissionSent ? "Transmission sent" : isTransmitting ? "Sending securely" : "Ready to connect"}
              </span>
            </div>
            <h3 className="act-six-compose-title">SEND A MESSAGE</h3>
          </div>
          <div className="relative z-10 grid gap-x-5 gap-y-3 sm:grid-cols-2">
            <label className="sr-only" aria-hidden="true">Leave this field blank<input name="website" tabIndex={-1} autoComplete="off" /></label>
            <label className="act-six-field-label">
              First name
              <input name="firstName" autoComplete="given-name" required maxLength={60} onFocus={() => window.dispatchEvent(new CustomEvent("act-six-input-focus"))} className="act-six-glass-input [user-select:text]" placeholder="First name" />
            </label>
            <label className="act-six-field-label">
              Last name
              <input name="lastName" autoComplete="family-name" required maxLength={60} onFocus={() => window.dispatchEvent(new CustomEvent("act-six-input-focus"))} className="act-six-glass-input [user-select:text]" placeholder="Last name" />
            </label>
            <label className="act-six-field-label sm:col-span-2">
              Your email
              <input name="email" type="email" autoComplete="email" required maxLength={254} onFocus={() => window.dispatchEvent(new CustomEvent("act-six-input-focus"))} className="act-six-glass-input [user-select:text]" placeholder="you@example.com" />
            </label>
            <label className="act-six-field-label sm:col-span-2">
              Subject
              <input name="subject" required maxLength={120} onFocus={() => window.dispatchEvent(new CustomEvent("act-six-input-focus"))} className="act-six-glass-input [user-select:text]" placeholder="What is this about?" />
            </label>
            <label className="act-six-field-label sm:col-span-2">
              Message
              <textarea name="message" required maxLength={2400} rows={2} onFocus={() => window.dispatchEvent(new CustomEvent("act-six-input-focus"))} className="act-six-glass-input min-h-20 [user-select:text] resize-y leading-6" placeholder="Tell me a little about it..." />
            </label>
          </div>
          <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-white/12 pt-5">
            <p className="max-w-[17rem] text-xs leading-5 text-white/65" aria-live="polite">
              {transmissionError ? <span className="text-[#ff9bab]" role="alert">{transmissionError}</span> : isTransmitting ? "Sending securely…" : "Your message is sent securely without opening an email app."}
            </p>
            <button type="submit" disabled={isTransmitting} className={`act-six-transmit-button group inline-flex items-center gap-3 border border-[#ff687e]/75 bg-gradient-to-br from-[#a10d28]/90 to-[#300812]/90 px-5 py-3.5 font-sans text-[12px] font-semibold tracking-[0.045em] text-white shadow-[0_10px_30px_rgba(110,5,24,0.28)] transition duration-300 hover:-translate-y-0.5 hover:border-[#ffbbc5] hover:shadow-[0_14px_34px_rgba(190,18,48,0.34)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ff7a8c] disabled:cursor-wait ${isTransmitting ? "act-six-transmitting" : ""}`}>
              {isTransmitting ? "Sending…" : "Transmit message"}
              <ArrowUpRight className={`h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 ${isTransmitting ? "act-six-send-icon" : ""}`} />
            </button>
          </div>
          {transmissionSent && (
            <div className="act-six-success-overlay" role="status" aria-live="polite">
              <div className="act-six-success-header">
                <span>TRANSMISSION DESK <span className="mx-2 text-[#ff526b]">/</span> ACT VI</span>
                <span className="act-six-success-delivered"><span />DELIVERED</span>
              </div>
              <div className="act-six-success-content act-six-success-arrive">
                <div className="act-six-success-emblem" aria-hidden="true">
                  <span className="act-six-success-ring act-six-success-ring-a" />
                  <span className="act-six-success-ring act-six-success-ring-b" />
                  <Radio className="h-8 w-8 text-[#ff7187] act-six-success-pulse" />
                </div>
                <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/70">Act VI / Signal delivered</p>
                <h3 className="act-six-compose-title act-six-success-title">TRANSMISSION SENT.</h3>
                <p className="act-six-success-copy">Your message is on its way. The desk will reopen for another transmission in a moment.</p>
                <div className="act-six-success-footer"><span>CHANNEL STATUS</span><strong>READY FOR NEXT SIGNAL</strong></div>
              </div>
            </div>
          )}
        </form>
      </div>
    </Panel>
  );
}

export default function CinematicJourney({
  scrollProgress,
  visible,
  actFourPhase = "act3",
  actFourProjectIndex = 0,
  onActFourWarp,
  onActFourExit,
  onActFourChargeChange,
  onActFourSelectProject,
}: {
  scrollProgress: number;
  visible: boolean;
  actFourPhase?: ActFourPhase;
  actFourProjectIndex?: number;
  onActFourWarp: () => void;
  onActFourExit: () => void;
  onActFourChargeChange: (progress: number) => void;
  onActFourSelectProject: (index: number) => void;
}) {
  const [hoveredCube, setHoveredCube] = useState<CubeModuleId | null>(null);
  const [selectedCube, setSelectedCube] = useState<CubeModuleId | null>(null);
  const [actFourWarpProgress, setActFourWarpProgress] = useState(0);
  const actFourWarpStartedAt = useRef<number | null>(null);
  const [actFourExitProgress, setActFourExitProgress] = useState(0);
  const actThreeStepRef = useRef(0);
  const actThreeStep = resolveActThreeStation(scrollProgress, actThreeStepRef.current);
  actThreeStepRef.current = actThreeStep;
  const previousActThreeStep = useRef(actThreeStep);

  useEffect(() => {
    const onExitProgress = (event: Event) => {
      const progress = (event as CustomEvent<{ progress: number }>).detail?.progress ?? 0;
      setActFourExitProgress(Math.max(0, Math.min(1, progress)));
    };
    window.addEventListener("act-four-exit-progress", onExitProgress);
    return () => window.removeEventListener("act-four-exit-progress", onExitProgress);
  }, []);

  useEffect(() => {
    if (actFourPhase === "act4_warp_out") {
      actFourWarpStartedAt.current = null;
      setActFourWarpProgress(0);
      return;
    }
    if (actFourPhase !== "act4_warp_in" && actFourPhase !== "act4_vault") {
      actFourWarpStartedAt.current = null;
      setActFourWarpProgress(0);
      return;
    }
    if (actFourPhase === "act4_warp_in") {
      actFourWarpStartedAt.current = performance.now();
      setActFourWarpProgress(0);
    }
    if (actFourWarpStartedAt.current === null) {
      setActFourWarpProgress(1);
      return;
    }
    const timer = setInterval(() => {
      const progress = Math.min(1, (performance.now() - (actFourWarpStartedAt.current ?? performance.now())) / ACT_FOUR_WARP_IN_DURATION_MS);
      setActFourWarpProgress(progress);
      if (progress >= 1) clearInterval(timer);
    }, 32);
    return () => clearInterval(timer);
  }, [actFourPhase]);

  useEffect(() => {
    const onCubeRelayHover = (event: Event) => {
      const detail = (event as CustomEvent<{ role: CubeModuleId | null }>).detail;
      setHoveredCube(detail?.role ?? null);
    };
    const onCubeShowcaseActive = (event: Event) => {
      const detail = (event as CustomEvent<{ role: CubeModuleId | null }>).detail;
      setSelectedCube(detail?.role ?? null);
      setHoveredCube(null);
    };
    window.addEventListener("cube-relay-hover", onCubeRelayHover);
    window.addEventListener("cube-showcase-active", onCubeShowcaseActive);
    return () => {
      window.removeEventListener("cube-relay-hover", onCubeRelayHover);
      window.removeEventListener("cube-showcase-active", onCubeShowcaseActive);
    };
  }, []);

  useEffect(() => {
    if (previousActThreeStep.current !== actThreeStep) {
      previousActThreeStep.current = actThreeStep;
      setHoveredCube(null);
      setSelectedCube(null);
    }
  }, [actThreeStep]);

  useEffect(() => {
    if (actFourPhase !== "act3") {
      setHoveredCube(null);
      setSelectedCube(null);
      document.body.style.cursor = "";
    }
  }, [actFourPhase]);
  const states = useMemo(
    () =>
      Object.fromEntries(
        chapters.map((chapter) => [
          chapter.id,
          {
            presence: visible ? chapterPresence(scrollProgress, chapter.range, chapter.holdUntilEnd, chapter.persistAtEnd) : 0,
            progress: localProgress(scrollProgress, chapter.range),
          },
        ]),
      ) as Record<ChapterId, { presence: number; progress: number }>,
    [scrollProgress, visible],
  );
  const activeChapter = useMemo(
    () => {
      const bestVisible = chapters.reduce((best, chapter) => {
        const presence = chapterPresence(scrollProgress, chapter.range, chapter.holdUntilEnd, chapter.persistAtEnd);
        return presence > best.presence ? { id: chapter.id, presence } : best;
      }, { id: "hero" as ChapterId, presence: 0 });

      if (bestVisible.presence > 0.001) return bestVisible.id;

      return chapters.reduce((best, chapter) => {
        const center = (chapter.range[0] + chapter.range[1]) / 2;
        const distance = Math.abs(scrollProgress - center);
        return distance < best.distance ? { id: chapter.id, distance } : best;
      }, { id: "hero" as ChapterId, distance: Number.POSITIVE_INFINITY }).id;
    },
    [scrollProgress],
  );
  const actOnePresence = 1 - smoothstep(0.08, 0.17, scrollProgress);

  if (!visible) return null;

  const actFourInterior = actFourPhase === "act4_warp_in" || actFourPhase === "act4_vault" || actFourPhase === "act4_warp_out";
  const actFourReturning = actFourPhase === "act4_warp_out";
  const actFiveHudScroll = actFourReturning
    ? ACT_FIVE_TIMING.revealInStart + (ACT_FIVE_TIMING.cameraStart - ACT_FIVE_TIMING.revealInStart) * smoothstep(actFourExitProgress, 0.52, 0.96)
    : scrollProgress;
  const actFiveProgress = clamp((actFiveHudScroll - ACT_FIVE_TIMING.cameraStart) / (ACT_FIVE_TIMING.sceneExit - ACT_FIVE_TIMING.cameraStart));
  const actFiveHudPresence = actFourReturning
    ? 0
    : scrollProgress >= ACT_FIVE_TIMING.revealInStart && scrollProgress <= ACT_FIVE_TIMING.cameraExitStart
    ? 1
    : Math.max(states.journey.presence, smoothstep(0, 0.05, actFiveProgress))
      * (1 - smoothstep(ACT_FIVE_TIMING.cameraExitStart, ACT_FIVE_TIMING.sceneExit, scrollProgress));
  const activeSkillModule = hoveredCube ?? selectedCube ?? CUBE_SKILL_MODULES[actThreeStep].id;
  const actThreeExitProgress = clamp((scrollProgress - ACT_THREE_STATION_END) / (0.825 - ACT_THREE_STATION_END));
  const actThreeExitUiFade = 1 - smoothstep(0, 0.3, actThreeExitProgress);
  const skillsChapterReveal = smoothstep(ACT_THREE_ENTRY_START, ACT_THREE_ENTRY_LOCK, scrollProgress);
  const skillsPresence = actFourPhase === "act3"
    ? Math.max(states.skills.presence, skillsChapterReveal) * actThreeExitUiFade
    : 0;
  const entryIrisProgress = actFourWarpProgress;
  // Peak 120ms earlier than the old 0.75 cutover, before the tunnel's open end.
  const entryBloomRise = smoothstep(entryIrisProgress, 0.645, 0.695);
  const entryBloomFall = 1 - smoothstep(entryIrisProgress, 0.695, 0.785);
  const entryBloomOpacity = actFourPhase === "act4_warp_in"
    ? 0.88 * (entryIrisProgress <= 0.695 ? entryBloomRise : entryBloomFall)
    : 0;

  return (
    <div className="fixed inset-0 z-[60] pointer-events-none" data-active-chapter={activeChapter} onDragStart={(event) => event.preventDefault()}>
      {actFourPhase === "act4_warp_in" && entryIrisProgress >= 0.645 && entryIrisProgress < 0.785 && (
        <div aria-hidden="true" className="act-four-emergence-overlay pointer-events-none absolute inset-0 z-[100]" style={{ opacity: entryBloomOpacity }} />
      )}
      {actFourPhase !== "act4_vault" && <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,transparent_0%,transparent_53%,rgba(0,0,0,0.28)_100%)]" />}
      <HeroChapter presence={actOnePresence} />
      <ActTwoAboutWorld presence={states.about.presence} progress={states.about.progress} />
      <SkillsChapter
        presence={skillsPresence}
        exitProgress={actThreeExitProgress}
        scrollProgress={scrollProgress}
        activeModule={activeSkillModule}
        onSelectModule={(module) => window.dispatchEvent(new CustomEvent("cube-showcase-active", { detail: { role: module } }))}
      />
      <ProjectsChapter
        presence={actFourPhase === "act4_exterior" || actFourInterior ? 1 : states.projects.presence}
        phase={actFourPhase}
        projectIndex={actFourProjectIndex}
        onWarp={onActFourWarp}
        onExit={onActFourExit}
        onCharge={onActFourChargeChange}
        onSelectProject={onActFourSelectProject}
        warpProgress={actFourWarpProgress}
        exitProgress={actFourExitProgress}
      />
      <JourneyChapter
        presence={actFourReturning ? smoothstep(0.78, 1, actFourExitProgress) : actFourInterior ? 0 : actFiveHudPresence}
        progress={actFiveProgress}
      />
      <ContactChapter presence={actFourInterior || actFourReturning ? 0 : states.contact.presence} progress={states.contact.progress} />

      {scrollProgress < 0.18 ? (
        <nav
          aria-label="Portfolio acts"
          aria-hidden={actOnePresence <= 0.01}
          className="pointer-events-auto absolute right-[clamp(10px,1.8vw,36px)] top-1/2 flex -translate-y-1/2 flex-col items-center gap-1"
          inert={actOnePresence <= 0.01}
          style={{ opacity: actOnePresence, pointerEvents: actOnePresence > 0.01 ? "auto" : "none", transition: "opacity 180ms linear" }}
        >
          {chapters.map((chapter, index) => {
            const active = chapter.id === activeChapter;
            return (
              <button
                key={chapter.id}
                aria-label={`Go to ${chapter.act}: ${chapter.label}`}
                aria-current={active ? "location" : undefined}
                className="group flex min-h-10 min-w-10 flex-col items-center justify-center gap-1 rounded-sm px-2 font-mono text-[12px] tabular-nums text-[#d2cec8]/40 transition-colors duration-300 hover:text-[#f5efe6]/90 focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-1 focus-visible:outline-[#ead1aa] sm:min-h-11 sm:min-w-11"
                onClick={() => navigateToAct(chapter.navigationProgress)}
                tabIndex={actOnePresence > 0.01 ? 0 : -1}
                title={`${chapter.act} · ${chapter.label}`}
                type="button"
              >
                <span className={active ? "text-[#f5efe6]" : ""}>{String(index + 1).padStart(2, "0")}</span>
                <span aria-hidden="true" className={`h-px w-[14px] bg-[#f5efe6] transition-opacity duration-300 ${active ? "opacity-95" : "opacity-0 group-hover:opacity-50"}`} />
              </button>
            );
          })}
        </nav>
      ) : (
        <div className="absolute right-8 top-24 hidden flex-col items-end gap-2 font-mono text-[9px] uppercase tracking-[0.26em] text-white/30 md:flex">
          {chapters.map((chapter) => {
            const active = chapterPresence(scrollProgress, chapter.range, chapter.holdUntilEnd, chapter.persistAtEnd);
            const opacity = chapter.id === "journey" && actFourReturning
              ? smoothstep(0.78, 1, actFourExitProgress)
              : 0.24 + active * 0.76;
            return (
              <div key={chapter.id} className="flex items-center gap-2" style={{ opacity }}>
                <span>{chapter.label}</span>
                <span className="h-px w-8 bg-[#ff1744]/50" style={{ transform: `scaleX(${0.2 + active * 0.8})`, transformOrigin: "right" }} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
