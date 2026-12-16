"use client";

import { useCallback, useEffect, useState } from "react";
import {
  disposeAudioEngine,
  getAudioSnapshot,
  subscribeAudioState,
  toggleAudio,
  type AudioSnapshot,
} from "@/lib/audio";

export function useAudio() {
  const [audioState, setAudioState] = useState<AudioSnapshot>(getAudioSnapshot);

  useEffect(() => {
    const unsubscribe = subscribeAudioState(() => setAudioState(getAudioSnapshot()));
    return () => {
      unsubscribe();
      disposeAudioEngine();
    };
  }, []);

  const toggle = useCallback(() => toggleAudio(), []);
  return { ...audioState, toggle };
}
