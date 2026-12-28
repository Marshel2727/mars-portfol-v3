"use client";

import { useEffect, useState } from "react";

import { useRobotStage, useRobotTelemetry } from "@/components/robotics/RobotArmStage";

import { useSiteContent } from "./SiteContentProvider";

type TelemetryTab = "robot" | "esp32";

function fmtDeg(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe >= 0 ? "+" : ""}${safe.toFixed(1)}°`;
}

export default function TelemetryWidget({
  variant = "default",
}: {
  variant?: "compact" | "default";
}) {
  const content = useSiteContent().home.telemetry;
  const telemetry = useRobotTelemetry();
  const {
    openWorkcell,
    audioMuted,
    toggleAudio,
    is3DEnabled,
    forceEnable3D,
  } = useRobotStage();

  const [activeTab, setActiveTab] = useState<TelemetryTab>("robot");
  const [ping, setPing] = useState(16);
  const [packetsCount, setPacketsCount] = useState(1042);
  const [isLive, setIsLive] = useState(true);

  useEffect(() => {
    if (!isLive || activeTab !== "esp32") return;
    const interval = setInterval(() => {
      setPing(Math.floor(14 + Math.random() * 9));
      setPacketsCount((prev) => prev + Math.floor(1 + Math.random() * 3));
    }, 1800);

    return () => clearInterval(interval);
  }, [isLive, activeTab]);

  const handleOpenLab = () => {
    if (!is3DEnabled) {
      forceEnable3D();
    }
    openWorkcell();
  };

  const loadPct = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        telemetry.loadProgress > 1
          ? telemetry.loadProgress
          : telemetry.loadProgress * 100
      )
    )
  );

  if (variant === "compact") {
    return (
      <div
        className="telemetry-widget telemetry-widget--dock"
        aria-label={
          activeTab === "robot"
            ? "Telemetri kinematika langsung Robot ARM v1"
            : "Simulasi telemetri IoT ESP32, data ilustrasi"
        }
      >
        <div className="telemetry-dock__top">
          <div className="telemetry-dock__tabs" role="tablist" aria-label="Sumber telemetri">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "robot"}
              className={`telemetry-dock__tab${activeTab === "robot" ? " telemetry-dock__tab--active" : ""}`}
              onClick={() => setActiveTab("robot")}
            >
              [ ROBOT 4-DOF ]
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "esp32"}
              className={`telemetry-dock__tab${activeTab === "esp32" ? " telemetry-dock__tab--active" : ""}`}
              onClick={() => setActiveTab("esp32")}
            >
              [ ESP32 NODE ]
            </button>
          </div>

          <div className="telemetry-dock__controls">
            <span className="telemetry-dock__status telemetry-value">
              <span
                className="telemetry-pulse-dot"
                data-active={activeTab === "robot" ? is3DEnabled && telemetry.isReady : isLive}
                aria-hidden="true"
              />
              <span>
                {activeTab === "robot"
                  ? is3DEnabled
                    ? telemetry.isReady
                      ? "CAD FK LIVE"
                      : `${loadPct}%`
                    : "STATIC"
                  : isLive
                    ? "MQTT LIVE"
                    : "PAUSED"}
              </span>
            </span>

            {activeTab === "esp32" ? (
              <button
                type="button"
                className="telemetry-dock__mini-btn"
                onClick={() => setIsLive((prev) => !prev)}
                title={isLive ? "Jeda simulasi telemetri" : "Lanjutkan telemetri"}
              >
                {isLive ? content.pause_label : content.live_label}
              </button>
            ) : (
              <button
                type="button"
                className="telemetry-dock__icon-btn"
                onClick={toggleAudio}
                aria-pressed={!audioMuted}
                aria-label={audioMuted ? "Aktifkan suara servo" : "Bisukan suara servo"}
                title={audioMuted ? "Unmute servo audio" : "Mute servo audio"}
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
                  </svg>
                )}
              </button>
            )}

            <button
              type="button"
              className="telemetry-dock__lab-link"
              onClick={handleOpenLab}
              title="Buka 3D Workcell & Genesis AI Lab"
            >
              Workcell ↗
            </button>
          </div>
        </div>

        {activeTab === "robot" ? (
          <div className="telemetry-dock__strip">
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">J1 / J2</span>
              <strong className="telemetry-dock__val telemetry-value">
                {fmtDeg(telemetry.qDeg[0])} / {fmtDeg(telemetry.qDeg[1])}
              </strong>
            </div>
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">J3 / J4</span>
              <strong className="telemetry-dock__val telemetry-value">
                {fmtDeg(telemetry.qDeg[2])} / {fmtDeg(telemetry.qDeg[3])}
              </strong>
            </div>
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">J5</span>
              <strong className="telemetry-dock__val telemetry-dock__val--success telemetry-value">
                {telemetry.gripperMm.toFixed(1)} mm
              </strong>
            </div>
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">TCP MM</span>
              <strong className="telemetry-dock__val telemetry-value">
                {Math.round(telemetry.tcpMm[0])}, {Math.round(telemetry.tcpMm[1])},{" "}
                {Math.round(telemetry.tcpMm[2])}
              </strong>
            </div>
          </div>
        ) : (
          <div className="telemetry-dock__strip">
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">STATUS</span>
              <strong className="telemetry-dock__val telemetry-dock__val--success">
                {content.node_status_value}
              </strong>
            </div>
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">LATENCY</span>
              <strong className="telemetry-dock__val telemetry-value">{ping} ms</strong>
            </div>
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">PROTOCOL</span>
              <strong className="telemetry-dock__val">{content.protocol_value}</strong>
            </div>
            <div className="telemetry-dock__cell">
              <span className="telemetry-dock__label">PACKETS</span>
              <strong className="telemetry-dock__val telemetry-value">
                {packetsCount.toLocaleString()}
              </strong>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="telemetry-widget"
      aria-label={
        activeTab === "robot"
          ? "Telemetri kinematika langsung Robot ARM v1"
          : "Simulasi telemetri IoT ESP32, data ilustrasi"
      }
    >
      <div className="telemetry-tabs" role="tablist" aria-label="Sumber telemetri">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "robot"}
          className={`telemetry-tab${activeTab === "robot" ? " telemetry-tab--active" : ""}`}
          onClick={() => setActiveTab("robot")}
        >
          [ ROBOT 4-DOF ]
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "esp32"}
          className={`telemetry-tab${activeTab === "esp32" ? " telemetry-tab--active" : ""}`}
          onClick={() => setActiveTab("esp32")}
        >
          [ ESP32 NODE ]
        </button>
      </div>

      {activeTab === "robot" ? (
        <>
          <div className="telemetry-widget__header">
            <div className="telemetry-widget__title-wrap">
              <span
                className="telemetry-pulse-dot"
                data-active={is3DEnabled && telemetry.isReady}
                aria-hidden="true"
              />
              <span className="telemetry-widget__title">
                ROBOT ARM V1 · {telemetry.activeSection.toUpperCase()}
              </span>
            </div>
            <button
              type="button"
              className="telemetry-toggle-btn telemetry-toggle-btn--accent"
              onClick={handleOpenLab}
              title="Buka 3D Workcell & Genesis AI Lab"
            >
              3D LAB ↗
            </button>
          </div>

          <div className="telemetry-widget__grid telemetry-widget__grid--kinematics">
            <div className="telemetry-item">
              <span className="telemetry-item__label">J1 / J2</span>
              <strong className="telemetry-item__val telemetry-value">
                {fmtDeg(telemetry.qDeg[0])} / {fmtDeg(telemetry.qDeg[1])}
              </strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">J3 / J4</span>
              <strong className="telemetry-item__val telemetry-value">
                {fmtDeg(telemetry.qDeg[2])} / {fmtDeg(telemetry.qDeg[3])}
              </strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">J5 GRIPPER</span>
              <strong className="telemetry-item__val telemetry-item__val--success telemetry-value">
                {telemetry.gripperMm.toFixed(1)} mm ({telemetry.alphaDeg.toFixed(0)}°)
              </strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">TCP MM</span>
              <strong className="telemetry-item__val telemetry-value">
                {Math.round(telemetry.tcpMm[0])}, {Math.round(telemetry.tcpMm[1])},{" "}
                {Math.round(telemetry.tcpMm[2])}
              </strong>
            </div>
          </div>

          <div className="telemetry-widget__footer">
            <span className="telemetry-meta telemetry-value">
              {is3DEnabled
                ? telemetry.isReady
                  ? `CAD FK LIVE · ${Math.round(telemetry.fps)} FPS`
                  : `CALIBRATING · ${loadPct}%`
                : "STATIC FALLBACK · CLICK 3D LAB"}
            </span>
            <div className="telemetry-signal-bars" aria-hidden="true">
              <span className="telemetry-signal-bar" style={{ height: 5 }} />
              <span className="telemetry-signal-bar" style={{ height: 9 }} />
              <span className="telemetry-signal-bar" style={{ height: 12 }} />
              <span className="telemetry-signal-bar" style={{ height: 8 }} />
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="telemetry-meta">SIMULASI TELEMETRI · Data ilustrasi</p>
          <div className="telemetry-widget__header">
            <div className="telemetry-widget__title-wrap">
              <span className="telemetry-pulse-dot" data-active={isLive} aria-hidden="true" />
              <span className="telemetry-widget__title">{content.title}</span>
            </div>
            <button
              type="button"
              className="telemetry-toggle-btn"
              onClick={() => setIsLive((prev) => !prev)}
              title={isLive ? "Jeda simulasi telemetri" : "Lanjutkan telemetri"}
            >
              {isLive ? content.pause_label : content.live_label}
            </button>
          </div>

          <div className="telemetry-widget__grid">
            <div className="telemetry-item">
              <span className="telemetry-item__label">{content.node_status_label}</span>
              <strong className="telemetry-item__val telemetry-item__val--success">
                {content.node_status_value}
              </strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">{content.latency_label}</span>
              <strong className="telemetry-item__val telemetry-value">{ping} ms</strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">{content.protocol_label}</span>
              <strong className="telemetry-item__val">{content.protocol_value}</strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">{content.packets_label}</span>
              <strong className="telemetry-item__val telemetry-value">
                {packetsCount.toLocaleString()}
              </strong>
            </div>
          </div>

          <div className="telemetry-widget__footer">
            <span
              className="telemetry-meta"
              title="ESP32-S3 IoT Hardware, FastAPI backend node, PostgreSQL database telemetry stream"
            >
              {content.nodes_value}
            </span>
            <div
              className="telemetry-signal-bars"
              aria-hidden="true"
              title={isLive ? "Sinyal Telemetri Aktif" : "Sinyal Dijeda"}
            >
              <span className="telemetry-signal-bar" style={{ height: isLive ? 4 : 2 }} />
              <span className="telemetry-signal-bar" style={{ height: isLive ? 8 : 2 }} />
              <span className="telemetry-signal-bar" style={{ height: isLive ? 12 : 2 }} />
              <span className="telemetry-signal-bar" style={{ height: isLive ? 9 : 2 }} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
