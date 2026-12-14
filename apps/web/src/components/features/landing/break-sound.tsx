"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import styles from "./landing.module.css";
import { BASRENG_BREAK_START, basrengRejoinProgress, scrollState } from "./scroll-state";

const MAX_VOLUME = 0.8;
const FADE_IN_TIME_CONSTANT_MS = 280;
const FADE_OUT_TIME_CONSTANT_MS = 220;
const MUTE_TIME_CONSTANT_MS = 90;
const VOLUME_EPSILON = 0.004;

function targetVolume() {
  if (scrollState.hero <= BASRENG_BREAK_START) return 0;
  return MAX_VOLUME * (1 - basrengRejoinProgress(scrollState.cta));
}

interface BreakSoundProps {
  src: string;
  /** Detik mulai lagu (misalnya awal reff). Saat lagu selesai, diputar lagi dari titik ini. */
  startAt?: number;
}

export function BreakSound({ src, startAt = 0 }: BreakSoundProps) {
  const [enabled, setEnabled] = useState(true);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const enabledRef = useRef(true);
  const controls = useRef<{ activate: () => void; stop: () => void } | null>(null);

  useEffect(() => {
    const audio = new Audio(src);
    audio.preload = "auto";

    let readyForPlayback = false;
    let pendingPlay: Promise<void> | null = null;
    let volume = 0;
    const setVolume = (next: number) => {
      volume = next;
      audio.volume = next;
    };

    const start = (activate = false) => {
      const shouldPlay = targetVolume() > 0;
      if (!enabledRef.current || pendingPlay || (!activate && !shouldPlay)) return;

      audio.muted = !shouldPlay;
      if (!audio.ended) setVolume(0);
      audio.currentTime = startAt;

      // Satu permintaan play juga mencakup aktivasi saat lagu masih dimuat.
      const request = audio.play();
      pendingPlay = request;
      void request.then(
        () => {
          if (pendingPlay !== request) return;
          pendingPlay = null;
          readyForPlayback = true;
          setReady(true);
          setBlocked(false);

          if (targetVolume() === 0) {
            audio.pause();
            return;
          }

          if (audio.muted) audio.currentTime = startAt;
          audio.muted = false;
          setPlaying(true);
        },
        () => {
          if (pendingPlay !== request) return;
          pendingPlay = null;
          readyForPlayback = false;
          setReady(false);
          setPlaying(false);
          setBlocked(true);
        },
      );
    };
    const stop = () => {
      setPlaying(false);
      if (pendingPlay) {
        pendingPlay = null;
        audio.pause();
      }
    };
    controls.current = { activate: () => start(true), stop };

    const onEnded = () => start();
    audio.addEventListener("ended", onEnded);

    let previousTarget = 0;
    let previousTime = performance.now();
    let watchFrame = 0;
    const watch = (now: number) => {
      const target = targetVolume();
      if (target > 0 && previousTarget === 0 && audio.paused) start();

      if (!audio.paused && !audio.muted && !pendingPlay) {
        const enabled = enabledRef.current;
        const desired = enabled ? target : 0;
        if (volume !== desired) {
          const elapsed = Math.max(0, now - previousTime);
          const fadeTime = desired > volume ? FADE_IN_TIME_CONSTANT_MS : FADE_OUT_TIME_CONSTANT_MS;
          const timeConstant = enabled ? fadeTime : MUTE_TIME_CONSTANT_MS;
          // Volume mengikuti progres scroll tanpa mengulang fade setiap kali target berubah.
          const next = desired + (volume - desired) * Math.exp(-elapsed / timeConstant);
          setVolume(Math.abs(desired - next) < VOLUME_EPSILON ? desired : next);
        }
        if (desired === 0 && volume === 0) {
          audio.pause();
          setPlaying(false);
        }
      }

      previousTarget = target;
      previousTime = now;
      watchFrame = requestAnimationFrame(watch);
    };
    watchFrame = requestAnimationFrame(watch);

    // Tap memberi izin saat dilepas. Pointerdown saja terlalu awal pada layar sentuh.
    const activate = (event: Event) => {
      if (!event.isTrusted || readyForPlayback) return;
      if (event.target instanceof Element && event.target.closest("[data-sound-toggle]")) return;
      if (navigator.userActivation?.isActive === false) return;
      start(true);
    };
    window.addEventListener("click", activate, true);
    window.addEventListener("keydown", activate, true);

    return () => {
      cancelAnimationFrame(watchFrame);
      window.removeEventListener("click", activate, true);
      window.removeEventListener("keydown", activate, true);
      audio.removeEventListener("ended", onEnded);
      pendingPlay = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      controls.current = null;
    };
  }, [src, startAt]);

  const toggle = () => {
    if (!enabled || !ready) {
      enabledRef.current = true;
      setEnabled(true);
      controls.current?.activate();
      return;
    }
    enabledRef.current = false;
    setEnabled(false);
    setBlocked(false);
    controls.current?.stop();
  };

  const soundOn = enabled && ready;
  const label = !enabled
    ? "Suara mati"
    : !ready
      ? "Aktifkan suara"
      : playing
        ? "Lagu diputar"
        : "Suara nyala";

  return (
    <button
      type="button"
      className={styles.sound}
      onClick={toggle}
      data-sound-toggle=""
      aria-pressed={soundOn}
      aria-label={`Suara latar: ${label}`}
      data-playing={playing ? "" : undefined}
      data-blocked={enabled && blocked ? "" : undefined}
    >
      {soundOn ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
      {playing && (
        <span className={styles.soundBars} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      )}
      <span>{label}</span>
    </button>
  );
}
