"use client";

import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";

import { BasrengBackdrop } from "./basreng-backdrop";
import styles from "./landing.module.css";
import { scrollState } from "./scroll-state";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const motionQuery = "(prefers-reduced-motion: no-preference)";

function subscribeToMotionPreference(onChange: () => void) {
  const preference = window.matchMedia(motionQuery);
  preference.addEventListener("change", onChange);
  return () => preference.removeEventListener("change", onChange);
}

function setAnimatedLayout(landing: HTMLElement, animated: boolean) {
  const target = landing.querySelector<HTMLElement>("main > section:target");
  const targetTop = target?.getBoundingClientRect().top ?? 0;
  const scrollMargin = target ? Number.parseFloat(getComputedStyle(target).scrollMarginTop) : 0;

  landing.toggleAttribute("data-animated", animated);

  // Tinggi hero berubah saat animasi diaktifkan setelah browser menggulir ke hash.
  if (target && Math.abs(targetTop - scrollMargin) <= 16) {
    target.scrollIntoView({ block: "start", behavior: "instant" });
  }
}

interface LandingMotionProps {
  heroId: string;
  closingId: string;
  audioSrc?: string;
  audioStartAt: number;
}

export function LandingMotion({ heroId, closingId, audioSrc, audioStartAt }: LandingMotionProps) {
  const motionAllowed = useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(motionQuery).matches,
    () => false,
  );
  const [sceneUnavailable, setSceneUnavailable] = useState(false);
  const showStaticScene = useCallback(() => setSceneUnavailable(true), []);
  const animated = motionAllowed && !sceneUnavailable;

  useLayoutEffect(() => {
    const landing = document.getElementById(heroId)?.closest<HTMLElement>("[data-landing]");
    const header = landing?.querySelector<HTMLElement>("[data-landing-header]");
    if (!landing || !header) return;

    const measure = () => {
      landing.style.setProperty("--landing-header-bottom", `${Math.ceil(header.getBoundingClientRect().bottom)}px`);
    };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(header);
    return () => {
      observer.disconnect();
      landing.style.removeProperty("--landing-header-bottom");
    };
  }, [heroId]);

  useLayoutEffect(() => {
    if (!animated) return;
    const hero = document.getElementById(heroId);
    const closing = document.getElementById(closingId);
    const landing = hero?.closest<HTMLElement>("[data-landing]");
    const sticky = hero?.firstElementChild;
    if (!landing || !hero || !closing || !sticky) return;

    setAnimatedLayout(landing, true);

    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      const h = hero.getBoundingClientRect();
      const c = closing.getBoundingClientRect();
      scrollState.hero = clamp01(-h.top / Math.max(1, h.height - sticky.clientHeight));
      scrollState.cta = clamp01((vh - c.top) / (vh * 0.95));
      scrollState.after = clamp01(-h.bottom / vh + 1);
      landing.style.setProperty("--hero", scrollState.hero.toFixed(4));
      landing.style.setProperty("--closing", scrollState.cta.toFixed(4));
      landing.toggleAttribute("data-hero-actions-hidden", scrollState.hero >= 0.2);
      landing.toggleAttribute("data-closing-actions-hidden", scrollState.cta <= 0.5);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onPointer = (event: PointerEvent) => {
      scrollState.mouseX = (event.clientX / window.innerWidth) * 2 - 1;
      scrollState.mouseY = (event.clientY / window.innerHeight) * 2 - 1;
    };

    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(
      (entries, observation) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.setAttribute("data-shown", "");
          observation.unobserve(entry.target);
        }),
      { threshold: 0.12 },
    );
    if (observer) {
      landing.querySelectorAll("[data-reveal]").forEach((el) => observer.observe(el));
      landing.setAttribute("data-reveal-ready", "");
    }

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("pointermove", onPointer);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("pointermove", onPointer);
      observer?.disconnect();
      cancelAnimationFrame(frame);
      setAnimatedLayout(landing, false);
      landing.removeAttribute("data-reveal-ready");
      landing.removeAttribute("data-hero-actions-hidden");
      landing.removeAttribute("data-closing-actions-hidden");
      landing.style.removeProperty("--hero");
      landing.style.removeProperty("--closing");
      Object.assign(scrollState, { hero: 0, cta: 0, after: 0, mouseX: 0, mouseY: 0 });
    };
  }, [animated, heroId, closingId]);

  return animated ? (
    <BasrengBackdrop
      className={styles.scene}
      onUnavailable={showStaticScene}
      audioSrc={audioSrc}
      audioStartAt={audioStartAt}
    />
  ) : null;
}
