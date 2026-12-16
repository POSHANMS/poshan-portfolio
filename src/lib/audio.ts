export type AudioSnapshot = {
  isPlaying: boolean;
  isReady: boolean;
  isLoading: boolean;
  errorMessage: string | null;
};

type AudioSource = { src: string; type: string };

const MAIN_BED_SRC = "/audio/river-piano-cello.mp3";
const OPTIONAL_STRINGS_STEM_SRC: string | null = "/audio/river-violin-uplift.mp3";

const BED_ASSETS = {
  opusWebm: null as string | null,
  opusOgg: null as string | null,
  aacMp4: null as string | null,
  mp3: MAIN_BED_SRC,
};

const MIX_CUES = [
  { start: 0, bed: 0.72, strings: 0.04 },
  { start: 0.17, bed: 0.8, strings: 0.24 },
  { start: 0.36, bed: 0.82, strings: 0.58 },
  { start: 0.56, bed: 0.85, strings: 0.86 },
  { start: 0.78, bed: 0.76, strings: 0.26 },
  { start: 0.9, bed: 0.68, strings: 0 },
] as const;
const MIX_RAMP_SECONDS = 0.73;
const STATE_LISTENERS = new Set<() => void>();
const ZERO_LEVELS = [0, 0, 0, 0] as const;
const HARMONIC_BINS = [1, 1, 2, 3] as const;

let storyProgress = 0;
let snapshot: AudioSnapshot = {
  isPlaying: false,
  isReady: false,
  isLoading: false,
  errorMessage: null,
};

export function getStoryProgress() {
  return storyProgress;
}

export function setStoryProgress(progress: number) {
  if (!Number.isFinite(progress)) return;
  storyProgress = Math.max(0, Math.min(1, progress));
}

export function getAudioSnapshot() {
  return snapshot;
}

export function subscribeAudioState(listener: () => void) {
  STATE_LISTENERS.add(listener);
  return () => STATE_LISTENERS.delete(listener);
}

function updateSnapshot(next: Partial<AudioSnapshot>) {
  snapshot = { ...snapshot, ...next };
  STATE_LISTENERS.forEach((listener) => listener());
}

function chooseBedSource(audio: HTMLAudioElement): AudioSource {
  // Null manifest entries are omitted, so future codecs never probe missing URLs.
  const candidates: AudioSource[] = [];
  if (BED_ASSETS.opusWebm) candidates.push({ src: BED_ASSETS.opusWebm, type: 'audio/webm; codecs="opus"' });
  if (BED_ASSETS.opusOgg) candidates.push({ src: BED_ASSETS.opusOgg, type: 'audio/ogg; codecs="opus"' });
  if (BED_ASSETS.aacMp4) candidates.push({ src: BED_ASSETS.aacMp4, type: 'audio/mp4; codecs="mp4a.40.2"' });
  if (BED_ASSETS.mp3) candidates.push({ src: BED_ASSETS.mp3, type: "audio/mpeg" });
  const supported = candidates.find((source) => audio.canPlayType(source.type) !== "");
  if (!supported) throw new Error("This browser cannot play the portfolio soundtrack.");
  return supported;
}

type AudioEngine = {
  start: () => Promise<void>;
  pause: () => void;
  dispose: () => void;
  sampleLevels: (out: Float32Array) => void;
};

let engine: AudioEngine | null = null;

