import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NarrativeChapter } from "../core/types.js";

export type NarrationStatus = "idle" | "playing" | "paused";

export interface NarratorPosition {
  chapter: number;
  sentence: number;
}

const UNSUPPORTED_MESSAGE = "当前浏览器没有内置朗读引擎；你仍然可以阅读文字稿、导出 Markdown，或把它交给任意 TTS。";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function useNarrator(chapters: NarrativeChapter[]) {
  const synth = useMemo(() => (typeof window !== "undefined" ? window.speechSynthesis : undefined), []);
  const supported = Boolean(synth && typeof window !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined");

  const [status, setStatusState] = useState<NarrationStatus>("idle");
  const [position, setPositionState] = useState<NarratorPosition>({ chapter: 0, sentence: 0 });
  const [voiceURI, setVoiceURIState] = useState("auto");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [hasCompleted, setHasCompleted] = useState(false);

  const statusRef = useRef<NarrationStatus>("idle");
  const positionRef = useRef<NarratorPosition>({ chapter: 0, sentence: 0 });
  const voiceURIRef = useRef("auto");
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const runRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const setStatus = useCallback((next: NarrationStatus) => {
    statusRef.current = next;
    setStatusState(next);
  }, []);

  const setPosition = useCallback((next: NarratorPosition) => {
    positionRef.current = next;
    setPositionState(next);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  useEffect(() => {
    if (!supported || !synth) return;
    const refresh = (): void => {
      try {
        const list = synth.getVoices();
        voicesRef.current = list;
        setVoices(list);
      } catch {
        // Some embedded browsers expose speechSynthesis but throw on getVoices().
      }
    };
    refresh();
    if (typeof synth.addEventListener === "function") {
      synth.addEventListener("voiceschanged", refresh);
      return () => synth.removeEventListener("voiceschanged", refresh);
    }
    return undefined;
  }, [supported, synth]);

  const pickVoice = useCallback((): SpeechSynthesisVoice | null => {
    const list = voicesRef.current;
    if (!list.length) return null;
    if (voiceURIRef.current !== "auto") {
      const chosen = list.find((voice) => voice.voiceURI === voiceURIRef.current);
      if (chosen) return chosen;
    }
    const wanted = list.filter((voice) => /^zh[-_](CN|Hans)/i.test(voice.lang));
    const fallback = list.filter((voice) => /^zh/i.test(voice.lang));
    return wanted.find((voice) => voice.localService) ?? wanted[0] ?? fallback[0] ?? null;
  }, []);

  const speakSentence = useCallback(
    (chapterIndex: number, sentenceIndex: number, runId: number) => {
      if (!synth || !supported) return;
      const chapter = chapters[chapterIndex];
      const sentence = chapter?.sentences[sentenceIndex];
      if (!chapter || sentence === undefined) return;

      setPosition({ chapter: chapterIndex, sentence: sentenceIndex });
      let utterance: SpeechSynthesisUtterance;
      try {
        utterance = new SpeechSynthesisUtterance(sentence);
      } catch {
        setStatus("idle");
        setNotice("朗读引擎没有成功启动，点击播放可以重试，文字稿仍可照常阅读。");
        return;
      }
      const voice = pickVoice();
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang ?? "zh-CN";
      utterance.rate = 1.04;
      utterance.pitch = 1;
      utterance.volume = 1;

      utterance.onstart = () => {
        if (runRef.current !== runId) return;
        setStatus("playing");
      };
      utterance.onend = () => {
        if (runRef.current !== runId) return;
        const current = positionRef.current;
        const currentChapter = chapters[current.chapter];
        if (currentChapter && current.sentence + 1 < currentChapter.sentences.length) {
          speakSentence(current.chapter, current.sentence + 1, runId);
          return;
        }
        if (current.chapter + 1 < chapters.length) {
          speakSentence(current.chapter + 1, 0, runId);
          return;
        }
        runRef.current += 1;
        setHasCompleted(true);
        setStatus("idle");
      };
      utterance.onerror = (event) => {
        if (runRef.current !== runId) return;
        const reason = (event as SpeechSynthesisErrorEvent).error;
        if (reason === "canceled" || reason === "interrupted") return;
        setStatus("idle");
        setNotice("朗读引擎打了个盹，点击播放可以重试，文字稿仍可照常阅读。");
      };
      utteranceRef.current = utterance;
      try {
        synth.speak(utterance);
      } catch {
        setStatus("idle");
        setNotice("朗读引擎没有成功启动，点击播放可以重试，文字稿仍可照常阅读。");
      }
    },
    [chapters, pickVoice, setPosition, setStatus, supported, synth],
  );

  const playFrom = useCallback(
    (chapterIndex: number, sentenceIndex = 0) => {
      if (!supported || !synth) {
        setNotice(UNSUPPORTED_MESSAGE);
        return;
      }
      if (chapters.length === 0) return;
      const chapter = clamp(chapterIndex, 0, chapters.length - 1);
      const sentence = clamp(sentenceIndex, 0, (chapters[chapter]?.sentences.length ?? 1) - 1);
      const runId = ++runRef.current;
      clearTimer();
      setNotice(null);
      setHasCompleted(false);
      try {
        synth.cancel();
      } catch {
        // Ignore cancellation errors from unusual embedded engines.
      }
      setPosition({ chapter, sentence });
      setStatus("playing");
      // Give engines a beat to flush the cancelled queue before registering the new utterance.
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (runRef.current !== runId) return;
        speakSentence(chapter, sentence, runId);
      }, 70);
    },
    [chapters, clearTimer, setPosition, setStatus, speakSentence, supported, synth],
  );

  const toggle = useCallback(() => {
    if (!supported || !synth) {
      setNotice(UNSUPPORTED_MESSAGE);
      return;
    }
    if (statusRef.current === "playing") {
      try {
        synth.pause();
      } catch {
        // Fall through to paused UI; the next action can resume.
      }
      setStatus("paused");
      return;
    }
    if (statusRef.current === "paused") {
      try {
        synth.resume();
      } catch {
        // If resume fails, restart the current sentence below.
      }
      setStatus("playing");
      return;
    }
    if (hasCompleted) {
      playFrom(0, 0);
      return;
    }
    const current = positionRef.current;
    playFrom(current.chapter, current.sentence);
  }, [hasCompleted, playFrom, setStatus, supported, synth]);

  const playChapter = useCallback((chapterIndex: number) => playFrom(chapterIndex, 0), [playFrom]);

  const stepChapter = useCallback(
    (delta: 1 | -1) => {
      if (!chapters.length) return;
      const total = chapters.length;
      const target = (positionRef.current.chapter + delta + total) % total;
      playFrom(target, 0);
    },
    [chapters.length, playFrom],
  );

  const previousChapter = useCallback(() => stepChapter(-1), [stepChapter]);
  const nextChapter = useCallback(() => stepChapter(1), [stepChapter]);

  const setVoiceURI = useCallback((next: string) => {
    voiceURIRef.current = next;
    setVoiceURIState(next);
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    return () => {
      runRef.current += 1;
      clearTimer();
      if (synth) {
        try {
          synth.cancel();
        } catch {
          // Nothing to clean up.
        }
      }
    };
  }, [clearTimer, synth]);

  const timing = useMemo(() => {
    const durations = chapters.map((chapter) => Math.max(1, chapter.estimatedSeconds));
    const totalSeconds = durations.reduce((sum, value) => sum + value, 0);
    const before = durations.slice(0, position.chapter).reduce((sum, value) => sum + value, 0);
    const chapter = chapters[position.chapter];
    const sentenceCount = Math.max(1, chapter?.sentences.length ?? 1);
    const completedFraction = hasCompleted
      ? 1
      : status === "idle" && !hasCompleted && position.chapter === 0 && position.sentence === 0
        ? 0
        : (position.sentence + 0.45) / sentenceCount;
    const current = Math.min(durations[position.chapter] ?? 0, (durations[position.chapter] ?? 0) * completedFraction);
    const elapsedSeconds = hasCompleted ? totalSeconds : Math.min(totalSeconds, before + current);
    return {
      totalSeconds,
      elapsedSeconds,
      progress: totalSeconds > 0 ? Math.min(1, elapsedSeconds / totalSeconds) : 0,
    };
  }, [chapters, hasCompleted, position.chapter, position.sentence, status]);

  return {
    supported,
    status,
    position,
    voiceURI,
    voices,
    notice,
    hasCompleted,
    elapsedSeconds: timing.elapsedSeconds,
    totalSeconds: timing.totalSeconds,
    progress: timing.progress,
    toggle,
    playFrom,
    playChapter,
    previousChapter,
    nextChapter,
    setVoiceURI,
    clearNotice,
  };
}

export type Narrator = ReturnType<typeof useNarrator>;
