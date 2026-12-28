"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";

import { useTheme } from "@/components/theme/ThemeProvider";
import type { Theme } from "@/lib/theme";
import { SECTION_ORDER } from "@/lib/robotics/choreography";
import { clamp } from "@/lib/robotics/kinematics";
import { clampAiTargetMm, sampleSafeAiTargetMm } from "@/lib/robotics/reachAiPolicy";
import {
  patchTelemetry,
  publishTelemetry,
  useRobotTelemetry,
} from "@/lib/robotics/telemetryStore";
import {
  DEFAULT_AI_TARGET_MM,
  type AiControlMode,
  type RobotSectionId,
  type RobotStageContextValue,
  type RobotStageMode,
  type RobotTier,
  type TelemetrySnapshot,
  type Vec3Tuple,
  type WorkcellModuleId,
} from "@/lib/robotics/types";

import type { RobotStageSceneController, StageRouteVariant } from "./robotStageScene";
import RobotStaticFallback from "./RobotStaticFallback";

export { useRobotTelemetry };

type ConnectionInfo = { saveData?: boolean; effectiveType?: string };

const isPrivatePath = (path: string | null): boolean => {
  if (!path) return false;
  return (
    path === "/login" ||
    path.startsWith("/login/") ||
    path === "/admin" ||
    path.startsWith("/admin/")
  );
};

function detectClientTier(): { tier: RobotTier; reducedMotion: boolean } {
  if (typeof window === "undefined") {
    return { tier: "tier1", reducedMotion: false };
  }
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const conn = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
  const slowNet =
    Boolean(conn?.saveData) ||
    conn?.effectiveType === "slow-2g" ||
    conn?.effectiveType === "2g" ||
    conn?.effectiveType === "3g";
  const lowCpu =
    typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2;

  if (reducedMotion || slowNet || lowCpu) {
    return { tier: "tier3", reducedMotion };
  }

  const compactViewport =
    window.innerWidth < 768 || window.matchMedia("(pointer: coarse)").matches;
  if (compactViewport) {
    return { tier: "tier2", reducedMotion: false };
  }
  return { tier: "tier1", reducedMotion: false };
}

function readSectionScrollProgress(): number {
  if (typeof window === "undefined") return 0;

  const elements: { index: number; top: number; height: number }[] = [];
  for (let i = 0; i < SECTION_ORDER.length; i += 1) {
    const id = SECTION_ORDER[i];
    const el = document.querySelector<HTMLElement>(`[data-robot-section="${id}"]`);
    if (el) {
      const rect = el.getBoundingClientRect();
      elements.push({
        index: i,
        top: rect.top + window.scrollY,
        height: Math.max(rect.height, 1),
      });
    }
  }

  if (elements.length >= 2) {
    const anchorY = window.scrollY + window.innerHeight * 0.36;
    if (anchorY <= elements[0].top) return elements[0].index;

    for (let i = 0; i < elements.length - 1; i += 1) {
      const curr = elements[i];
      const next = elements[i + 1];
      if (anchorY >= curr.top && anchorY <= next.top) {
        const span = Math.max(next.top - curr.top, 1);
        const frac = clamp((anchorY - curr.top) / span, 0, 1);
        return curr.index + (next.index - curr.index) * frac;
      }
    }
    return elements[elements.length - 1].index;
  }

  const maxScroll = Math.max(
    document.documentElement.scrollHeight - window.innerHeight,
    1
  );
  return clamp(
    (window.scrollY / maxScroll) * (SECTION_ORDER.length - 1),
    0,
    SECTION_ORDER.length - 1
  );
}

interface SyncedStageState {
  mode: RobotStageMode;
  activeModule: WorkcellModuleId | null;
  audioMuted: boolean;
  instantMode: boolean;
  aiActive: boolean;
  aiMode: AiControlMode;
  aiTargetMm: Vec3Tuple;
  routeVariant: StageRouteVariant;
}

