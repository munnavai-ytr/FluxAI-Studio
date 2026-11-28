'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
}

const EMPTY_VOICES: VoiceOption[] = [];
let cachedVoices: VoiceOption[] = EMPTY_VOICES;

function subscribeVoices(listener: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return () => {};
  }
  const synth = window.speechSynthesis;
  synth.addEventListener('voiceschanged', listener);
  return () => {
    synth.removeEventListener('voiceschanged', listener);
  };
}

function getVoicesSnapshot(): VoiceOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return EMPTY_VOICES;
  }
  const raw = window.speechSynthesis.getVoices();
  if (raw.length === 0) {
    return cachedVoices;
  }
  const mapped: VoiceOption[] = raw.slice(0, 40).map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
  }));

  const changed =
    mapped.length !== cachedVoices.length ||
    mapped.some(
      (item, idx) =>
        item.voiceURI !== cachedVoices[idx]?.voiceURI ||
        item.name !== cachedVoices[idx]?.name
    );

  if (changed) {
    cachedVoices = mapped;
  }
  return cachedVoices;
}

function getServerVoicesSnapshot(): VoiceOption[] {
  return EMPTY_VOICES;
}

function subscribeSupport() {
  return () => {};
}

function getSupportSnapshot(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function getServerSupportSnapshot(): boolean {
  return false;
}

export function useVoiceover() {
  const isSupported = useSyncExternalStore(
    subscribeSupport,
    getSupportSnapshot,
    getServerSupportSnapshot
  );

  const voices = useSyncExternalStore(
    subscribeVoices,
    getVoicesSnapshot,
    getServerVoicesSnapshot
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancellation errors
      }
    }
  }, []);

  const speakText = useCallback(
    (
      text: string,
      options?: {
        voiceURI?: string;
        rate?: number;
      }
    ) => {
      const clean = text.trim();
      if (
        !clean ||
        typeof window === 'undefined' ||
        !('speechSynthesis' in window) ||
        typeof SpeechSynthesisUtterance === 'undefined'
      ) {
        return;
      }

      try {
        const synth = window.speechSynthesis;
        synth.cancel();

        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.rate = options?.rate ?? 1;
        utterance.pitch = 1;

        if (options?.voiceURI) {
          const match = synth
            .getVoices()
            .find((v) => v.voiceURI === options.voiceURI);
          if (match) {
            utterance.voice = match;
            utterance.lang = match.lang;
          }
        }

        synth.speak(utterance);
      } catch {
        // Ignore browser speech synthesis failures gracefully
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  return {
    isSupported,
    voices,
    speakText,
    stopSpeaking,
  };
}
