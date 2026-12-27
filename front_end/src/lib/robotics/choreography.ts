import {
  ALPHA_CLAMP_DEG,
  ALPHA_OPEN_DEG,
  clamp,
  clampAlphaDeg,
  clampJoint4Deg,
  degToRad,
  smoothstep,
} from './kinematics';
import type {
  BriefPresetId,
  CameraKeyframe,
  CapabilityPresetId,
  HoverPosePreset,
  Joint4,
  JointPoseDeg,
  RobotSectionId,
  SectionKeyframe,
  Vec3Tuple,
  WorkcellModuleId,
} from './types';

export const SECTION_ORDER: readonly RobotSectionId[] = [
  'hero',
  'metrics',
  'projects',
  'profile',
  'workflow',
  'contact',
] as const;

/** Compact crouched standby pose for the 700 ms boot unfold animation into Hero (r=150mm, z=141mm) */
export const BOOT_FOLDED_POSE: JointPoseDeg = {
  qDeg: [12, -32, 26, 30],
  alphaDeg: ALPHA_CLAMP_DEG,
};

/** Strictly clamp any pose in degrees to CAD-verified collision-free bounds */
export function clampPoseDeg(pose: JointPoseDeg): JointPoseDeg {
  return {
    qDeg: clampJoint4Deg(pose.qDeg),
    alphaDeg: clampAlphaDeg(pose.alphaDeg),
  };
}

/** Convert a CAD-clamped JointPoseDeg to radians for direct application to rig nodes */
export function poseDegToRad(pose: JointPoseDeg): { q: Joint4; alpha: number } {
  const safe = clampPoseDeg(pose);
  return {
    q: [
      degToRad(safe.qDeg[0]),
      degToRad(safe.qDeg[1]),
      degToRad(safe.qDeg[2]),
      degToRad(safe.qDeg[3]),
    ],
    alpha: degToRad(safe.alphaDeg),
  };
}

/**
 * All 6 Homepage Editorial Section Keyframes (DESIGN.md Section 5.3).
 * Camera coordinates are glTF Y-up meters; joint poses strictly satisfy CAD bounds (J3 ∈ [-65°, +45°]).
 */
export const SECTION_KEYFRAMES: Record<RobotSectionId, SectionKeyframe> = {
  hero: {
    id: 'hero',
    index: 0,
    pose: { qDeg: [18, -20, -10, 32], alphaDeg: 42 },
    desktop: { position: [0.40, 0.30, 0.72], lookAt: [-0.145, 0.095, 0.02], fov: 34 },
    mobile: { position: [0.44, 0.35, 1.40], lookAt: [0.045, -0.132, 0.0], fov: 36 },
    accentHex: '#0e5655',
  },
  metrics: {
    id: 'metrics',
    index: 1,
    pose: { qDeg: [26, -24, -4, 26], alphaDeg: 34 },
    desktop: { position: [0.44, 0.38, 0.74], lookAt: [-0.115, 0.105, 0.02], fov: 34 },
    mobile: { position: [0.44, 0.36, 1.24], lookAt: [0.04, -0.02, 0.0], fov: 36 },
    accentHex: '#71c9c2',
  },
  projects: {
    id: 'projects',
    index: 2,
    pose: { qDeg: [-18, -18, -14, 34], alphaDeg: 48 },
    desktop: { position: [-0.26, 0.32, 1.02], lookAt: [0.41, 0.105, 0.04], fov: 34 },
    mobile: { position: [-0.34, 0.32, 1.20], lookAt: [0.04, 0.09, 0.0], fov: 36 },
    accentHex: '#d95836',
  },
  profile: {
    id: 'profile',
    index: 3,
    pose: { qDeg: [6, -22, -12, 28], alphaDeg: 38 },
    desktop: { position: [0.32, 0.36, 0.98], lookAt: [0.03, 0.11, 0.0], fov: 34 },
    mobile: { position: [0.36, 0.34, 1.18], lookAt: [0.03, 0.09, 0.0], fov: 36 },
    accentHex: '#2461d9',
  },
  workflow: {
    id: 'workflow',
    index: 4,
    pose: { qDeg: [-24, -16, -18, 36], alphaDeg: 50 },
    desktop: { position: [-0.26, 0.30, 0.96], lookAt: [0.35, 0.105, 0.04], fov: 34 },
    mobile: { position: [-0.36, 0.30, 1.20], lookAt: [0.04, 0.09, 0.0], fov: 36 },
    accentHex: '#5ce1ff',
    forceDarkLabLighting: false,
  },
  contact: {
    id: 'contact',
    index: 5,
    pose: { qDeg: [-12, -22, -10, 32], alphaDeg: ALPHA_OPEN_DEG },
    desktop: { position: [-0.22, 0.32, 0.96], lookAt: [0.34, 0.105, 0.03], fov: 34 },
    mobile: { position: [0.32, 0.32, 1.18], lookAt: [0.04, 0.09, 0.0], fov: 36 },
    accentHex: '#4a6b51',
  },
};