interface InternalStageContextValue extends RobotStageContextValue {
  tier: RobotTier;
  tierReady: boolean;
  reducedMotion: boolean;
  isPrivate: boolean;
  isStageRoute: boolean;
  routeVariant: StageRouteVariant;
  registerController: (controller: RobotStageSceneController | null) => void;
  pushTelemetry: (snapshot: TelemetrySnapshot) => void;
  notifyWebglFailed: () => void;
  syncSelectedWorkcellModule: (moduleId: WorkcellModuleId | null) => void;
}

const RobotStageContext = createContext<InternalStageContextValue | null>(null);

export function RobotStageProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isPrivate = isPrivatePath(pathname);
  const isHomeWorkcell = pathname === "/";
  const isStageRoute = pathname === "/" || pathname === "/classic";
  const routeVariant: StageRouteVariant = pathname === "/classic" ? "editorial" : "ambient";

  const controllerRef = useRef<RobotStageSceneController | null>(null);
  const prevPathnameRef = useRef<string | null>(pathname);

  const [tier, setTier] = useState<RobotTier>("tier1");
  const [tierReady, setTierReady] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [forced3D, setForced3D] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const [modeState, setModeState] = useState<RobotStageMode>(() =>
    pathname === "/" ? "workcell" : "editorial"
  );
  const [selectedModule, setSelectedModule] = useState<WorkcellModuleId | null>(null);
  const [audioMuted, setAudioMuted] = useState(true);
  const [instantMode, setInstantMode] = useState(false);
  const [aiActiveState, setAiActiveState] = useState(false);
  const [aiMode, setAiModeState] = useState<AiControlMode>("ppo");
  const [aiTargetMm, setAiTargetMmState] = useState<Vec3Tuple>([...DEFAULT_AI_TARGET_MM]);

  const is3DEnabled = !isPrivate && !webglFailed && (tier !== "tier3" || forced3D);
  const mode: RobotStageMode =
    isPrivate || (!is3DEnabled && isHomeWorkcell) ? "editorial" : modeState;
  const aiActive = isPrivate ? false : aiActiveState;

  const latestStateRef = useRef<SyncedStageState>({
    mode: pathname === "/" && !isPrivatePath(pathname) ? "workcell" : "editorial",
    activeModule: null,
    audioMuted: true,
    instantMode: false,
    aiActive: false,
    aiMode: "ppo",
    aiTargetMm: [...DEFAULT_AI_TARGET_MM],
    routeVariant: pathname === "/classic" ? "editorial" : "ambient",
  });

  // Keep latestStateRef synced cleanly inside an effect (React Compiler safe)
  useEffect(() => {
    latestStateRef.current = {
      mode,
      activeModule: selectedModule,
      audioMuted,
      instantMode,
      aiActive,
      aiMode,
      aiTargetMm,
      routeVariant,
    };
  }, [mode, selectedModule, audioMuted, instantMode, aiActive, aiMode, aiTargetMm, routeVariant]);

  // Synchronously detect client tier BEFORE WebGL mount effect runs (eliminates mobile double-mount & tier3 chunk download)
  useLayoutEffect(() => {
    const applyDetected = (isInit: boolean) => {
      const detected = detectClientTier();
      setTier(detected.tier);
      setReducedMotion(detected.reducedMotion);
      if (detected.reducedMotion) {
        setInstantMode(true);
      }
      setTierReady(true);
      if (isInit) {
        patchTelemetry({
          tier: detected.tier,
          mode: pathname === "/" && !isPrivatePath(pathname) ? "workcell" : "editorial",
        });
      } else {
        patchTelemetry({ tier: detected.tier });
      }
    };

    const handleMotionChange = () => applyDetected(false);

    applyDetected(true);
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      motionQuery.removeEventListener("change", handleMotionChange);
    };
    // Run once on mount + react to motion preference changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Synchronize Mode B <-> Mode A cleanly on client-side SPA navigation while keeping 1 WebGL context
  useEffect(() => {
    if (prevPathnameRef.current === pathname) return;
    prevPathnameRef.current = pathname;

    const ctrl = controllerRef.current;
    if (pathname === "/" && !isPrivate) {
      ctrl?.setMode("workcell");
      const rafId = window.requestAnimationFrame(() => {
        setModeState("workcell");
        patchTelemetry({ mode: "workcell" });
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    ctrl?.setAiActive(false);
    ctrl?.setMode("editorial");
    const rafId = window.requestAnimationFrame(() => {
      setModeState("editorial");
      setAiActiveState(false);
      setSelectedModule(null);
      patchTelemetry({ mode: "editorial", activeModule: null, aiActive: false });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname, isPrivate]);

  // Passive scroll progress listener on '/classic' Editorial Mode A (zero React re-renders!)
  useEffect(() => {
    if (isPrivate || routeVariant !== "editorial") return;

    let rafPending = false;
    const syncScroll = () => {
      rafPending = false;
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      ctrl.setScrollProgress(readSectionScrollProgress());
    };

    const onScroll = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(syncScroll);
    };

    syncScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [isPrivate, routeVariant]);

  const registerController = useCallback((controller: RobotStageSceneController | null) => {
    controllerRef.current = controller;
    if (!controller) return;

    const st = latestStateRef.current;
    controller.setAudioMuted(st.audioMuted);
    controller.setInstantMode(st.instantMode);
    controller.setAiMode(st.aiMode);
    controller.setAiTargetMm(st.aiTargetMm);
    controller.setRouteVariant(st.routeVariant);
    controller.setMode(st.mode);
    if (st.mode === "workcell") {
      if (st.aiActive) {
        controller.setAiActive(true);
      } else if (st.activeModule) {
        controller.selectWorkcellModule(st.activeModule);
      }
    } else if (st.routeVariant === "editorial") {
      controller.setScrollProgress(readSectionScrollProgress());
    }
  }, []);

  const pushTelemetry = useCallback((snapshot: TelemetrySnapshot) => {
    publishTelemetry(snapshot);
  }, []);

  const notifyWebglFailed = useCallback(() => {
    setWebglFailed(true);
  }, []);

  const syncSelectedWorkcellModule = useCallback((moduleId: WorkcellModuleId | null) => {
    setSelectedModule(moduleId);
    patchTelemetry({ activeModule: moduleId });
  }, []);

  const setMode = useCallback((nextMode: RobotStageMode) => {
    setModeState(nextMode);
    if (nextMode === "editorial") {
      setAiActiveState(false);
      setSelectedModule(null);
      controllerRef.current?.setAiActive(false);
    }
    controllerRef.current?.setMode(nextMode);
    patchTelemetry({
      mode: nextMode,
      ...(nextMode === "editorial" ? { activeModule: null, aiActive: false } : {}),
    });
  }, []);

  const openWorkcell = useCallback((moduleId?: WorkcellModuleId) => {
    setModeState("workcell");
    controllerRef.current?.setMode("workcell");
    if (moduleId) {
      setAiActiveState(false);
      setSelectedModule(moduleId);
      controllerRef.current?.setAiActive(false);
      controllerRef.current?.selectWorkcellModule(moduleId);
      patchTelemetry({ mode: "workcell", activeModule: moduleId, aiActive: false });
    } else {
      patchTelemetry({ mode: "workcell" });
    }
  }, []);

  const closeWorkcell = useCallback(() => {
    setModeState("editorial");
    setAiActiveState(false);
    setSelectedModule(null);
    controllerRef.current?.setAiActive(false);
    controllerRef.current?.setMode("editorial");
    patchTelemetry({ mode: "editorial", activeModule: null, aiActive: false });
  }, []);

  const selectWorkcellModule = useCallback((moduleId: WorkcellModuleId | null) => {
    setSelectedModule(moduleId);
    if (moduleId !== null) {
      setAiActiveState(false);
      controllerRef.current?.setAiActive(false);
    }
    controllerRef.current?.selectWorkcellModule(moduleId);
    patchTelemetry(
      moduleId !== null
        ? { activeModule: moduleId, aiActive: false }
        : { activeModule: null }
    );
  }, []);

  const setHoverPose = useCallback((poseKey: string | null) => {
    controllerRef.current?.setHoverPose(poseKey);
  }, []);

  const setActiveSection = useCallback((section: RobotSectionId) => {
    controllerRef.current?.setActiveSection(section);
  }, []);

  const toggleAudio = useCallback(() => {
    setAudioMuted((prev) => {
      const next = !prev;
      controllerRef.current?.setAudioMuted(next);
      return next;
    });
  }, []);

  const toggleInstantMode = useCallback(() => {
    setInstantMode((prev) => {
      const next = !prev;
      controllerRef.current?.setInstantMode(next);
      return next;
    });
  }, []);

  const setAiActive = useCallback((v: boolean) => {
    setAiActiveState(v);
    controllerRef.current?.setAiActive(v);
    patchTelemetry({ aiActive: v });
  }, []);

  const setAiMode = useCallback((m: AiControlMode) => {
    setAiModeState(m);
    controllerRef.current?.setAiMode(m);
    patchTelemetry({ aiMode: m });
  }, []);

  const setAiTargetMm = useCallback((xyz: Vec3Tuple) => {
    const safe = clampAiTargetMm(xyz);
    setAiTargetMmState(safe);
    controllerRef.current?.setAiTargetMm(safe);
  }, []);

  const randomizeAiTarget = useCallback(() => {
    const next = sampleSafeAiTargetMm();
    setAiTargetMmState(next);
    controllerRef.current?.setAiTargetMm(next);
  }, []);

  const forceEnable3D = useCallback(() => {
    setWebglFailed(false);
    setForced3D(true);
  }, []);

  const value = useMemo<InternalStageContextValue>(
    () => ({
      mode,
      setMode,
      openWorkcell,
      closeWorkcell,
      selectWorkcellModule,
      setHoverPose,
      setActiveSection,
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
      forceEnable3D,
      is3DEnabled,
      tier,
      tierReady,
      reducedMotion,
      isPrivate,
      isStageRoute,
      routeVariant,
      registerController,
      pushTelemetry,
      notifyWebglFailed,
      syncSelectedWorkcellModule,
    }),
    [
      mode,
      setMode,
      openWorkcell,
      closeWorkcell,
      selectWorkcellModule,
      setHoverPose,
      setActiveSection,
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
      forceEnable3D,
      is3DEnabled,
      tier,
      tierReady,
      reducedMotion,
      isPrivate,
      isStageRoute,
      routeVariant,
      registerController,
      pushTelemetry,
      notifyWebglFailed,
      syncSelectedWorkcellModule,
    ]
  );

  return <RobotStageContext.Provider value={value}>{children}</RobotStageContext.Provider>;
}

export function useRobotStage(): RobotStageContextValue {
  const ctx = useContext(RobotStageContext);
  if (!ctx) {
    throw new Error("useRobotStage must be used inside RobotStageProvider");
  }
  return ctx;
}

const EDITORIAL_CANVAS_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100vw",
  height: "100vh",
  zIndex: 1,
  pointerEvents: "none",
  overflow: "hidden",
};

const WORKCELL_CANVAS_STYLE: CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100vw",
  height: "100vh",
  zIndex: 110,
  pointerEvents: "auto",
  overflow: "hidden",
};

export function RobotArmStageCanvas() {
  const pathname = usePathname();
  const ctx = useContext(RobotStageContext);
  const { theme, isReady: themeReady } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const localControllerRef = useRef<RobotStageSceneController | null>(null);

  const isPrivate = ctx?.isPrivate ?? true;
  const isStageRoute = ctx?.isStageRoute ?? false;
  const is3DEnabled = ctx?.is3DEnabled ?? false;
  const tier = ctx?.tier ?? "tier1";
  const tierReady = ctx?.tierReady ?? false;
  const reducedMotion = ctx?.reducedMotion ?? false;
  const mode = ctx?.mode ?? "editorial";
  const routeVariant = ctx?.routeVariant ?? "ambient";

  const shouldMountWebGL = !isPrivate && is3DEnabled && (isStageRoute || mode === "workcell");

  const registerController = ctx?.registerController;
  const pushTelemetry = ctx?.pushTelemetry;
  const notifyWebglFailed = ctx?.notifyWebglFailed;
  const syncSelectedWorkcellModule = ctx?.syncSelectedWorkcellModule;
  const forceEnable3D = ctx?.forceEnable3D;

  const initialModeRef = useRef<RobotStageMode>(mode);
  const initialRouteVariantRef = useRef<StageRouteVariant>(routeVariant);
  useEffect(() => {
    initialModeRef.current = mode;
    initialRouteVariantRef.current = routeVariant;
  }, [mode, routeVariant]);

  // Mount single WebGL context only AFTER synchronous tier detection and only on '/', '/classic', or explicit 3D Lab
  useEffect(() => {
    if (!tierReady || !shouldMountWebGL) return;
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    const resolvedTheme: Theme =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";

    void import("./robotStageScene")
      .then(({ RobotStageSceneController: Controller }) => {
        if (!active || !container.isConnected) return;
        try {
          const instance = new Controller({
            container,
            initialTheme: resolvedTheme,
            initialMode: initialModeRef.current,
            tier,
            routeVariant: initialRouteVariantRef.current,
            reducedMotion,
            callbacks: {
              onTelemetry: (snap) => pushTelemetry?.(snap),
              onSelectWorkcellModule: (modId) => syncSelectedWorkcellModule?.(modId),
              onContextLost: () => {
                // Context lost pauses internally; if restored it resumes automatically.
              },
            },
          });
          localControllerRef.current = instance;
          registerController?.(instance);
        } catch {
          notifyWebglFailed?.();
        }
      })
      .catch(() => {
        notifyWebglFailed?.();
      });

    return () => {
      active = false;
      registerController?.(null);
      localControllerRef.current?.dispose();
      localControllerRef.current = null;
    };
    // Deliberately excludes `routeVariant` and `mode` so navigating between '/' and '/classic' keeps 1 WebGL context!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tierReady, shouldMountWebGL, tier, reducedMotion]);

  // Forward route variant updates without recreating the WebGL context
  useEffect(() => {
    localControllerRef.current?.setRouteVariant(routeVariant);
  }, [routeVariant]);

  // Forward ThemeProvider changes smoothly (300ms lerp)
  useEffect(() => {
    if (!themeReady) return;
    localControllerRef.current?.setTheme(theme);
  }, [theme, themeReady]);

  if (isPrivate) {
    return null;
  }

  // On reading routes (/projects, /skills, /certificates, /contact) skip WebGL until user clicks 3D Lab
  if (!isStageRoute && mode !== "workcell") {
    return <div className="css-grid-backdrop" aria-hidden="true" />;
  }

  if (!is3DEnabled) {
    // On Tier 3 / reduced-motion / WebGL unavailable, render static Blender fallback behind editorial fallback on '/' & '/classic'
    if (pathname === "/" || routeVariant === "editorial" || mode === "workcell") {
      return (
        <RobotStaticFallback
          onEnable3D={() => forceEnable3D?.()}
          isWorkcellOpen={mode === "workcell" && pathname !== "/"}
        />
      );
    }
    return <div className="css-grid-backdrop" aria-hidden="true" />;
  }

  return (
    <div
      ref={containerRef}
      className={`robot-stage-canvas robot-stage-canvas--${mode} robot-stage-canvas--${routeVariant}`}
      data-mode={mode}
      data-route-variant={routeVariant}
      aria-hidden={mode !== "workcell"}
      style={mode === "workcell" ? WORKCELL_CANVAS_STYLE : EDITORIAL_CANVAS_STYLE}
    />
  );
}

export default RobotArmStageCanvas;
