"use client";

import dynamic from "next/dynamic";
import { Component, type ReactNode, useCallback, useState } from "react";

import { BreakSound } from "./break-sound";

const BasrengScene = dynamic(() => import("./basreng-scene"), { ssr: false });

interface SceneBoundaryProps {
  children: ReactNode;
  onUnavailable: () => void;
}

class SceneBoundary extends Component<SceneBoundaryProps, { unavailable: boolean }> {
  state = { unavailable: false };

  static getDerivedStateFromError() {
    return { unavailable: true };
  }

  componentDidCatch() {
    this.props.onUnavailable();
  }

  render() {
    return this.state.unavailable ? null : this.props.children;
  }
}

interface BasrengBackdropProps {
  className: string;
  onUnavailable: () => void;
  audioSrc?: string;
  audioStartAt: number;
}

export function BasrengBackdrop({ className, onUnavailable, audioSrc, audioStartAt }: BasrengBackdropProps) {
  const [sceneReady, setSceneReady] = useState(false);
  const markSceneReady = useCallback(() => setSceneReady(true), []);

  return (
    <>
      <div className={className} aria-hidden="true">
        <SceneBoundary onUnavailable={onUnavailable}>
          <BasrengScene onReady={markSceneReady} onUnavailable={onUnavailable} />
        </SceneBoundary>
      </div>
      {sceneReady && audioSrc && <BreakSound src={audioSrc} startAt={audioStartAt} />}
    </>
  );
}
