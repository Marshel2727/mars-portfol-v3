"use client";

import type { CSSProperties, ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";

import { INTRO_DONE_EVENT, REPLAY_INTRO_EVENT } from "@/components/intro/IntroGate";
import { useTheme } from "@/components/theme/ThemeProvider";
import type { Theme } from "@/lib/theme";
import { SECTION_ORDER } from "@/lib/robotics/choreography";
import { clamp } from "@/lib/robotics/kinematics";
import { clampAiTargetMm, sampleSafeAiTargetMm } from "@/lib/robotics/reachAiPolicy";
import {
  DEFAULT_AI_TARGET_MM,
  DEFAULT_TELEMETRY_SNAPSHOT,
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

type ConnectionInfo = { saveData?: boolean; effectiveType?: string };

const INTRO_SEEN_KEY = "marshel:intro-seen";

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
  reducedMotion: boolean;
  isPrivate: boolean;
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
  const routeVariant: StageRouteVariant = pathname === "/" ? "editorial" : "ambient";

  const controllerRef = useRef<RobotStageSceneController | null>(null);

  const [tier, setTier] = useState<RobotTier>("tier1");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [forced3D, setForced3D] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const [modeState, setModeState] = useState<RobotStageMode>("editorial");
  const [selectedModule, setSelectedModule] = useState<WorkcellModuleId | null>(null);
  const [audioMuted, setAudioMuted] = useState(true);
  const [instantMode, setInstantMode] = useState(false);
  const [aiActiveState, setAiActiveState] = useState(false);
  const [aiMode, setAiModeState] = useState<AiControlMode>("ppo");
  const [aiTargetMm, setAiTargetMmState] = useState<Vec3Tuple>([...DEFAULT_AI_TARGET_MM]);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(DEFAULT_TELEMETRY_SNAPSHOT);

  const mode: RobotStageMode = isPrivate ? "editorial" : modeState;
  const aiActive = isPrivate ? false : aiActiveState;
  const is3DEnabled = !isPrivate && !webglFailed && (tier !== "tier3" || forced3D);

  const latestStateRef = useRef<SyncedStageState>({
    mode: "editorial",
    activeModule: null,
    audioMuted: true,
    instantMode: false,
    aiActive: false,
    aiMode: "ppo",
    aiTargetMm: [...DEFAULT_AI_TARGET_MM],
    routeVariant: "editorial",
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

  // Detect client hardware/network/motion tier asynchronously via rAF (matching ThemeProvider)
  useEffect(() => {
    const applyDetected = () => {
      const detected = detectClientTier();
      setTier(detected.tier);
      setReducedMotion(detected.reducedMotion);
      if (detected.reducedMotion) {
        setInstantMode(true);
      }
      setTelemetry((prev) => (prev.tier === detected.tier ? prev : { ...prev, tier: detected.tier }));
    };

    const rafId = window.requestAnimationFrame(applyDetected);
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    motionQuery.addEventListener("change", applyDetected);

    return () => {
      window.cancelAnimationFrame(rafId);
      motionQuery.removeEventListener("change", applyDetected);
    };
  }, []);

  // Passive scroll progress listener on Homepage '/' (zero React re-renders!)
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
    setTelemetry(snapshot);
  }, []);

  const notifyWebglFailed = useCallback(() => {
    setWebglFailed(true);
  }, []);

  const syncSelectedWorkcellModule = useCallback((moduleId: WorkcellModuleId | null) => {
    setSelectedModule(moduleId);
    setTelemetry((prev) =>
      prev.activeModule === moduleId ? prev : { ...prev, activeModule: moduleId }
    );
  }, []);

  const setMode = useCallback((nextMode: RobotStageMode) => {
    setModeState(nextMode);
    if (nextMode === "editorial") {
      setAiActiveState(false);
      setSelectedModule(null);
      controllerRef.current?.setAiActive(false);
    }
    controllerRef.current?.setMode(nextMode);
  }, []);

  const openWorkcell = useCallback((moduleId?: WorkcellModuleId) => {
    setModeState("workcell");
    controllerRef.current?.setMode("workcell");
    if (moduleId) {
      setAiActiveState(false);
      setSelectedModule(moduleId);
      controllerRef.current?.setAiActive(false);
      controllerRef.current?.selectWorkcellModule(moduleId);
      setTelemetry((prev) => ({
        ...prev,
        mode: "workcell",
        activeModule: moduleId,
        aiActive: false,
      }));
    } else {
      setTelemetry((prev) => ({ ...prev, mode: "workcell" }));
    }
  }, []);

  const closeWorkcell = useCallback(() => {
    setModeState("editorial");
    setAiActiveState(false);
    setSelectedModule(null);
    controllerRef.current?.setAiActive(false);
    controllerRef.current?.setMode("editorial");
    setTelemetry((prev) => ({
      ...prev,
      mode: "editorial",
      activeModule: null,
      aiActive: false,
    }));
  }, []);

  const selectWorkcellModule = useCallback((moduleId: WorkcellModuleId | null) => {
    setSelectedModule(moduleId);
    if (moduleId !== null) {
      setAiActiveState(false);
      controllerRef.current?.setAiActive(false);
    }
    controllerRef.current?.selectWorkcellModule(moduleId);
    setTelemetry((prev) => ({
      ...prev,
      activeModule: moduleId,
      aiActive: moduleId !== null ? false : prev.aiActive,
    }));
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
    setTelemetry((prev) => ({ ...prev, aiActive: v }));
  }, []);

  const setAiMode = useCallback((m: AiControlMode) => {
    setAiModeState(m);
    controllerRef.current?.setAiMode(m);
    setTelemetry((prev) => ({ ...prev, aiMode: m }));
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
      telemetry,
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
      reducedMotion,
      isPrivate,
      routeVariant,
      registerController,
      pushTelemetry,
      notifyWebglFailed,
      syncSelectedWorkcellModule,
    }),
    [
      telemetry,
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
      reducedMotion,
      isPrivate,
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
  const ctx = useContext(RobotStageContext);
  const { theme, isReady: themeReady } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const localControllerRef = useRef<RobotStageSceneController | null>(null);

  const isPrivate = ctx?.isPrivate ?? true;
  const is3DEnabled = ctx?.is3DEnabled ?? false;
  const tier = ctx?.tier ?? "tier1";
  const reducedMotion = ctx?.reducedMotion ?? false;
  const mode = ctx?.mode ?? "editorial";
  const routeVariant = ctx?.routeVariant ?? "ambient";

  const registerController = ctx?.registerController;
  const pushTelemetry = ctx?.pushTelemetry;
  const notifyWebglFailed = ctx?.notifyWebglFailed;
  const syncSelectedWorkcellModule = ctx?.syncSelectedWorkcellModule;
  const forceEnable3D = ctx?.forceEnable3D;

  // Mount single WebGL context ONLY after IntroGate completes + requestIdleCallback
  useEffect(() => {
    if (isPrivate || !is3DEnabled) return;
    const container = containerRef.current;
    if (!container) return;

    let active = true;
    let started = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    let idleHandle: number | undefined;
    let idleTimeout: ReturnType<typeof setTimeout> | undefined;

    const mountScene = () => {
      if (!active) return;
      const resolvedTheme: Theme =
        document.documentElement.dataset.theme === "dark" ? "dark" : "light";

      void import("./robotStageScene")
        .then(({ RobotStageSceneController: Controller }) => {
          if (!active || !container.isConnected) return;
          try {
            const instance = new Controller({
              container,
              initialTheme: resolvedTheme,
              tier,
              routeVariant,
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
    };

    const boot = () => {
      if (!active || started) return;
      started = true;
      window.removeEventListener(INTRO_DONE_EVENT, boot);
      if (fallbackTimer !== undefined) {
        clearTimeout(fallbackTimer);
        fallbackTimer = undefined;
      }

      if (typeof window.requestIdleCallback === "function") {
        idleHandle = window.requestIdleCallback(() => mountScene(), { timeout: 600 });
      } else {
        idleTimeout = setTimeout(mountScene, 120);
      }
    };

    let introSeen = false;
    try {
      introSeen = sessionStorage.getItem(INTRO_SEEN_KEY) === "1";
    } catch {
      introSeen = false;
    }

    const introActive =
      !introSeen &&
      (document.documentElement.dataset.introActive === "true" ||
        Boolean(document.querySelector(".site-intro")));

    if (introActive) {
      window.addEventListener(INTRO_DONE_EVENT, boot, { once: true });
      fallbackTimer = setTimeout(boot, 5500);
    } else {
      boot();
    }

    // Pause our rAF loop cleanly if the user replays the intro animation
    const onReplayIntro = () => {
      localControllerRef.current?.setPaused(true);
    };
    const onIntroDoneAgain = () => {
      localControllerRef.current?.setPaused(false);
    };
    window.addEventListener(REPLAY_INTRO_EVENT, onReplayIntro);
    window.addEventListener(INTRO_DONE_EVENT, onIntroDoneAgain);

    return () => {
      active = false;
      window.removeEventListener(INTRO_DONE_EVENT, boot);
      window.removeEventListener(REPLAY_INTRO_EVENT, onReplayIntro);
      window.removeEventListener(INTRO_DONE_EVENT, onIntroDoneAgain);
      if (fallbackTimer !== undefined) clearTimeout(fallbackTimer);
      if (idleHandle !== undefined && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleHandle);
      }
      if (idleTimeout !== undefined) clearTimeout(idleTimeout);

      registerController?.(null);
      localControllerRef.current?.dispose();
      localControllerRef.current = null;
    };
    // Deliberately excludes `routeVariant` so navigating between public routes keeps 1 WebGL context!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPrivate, is3DEnabled, tier, reducedMotion]);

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

  if (!is3DEnabled) {
    // On Tier 3 / reduced-motion / WebGL unavailable, render static Blender fallback on '/' or when Mode B is open
    if (routeVariant === "editorial" || mode === "workcell") {
      return (
        <RobotStaticFallback
          onEnable3D={() => forceEnable3D?.()}
          isWorkcellOpen={mode === "workcell"}
        />
      );
    }
    return null;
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