/** Mode B Workcell & AI Lab Split-Stage Camera Presets (glTF Y-up meters) */
export const WORKCELL_CAMERA_PRESETS: Record<
  'overviewDesktop' | 'overviewMobile' | 'inspectDesktop' | 'inspectMobile' | 'aiLabDesktop',
  CameraKeyframe
> = {
  overviewDesktop: { position: [0.54, 0.4, 0.52], lookAt: [0.08, 0.08, 0.04], fov: 38 },
  overviewMobile: { position: [0.58, 0.46, 0.58], lookAt: [0.06, 0.04, 0.02], fov: 44 },
  inspectDesktop: { position: [0.46, 0.34, 0.54], lookAt: [0.14, 0.08, 0.08], fov: 38 },
  inspectMobile: { position: [0.52, 0.42, 0.6], lookAt: [0.06, 0.03, 0.04], fov: 44 },
  aiLabDesktop: { position: [0.48, 0.36, 0.48], lookAt: [0.12, 0.12, 0.02], fov: 38 },
};

/** Exact mapping between WorkcellModuleId and glTF cartridge node names in workcell-env-v1.opt.glb */
export const WORKCELL_MODULE_NODE_MAP: Record<
  WorkcellModuleId,
  {
    nodeName: string;
    index: number;
    label: string;
    accentHex: string;
  }
> = {
  about: {
    nodeName: 'Portfolio_Box_01_About',
    index: 0,
    label: '01 About',
    accentHex: '#71c9c2',
  },
  robot: {
    nodeName: 'Portfolio_Box_02_RobotArm',
    index: 1,
    label: '02 Robot ARM v1',
    accentHex: '#fa7014',
  },
  projects: {
    nodeName: 'Portfolio_Box_03_Projects',
    index: 2,
    label: '03 Projects',
    accentHex: '#4f86f7',
  },
  skills: {
    nodeName: 'Portfolio_Box_04_Skills',
    index: 3,
    label: '04 Skills',
    accentHex: '#88bb91',
  },
  contact: {
    nodeName: 'Portfolio_Box_05_Contact',
    index: 4,
    label: '05 Contact',
    accentHex: '#f07852',
  },
};

/** Capability card hover poses (01 Interface / Software, 02 Backend / Automation, 03 IoT / Embedded) */
export const CAPABILITY_HOVER_POSES: Record<CapabilityPresetId, HoverPosePreset> = {
  software: {
    key: 'capability:software',
    label: 'Interface Engineering',
    pose: { qDeg: [8, -16, -26, 40], alphaDeg: 46 },
    accentHex: '#2461d9',
  },
  automation: {
    key: 'capability:automation',
    label: 'Backend & Automation',
    pose: { qDeg: [-10, 10, -42, 24], alphaDeg: 32 },
    accentHex: '#4a6b51',
  },
  embedded: {
    key: 'capability:embedded',
    label: 'IoT & Hardware Integration',
    pose: { qDeg: [16, -28, -15, 22], alphaDeg: ALPHA_CLAMP_DEG },
    accentHex: '#0e5655',
  },
};

/** Engineering Workflow 4-step deterministic poses (DESIGN.md Section 5.3 #5) */
export const WORKFLOW_HOVER_POSES: Record<'1' | '2' | '3' | '4', HoverPosePreset> = {
  '1': {
    key: 'workflow:1',
    label: '01 Analisis Kebutuhan',
    pose: { qDeg: [-28, -16, -20, 36], alphaDeg: ALPHA_OPEN_DEG },
    accentHex: '#5ce1ff',
  },
  '2': {
    key: 'workflow:2',
    label: '02 Desain Arsitektur',
    pose: { qDeg: [-12, -8, -26, 28], alphaDeg: 36 },
    accentHex: '#4f86f7',
  },
  '3': {
    key: 'workflow:3',
    label: '03 Pengembangan Modular',
    pose: { qDeg: [14, -24, -12, 40], alphaDeg: ALPHA_CLAMP_DEG },
    accentHex: '#fa7014',
  },
  '4': {
    key: 'workflow:4',
    label: '04 Optimasi & Monitoring',
    pose: { qDeg: [32, -16, -18, 22], alphaDeg: 48 },
    accentHex: '#88bb91',
  },
};

