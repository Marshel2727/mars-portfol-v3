"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo } from "react";
import useSWR from "swr";

import { useRobotStage, useRobotTelemetry } from "@/components/robotics/RobotArmStage";
import { safePublicHref } from "@/lib/publicLinks";
import { WORKCELL_MODULE_NODE_MAP } from "@/lib/robotics/choreography";
import type { WorkcellModuleId } from "@/lib/robotics/types";
import { mergeSiteContent } from "@/lib/siteContent";
import { getAboutProfile } from "@/services/about";
import { getAllCertificates } from "@/services/certificates";
import { getAllProjects } from "@/services/project";
import { getSiteContent } from "@/services/siteContent";
import { getAllSkill } from "@/services/skills";
import type { Certificate, Project, Skill } from "@/types";

const MODULE_ORDER: readonly {
  id: WorkcellModuleId;
  keyNum: string;
  shortLabel: string;
  code: string;
}[] = [
  { id: "about", keyNum: "1", shortLabel: "Beranda", code: "01" },
  { id: "skills", keyNum: "2", shortLabel: "Skills", code: "02" },
  { id: "projects", keyNum: "3", shortLabel: "Project", code: "03" },
  { id: "robot", keyNum: "4", shortLabel: "Sertifikat", code: "04" },
  { id: "contact", keyNum: "5", shortLabel: "Kontak", code: "05" },
] as const;

const OFFLINE_PROJECT_SNAPSHOT = [
  {
    id: 0,
    title: "Robot ARM v1 — 4-DOF Manipulator & Genesis RL",
    category: "Robotics & AI",
    summary: "SOLIDWORKS 2025 Rev v2.2 CAD rig, 4× MG996R + MG90S parallel gripper, 50 Hz Genesis PPO neural reach policy.",
    tags: ["SOLIDWORKS", "Three.js", "Genesis RL", "TypeScript"],
    href: "/projects",
  },
  {
    id: 1,
    title: "Entok Monitoring — ESP32 IoT Telemetry",
    category: "IoT System",
    summary: "Real-time environmental monitoring over ESP32 WebSocket, Flask REST API, MySQL, and Next.js dashboard.",
    tags: ["ESP32", "WebSocket", "Flask", "Next.js"],
    href: "/projects",
  },
  {
    id: 2,
    title: "Mars AI Local & MCP Dev Tools",
    category: "AI Application",
    summary: "Local LLM inference workflows with Ollama, FastAPI, Python AST analyzers, and Model Context Protocol servers.",
    tags: ["Python", "Ollama", "FastAPI", "MCP"],
    href: "/projects",
  },
] as const;

const ROBOT_SPECS: readonly { label: string; value: string }[] = [
  {
    label: "FINISH & VISUAL",
    value: "Full Stealth Carbon × Burnished Titanium-Gold (3K twill carbon + brushed titanium-gold caps + technical decals)",
  },
  {
    label: "WORKCELL V2",
    value: "360° Enclosed Robotics Lab · HMI Console · 6V PSU · ESP32-S3 + PCA9685 · E-Stop",
  },
  { label: "KINEMATICS", value: "4-DOF Articulated + J5 4-Bar Parallel Gripper" },
  { label: "LINK GEOMETRY", value: "D1 80 mm · L2 110 mm · L3 110 mm · L4 TCP 108.5 mm" },
  { label: "SAFE BOUNDS", value: "J1 ±85° · J2 ±55° · J3 [-65°, +45°] · J4 ±55°" },
  { label: "GRIPPER STROKE", value: "0–58 mm parallel (α Open 52.0° / Clamp 22.1°)" },
  { label: "ACTUATORS & MASS", value: "4× MG996R + 1× MG90S · 1,068.06 g PETG/TPU" },
  { label: "AI POLICY", value: "Genesis PPO MLP (21→256→128→64→4 ELU) @ 50 Hz" },
  { label: "BENCHMARK", value: "84.0% reach accuracy < 5 mm · 0.08 ms/tick" },
  {
    label: "WEB PAYLOAD",
    value: "Draco + WebP GLB · 240.2 KB arm (63.4k tris) + 565.6 KB workcell v2 (34.5k tris) · 805.8 KB total",
  },
] as const;

