"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useRobotStage, useRobotTelemetry } from "@/components/robotics/RobotArmStage";
import type { WorkcellLoadStage } from "@/lib/robotics/types";

const MIN_DISPLAY_MS = 600;
const FADE_OUT_MS = 550;
const ESCAPE_DELAY_MS = 8000;

function getStageLabel(stage: WorkcellLoadStage): string {
  switch (stage) {
    case "workcell":
      return "MEMUAT LINGKUNGAN LAB 3D…";
    case "compile":
      return "MENYUSUN SHADER & 3K CARBON…";
    case "ready":
      return "WORKCELL SIAP";
    case "idle":
    case "robot":
    default:
      return "MEMUAT RANGKA ROBOT 4-DOF…";
  }
}

export default function WorkcellSplashScreen() {
  const pathname = usePathname();
  const telemetry = useRobotTelemetry();
  const { is3DEnabled } = useRobotStage();

  const [phase, setPhase] = useState<"loading" | "closing">("loading");
  const [dismissed, setDismissed] = useState(false);
  const [showEscape, setShowEscape] = useState(false);

  const startedAtRef = useRef<number | null>(null);

  const isActive = pathname === "/" && is3DEnabled && !dismissed;

  // Lock body scroll only while splash is actively rendered
  useEffect(() => {
    if (!isActive) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isActive]);

  // Render-gated readiness transition: wait for workcellReadyToEnter + >= 600ms min display
  useEffect(() => {
    if (!isActive) return;

    if (startedAtRef.current === null) {
      if (telemetry.workcellReadyToEnter) {
        // Already compiled & rendered earlier in this SPA session: skip splash immediately
        const rafId = window.requestAnimationFrame(() => setDismissed(true));
        return () => window.cancelAnimationFrame(rafId);
      }
      startedAtRef.current = performance.now();
    }

    if (phase === "closing") {
      const doneTimer = window.setTimeout(() => setDismissed(true), FADE_OUT_MS);
      return () => window.clearTimeout(doneTimer);
    }

    if (telemetry.workcellReadyToEnter) {
      const elapsed = performance.now() - startedAtRef.current;
      const waitMs = Math.max(0, MIN_DISPLAY_MS - elapsed);
      const closeTimer = window.setTimeout(() => setPhase("closing"), waitMs);
      return () => window.clearTimeout(closeTimer);
    }

    return undefined;
  }, [isActive, telemetry.workcellReadyToEnter, phase]);

  // Slow-network escape hatch after 8s if still loading
  useEffect(() => {
    if (!isActive || phase === "closing" || telemetry.workcellReadyToEnter) {
      return undefined;
    }

    const escapeTimer = window.setTimeout(() => {
      setShowEscape(true);
    }, ESCAPE_DELAY_MS);

    return () => window.clearTimeout(escapeTimer);
  }, [isActive, phase, telemetry.workcellReadyToEnter]);

  if (!isActive) {
    return null;
  }

  const rawPct =
    telemetry.loadProgress > 1 ? telemetry.loadProgress : telemetry.loadProgress * 100;
  const pct = telemetry.workcellReadyToEnter
    ? 100
    : Math.max(0, Math.min(99, Math.round(rawPct)));
  const statusLabel = telemetry.workcellReadyToEnter
    ? "WORKCELL SIAP"
    : getStageLabel(telemetry.loadStage);

  return (
    <div
      className="workcell-splash"
      data-phase={phase}
      role="status"
      aria-live="polite"
      aria-label="Memuat Marshel 3D Robotics Workcell"
    >
      <div className="workcell-splash__grid" aria-hidden="true" />
      <div className="workcell-splash__glow" aria-hidden="true" />

      <div className="workcell-splash__card">
        <div className="workcell-splash__logo-ring">
          <Image
            src="/brand/marshel-logo-v1.webp"
            alt="Logo Marshel"
            width={88}
            height={88}
            unoptimized
            priority
            className="workcell-splash__logo"
          />
        </div>

        <div className="workcell-splash__meta">
          <p className="workcell-splash__eyebrow">MARSHEL // ROBOT ARM V1</p>
          <p className="workcell-splash__status">{statusLabel}</p>
        </div>

        <div className="workcell-splash__progress">
          <div className="workcell-splash__track" aria-hidden="true">
            <span
              className="workcell-splash__bar"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>
          <span className="workcell-splash__pct telemetry-value">
            {String(pct).padStart(2, "0")}%
          </span>
        </div>

        {showEscape && (
          <Link href="/classic" className="workcell-splash__escape">
            Buka Mode Klasik →
          </Link>
        )}
      </div>
    </div>
  );
}
