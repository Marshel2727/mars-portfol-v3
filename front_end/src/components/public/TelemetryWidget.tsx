"use client";

import { useEffect, useState } from "react";

import { useRobotStage } from "@/components/robotics/RobotArmStage";

import { useSiteContent } from "./SiteContentProvider";

type TelemetryTab = "robot" | "esp32";

function fmtDeg(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe >= 0 ? "+" : ""}${safe.toFixed(1)}°`;
}

export default function TelemetryWidget() {
  const content = useSiteContent().home.telemetry;
  const { telemetry, openWorkcell, is3DEnabled, forceEnable3D } = useRobotStage();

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
              <span className="telemetry-item__label">J1 YAW / J2 SHLDR</span>
              <strong className="telemetry-item__val telemetry-value">
                {fmtDeg(telemetry.qDeg[0])} / {fmtDeg(telemetry.qDeg[1])}
              </strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">J3 ELBOW / J4 WRIST</span>
              <strong className="telemetry-item__val telemetry-value">
                {fmtDeg(telemetry.qDeg[2])} / {fmtDeg(telemetry.qDeg[3])}
              </strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">J5 GRIPPER (MM)</span>
              <strong className="telemetry-item__val telemetry-item__val--success telemetry-value">
                {telemetry.gripperMm.toFixed(1)} mm ({telemetry.alphaDeg.toFixed(0)}°)
              </strong>
            </div>

            <div className="telemetry-item">
              <span className="telemetry-item__label">TCP (X, Y, Z MM)</span>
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
                  : `CALIBRATING · ${Math.max(
                      0,
                      Math.min(
                        100,
                        Math.round(
                          telemetry.loadProgress > 1
                            ? telemetry.loadProgress
                            : telemetry.loadProgress * 100
                        )
                      )
                    )}%`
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
