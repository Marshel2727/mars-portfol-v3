"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { useRobotStage, useRobotTelemetry } from "@/components/robotics/RobotArmStage";

function isHiddenPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/")
  );
}

function formatSignedDeg(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe >= 0 ? "+" : "";
  return `${sign}${safe.toFixed(1)}°`;
}

function formatTcpCompact(tcpMm: [number, number, number]): string {
  const x = Math.round(Number.isFinite(tcpMm[0]) ? tcpMm[0] : 0);
  const y = Math.round(Number.isFinite(tcpMm[1]) ? tcpMm[1] : 0);
  const z = Math.round(Number.isFinite(tcpMm[2]) ? tcpMm[2] : 0);
  return `${x},${y},${z}`;
}

export default function RobotTelemetryHUD() {
  const pathname = usePathname();
  const isClassicHome = pathname === "/classic";
  const telemetry = useRobotTelemetry();
  const {
    mode,
    openWorkcell,
    audioMuted,
    toggleAudio,
    is3DEnabled,
    forceEnable3D,
  } = useRobotStage();

  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  useEffect(() => {
    if (!isClassicHome) return;

    let rafId = 0;
    const syncVisibility = () => {
      rafId = 0;
      const threshold =
        window.innerWidth <= 767 ? 320 : Math.round(window.innerHeight * 0.55);
      const next = window.scrollY >= threshold;
      setScrolledPastHero((prev) => (prev === next ? prev : next));
    };

    const onScrollOrResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(syncVisibility);
    };

    rafId = window.requestAnimationFrame(syncVisibility);
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [isClassicHome]);

  if (isHiddenPath(pathname) || pathname === "/" || mode === "workcell") {
    return null;
  }

  const rawPct =
    telemetry.loadProgress > 1 ? telemetry.loadProgress : telemetry.loadProgress * 100;
  const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
  const isCalibrating = is3DEnabled && !telemetry.isReady;

  const handleOpenLab = () => {
    if (!is3DEnabled) {
      forceEnable3D();
    }
    openWorkcell();
  };

  if (isCalibrating) {
    return (
      <aside
        className="robot-hud-dock"
        data-visible="true"
        aria-label="Status kalibrasi lengan robot 3D"
        role="status"
        aria-live="polite"
      >
        <div className="robot-calib-pill">
          <div className="robot-calib-pill__row">
            <span className="robot-calib-pill__dot" aria-hidden="true" />
            <span className="robot-calib-pill__text telemetry-value">
              CALIBRATING 4-DOF KINEMATICS // {String(pct).padStart(2, "0")}%
            </span>
          </div>
          <div className="robot-calib-pill__track" aria-hidden="true">
            <span
              className="robot-calib-pill__bar"
              style={{ width: `${Math.max(8, pct)}%` }}
            />
          </div>
        </div>
      </aside>
    );
  }

  const isVisible = !isClassicHome || scrolledPastHero;

  return (
    <aside
      className="robot-hud-dock"
      data-visible={isVisible ? "true" : "false"}
      aria-hidden={!isVisible}
      aria-label="Telemetri langsung Robot ARM v1"
    >
      <div className="robot-telemetry-pill">
        <div className="robot-telemetry-pill__status">
          <span
            className="robot-telemetry-pill__dot"
            data-ready={is3DEnabled && telemetry.isReady}
            aria-hidden="true"
          />
          <span className="robot-telemetry-pill__readout telemetry-value">
            {is3DEnabled ? (
              <>
                <span className="robot-telemetry-pill__j1">
                  J1 {formatSignedDeg(telemetry.qDeg[0])}
                </span>
                <span className="robot-telemetry-pill__sep" aria-hidden="true">
                  ·
                </span>
                <span className="robot-telemetry-pill__tcp">
                  TCP {formatTcpCompact(telemetry.tcpMm)}
                </span>
              </>
            ) : (
              <span>ROBOT ARM V1 · STATIC</span>
            )}
          </span>
        </div>

        <div className="robot-telemetry-pill__controls">
          <button
            type="button"
            className="robot-hud-icon-btn"
            onClick={toggleAudio}
            tabIndex={isVisible ? 0 : -1}
            aria-pressed={!audioMuted}
            aria-label={audioMuted ? "Aktifkan suara servo" : "Bisukan suara servo"}
            title={audioMuted ? "Unmute servo synth audio" : "Mute servo synth audio"}
          >
            {audioMuted ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5 6 9H3v6h3l5 4V5Z" />
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M11 5 6 9H3v6h3l5 4V5Z" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className="robot-hud-lab-btn"
            onClick={handleOpenLab}
            tabIndex={isVisible ? 0 : -1}
          >
            <span>Open 3D Lab</span>
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