/** Interactive Brief Builder pill hover poses */
export const BRIEF_HOVER_POSES: Record<BriefPresetId | 'backend', HoverPosePreset> = {
  web: {
    key: 'brief:web',
    label: 'Web Application',
    pose: { qDeg: [-14, -20, -14, 30], alphaDeg: ALPHA_OPEN_DEG },
    accentHex: '#d96b1a',
  },
  iot: {
    key: 'brief:iot',
    label: 'IoT & Hardware System',
    pose: { qDeg: [-20, -28, -10, 34], alphaDeg: ALPHA_CLAMP_DEG },
    accentHex: '#0e5655',
  },
  backend: {
    key: 'brief:backend',
    label: 'Backend API & Database',
    pose: { qDeg: [22, -14, -24, 24], alphaDeg: 28 },
    accentHex: '#4a6b51',
  },
  fullstack: {
    key: 'brief:fullstack',
    label: 'Full Stack End-to-End',
    pose: { qDeg: [-8, -18, -18, 34], alphaDeg: 44 },
    accentHex: '#2461d9',
  },
  consult: {
    key: 'brief:consult',
    label: 'Architecture & Consulting',
    pose: { qDeg: [-12, -22, -12, 30], alphaDeg: 48 },
    accentHex: '#d95836',
  },
};

/** Project category signature poses (DESIGN.md Section 5.4) */
export const PROJECT_CATEGORY_POSES: Record<string, HoverPosePreset> = {
  'iot system': {
    key: 'category:iot',
    label: 'Precision Sensor Probe',
    pose: { qDeg: [-20, -28, -12, 34], alphaDeg: ALPHA_CLAMP_DEG },
    accentHex: '#0e5655',
  },
  'ai application': {
    key: 'category:ai',
    label: 'Neural Scan / High Focus',
    pose: { qDeg: [10, 8, -46, 32], alphaDeg: 46 },
    accentHex: '#d95836',
  },
  'developer tool': {
    key: 'category:devtool',
    label: 'Pipeline Dispatch',
    pose: { qDeg: [-38, -16, -28, 40], alphaDeg: 32 },
    accentHex: '#2461d9',
  },
  'backend api': {
    key: 'category:backend',
    label: 'Modular Stack Hold',
    pose: { qDeg: [35, -10, -38, 20], alphaDeg: 28 },
    accentHex: '#4a6b51',
  },
  'web application': {
    key: 'category:web',
    label: 'Showcase Present',
    pose: { qDeg: [22, -20, -22, 26], alphaDeg: ALPHA_OPEN_DEG },
    accentHex: '#d96b1a',
  },
  robotics: {
    key: 'category:robotics',
    label: 'Robot ARM v1 Showcase',
    pose: { qDeg: [18, -18, -24, 30], alphaDeg: 42 },
    accentHex: '#5ce1ff',
  },
};

/** Exact slug/title aliases for all 10 real mars-portfol-v2 projects + flagship Robot ARM v1 */
const PROJECT_SLUG_CATEGORY_MAP: Record<string, string> = {
  'entok-monitoring': 'iot system',
  'mars-ai-local': 'ai application',
  'mars-web-ai-local': 'ai application',
  'mars-web-translator-ai': 'ai application',
  'mars-face': 'ai application',
  'mars-face-aurareader': 'ai application',
  'mars-mcp-backend-analyzer': 'developer tool',
  'mars-mcp-git-publisher': 'developer tool',
  'mars-buket-backend': 'backend api',
  'mars-buket': 'backend api',
  'mars-portfolio': 'web application',
  'culiner-foods': 'web application',
  'katalog-audio': 'web application',
  'robot-arm-v1': 'robotics',
};

/**
 * Resolve any UI hover pose key (e.g. 'project:entok-monitoring', 'project:IoT System',
 * 'capability:embedded', 'workflow:2', 'brief:iot') into a strictly CAD-clamped pose preset.
 */
