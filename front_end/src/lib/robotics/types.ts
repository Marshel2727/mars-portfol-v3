export type RobotSectionId =
  | 'hero'
  | 'metrics'
  | 'projects'
  | 'profile'
  | 'workflow'
  | 'contact';

export type RobotStageMode = 'editorial' | 'workcell';

export type WorkcellLoadStage = 'idle' | 'robot' | 'workcell' | 'compile' | 'ready';

export type WorkcellModuleId =
  | 'about'
  | 'robot'
  | 'projects'
  | 'skills'
  | 'contact';

export type CapabilityPresetId = 'software' | 'embedded' | 'automation';

export type BriefPresetId = 'web' | 'iot' | 'fullstack' | 'consult';

export type RobotTier = 'tier1' | 'tier2' | 'tier3';

export type AiControlMode = 'ppo' | 'ik';

export type Vec3Tuple = [number, number, number];

export type Joint4 = [number, number, number, number];

export interface JointPoseDeg {
  /** [J1_yaw, J2_shoulder, J3_elbow, J4_wrist] in degrees, strictly clamped to CAD bounds */
  qDeg: Joint4;
  /** Gripper crank angle alpha in degrees [0..65] (ALPHA_OPEN=52, ALPHA_CLAMP=22.1) */
  alphaDeg: number;
}

export interface CameraKeyframe {
  /** Camera position in glTF Y-up meters */
  position: Vec3Tuple;
  /** Camera lookAt target in glTF Y-up meters */
  lookAt: Vec3Tuple;
  /** Optional vertical FOV override (defaults to 38 deg) */
  fov?: number;
}

export interface SectionKeyframe {
  id: RobotSectionId;
  index: number;
  pose: JointPoseDeg;
  desktop: CameraKeyframe;
  mobile: CameraKeyframe;
  /** Optional accent color hex for subtle pedestal/rim tinting */
  accentHex?: string;
  /** Forces dramatic dark-lab rim lighting even in Light Mode (e.g. inverse workflow band) */
  forceDarkLabLighting?: boolean;
}

export interface HoverPosePreset {
  key: string;
  label: string;
  pose: JointPoseDeg;
  accentHex?: string;
}

export interface TelemetrySnapshot {
  qDeg: Joint4;
  gripperMm: number;
  alphaDeg: number;
  tcpMm: Vec3Tuple;
  activeSection: RobotSectionId;
  mode: RobotStageMode;
  workcellPhase: string;
  activeModule: WorkcellModuleId | null;
  aiActive: boolean;
  aiMode: AiControlMode;
  aiTargetMm: Vec3Tuple;
  aiErrorMm: number;
  loadProgress: number;
  loadStage: WorkcellLoadStage;
  isReady: boolean;
  workcellLoaded: boolean;
  workcellReadyToEnter: boolean;
  fps: number;
  tier: RobotTier;
}

export interface RobotStageContextValue {
  telemetry: TelemetrySnapshot;
  mode: RobotStageMode;
  setMode: (mode: RobotStageMode) => void;
  openWorkcell: (moduleId?: WorkcellModuleId) => void;
  closeWorkcell: () => void;
  selectWorkcellModule: (moduleId: WorkcellModuleId | null) => void;
  setHoverPose: (poseKey: string | null) => void;
  setActiveSection: (section: RobotSectionId) => void;
  audioMuted: boolean;
  toggleAudio: () => void;
  instantMode: boolean;
  toggleInstantMode: () => void;
  aiActive: boolean;
  setAiActive: (v: boolean) => void;
  aiMode: AiControlMode;
  setAiMode: (m: AiControlMode) => void;
  aiTargetMm: Vec3Tuple;
  setAiTargetMm: (xyz: Vec3Tuple) => void;
  randomizeAiTarget: () => void;
  forceEnable3D: () => void;
  is3DEnabled: boolean;
}

export const DEFAULT_AI_TARGET_MM: Vec3Tuple = [195, 20, 145];

export const DEFAULT_TELEMETRY_SNAPSHOT: TelemetrySnapshot = {
  qDeg: [18, -20, -10, 32],
  gripperMm: 39.7,
  alphaDeg: 42,
  tcpMm: [158, 51, 235],
  activeSection: 'hero',
  mode: 'editorial',
  workcellPhase: 'IDLE',
  activeModule: null,
  aiActive: false,
  aiMode: 'ppo',
  aiTargetMm: [...DEFAULT_AI_TARGET_MM],
  aiErrorMm: 0,
  loadProgress: 0,
  loadStage: 'idle',
  isReady: false,
  workcellLoaded: false,
  workcellReadyToEnter: false,
  fps: 60,
  tier: 'tier1',
};
