"use client";

import type { CSSProperties } from "react";
import { useTheme } from "@/components/theme/ThemeProvider";

interface RobotStaticFallbackProps {
  onEnable3D: () => void;
  isWorkcellOpen?: boolean;
}

const STAGE_WRAPPER_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 1,
  pointerEvents: "none",
  overflow: "hidden",
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  paddingRight: "clamp(16px, 5vw, 72px)",
};

const WORKCELL_WRAPPER_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 110,
  pointerEvents: "auto",
  overflow: "hidden",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "#06090f",
};

export default function RobotStaticFallback({
  onEnable3D,
  isWorkcellOpen = false,
}: RobotStaticFallbackProps) {
  const { theme } = useTheme();
  const isDark = isWorkcellOpen || theme === "dark";
  const imageSrc = isDark
    ? "/images/robot-arm-fallback-dark.webp"
    : "/images/robot-arm-fallback-light.webp";

  return (
    <div
      className="robot-static-fallback"
      data-theme={isDark ? "dark" : "light"}
      data-mode={isWorkcellOpen ? "workcell" : "editorial"}
      style={isWorkcellOpen ? WORKCELL_WRAPPER_STYLE : STAGE_WRAPPER_STYLE}
    >
      <div
        className="robot-static-fallback__visual"
        style={{
          position: "relative",
          width: isWorkcellOpen ? "min(720px, 92vw)" : "min(520px, 44vw)",
          maxHeight: isWorkcellOpen ? "78vh" : "68vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          opacity: isWorkcellOpen ? 1 : 0.9,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageSrc}
          alt="Robot ARM v1 — Full Stealth Carbon × Burnished Titanium-Gold 4-DOF Manipulator"
          loading="eager"
          decoding="async"
          style={{
            width: "100%",
            height: "auto",
            objectFit: "contain",
            borderRadius: "12px",
            WebkitMaskImage: isWorkcellOpen
              ? undefined
              : "radial-gradient(ellipse 84% 84% at 50% 50%, #000 62%, transparent 100%)",
            maskImage: isWorkcellOpen
              ? undefined
              : "radial-gradient(ellipse 84% 84% at 50% 50%, #000 62%, transparent 100%)",
          }}
        />

        <div
          className="robot-static-fallback__bar"
          style={{
            pointerEvents: "auto",
            marginTop: "12px",
            display: "inline-flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "10px",
            padding: "6px 12px",
            borderRadius: "999px",
            background: "var(--hud-glass, rgba(255, 254, 250, 0.84))",
            border: "1px solid var(--hud-border, rgba(23, 32, 30, 0.14))",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            fontFamily: "var(--font-mono-editorial), ui-monospace, monospace",
            fontSize: "11px",
            letterSpacing: "0.02em",
            fontVariantNumeric: "tabular-nums",
            color: "var(--ink, #17201e)",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: "6px",
              height: "6px",
              borderRadius: "999px",
              background: "var(--technical, #0e5655)",
              flexShrink: 0,
            }}
          />
          <span>ROBOT ARM V1 · STATIC · J1 +18.0°</span>
          <button
            type="button"
            onClick={onEnable3D}
            className="robot-static-fallback__cta"
            style={{
              cursor: "pointer",
              padding: "4px 10px",
              borderRadius: "999px",
              border: "1px solid var(--technical, #0e5655)",
              background: "transparent",
              color: "var(--technical, #0e5655)",
              fontFamily: "inherit",
              fontSize: "11px",
              fontWeight: 600,
              lineHeight: 1.2,
            }}
          >
            Aktifkan Tampilan 3D
          </button>
        </div>
      </div>
    </div>
  );
}