function createEngine(): AudioEngine {
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) throw new Error("Web Audio is unavailable in this browser.");

  const audioContext = new AudioContextConstructor();
  const audio = document.createElement("audio");
  audio.crossOrigin = "anonymous";
  audio.preload = "none";
  audio.loop = true;

  const bedGainNode = audioContext.createGain();
  const masterMixBus = audioContext.createGain();
  const stringsGainNode = audioContext.createGain();
  const compressor = audioContext.createDynamicsCompressor();
  const analyserNode = audioContext.createAnalyser();
  const masterGainNode = audioContext.createGain();
  const frequencyData = new Float32Array(64);
  let mediaSource: MediaElementAudioSourceNode | null = null;
  let stringsBuffer: AudioBuffer | null = null;
  let stringsSource: AudioBufferSourceNode | null = null;
  let stringsLoadPromise: Promise<void> | null = null;
  let mixFrame = 0;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;
  let actionId = 0;
  let lastCue = -1;
  let disposed = false;
  let wasPlayingBeforeHide = false;

  bedGainNode.gain.value = 0;
  stringsGainNode.gain.value = 0;
  masterGainNode.gain.value = 0;
  compressor.threshold.value = -7;
  compressor.knee.value = 10;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.012;
  compressor.release.value = 0.24;
  analyserNode.fftSize = 128;
  analyserNode.smoothingTimeConstant = 0.86;

  const source = chooseBedSource(audio);
  audio.src = source.src;
  mediaSource = audioContext.createMediaElementSource(audio);
  mediaSource.connect(bedGainNode);
  bedGainNode.connect(masterMixBus);
  stringsGainNode.connect(masterMixBus);
  masterMixBus.connect(compressor);
  compressor.connect(analyserNode);
  analyserNode.connect(masterGainNode);
  masterGainNode.connect(audioContext.destination);

  const cueForProgress = (progress: number) => {
    for (let index = MIX_CUES.length - 1; index >= 0; index -= 1) {
      if (progress >= MIX_CUES[index].start) return index;
    }
    return 0;
  };

  const applyCue = (cueIndex: number) => {
    const cue = MIX_CUES[cueIndex];
    const now = audioContext.currentTime;
    bedGainNode.gain.cancelScheduledValues(now);
    stringsGainNode.gain.cancelScheduledValues(now);
    bedGainNode.gain.setTargetAtTime(cue.bed, now, MIX_RAMP_SECONDS);
    stringsGainNode.gain.setTargetAtTime(cue.strings, now, MIX_RAMP_SECONDS);
    lastCue = cueIndex;
  };

  const startStringsLayer = () => {
    if (!stringsBuffer || stringsSource || disposed) return;
    const node = audioContext.createBufferSource();
    node.buffer = stringsBuffer;
    node.loop = true;
    node.connect(stringsGainNode);
    node.onended = () => {
      if (stringsSource === node) stringsSource = null;
      node.disconnect();
    };
    stringsSource = node;
    node.start();
  };

  const loadStringsLayer = () => {
    if (!OPTIONAL_STRINGS_STEM_SRC || stringsLoadPromise) return;
    stringsLoadPromise = fetch(OPTIONAL_STRINGS_STEM_SRC)
      .then((response) => {
        if (!response.ok) throw new Error("String texture could not be loaded.");
        return response.arrayBuffer();
      })
      .then((data) => audioContext.decodeAudioData(data))
      .then((buffer) => {
        if (disposed) return;
        stringsBuffer = buffer;
        if (snapshot.isPlaying) startStringsLayer();
      })
      .catch(() => {
        // The score bed remains fully usable without this optional texture.
        stringsLoadPromise = null;
      });
  };

  const rampMaster = (target: number, seconds: number) => {
    const now = audioContext.currentTime;
    const param = masterGainNode.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(target, now + seconds);
  };

  const pause = (fromVisibilityChange = false) => {
    if (!fromVisibilityChange) wasPlayingBeforeHide = false;
    if (!snapshot.isPlaying && !snapshot.isLoading) return;
    actionId += 1;
    const currentAction = actionId;
    if (snapshot.isPlaying) rampMaster(0, 0.45);
    else audio.pause();
    updateSnapshot({ isPlaying: false, isLoading: false });
    if (fadeTimer) clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => {
      if (currentAction === actionId) audio.pause();
      fadeTimer = null;
    }, 460);
    if (mixFrame) cancelAnimationFrame(mixFrame);
    mixFrame = 0;
  };

  const handleVisibility = () => {
    if (document.hidden) {
      wasPlayingBeforeHide = snapshot.isPlaying;
      pause(true);
      return;
    }
    if (wasPlayingBeforeHide) {
      wasPlayingBeforeHide = false;
      void start();
    }
  };

  const onCanPlay = () => updateSnapshot({ isReady: true });
  const onMediaError = () => {
    updateSnapshot({
      isPlaying: false,
      isReady: false,
      isLoading: false,
      errorMessage: "The soundtrack could not be loaded. Try again when your connection is available.",
    });
  };
  audio.addEventListener("canplay", onCanPlay);
  audio.addEventListener("error", onMediaError);
  document.addEventListener("visibilitychange", handleVisibility);

  const runMixLoop = () => {
    if (!snapshot.isPlaying || disposed) {
      mixFrame = 0;
      return;
    }
    const cueIndex = cueForProgress(getStoryProgress());
    if (cueIndex !== lastCue) applyCue(cueIndex);
    mixFrame = requestAnimationFrame(runMixLoop);
  };

  const start = async () => {
    if (disposed) return;
    if (fadeTimer) {
      clearTimeout(fadeTimer);
      fadeTimer = null;
    }
    const currentAction = ++actionId;
    updateSnapshot({ isLoading: true, errorMessage: null });
    try {
      const resumePromise = audioContext.state === "suspended"
        ? audioContext.resume()
        : Promise.resolve();
      const playPromise = audio.play();
      await Promise.all([resumePromise, playPromise]);
      if (disposed || currentAction !== actionId) {
        audio.pause();
        return;
      }
      updateSnapshot({ isPlaying: true, isReady: audio.readyState >= 3, isLoading: false });
      loadStringsLayer();
      startStringsLayer();
      const cueIndex = cueForProgress(getStoryProgress());
      applyCue(cueIndex);
      rampMaster(1, 2.0);
      if (!mixFrame) mixFrame = requestAnimationFrame(runMixLoop);
    } catch {
      if (currentAction === actionId) {
        audio.pause();
        updateSnapshot({
          isPlaying: false,
          isLoading: false,
          errorMessage: "Sound is unavailable right now. Select play again to retry.",
        });
      }
    }
  };

  const sampleLevels = (out: Float32Array) => {
    if (disposed || out.length < 4) return;
    analyserNode.getFloatFrequencyData(frequencyData);
    // fftSize 128 gives three useful bins in this range; adjacent bars overlap
    // slightly so the four-bar control remains smooth instead of flickering.
    for (let index = 0; index < 4; index += 1) {
      const db = frequencyData[HARMONIC_BINS[index]];
      out[index] = Number.isFinite(db) ? Math.max(0, Math.min(1, (db + 78) / 50)) : 0;
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    actionId += 1;
    if (fadeTimer) clearTimeout(fadeTimer);
    if (mixFrame) cancelAnimationFrame(mixFrame);
    audio.removeEventListener("canplay", onCanPlay);
    audio.removeEventListener("error", onMediaError);
    document.removeEventListener("visibilitychange", handleVisibility);
    audio.pause();
    if (stringsSource) {
      stringsSource.onended = null;
      try { stringsSource.stop(); } catch { /* It may have ended already. */ }
      stringsSource.disconnect();
      stringsSource = null;
    }
    mediaSource?.disconnect();
    bedGainNode.disconnect();
    stringsGainNode.disconnect();
    masterMixBus.disconnect();
    compressor.disconnect();
    analyserNode.disconnect();
    masterGainNode.disconnect();
    audio.removeAttribute("src");
    audio.load();
    void audioContext.close();
    updateSnapshot({ isPlaying: false, isReady: false, isLoading: false });
  };

  return { start, pause, dispose, sampleLevels };
}

function getEngine() {
  if (!engine) engine = createEngine();
  return engine;
}

export async function toggleAudio() {
  if (typeof document !== "undefined" && document.hidden) {
    engine?.pause();
    return;
  }
  if (snapshot.isPlaying || snapshot.isLoading) {
    engine?.pause();
    return;
  }
  try {
    await getEngine().start();
  } catch (error) {
    updateSnapshot({
      isPlaying: false,
      isLoading: false,
      errorMessage: error instanceof Error ? error.message : "Sound is unavailable right now.",
    });
  }
}

export function sampleHarmonicLevels(out: Float32Array) {
  if (engine) engine.sampleLevels(out);
  else if (out.length >= 4) {
    out[0] = ZERO_LEVELS[0];
    out[1] = ZERO_LEVELS[1];
    out[2] = ZERO_LEVELS[2];
    out[3] = ZERO_LEVELS[3];
  }
}

export function disposeAudioEngine() {
  engine?.dispose();
  engine = null;
  updateSnapshot({ isPlaying: false, isReady: false, isLoading: false });
}