export function resolveHoverPose(poseKey: string | null): HoverPosePreset | null {
  if (!poseKey) return null;
  const raw = poseKey.trim().toLowerCase();
  if (!raw) return null;

  if (raw.startsWith('capability:')) {
    const id = raw.slice('capability:'.length);
    if (id === 'software' || id === '01' || id === '1' || id === 'frontend') {
      return CAPABILITY_HOVER_POSES.software;
    }
    if (id === 'automation' || id === '02' || id === '2' || id === 'backend') {
      return CAPABILITY_HOVER_POSES.automation;
    }
    if (id === 'embedded' || id === '03' || id === '3' || id === 'iot' || id === 'hardware') {
      return CAPABILITY_HOVER_POSES.embedded;
    }
    return CAPABILITY_HOVER_POSES.software;
  }

  if (raw.startsWith('workflow:')) {
    const step = raw.slice('workflow:'.length).replace(/^0/, '');
    if (step === '1' || step === '2' || step === '3' || step === '4') {
      return WORKFLOW_HOVER_POSES[step];
    }
    return WORKFLOW_HOVER_POSES['1'];
  }

  if (raw.startsWith('brief:')) {
    const id = raw.slice('brief:'.length);
    if (id === 'web' || id === 'iot' || id === 'backend' || id === 'fullstack' || id === 'consult') {
      return BRIEF_HOVER_POSES[id];
    }
    return BRIEF_HOVER_POSES.fullstack;
  }

  if (raw.startsWith('project:') || raw.startsWith('category:')) {
    const token = raw.slice(raw.indexOf(':') + 1).trim();
    const slug = token
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (PROJECT_SLUG_CATEGORY_MAP[slug]) {
      const cat = PROJECT_SLUG_CATEGORY_MAP[slug];
      return { ...PROJECT_CATEGORY_POSES[cat], key: raw };
    }
    if (PROJECT_CATEGORY_POSES[token]) {
      return { ...PROJECT_CATEGORY_POSES[token], key: raw };
    }
    if (token.includes('iot') || token.includes('hardware') || token.includes('esp32')) {
      return { ...PROJECT_CATEGORY_POSES['iot system'], key: raw };
    }
    if (token.includes('ai') || token.includes('vision') || token.includes('ollama')) {
      return { ...PROJECT_CATEGORY_POSES['ai application'], key: raw };
    }
    if (token.includes('tool') || token.includes('mcp') || token.includes('cli')) {
      return { ...PROJECT_CATEGORY_POSES['developer tool'], key: raw };
    }
    if (token.includes('backend') || token.includes('api') || token.includes('flask')) {
      return { ...PROJECT_CATEGORY_POSES['backend api'], key: raw };
    }
    if (token.includes('robot')) {
      return { ...PROJECT_CATEGORY_POSES['robotics'], key: raw };
    }
    return { ...PROJECT_CATEGORY_POSES['web application'], key: raw };
  }

  return null;
}

function lerpVec3(a: Vec3Tuple, b: Vec3Tuple, u: number): Vec3Tuple {
  return [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
  ];
}

export interface SampledEditorialState {
  pose: JointPoseDeg;
  camera: CameraKeyframe;
  activeSection: RobotSectionId;
  darkLabBlend: number;
}

/**
 * Sample continuous scrollProgress ∈ [0, SECTION_ORDER.length - 1] across the 6 Homepage sections.
 * Returns strictly CAD-clamped joint pose, smoothly blended camera framing, active section, and
 * darkLabBlend ∈ [0, 1] for the inverse Engineering Workflow band.
 */
export function sampleEditorialKeyframe(
  scrollProgress: number,
  isMobile: boolean
): SampledEditorialState {
  const maxIdx = SECTION_ORDER.length - 1;
  const p = clamp(scrollProgress, 0, maxIdx);
  const idxA = Math.floor(p);
  const idxB = Math.min(idxA + 1, maxIdx);
  const u = smoothstep(p - idxA);

  const kfA = SECTION_KEYFRAMES[SECTION_ORDER[idxA]];
  const kfB = SECTION_KEYFRAMES[SECTION_ORDER[idxB]];

  const camA = isMobile ? kfA.mobile : kfA.desktop;
  const camB = isMobile ? kfB.mobile : kfB.desktop;

  const qDeg: Joint4 = [
    kfA.pose.qDeg[0] + (kfB.pose.qDeg[0] - kfA.pose.qDeg[0]) * u,
    kfA.pose.qDeg[1] + (kfB.pose.qDeg[1] - kfA.pose.qDeg[1]) * u,
    kfA.pose.qDeg[2] + (kfB.pose.qDeg[2] - kfA.pose.qDeg[2]) * u,
    kfA.pose.qDeg[3] + (kfB.pose.qDeg[3] - kfA.pose.qDeg[3]) * u,
  ];
  const alphaDeg = kfA.pose.alphaDeg + (kfB.pose.alphaDeg - kfA.pose.alphaDeg) * u;

  const darkA = kfA.forceDarkLabLighting ? 1 : 0;
  const darkB = kfB.forceDarkLabLighting ? 1 : 0;

  return {
    pose: clampPoseDeg({ qDeg, alphaDeg }),
    camera: {
      position: lerpVec3(camA.position, camB.position, u),
      lookAt: lerpVec3(camA.lookAt, camB.lookAt, u),
      fov: (camA.fov ?? 34) + ((camB.fov ?? 34) - (camA.fov ?? 34)) * u,
    },
    activeSection: SECTION_ORDER[Math.round(p)],
    darkLabBlend: darkA + (darkB - darkA) * u,
  };
}