function formatSigned(val: number, decimals = 1): string {
  const n = Number.isFinite(val) ? val : 0;
  return `${n >= 0 ? "+" : ""}${n.toFixed(decimals)}`;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export default function WorkcellLabDrawer() {
  const pathname = usePathname();
  const isHomePage = pathname === "/";
  const telemetry = useRobotTelemetry();
  const {
    mode,
    closeWorkcell,
    selectWorkcellModule,
    audioMuted,
    toggleAudio,
    instantMode,
    toggleInstantMode,
    aiActive,
    setAiActive,
    aiMode,
    setAiMode,
    aiTargetMm,
    setAiTargetMm,
    randomizeAiTarget,
  } = useRobotStage();

  const isOpen = mode === "workcell";
  const activeModule = telemetry.activeModule;
  const activeMeta = activeModule ? WORKCELL_MODULE_NODE_MAP[activeModule] : null;
  const showDrawer = aiActive || activeModule !== null;
  const errorWithinThreshold = telemetry.aiErrorMm < 5.0;

  // Gate all 5 SWR calls on active drawer + matching module tab (0 premature API calls on '/' boot)
  const shouldFetchAbout = isOpen && showDrawer && !aiActive && activeModule === "about";
  const shouldFetchProjects = isOpen && showDrawer && !aiActive && activeModule === "projects";
  const shouldFetchSkills = isOpen && showDrawer && !aiActive && activeModule === "skills";
  const shouldFetchCertificates = isOpen && showDrawer && !aiActive && activeModule === "robot";
  const shouldFetchSiteContent =
    isOpen &&
    showDrawer &&
    !aiActive &&
    (activeModule === "about" || activeModule === "skills" || activeModule === "contact");

  const { data: profile } = useSWR(shouldFetchAbout ? "/about/" : null, getAboutProfile, {
    shouldRetryOnError: false,
    revalidateIfStale: false,
  });
  const { data: projectsData } = useSWR(
    shouldFetchProjects ? "/projects/" : null,
    getAllProjects,
    { shouldRetryOnError: false, revalidateIfStale: false }
  );
  const { data: skillsData } = useSWR(shouldFetchSkills ? "/skills/" : null, getAllSkill, {
    shouldRetryOnError: false,
    revalidateIfStale: false,
  });
  const { data: certificatesData } = useSWR(
    shouldFetchCertificates ? "/certificates/" : null,
    getAllCertificates,
    { shouldRetryOnError: false, revalidateIfStale: false }
  );
  const { data: siteContentRecord } = useSWR(
    shouldFetchSiteContent ? "/site-content/" : null,
    getSiteContent,
    { shouldRetryOnError: false, revalidateIfStale: false }
  );

  const siteContent = useMemo(
    () => mergeSiteContent(siteContentRecord?.content),
    [siteContentRecord?.content]
  );

  const projects: Project[] = useMemo(() => {
    if (!Array.isArray(projectsData)) return [];
    return [...projectsData].sort(
      (a, b) =>
        Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) ||
        (a.sort_order || 99) - (b.sort_order || 99) ||
        b.id - a.id
    );
  }, [projectsData]);

  const groupedSkills = useMemo(() => {
    const list: Skill[] = Array.isArray(skillsData) ? skillsData : [];
    const map = new Map<string, Skill[]>();
    for (const skill of list) {
      const cat = skill.category?.trim() || "Engineering";
      const bucket = map.get(cat);
      if (bucket) {
        bucket.push(skill);
      } else {
        map.set(cat, [skill]);
      }
    }
    return Array.from(map.entries());
  }, [skillsData]);

  const certificates: Certificate[] = useMemo(() => {
    if (!Array.isArray(certificatesData)) return [];
    return [...certificatesData].sort(
      (a, b) =>
        Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured)) ||
        (a.display_order || 99) - (b.display_order || 99) ||
        b.id - a.id
    );
  }, [certificatesData]);

  // Lock background scroll while Mode B overlay is active
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Keyboard shortcuts: 1-5 select modules, Esc closes drawer/AI on '/' or Mode B overlay elsewhere, Space toggles AI
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "Escape") {
        event.preventDefault();
        if (isHomePage) {
          if (aiActive) {
            setAiActive(false);
          } else if (telemetry.activeModule !== null) {
            selectWorkcellModule(null);
          }
        } else {
          closeWorkcell();
        }
        return;
      }

      if (isEditableElement(event.target)) return;

      if (event.key >= "1" && event.key <= "5") {
        const index = Number(event.key) - 1;
        const mod = MODULE_ORDER[index];
        if (mod) {
          event.preventDefault();
          selectWorkcellModule(mod.id);
        }
        return;
      }

      if (event.code === "Space" || event.key === " ") {
        if (event.target instanceof HTMLButtonElement) return;
        event.preventDefault();
        setAiActive(!aiActive);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isOpen,
    isHomePage,
    telemetry.activeModule,
    closeWorkcell,
    selectWorkcellModule,
    aiActive,
    setAiActive,
  ]);

  if (!isOpen) {
    return null;
  }

  const fullName = profile?.full_name?.trim() || "Marshel Andhino S. G";
  const headline =
    profile?.headline?.trim() ||
    siteContent.home.profile_discipline ||
    "Full-Stack Web & IoT Systems Engineer";
  const bio = profile?.bio?.trim() || siteContent.home.profile_fallback_bio;

  const socialLinks = siteContent.global.social_links
    .map((item) => ({
      label: item.label.trim(),
      href: safePublicHref(item.href),
    }))
    .filter((item): item is { label: string; href: string } => Boolean(item.label && item.href));

  return (
    <div
      className="workcell-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Robot ARM v1 Interactive Workcell & Genesis AI Lab"
    >
      {/* Compact Floating Top HUD (Left Identity + Right Action Pill — zero full-width bar) */}
      <header className="workcell-topbar">
        <div className="workcell-topbar__brand" title="Robot ARM v1 // Workcell & AI Lab">
          <span className="workcell-badge-dot" aria-hidden="true" />
          <span className="workcell-topbar__title">ROBOT ARM V1</span>
          <span className="workcell-topbar__phase telemetry-value">
            {aiActive
              ? aiMode === "ppo"
                ? "PPO · 50HZ"
                : "4-DOF IK"
              : telemetry.workcellLoaded
                ? telemetry.workcellPhase
                : "LOADING…"}
          </span>
        </div>

        <div className="workcell-topbar__actions">
          <button
            type="button"
            className={`workcell-ctrl-btn${instantMode ? " workcell-ctrl-btn--active" : ""}`}
            onClick={toggleInstantMode}
            aria-pressed={instantMode}
            title="Skip pick-and-place animation and inspect immediately"
          >
            <span className="workcell-ctrl-btn__dot" aria-hidden="true" />
            <span>Instant</span>
          </button>

          <button
            type="button"
            className={`workcell-ctrl-btn workcell-ctrl-btn--icon${!audioMuted ? " workcell-ctrl-btn--active" : ""}`}
            onClick={toggleAudio}
            aria-pressed={!audioMuted}
            aria-label={audioMuted ? "Aktifkan suara servo" : "Bisukan suara servo"}
            title={audioMuted ? "Audio Off — klik untuk mengaktifkan suara servo" : "Audio On — klik untuk membisukan"}
          >
            {audioMuted ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className={`workcell-ctrl-btn workcell-ctrl-btn--ai${aiActive ? " workcell-ctrl-btn--active" : ""}`}
            onClick={() => setAiActive(!aiActive)}
            aria-pressed={aiActive}
            title="Toggle 50 Hz Genesis PPO RL & Analytical IK Playground (Space)"
          >
            <span>AI Lab</span>
          </button>

          {isHomePage ? (
            <Link
              href="/classic"
              className="workcell-close-btn"
              aria-label="Buka Mode Klasik Editorial"
              title="Buka tampilan editorial klasik"
            >
              <span>Klasik</span>
              <span aria-hidden="true">↗</span>
            </Link>
          ) : (
            <button
              type="button"
              className="workcell-close-btn"
              onClick={closeWorkcell}
              aria-label="Tutup 3D Workcell Lab (Esc)"
              title="Tutup 3D Workcell Lab (Esc)"
            >
              <span aria-hidden="true">×</span>
              <kbd className="workcell-kbd">Esc</kbd>
            </button>
          )}
        </div>
      </header>

      {/* Subtle Single-Line Bottom Micro-Hint (keeps upper 3D lab 100% open) */}
      {!showDrawer && (
        <div className="workcell-stage-hint telemetry-value" role="status">
          <span>
            Click cartridge or <kbd className="workcell-kbd">1</kbd>–<kbd className="workcell-kbd">5</kbd>
          </span>
          <span className="workcell-stage-hint__sep" aria-hidden="true">·</span>
          <span>
            J1 {formatSigned(telemetry.qDeg[0])}° · J2 {formatSigned(telemetry.qDeg[1])}° · J3 {formatSigned(telemetry.qDeg[2])}°
          </span>
          <span className="workcell-stage-hint__sep" aria-hidden="true">·</span>
          <span>
            TCP {Math.round(telemetry.tcpMm[0])}, {Math.round(telemetry.tcpMm[1])}, {Math.round(telemetry.tcpMm[2])} mm
          </span>
        </div>
      )}

      {/* Right Floating Inspector Drawer / Mobile Bottom Sheet */}
      {showDrawer && (
        <aside
          className="workcell-drawer"
          aria-label={aiActive ? "AI Playground Control Panel" : "Workcell Module Inspector"}
        >
          <div className="workcell-drawer__handle" aria-hidden="true" />

          <div className="workcell-drawer__header">
            <div className="workcell-drawer__title-group">
              <span className="workcell-drawer__eyebrow">
                {aiActive
                  ? "GENESIS RL // 50 HZ REACH POLICY"
                  : activeMeta
                    ? `CARTRIDGE ${activeMeta.label.toUpperCase()}`
                    : "WORKCELL INSPECTOR"}
              </span>
              <h2 className="workcell-drawer__title">
                {aiActive
                  ? "AI Reach Playground"
                  : activeModule === "about"
                    ? fullName
                    : activeModule === "robot"
                      ? "Sertifikat & Kredensial"
                      : activeModule === "projects"
                        ? "Daftar Project"
                        : activeModule === "skills"
                          ? "Skills & Kemampuan"
                          : "Hubungi & Kolaborasi"}
              </h2>
            </div>

            <button
              type="button"
              className="workcell-drawer__dismiss"
              onClick={() => {
                if (aiActive) {
                  setAiActive(false);
                } else {
                  selectWorkcellModule(null);
                }
              }}
              aria-label="Sembunyikan panel inspektor"
              title="Minimize drawer"
            >
              ×
            </button>
          </div>

          <div className="workcell-drawer__body">
            {aiActive ? (
              <div className="ai-lab-panel">
                <div className="ai-lab-mode-switch" role="group" aria-label="Control algorithm">
                  <button
                    type="button"
                    className={`ai-lab-mode-btn${aiMode === "ppo" ? " ai-lab-mode-btn--active" : ""}`}
                    onClick={() => setAiMode("ppo")}
                    aria-pressed={aiMode === "ppo"}
                  >
                    Genesis PPO RL (50 Hz)
                  </button>
                  <button
                    type="button"
                    className={`ai-lab-mode-btn${aiMode === "ik" ? " ai-lab-mode-btn--active" : ""}`}
                    onClick={() => setAiMode("ik")}
                    aria-pressed={aiMode === "ik"}
                  >
                    Analytical 4-DOF IK
                  </button>
                </div>

                <div
                  className={`ai-lab-error-badge telemetry-value${
                    errorWithinThreshold ? " ai-lab-error-badge--ok" : ""
                  }`}
                >
                  <span className="ai-lab-error-badge__dot" aria-hidden="true" />
                  <span>
                    ERR {telemetry.aiErrorMm.toFixed(1)} mm ·{" "}
                    {errorWithinThreshold ? "OK < 5mm" : "CONVERGING"}
                  </span>
                </div>

                <div className="ai-lab-sliders">
                  <label className="ai-slider-field">
                    <span className="ai-slider-field__top">
                      <span>TARGET X (REACH)</span>
                      <strong className="telemetry-value">{Math.round(aiTargetMm[0])} mm</strong>
                    </span>
                    <input
                      type="range"
                      min={145}
                      max={255}
                      step={1}
                      value={Math.round(aiTargetMm[0])}
                      onChange={(e) =>
                        setAiTargetMm([Number(e.target.value), aiTargetMm[1], aiTargetMm[2]])
                      }
                    />
                  </label>

                  <label className="ai-slider-field">
                    <span className="ai-slider-field__top">
                      <span>TARGET Y (LATERAL)</span>
                      <strong className="telemetry-value">
                        {formatSigned(aiTargetMm[1], 0)} mm
                      </strong>
                    </span>
                    <input
                      type="range"
                      min={-120}
                      max={120}
                      step={1}
                      value={Math.round(aiTargetMm[1])}
                      onChange={(e) =>
                        setAiTargetMm([aiTargetMm[0], Number(e.target.value), aiTargetMm[2]])
                      }
                    />
                  </label>

                  <label className="ai-slider-field">
                    <span className="ai-slider-field__top">
                      <span>TARGET Z (ELEVATION)</span>
                      <strong className="telemetry-value">{Math.round(aiTargetMm[2])} mm</strong>
                    </span>
                    <input
                      type="range"
                      min={55}
                      max={220}
                      step={1}
                      value={Math.round(aiTargetMm[2])}
                      onChange={(e) =>
                        setAiTargetMm([aiTargetMm[0], aiTargetMm[1], Number(e.target.value)])
                      }
                    />
                  </label>
                </div>

                <div className="ai-lab-actions">
                  <button
                    type="button"
                    className="workcell-action-primary"
                    onClick={randomizeAiTarget}
                  >
                    Randomize Target
                  </button>
                  <button
                    type="button"
                    className="workcell-action-secondary"
                    onClick={() => setAiActive(false)}
                  >
                    Pause AI (Space)
                  </button>
                </div>

                <div className="ai-joint-table-wrap">
                  <div className="ai-joint-table__head">
                    <span>LIVE KINEMATICS TELEMETRY</span>
                    <span className="telemetry-value">{Math.round(telemetry.fps)} FPS</span>
                  </div>
                  <table className="ai-joint-table telemetry-value">
                    <thead>
                      <tr>
                        <th>AXIS</th>
                        <th>VALUE</th>
                        <th>CAD LIMIT</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>J1 Yaw</td>
                        <td>{formatSigned(telemetry.qDeg[0])}°</td>
                        <td>±85.0°</td>
                      </tr>
                      <tr>
                        <td>J2 Shoulder</td>
                        <td>{formatSigned(telemetry.qDeg[1])}°</td>
                        <td>±55.0°</td>
                      </tr>
                      <tr>
                        <td>J3 Elbow</td>
                        <td>{formatSigned(telemetry.qDeg[2])}°</td>
                        <td>-65°..+45°</td>
                      </tr>
                      <tr>
                        <td>J4 Wrist</td>
                        <td>{formatSigned(telemetry.qDeg[3])}°</td>
                        <td>±55.0°</td>
                      </tr>
                      <tr>
                        <td>J5 Gripper</td>
                        <td>
                          {telemetry.alphaDeg.toFixed(1)}° ({telemetry.gripperMm.toFixed(1)} mm)
                        </td>
                        <td>0..58 mm</td>
                      </tr>
                      <tr>
                        <td>TCP (X,Y,Z)</td>
                        <td colSpan={2}>
                          {Math.round(telemetry.tcpMm[0])}, {formatSigned(telemetry.tcpMm[1], 0)},{" "}
                          {Math.round(telemetry.tcpMm[2])} mm
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : activeModule === "about" ? (
              <div className="workcell-dossier">
                <p className="workcell-dossier__lead">{headline}</p>
                <div className="workcell-meta-row">
                  <span className="workcell-chip">{profile?.location || "Indonesia"}</span>
                  <span className="workcell-chip">{profile?.education || "Computer Engineering"}</span>
                  <span className="workcell-chip workcell-chip--success">Available</span>
                </div>
                <p className="workcell-dossier__text">{bio}</p>
                {profile?.current_focus?.trim() && (
                  <div className="workcell-callout">
                    <span className="workcell-callout__label">CURRENT FOCUS</span>
                    <p>{profile.current_focus}</p>
                  </div>
                )}
                <div className="workcell-callout">
                  <span className="workcell-callout__label">
                    {siteContent.home.principle_label}
                  </span>
                  <p className="workcell-callout__quote">“{siteContent.home.principle_text}”</p>
                </div>
                <div className="workcell-dossier__actions">
                  <Link
                    href="/classic#profil"
                    className="workcell-action-primary"
                    onClick={closeWorkcell}
                  >
                    Buka Mode Klasik →
                  </Link>
                  <Link
                    href="/skills"
                    className="workcell-action-secondary"
                    onClick={closeWorkcell}
                  >
                    Skills &amp; Specs
                  </Link>
                </div>
              </div>
            ) : activeModule === "robot" ? (
              <div className="workcell-dossier">
                <p className="workcell-dossier__lead">
                  Daftar sertifikasi, lisensi teknis, dan kredensial resmi yang telah diraih.
                </p>

                {certificates.length > 0 ? (
                  <div className="workcell-project-list">
                    {certificates.map((cert) => {
                      const certHref = safePublicHref(cert.credential_url || cert.file_url);
                      const inner = (
                        <>
                          <div className="workcell-project-item__top">
                            <span className="workcell-project-item__cat">
                              {cert.category || "SERTIFIKAT"}
                            </span>
                            <span aria-hidden="true">↗</span>
                          </div>
                          <h3>{cert.title}</h3>
                          <p>
                            {cert.issuer}
                            {cert.issue_date ? ` · ${cert.issue_date}` : ""}
                          </p>
                          {cert.credential_id && (
                            <div className="workcell-meta-row">
                              <span className="workcell-chip">ID: {cert.credential_id}</span>
                            </div>
                          )}
                        </>
                      );

                      return certHref ? (
                        <a
                          key={cert.id}
                          href={certHref}
                          target="_blank"
                          rel="noreferrer"
                          className="workcell-project-item"
                        >
                          {inner}
                        </a>
                      ) : (
                        <div key={cert.id} className="workcell-project-item">
                          {inner}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="workcell-callout">
                    <span className="workcell-callout__label">SERTIFIKAT</span>
                    <p>
                      Lihat daftar lengkap sertifikat dan dokumen kredensial di halaman Sertifikat.
                    </p>
                  </div>
                )}

                <div className="workcell-dossier__actions">
                  <Link
                    href="/certificates"
                    className="workcell-action-primary"
                    onClick={closeWorkcell}
                  >
                    Lihat Semua Sertifikat →
                  </Link>
                  <button
                    type="button"
                    className="workcell-action-secondary"
                    onClick={() => setAiActive(true)}
                  >
                    Buka AI Lab
                  </button>
                </div>

                <details className="workcell-spec-details">
                  <summary className="workcell-spec-details__summary">
                    Spesifikasi Teknis Robot ARM v1
                  </summary>
                  <dl className="workcell-spec-list">
                    {ROBOT_SPECS.map((spec) => (
                      <div key={spec.label} className="workcell-spec-row">
                        <dt>{spec.label}</dt>
                        <dd className="telemetry-value">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </div>
            ) : activeModule === "projects" ? (
              <div className="workcell-dossier">
                <p className="workcell-dossier__lead">
                  Production web platforms, backend APIs, AI tooling, and embedded IoT hardware
                  built end-to-end.
                </p>
                <div className="workcell-project-list">
                  {projects.length > 0
                    ? projects.slice(0, 6).map((project) => (
                        <Link
                          key={project.id}
                          href={`/projects/${project.id}`}
                          className="workcell-project-item"
                          onClick={closeWorkcell}
                        >
                          <div className="workcell-project-item__top">
                            <span className="workcell-project-item__cat">
                              {project.category || "PROJECT"}
                            </span>
                            <span aria-hidden="true">↗</span>
                          </div>
                          <h3>{project.title}</h3>
                          <p>{project.sub_title || project.description}</p>
                          {project.tech_tags?.length > 0 && (
                            <div className="workcell-meta-row">
                              {project.tech_tags.slice(0, 3).map((tag) => (
                                <span key={tag} className="workcell-chip">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </Link>
                      ))
                    : OFFLINE_PROJECT_SNAPSHOT.map((item) => (
                        <Link
                          key={item.id}
                          href={item.href}
                          className="workcell-project-item"
                          onClick={closeWorkcell}
                        >
                          <div className="workcell-project-item__top">
                            <span className="workcell-project-item__cat">{item.category}</span>
                            <span aria-hidden="true">↗</span>
                          </div>
                          <h3>{item.title}</h3>
                          <p>{item.summary}</p>
                          <div className="workcell-meta-row">
                            {item.tags.map((tag) => (
                              <span key={tag} className="workcell-chip">
                                {tag}
                              </span>
                            ))}
                          </div>
                        </Link>
                      ))}
                </div>
                <div className="workcell-dossier__actions">
                  <Link
                    href="/projects"
                    className="workcell-action-primary"
                    onClick={closeWorkcell}
                  >
                    Browse All Projects {projects.length ? `(${projects.length})` : ""} →
                  </Link>
                </div>
              </div>
            ) : activeModule === "skills" ? (
              <div className="workcell-dossier">
                <p className="workcell-dossier__lead">
                  Cross-disciplinary stack bridging Next.js interfaces, modular Python/REST
                  backends, and real-time embedded hardware.
                </p>

                {groupedSkills.length > 0 ? (
                  <div className="workcell-skill-groups">
                    {groupedSkills.slice(0, 5).map(([category, items]) => (
                      <div key={category} className="workcell-skill-group">
                        <h3 className="workcell-skill-group__title">{category}</h3>
                        <div className="workcell-meta-row">
                          {items.map((skill) => (
                            <span key={skill.id} className="workcell-chip">
                              {skill.name}
                              {skill.level ? ` · ${skill.level}` : ""}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="workcell-skill-groups">
                      {siteContent.home.capabilities.map((cap) => (
                        <div key={cap.title} className="workcell-skill-group">
                          <h3 className="workcell-skill-group__title">{cap.tag}</h3>
                          <p className="workcell-dossier__text">{cap.description}</p>
                        </div>
                      ))}
                    </div>
                    <div className="workcell-meta-row">
                      {siteContent.home.tech_stack.map((tech) => (
                        <span key={tech} className="workcell-chip">
                          {tech}
                        </span>
                      ))}
                    </div>
                  </>
                )}

                <div className="workcell-dossier__actions">
                  <Link
                    href="/skills"
                    className="workcell-action-primary"
                    onClick={closeWorkcell}
                  >
                    Full Skills &amp; Specs Matrix →
                  </Link>
                </div>
              </div>
            ) : (
              <div className="workcell-dossier">
                <p className="workcell-dossier__lead">{siteContent.contact.description}</p>
                <div className="workcell-callout">
                  <span className="workcell-callout__label">AVAILABILITY</span>
                  <p>{siteContent.global.availability_label}</p>
                </div>
                {socialLinks.length > 0 && (
                  <div className="workcell-social-grid">
                    {socialLinks.map((link) => (
                      <a
                        key={`${link.label}-${link.href}`}
                        href={link.href}
                        target={link.href.startsWith("http") ? "_blank" : undefined}
                        rel="noreferrer"
                        className="workcell-social-link"
                      >
                        <span>{link.label}</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    ))}
                  </div>
                )}
                <div className="workcell-dossier__actions">
                  <Link
                    href="/contact"
                    className="workcell-action-primary"
                    onClick={closeWorkcell}
                  >
                    Open Project Brief Form →
                  </Link>
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Bottom 5-Module Interactive Dock */}
      <nav className="workcell-dock" aria-label="Modul Workcell 3D">
        {MODULE_ORDER.map((mod) => {
          const isActive = !aiActive && activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              className={`workcell-dock__btn${isActive ? " workcell-dock__btn--active" : ""}`}
              onClick={() => selectWorkcellModule(mod.id)}
              aria-pressed={isActive}
            >
              <kbd className="workcell-dock__kbd">{mod.keyNum}</kbd>
              <span className="workcell-dock__code">{mod.code}</span>
              <span className="workcell-dock__label">{mod.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
