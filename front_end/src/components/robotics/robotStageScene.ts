import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import type { Theme } from '@/lib/theme';
import {
  ALPHA_CLAMP,
  ALPHA_OPEN,
  alphaRadToGripperMm,
  clamp,
  clampJoint4Rad,
  computeFkTcp,
  CONVEYOR_BOX_Z,
  CONVEYOR_X,
  degToRad,
  INSPECTION_BOX_Z,
  INSPECTION_PAD_X,
  INSPECTION_PAD_Y,
  L4_TCP,
  lerpJoint4,
  PICKUP_Y,
  radToDeg,
  smoothstep,
  solveIk4Dof,
  WORKSPACE_R_MAX,
  WORKSPACE_R_MIN,
} from '@/lib/robotics/kinematics';
import {
  applyRobotPoseToNodes,
  blToGl,
  type RobotRigNodes,
} from '@/lib/robotics/kinematicsThree';
import {
  BOOT_FOLDED_POSE,
  poseDegToRad,
  resolveHoverPose,
  sampleEditorialKeyframe,
  SECTION_KEYFRAMES,
  WORKCELL_MODULE_NODE_MAP,
} from '@/lib/robotics/choreography';
import { GenesisReachAiController, REACH_AI_WEIGHTS_URL } from '@/lib/robotics/reachAiPolicy';
import { servoSound } from '@/lib/robotics/servoSynth';
import {
  DEFAULT_AI_TARGET_MM,
  DEFAULT_TELEMETRY_SNAPSHOT,
  type AiControlMode,
  type Joint4,
  type RobotSectionId,
  type RobotStageMode,
  type RobotTier,
  type TelemetrySnapshot,
  type Vec3Tuple,
  type WorkcellLoadStage,
  type WorkcellModuleId,
} from '@/lib/robotics/types';

export type StageRouteVariant = 'editorial' | 'ambient';

export interface RobotStageCallbacks {
  onTelemetry: (snapshot: TelemetrySnapshot) => void;
  onSelectWorkcellModule?: (moduleId: WorkcellModuleId) => void;
  onWorkcellModuleLanded?: (moduleId: WorkcellModuleId) => void;
  onContextLost?: () => void;
}

export interface RobotStageInitOptions {
  container: HTMLDivElement;
  initialTheme: Theme;
  initialMode?: RobotStageMode;
  tier: RobotTier;
  routeVariant: StageRouteVariant;
  reducedMotion: boolean;
  callbacks: RobotStageCallbacks;
}

type ChoreoStage =
  | 'IDLE'
  | 'ALIGN'
  | 'DESCEND'
  | 'GRASP'
  | 'LIFT'
  | 'CARRY'
  | 'PLACE'
  | 'RELEASE'
  | 'INSPECTING'
  | 'RET_PICK'
  | 'RET_CARRY'
  | 'RET_PLACE';

interface ThemeRigPalette {
  keyColor: THREE.Color;
  keyIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  fillColor: THREE.Color;
  fillIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  envIntensity: number;
  shadowOpacity: number;
  exposure: number;
  latticePrimary: THREE.Color;
  latticeSecondary: THREE.Color;
  latticeLineOpacity: number;
  latticeDotOpacity: number;
  plinthRingColor: THREE.Color;
  plinthBodyColor: THREE.Color;
}

interface LatticeNode {
  x0: number;
  z0: number;
  y0: number;
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
  isPrimary: boolean;
}

const ROBOT_GLB_URL = '/models/robot-arm-v1.opt.glb';
const WORKCELL_GLB_URL = '/models/workcell-env-v1.opt.glb';
const DRACO_DECODER_PATH = '/draco/';

const THEME_TRANSITION_SECONDS = 0.3;
const BOOT_UNFOLD_SECONDS = 0.7;
const MOBILE_BREAKPOINT = 768;

// Carbon 3K twill links, Anodized Titanium-Gunmetal brackets/covers, and Burnished Titanium-Gold accents
// (Blender procedural Base Color / Roughness shader nodes do not serialize into glTF constants)
const CARBON_3K_MATS = new Set([
  'mat_01_Base_Static_v2',
  'mat_04_UpperArm_Link_v2',
  'mat_06_Forearm_Link_v2',
  'mat_24_Gripper_BaseMount_v2',
  'mat_30_Gripper_TopShroud_v2',
]);

const TITANIUM_GUNMETAL_MATS = new Set([
  'mat_02_Base_Turntable_v2',
  'mat_03_Shoulder_UBracket_v2',
  'mat_03B_Shoulder_ServiceCover_v2',
  'mat_04B_UpperArm_Cover_v2',
  'mat_05_Elbow_Bracket_v2',
  'mat_06B_Forearm_Cover_v2',
  'mat_07_Wrist_Pitch_Mount_v2',
  'mat_31_Gripper_LowerBelly_v2',
  'mat_25_Gripper_Gear_Master_v2',
]);

const BURNISHED_GOLD_MATS = new Set([
  'mat_09_Joint_AccentCap_v2',
  'mat_23_J1_Labyrinth_Ring_v2',
  'mat_28L_Gripper_JawCarrier_L_v2',
  'mat_28R_Gripper_JawCarrier_R_v2',
]);

const WORKCELL_MODULE_IDS: readonly WorkcellModuleId[] = [
  'about',
  'robot',
  'projects',
  'skills',
  'contact',
];

const WORKCELL_CONVEYOR_SPAN = 0.56;
const WORKCELL_BOX_SPACING = WORKCELL_CONVEYOR_SPAN / WORKCELL_MODULE_IDS.length;

// Calibrated 4-DOF workcell waypoints matching WorkcellCanvas.tsx
const WORKCELL_HOME_Q: Joint4 = [0.0, -0.1, 0.16, 0.36];
const Q_PRE_PICK = solveIk4Dof([CONVEYOR_X, PICKUP_Y, 0.114], 28.0);
const Q_PICK = solveIk4Dof([CONVEYOR_X, PICKUP_Y, 0.05], 26.0);
const Q_LIFT = solveIk4Dof([CONVEYOR_X, PICKUP_Y, 0.125], 25.0);
const Q_ABOVE_PAD = solveIk4Dof([INSPECTION_PAD_X, INSPECTION_PAD_Y, 0.106], 26.0);
const Q_PLACE = solveIk4Dof([INSPECTION_PAD_X, INSPECTION_PAD_Y, 0.025], 28.0);
const Q_RETREAT = solveIk4Dof([INSPECTION_PAD_X, INSPECTION_PAD_Y, 0.106], 26.0);

// Verified front-left studio framing for Workcell v2 (360° enclosed architectural room)
const WORKCELL_CAM_HERO_DESKTOP_POS = blToGl(-0.43, -0.4, 0.3);
const WORKCELL_CAM_HERO_DESKTOP_LOOK = blToGl(0.085, -0.015, 0.085);
const WORKCELL_CAM_HERO_MOBILE_POS = blToGl(-0.56, -0.52, 0.38);
const WORKCELL_CAM_HERO_MOBILE_LOOK = blToGl(0.08, -0.02, 0.075);
const WORKCELL_CAM_INSPECT_DESKTOP_POS = blToGl(-0.36, -0.42, 0.26);
const WORKCELL_CAM_INSPECT_DESKTOP_LOOK = blToGl(0.18, -0.02, 0.065);
const WORKCELL_CAM_INSPECT_MOBILE_POS = blToGl(-0.42, -0.44, 0.34);
const WORKCELL_CAM_INSPECT_MOBILE_LOOK = blToGl(0.08, -0.09, 0.03);
const WORKCELL_CAM_AI_POS = blToGl(-0.38, -0.36, 0.3);
const WORKCELL_CAM_AI_LOOK = blToGl(0.14, 0.0, 0.12);

// Interior safe clamp box inside Studio_Cyclorama (X ∈ [-1.40, +0.52], Y ∈ [-0.056, 1.08], Z ∈ [-0.56, 1.32])
const ROOM_CAM_MIN_X = -1.22;
const ROOM_CAM_MAX_X = 0.43;
const ROOM_CAM_MIN_Y = 0.06;
const ROOM_CAM_MAX_Y = 0.96;
const ROOM_CAM_MIN_Z = -0.47;
const ROOM_CAM_MAX_Z = 1.18;

// Stealth Carbon × Burnished Titanium-Gold calibrated studio lighting palettes
const THEME_PALETTES: Record<Theme | 'darkLab', ThemeRigPalette> = {
  light: {
    keyColor: new THREE.Color('#fff9f0'),
    keyIntensity: 2.25,
    rimColor: new THREE.Color('#d8f0ee'),
    rimIntensity: 1.65,
    fillColor: new THREE.Color('#fff3e2'),
    fillIntensity: 1.1,
    hemiSky: new THREE.Color('#fffbf4'),
    hemiGround: new THREE.Color('#dfd7c7'),
    hemiIntensity: 1.02,
    envIntensity: 1.18,
    shadowOpacity: 0.13,
    exposure: 1.08,
    latticePrimary: new THREE.Color('#c85233'),
    latticeSecondary: new THREE.Color('#0e5655'),
    latticeLineOpacity: 0.12,
    latticeDotOpacity: 0.34,
    plinthRingColor: new THREE.Color('#0e5655'),
    plinthBodyColor: new THREE.Color('#cfc8b8'),
  },
  dark: {
    keyColor: new THREE.Color('#fff6ec'),
    keyIntensity: 2.1,
    rimColor: new THREE.Color('#7ce3dd'),
    rimIntensity: 2.15,
    fillColor: new THREE.Color('#e89c78'),
    fillIntensity: 0.95,
    hemiSky: new THREE.Color('#a6d0d4'),
    hemiGround: new THREE.Color('#1c2725'),
    hemiIntensity: 0.95,
    envIntensity: 1.18,
    shadowOpacity: 0.3,
    exposure: 1.06,
    latticePrimary: new THREE.Color('#f07852'),
    latticeSecondary: new THREE.Color('#71c9c2'),
    latticeLineOpacity: 0.18,
    latticeDotOpacity: 0.44,
    plinthRingColor: new THREE.Color('#48a9a3'),
    plinthBodyColor: new THREE.Color('#141c1a'),
  },
  darkLab: {
    keyColor: new THREE.Color('#fff6ec'),
    keyIntensity: 2.35,
    rimColor: new THREE.Color('#66e4ff'),
    rimIntensity: 2.8,
    fillColor: new THREE.Color('#ff9848'),
    fillIntensity: 1.45,
    // Folded static interior PointLights into hemisphere + PMREM environment lighting
    hemiSky: new THREE.Color('#b6d2ff'),
    hemiGround: new THREE.Color('#2a3648'),
    hemiIntensity: 1.48,
    envIntensity: 1.58,
    shadowOpacity: 0.36,
    exposure: 1.12,
    latticePrimary: new THREE.Color('#f07852'),
    latticeSecondary: new THREE.Color('#5ce1ff'),
    latticeLineOpacity: 0.24,
    latticeDotOpacity: 0.52,
    plinthRingColor: new THREE.Color('#5ce1ff'),
    plinthBodyColor: new THREE.Color('#12181c'),
  },
};

const LED_CYAN = new THREE.Color('#46e0f0');
const LED_BRIGHT_CYAN = new THREE.Color('#5ce1ff');
const LED_AMBER = new THREE.Color('#ff9632');
const LED_PEDESTAL_AMBER = new THREE.Color('#fa7014');
const WORKFLOW_RIM_CYAN = new THREE.Color('#5ce1ff');

/** Soft radial-gradient alphaMap for Mode A pedestal ambient-occlusion contact shadow */
function createContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.42, '#d8d8d8');
  grad.addColorStop(0.68, '#666666');
  grad.addColorStop(0.88, '#161616');
  grad.addColorStop(1.0, '#000000');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function wrapConveyorY(y: number): number {
  const half = WORKCELL_CONVEYOR_SPAN * 0.5;
  return (((y + half) % WORKCELL_CONVEYOR_SPAN) + WORKCELL_CONVEYOR_SPAN) % WORKCELL_CONVEYOR_SPAN - half;
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate physically uniform box-projected UV coordinates for SolidWorks CAD meshes
 * exported without TEXCOORD_0 so procedural 3K carbon-fiber maps render crisply on every face.
 */
function ensureBoxProjectedUVs(geometry: THREE.BufferGeometry, metersPerTile = 0.0095): void {
  if (geometry.getAttribute('uv')) return;
  const pos = geometry.getAttribute('position');
  if (!pos) return;

  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const norm = geometry.getAttribute('normal');
  const count = pos.count;
  const uvs = new Float32Array(count * 2);
  const invScale = 1 / metersPerTile;

  for (let i = 0; i < count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = norm ? Math.abs(norm.getX(i)) : 0;
    const ay = norm ? Math.abs(norm.getY(i)) : 1;
    const az = norm ? Math.abs(norm.getZ(i)) : 0;

    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) {
      u = z * invScale;
      v = y * invScale;
    } else if (ay >= ax && ay >= az) {
      u = x * invScale;
      v = z * invScale;
    } else {
      u = x * invScale;
      v = y * invScale;
    }

    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Generate a lightweight seamless 128×128 3K 2×2 diagonal twill carbon-fiber weave texture set
 * (albedo colorMap + bump + micro-roughness) so Stealth Carbon links visibly show real woven
 * carbon-fiber grain and anisotropic sheen in Three.js.
 */
function createCarbonFiberTextures(maxAnisotropy: number): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;

  const size = 128;
  const cells = 8; // 2 full 4×4 twill repeats across 128 px
  const cellPx = size / cells;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  if (!cCtx || !bCtx || !rCtx) return null;

  cCtx.fillStyle = '#0d1015';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#141414';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, size, size);

  for (let row = 0; row < cells; row += 1) {
    for (let col = 0; col < cells; col += 1) {
      const x = col * cellPx;
      const y = row * cellPx;
      const isWarp = (col + row) % 4 < 2;

      // Albedo twill weave gradient: alternating dark-charcoal warp & satin-slate weft tows
      const cGrad = isWarp
        ? cCtx.createLinearGradient(x, y, x + cellPx, y)
        : cCtx.createLinearGradient(x, y, x, y + cellPx);
      if (isWarp) {
        cGrad.addColorStop(0.0, '#12161d');
        cGrad.addColorStop(0.28, '#232a35');
        cGrad.addColorStop(0.5, '#343e4e');
        cGrad.addColorStop(0.72, '#232a35');
        cGrad.addColorStop(1.0, '#12161d');
      } else {
        cGrad.addColorStop(0.0, '#0f1318');
        cGrad.addColorStop(0.28, '#1a2028');
        cGrad.addColorStop(0.5, '#252d39');
        cGrad.addColorStop(0.72, '#1a2028');
        cGrad.addColorStop(1.0, '#0f1318');
      }
      cCtx.fillStyle = cGrad;
      cCtx.fillRect(x + 1, y + 1, cellPx - 2, cellPx - 2);

      // Subtle micro-filament highlights inside each woven tow
      cCtx.strokeStyle = isWarp ? 'rgba(180,200,225,0.12)' : 'rgba(140,165,195,0.08)';
      cCtx.lineWidth = 1;
      for (let s = 3; s < cellPx - 2; s += 4) {
        cCtx.beginPath();
        if (isWarp) {
          cCtx.moveTo(x + 1, y + s);
          cCtx.lineTo(x + cellPx - 1, y + s);
        } else {
          cCtx.moveTo(x + s, y + 1);
          cCtx.lineTo(x + s, y + cellPx - 1);
        }
        cCtx.stroke();
      }

      // Bump gradient gives each fiber tow a smooth crowned ridge with dark interstitial shadow
      const bGrad = isWarp
        ? bCtx.createLinearGradient(x, y, x + cellPx, y)
        : bCtx.createLinearGradient(x, y, x, y + cellPx);
      bGrad.addColorStop(0.0, '#222222');
      bGrad.addColorStop(0.22, '#9a9a9a');
      bGrad.addColorStop(0.5, '#f2f2f2');
      bGrad.addColorStop(0.78, '#9a9a9a');
      bGrad.addColorStop(1.0, '#222222');

      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x + 1, y + 1, cellPx - 2, cellPx - 2);

      // Alternating anisotropic roughness sheen between warp & weft tows (approx 0.22..0.50)
      rCtx.fillStyle = isWarp ? '#3d3d3d' : '#6c6c6c';
      rCtx.fillRect(x + 1, y + 1, cellPx - 2, cellPx - 2);
      rCtx.strokeStyle = '#929292';
      rCtx.lineWidth = 1;
      rCtx.strokeRect(x + 0.5, y + 0.5, cellPx - 1, cellPx - 1);
    }
  }

  const configureTex = (canvas: HTMLCanvasElement, isColor = false): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    // Physical millimeter tile scale is baked directly into ensureBoxProjectedUVs()
    tex.repeat.set(1, 1);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  return {
    colorMap: configureTex(colorCanvas, true),
    bumpMap: configureTex(bumpCanvas, false),
    roughnessMap: configureTex(roughCanvas, false),
  };
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const renderable = obj as THREE.Mesh | THREE.Line | THREE.Points;
    if (renderable.geometry) {
      geometries.add(renderable.geometry);
    }
    const matProp = renderable.material;
    if (matProp) {
      const list = Array.isArray(matProp) ? matProp : [matProp];
      for (const m of list) {
        materials.add(m);
        for (const value of Object.values(m)) {
          if (value instanceof THREE.Texture) {
            textures.add(value);
          }
        }
      }
    }
  });

  for (const tex of textures) {
    const img = tex.image;
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      img.close();
    }
    tex.dispose();
  }
  for (const mat of materials) mat.dispose();
  for (const geo of geometries) geo.dispose();
}

const ANIMATED_WORKCELL_PREFIXES = [
  'Portfolio_Box_',
  'Conveyor_Slats_Group',
  'Pad_HoloRing_',
  'Conveyor_Chevron_',
  'Pad_Laser',
  'Pickup_Laser',
  'EStop_',
];

const ANIMATED_WORKCELL_EXACT = new Set([
  'Inspection_Hologram_Cone',
  'Monitor_LiveScanBar',
  'Monitor_ScanBar',
  'PSU_LiveScanBar',
  'Robot_Pedestal_LED',
  'Gripper_StatusLED_Bar',
  'Inspection_Pad_Ring',
  'Inspection_Pad_Lens',
  'Portal_NegY_BeaconLED',
  'Portal_PosY_BeaconLED',
]);

function isAnimatedWorkcellNodeName(name: string): boolean {
  if (!name) return false;
  if (ANIMATED_WORKCELL_EXACT.has(name)) return true;
  for (let i = 0; i < ANIMATED_WORKCELL_PREFIXES.length; i += 1) {
    if (name.startsWith(ANIMATED_WORKCELL_PREFIXES[i])) return true;
  }
  return false;
}

function shouldKeepDoubleSide(meshName: string, matName: string): boolean {
  return (
    meshName.includes('Decal') ||
    meshName.includes('Hologram') ||
    meshName.includes('HoloRing') ||
    meshName.includes('Laser') ||
    meshName.includes('Ring') ||
    meshName.includes('Grid') ||
    meshName.includes('Reticle') ||
    meshName.includes('InnerGlow') ||
    meshName.includes('ScanBar') ||
    matName.includes('Decal') ||
    matName.includes('Hologram') ||
    matName.includes('Glass') ||
    matName.includes('Acrylic') ||
    matName.includes('InnerGlow') ||
    matName.includes('ScanBar')
  );
}

function downgradePhysicalToStandard(
  mat: THREE.MeshPhysicalMaterial
): THREE.MeshStandardMaterial {
  const std = new THREE.MeshStandardMaterial({
    name: mat.name,
    color: mat.color.clone(),
    map: mat.map,
    normalMap: mat.normalMap,
    normalScale: mat.normalScale.clone(),
    roughness: mat.roughness,
    roughnessMap: mat.roughnessMap,
    metalness: mat.metalness,
    metalnessMap: mat.metalnessMap,
    emissive: mat.emissive.clone(),
    emissiveMap: mat.emissiveMap,
    emissiveIntensity: mat.emissiveIntensity,
    alphaMap: mat.alphaMap,
    aoMap: mat.aoMap,
    aoMapIntensity: mat.aoMapIntensity,
    bumpMap: mat.bumpMap,
    bumpScale: mat.bumpScale,
    transparent: mat.transparent,
    opacity: mat.opacity,
    alphaTest: mat.alphaTest,
    depthWrite: mat.depthWrite,
    depthTest: mat.depthTest,
    side: mat.side,
    envMapIntensity: mat.envMapIntensity,
    vertexColors: mat.vertexColors,
    polygonOffset: mat.polygonOffset,
    polygonOffsetFactor: mat.polygonOffsetFactor,
    polygonOffsetUnits: mat.polygonOffsetUnits,
  });
  return std;
}

function mergeMeshesByMaterial(
  root: THREE.Object3D,
  options: {
    skipNode?: (obj: THREE.Object3D) => boolean;
    castShadow: boolean;
    receiveShadow: boolean;
    namePrefix: string;
  }
): number {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  const skipCache = new WeakMap<THREE.Object3D, boolean>();

  const isSkippedSubtree = (obj: THREE.Object3D): boolean => {
    const cached = skipCache.get(obj);
    if (cached !== undefined) return cached;
    let cur: THREE.Object3D | null = obj;
    let skip = false;
    while (cur && cur !== root) {
      if (options.skipNode?.(cur)) {
        skip = true;
        break;
      }
      cur = cur.parent;
    }
    skipCache.set(obj, skip);
    return skip;
  };

  root.traverse((obj) => {
    if (obj === root || !(obj instanceof THREE.Mesh)) return;
    if (Array.isArray(obj.material) || !obj.material || !obj.geometry) return;
    if (!obj.geometry.getAttribute('position')) return;
    if (isSkippedSubtree(obj)) return;

    const bucket = buckets.get(obj.material);
    if (bucket) {
      bucket.push(obj);
    } else {
      buckets.set(obj.material, [obj]);
    }
  });

  // Track geometries referenced by meshes outside merged buckets so we never dispose a shared geometry
  const keptGeoms = new Set<THREE.BufferGeometry>();
  const mergedMeshes = new Set<THREE.Mesh>();
  for (const meshes of buckets.values()) {
    if (meshes.length >= 2) {
      for (const m of meshes) mergedMeshes.add(m);
    }
  }
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !mergedMeshes.has(obj) && obj.geometry) {
      keptGeoms.add(obj.geometry);
    }
  });

  let mergedCount = 0;
  let bucketIdx = 0;
  for (const [mat, meshes] of buckets.entries()) {
    if (meshes.length < 2) continue;

    // Determine attributes present across EVERY mesh in this bucket (always keep position + normal)
    const firstAttrs = Object.keys(meshes[0].geometry.attributes);
    const allowedAttrs = new Set(['position', 'normal', 'uv', 'color']);
    const sharedAttrs = new Set(
      firstAttrs.filter(
        (attr) =>
          allowedAttrs.has(attr) &&
          meshes.every((m) => Boolean(m.geometry.getAttribute(attr)))
      )
    );
    sharedAttrs.add('position');
    sharedAttrs.add('normal');

    const prepared: THREE.BufferGeometry[] = [];
    for (const mesh of meshes) {
      const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      relMatrix.multiplyMatrices(invRoot, mesh.matrixWorld);
      src.applyMatrix4(relMatrix);
      if (!src.getAttribute('normal')) {
        src.computeVertexNormals();
      }
      for (const attrName of Object.keys(src.attributes)) {
        if (!sharedAttrs.has(attrName)) {
          src.deleteAttribute(attrName);
        }
      }
      prepared.push(src);
    }

    const merged = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!merged) continue;

    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.name = `${options.namePrefix}_${mat.name || bucketIdx}`;
    mergedMesh.castShadow = options.castShadow;
    mergedMesh.receiveShadow = options.receiveShadow;
    root.add(mergedMesh);

    for (const mesh of meshes) {
      mesh.parent?.remove(mesh);
      if (!keptGeoms.has(mesh.geometry)) {
        mesh.geometry.dispose();
      }
    }
    mergedCount += meshes.length;
    bucketIdx += 1;
  }

  return mergedCount;
}

const LATTICE_DOT_VERT = /* glsl */ `
  attribute vec3 aColor;
  uniform float uPixelRatio;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-mvPos.z, 0.25);
    gl_PointSize = clamp(2.8 * uPixelRatio / dist, 2.0, 9.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const LATTICE_DOT_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c) * 2.0;
    if (d > 1.0) discard;
    float alpha = (1.0 - smoothstep(0.35, 1.0, d)) * uOpacity;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;

const LATTICE_LINE_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LATTICE_LINE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.002) discard;
    gl_FragColor = vec4(vColor, vAlpha);
    #include <colorspace_fragment>
  }
`;

// GLSL Scanning Hologram Cone: smooth base-to-tip vertical fade (zero hard rim), Fresnel edge glow, upward-scrolling scanlines
const HOLOGRAM_CONE_VERT = /* glsl */ `
  varying float vHeight;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    // Inspection_Hologram_Cone local Y spans [-0.036, +0.036]
    vHeight = clamp((position.y + 0.036) / 0.072, 0.0, 1.0);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const HOLOGRAM_CONE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;

  varying float vHeight;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    // Smooth fade: crisp base lift, vanishes completely to 0 before top edge (zero hard rim)
    float baseFade = smoothstep(0.0, 0.09, vHeight);
    float topFade = pow(max(0.0, 1.0 - vHeight), 1.65);
    float verticalMask = baseFade * topFade;

    // Fresnel rim highlight
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - ndotv, 1.55);

    // Upward-scrolling horizontal scanlines + fine harmonic shimmer
    float majorScan = 0.56 + 0.44 * sin(vHeight * 54.0 - uTime * 9.5);
    float fineScan = 0.84 + 0.16 * sin(vHeight * 140.0 - uTime * 18.0);
    float sweepBand = exp(-pow((fract(vHeight - uTime * 0.48) - 0.5) * 6.5, 2.0));

    float energy = (0.34 + 0.78 * fresnel) * majorScan * fineScan + sweepBand * 0.35;
    float alpha = clamp(verticalMask * energy * uOpacity, 0.0, 0.88);
    if (alpha <= 0.002) discard;

    vec3 col = uColor * (1.05 + 0.45 * fresnel + 0.35 * sweepBand);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class RobotStageSceneController {
  private container: HTMLDivElement;
  private callbacks: RobotStageCallbacks;
  private tier: RobotTier;
  private routeVariant: StageRouteVariant;
  private reducedMotion: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmrem: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private dracoLoader: DRACOLoader;
  private gltfLoader: GLTFLoader;
  private dracoDisposed = false;

  // Procedural 3K twill carbon textures & Mode A AO shadow texture (disposed cleanly on teardown)
  private carbonColorTex: THREE.CanvasTexture | null = null;
  private carbonBumpTex: THREE.CanvasTexture | null = null;
  private carbonRoughTex: THREE.CanvasTexture | null = null;
  private contactShadowTex: THREE.CanvasTexture | null = null;

  // Lighting rig
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private fillLight: THREE.PointLight;

  // Mode B enclosed 360° room interior fills & dynamic synchronized point lights
  private workcellInteriorFill: THREE.PointLight;
  private workcellBackFill: THREE.PointLight;
  private padUplight: THREE.PointLight;
  private pickupBayLight: THREE.PointLight;

  // Stage groups
  private studioFloorGroup: THREE.Group;
  private plinthGroup: THREE.Group;
  private shadowCatcherMat: THREE.ShadowMaterial;
  private plinthBodyMat: THREE.MeshStandardMaterial;
  private plinthLedMat: THREE.MeshStandardMaterial;
  private reachRingMat: THREE.MeshBasicMaterial;
  private contactDiscMat: THREE.MeshBasicMaterial;

  // Unified Parametric Lattice (replaces NetworkBackground inside the same WebGL context)
  private latticeGroup: THREE.Group;
  private latticeNodes: LatticeNode[] = [];
  private latticeDotPos: Float32Array;
  private latticeDotCol: Float32Array;
  private latticeDotPosAttr: THREE.BufferAttribute;
  private latticeDotColAttr: THREE.BufferAttribute;
  private latticeDotMat: THREE.ShaderMaterial;
  private latticeLinePos: Float32Array;
  private latticeLineCol: Float32Array;
  private latticeLineAlpha: Float32Array;
  private latticeLinePosAttr: THREE.BufferAttribute;
  private latticeLineColAttr: THREE.BufferAttribute;
  private latticeLineAlphaAttr: THREE.BufferAttribute;
  private latticeLineGeo: THREE.BufferGeometry;
  private latticeMaxSegments: number;

  // Robot & Workcell roots
  private robotRoot: THREE.Group | null = null;
  private rig: RobotRigNodes | null = null;
  private robotLoadingPromise: Promise<void> | null = null;
  private gripperLedMat: THREE.MeshStandardMaterial | null = null;

  private workcellRoot: THREE.Group | null = null;
  private workcellLoadingPromise: Promise<void> | null = null;
  private workcellLoaded = false;
  private workcellBgColor = new THREE.Color('#06090f');
  private workcellFog = new THREE.Fog('#06090f', 2.6, 6.0);

  private boxNodes = new Map<WorkcellModuleId, THREE.Object3D>();
  private lidNodes = new Map<WorkcellModuleId, THREE.Object3D>();
  private boxPickBoxes = new Map<WorkcellModuleId, THREE.Box3>();
  private boxPickLocalBoxes = new Map<WorkcellModuleId, THREE.Box3>();
  private boxPickDirty = true;
  private baseSlotY = new Map<WorkcellModuleId, number>();
  private slatsGroup: THREE.Object3D | null = null;

  // Workcell v2 synchronized animated nodes & cloned materials
  private holoCone: THREE.Mesh | null = null;
  private holoConeMat: THREE.ShaderMaterial | null = null;
  private holoRings: { node: THREE.Object3D; mat: THREE.MeshStandardMaterial | null }[] = [];
  private padLasers: { node: THREE.Object3D; mat: THREE.MeshStandardMaterial | null }[] = [];
  private padRingMat: THREE.MeshStandardMaterial | null = null;
  private padLensMat: THREE.MeshStandardMaterial | null = null;
  private chevronMats: THREE.MeshStandardMaterial[] = [];
  private pickupLaserMats: THREE.MeshStandardMaterial[] = [];
  private portalBeaconMats: THREE.MeshStandardMaterial[] = [];
  private monitorScanBar: THREE.Object3D | null = null;
  private psuScanBar: THREE.Object3D | null = null;
  private workcellPedestalLedMat: THREE.MeshStandardMaterial | null = null;

  // AI Playground
  private aiPolicy = new GenesisReachAiController();
  private aiLoadingPromise: Promise<void> | null = null;
  private aiTargetOrb: THREE.Mesh;
  private aiTargetRing: THREE.Mesh;
  private aiActive = false;
  private aiMode: AiControlMode = 'ppo';
  private aiTargetMm: Vec3Tuple = [...DEFAULT_AI_TARGET_MM];
  private aiErrorMm = 0;
  private aiAccum = 0;

  // Editorial & Theme state
  private theme: Theme;
  private currentPalette: ThemeRigPalette;
  private mode: RobotStageMode = 'editorial';
  private scrollProgress = 0;
  private activeSection: RobotSectionId = 'hero';
  private hoverPoseKey: string | null = null;
  private accentOverrideColor = new THREE.Color('#0e5655');
  private hasAccentOverride = false;
  private pointerNormX = 0;
  private pointerNormY = 0;
  private dampedPointerX = 0;
  private dampedPointerY = 0;
  private isFinePointer = true;

  // Boot unfold & real render-gated loading pipeline
  private isReady = false;
  private loadProgress = 0;
  private loadStage: WorkcellLoadStage = 'idle';
  private robotProgress = 0;
  private workcellProgress = 0;
  private lastEmittedLoadProgress = -1;
  private workcellCompiled = false;
  private workcellCompiling = false;
  private workcellReadyToEnter = false;
  private readyFrameCount = 0;
  private bootElapsed = 0;
  private bootActive = false;

  // Current damped joint & camera state
  private currentQ: Joint4 = poseDegToRad(BOOT_FOLDED_POSE).q;
  private currentAlpha = poseDegToRad(BOOT_FOLDED_POSE).alpha;
  private currentLookAt = new THREE.Vector3(-0.145, 0.095, 0.02);
  private targetCamPos = new THREE.Vector3(0.40, 0.30, 0.72);
  private targetCamLook = new THREE.Vector3(-0.145, 0.095, 0.02);
  private userOrbiting = false;
  private userDragging = false;
  private lastInteractionMs = 0;
  private lastRaycastMs = 0;
  private workflowRimTint = 0;
  private prevShadowKey = '';
  private shadowNeedsUpdate = true;

  // Workcell state machine
  private workcellStage: ChoreoStage = 'IDLE';
  private workcellStageTime = 0;
  private workcellStageStartQ: Joint4 = [...WORKCELL_HOME_Q];
  private conveyorOffset = 0;
  private alignStartOffset = 0;
  private alignTargetOffset = 0;
  private activeModule: WorkcellModuleId | null = null;
  private queuedModule: WorkcellModuleId | null = null;
  private hoveredWorkcellId: WorkcellModuleId | null = null;
  private landedNotifiedId: WorkcellModuleId | null = null;
  private lidOpenAmount = 0;
  private laserBeamAmount = 0;
  private instantMode = false;
  private workcellPhaseLabel = 'IDLE';

  // Raycaster
  private raycaster = new THREE.Raycaster();
  private rayPointer = new THREE.Vector2();

  // Loop & performance tracking
  private disposed = false;
  private contextLost = false;
  private externalPaused = false;
  private rafId = 0;
  private prevTime = 0;
  private lastRenderMs = 0;
  private elapsed = 0;
  private telemetryAccum = 0;
  private latticeAccum = 0;
  private lastTelemetrySig = '';
  private lastLatticePaletteKey = '';
  private fpsSmooth = 60;
  private slowFrameSeconds = 0;
  private shadowDowngraded = false;
  private viewportWidth = 1280;
  private viewportHeight = 720;
  private resizeObserver: ResizeObserver;

  // Reusable scratch vectors & colors (zero per-frame allocations)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpRayHit = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpLedColor = new THREE.Color('#46e0f0');

  constructor(options: RobotStageInitOptions) {
    this.container = options.container;
    this.callbacks = options.callbacks;
    this.tier = options.tier;
    this.routeVariant = options.routeVariant;
    this.reducedMotion = options.reducedMotion;
    this.theme = options.initialTheme;
    this.mode = options.initialMode ?? 'editorial';
    this.isFinePointer =
      typeof window !== 'undefined' ? window.matchMedia('(pointer: fine)').matches : true;

    const initPal = this.mode === 'workcell' ? THEME_PALETTES.darkLab : THEME_PALETTES[this.theme];

    WORKCELL_MODULE_IDS.forEach((id, idx) => {
      this.baseSlotY.set(id, -0.224 + idx * WORKCELL_BOX_SPACING);
    });

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initPal.exposure;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setClearColor(0x000000, 0);

    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.appendChild(canvas);

    // Generate procedural 3K diagonal twill carbon-fiber textures
    const carbonTex = createCarbonFiberTextures(this.renderer.capabilities.getMaxAnisotropy());
    if (carbonTex) {
      this.carbonColorTex = carbonTex.colorMap;
      this.carbonBumpTex = carbonTex.bumpMap;
      this.carbonRoughTex = carbonTex.roughnessMap;
    }

    // 2. Scene, Camera, Controls
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.01, 20);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.24;
    this.controls.maxDistance = 0.92;
    this.controls.maxPolarAngle = 1.46;
    this.controls.target.copy(this.currentLookAt);
    this.controls.enabled = false;
    this.controls.addEventListener('start', this.onControlsStart);
    this.controls.addEventListener('end', this.onControlsEnd);

    // 3. PMREM / RoomEnvironment IBL
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envRenderTarget = this.pmrem.fromScene(room, 0.04);
    room.dispose();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = initPal.envIntensity;

    // 4. Dual-Theme Studio Lighting Rig
    const pal = initPal;
    this.currentPalette = this.clonePalette(pal);

    this.hemiLight = new THREE.HemisphereLight(pal.hemiSky, pal.hemiGround, pal.hemiIntensity);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(pal.keyColor, pal.keyIntensity);
    this.keyLight.position.set(1.4, 2.2, 1.6);
    this.keyLight.castShadow = true;
    const shadowSize = this.tier === 'tier1' ? 1024 : 512;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.near = 0.1;
    this.keyLight.shadow.camera.far = 5.0;
    const d = 0.58;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.004;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(pal.rimColor, pal.rimIntensity);
    this.rimLight.position.set(-1.55, 1.35, -1.35);
    this.scene.add(this.rimLight);

    this.fillLight = new THREE.PointLight(pal.fillColor, pal.fillIntensity, 2.4);
    this.fillLight.position.set(-0.42, 0.36, 0.78);
    this.scene.add(this.fillLight);

    // 4b. Static interior PointLights folded into HemisphereLight + PMREM envMapIntensity (disabled for zero shader cost)
    this.workcellInteriorFill = new THREE.PointLight('#c4dcff', 0, 3.6, 1.4);
    this.workcellInteriorFill.visible = false;
    blToGl(-0.48, -0.32, 0.62, this.workcellInteriorFill.position);
    this.scene.add(this.workcellInteriorFill);

    this.workcellBackFill = new THREE.PointLight('#d8e6ff', 0, 3.2, 1.4);
    this.workcellBackFill.visible = false;
    blToGl(-0.08, 0.36, 0.48, this.workcellBackFill.position);
    this.scene.add(this.workcellBackFill);

    this.padUplight = new THREE.PointLight('#5ce1ff', 0, 0.45, 1.8);
    this.padUplight.visible = false;
    blToGl(INSPECTION_PAD_X, INSPECTION_PAD_Y, 0.055, this.padUplight.position);
    this.scene.add(this.padUplight);

    this.pickupBayLight = new THREE.PointLight('#ff9440', 0, 0.5, 1.8);
    this.pickupBayLight.visible = false;
    blToGl(CONVEYOR_X, PICKUP_Y, 0.11, this.pickupBayLight.position);
    this.scene.add(this.pickupBayLight);

    // 5. Mode A Studio Floor, Subtle Technical Plinth & Workspace Reach Rings
    this.studioFloorGroup = new THREE.Group();
    this.scene.add(this.studioFloorGroup);

    this.shadowCatcherMat = new THREE.ShadowMaterial({
      opacity: pal.shadowOpacity,
    });
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), this.shadowCatcherMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.0005;
    shadowPlane.receiveShadow = true;
    this.studioFloorGroup.add(shadowPlane);

    // Soft radial-gradient AO contact shadow under Mode A pedestal
    this.contactShadowTex = createContactShadowTexture();
    this.contactDiscMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      alphaMap: this.contactShadowTex,
      transparent: true,
      opacity: this.theme === 'light' ? 0.26 : 0.48,
      depthWrite: false,
    });
    const contactDisc = new THREE.Mesh(new THREE.CircleGeometry(0.145, 48), this.contactDiscMat);
    contactDisc.rotation.x = -Math.PI / 2;
    contactDisc.position.y = -0.0002;
    this.studioFloorGroup.add(contactDisc);

    this.plinthGroup = new THREE.Group();
    this.studioFloorGroup.add(this.plinthGroup);

    this.plinthBodyMat = new THREE.MeshStandardMaterial({
      color: pal.plinthBodyColor,
      metalness: 0.35,
      roughness: 0.42,
    });
    const plinthCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.098, 0.106, 0.009, 64),
      this.plinthBodyMat
    );
    plinthCylinder.position.y = -0.0045;
    plinthCylinder.receiveShadow = true;
    this.plinthGroup.add(plinthCylinder);

    this.plinthLedMat = new THREE.MeshStandardMaterial({
      color: pal.plinthRingColor,
      emissive: pal.plinthRingColor,
      emissiveIntensity: this.theme === 'light' ? 0.48 : 0.7,
      roughness: 0.25,
      metalness: 0.1,
    });
    const plinthRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.0985, 0.0012, 12, 72),
      this.plinthLedMat
    );
    plinthRing.rotation.x = Math.PI / 2;
    plinthRing.position.y = 0.0001;
    this.plinthGroup.add(plinthRing);

    this.reachRingMat = new THREE.MeshBasicMaterial({
      color: pal.latticeSecondary,
      transparent: true,
      opacity: this.theme === 'light' ? 0.11 : 0.15,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerReachRing = new THREE.Mesh(
      new THREE.RingGeometry(WORKSPACE_R_MIN - 0.0006, WORKSPACE_R_MIN + 0.0006, 64),
      this.reachRingMat
    );
    innerReachRing.rotation.x = -Math.PI / 2;
    innerReachRing.position.y = 0.0004;
    this.plinthGroup.add(innerReachRing);

    const outerReachRing = new THREE.Mesh(
      new THREE.RingGeometry(WORKSPACE_R_MAX - 0.0006, WORKSPACE_R_MAX + 0.0006, 72),
      this.reachRingMat
    );
    outerReachRing.rotation.x = -Math.PI / 2;
    outerReachRing.position.y = 0.0004;
    this.plinthGroup.add(outerReachRing);

    // 6. Unified Parametric Lattice Floor (replaces NetworkBackground in 1 WebGL context)
    this.latticeGroup = new THREE.Group();
    this.scene.add(this.latticeGroup);

    const cols = this.tier === 'tier2' ? 6 : 7;
    const rows = this.tier === 'tier2' ? 6 : 7;
    const rng = createSeededRng(0x4d415253);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const nx = cols > 1 ? c / (cols - 1) - 0.5 : 0;
        const nz = rows > 1 ? r / (rows - 1) - 0.5 : 0;
        const jx = (rng() - 0.5) * (0.65 / cols);
        const jz = (rng() - 0.5) * (0.65 / rows);
        const x0 = (nx + jx) * 1.55;
        const z0 = (nz + jz) * 1.55;
        const y0 = -0.014 + (rng() - 0.5) * 0.025;
        this.latticeNodes.push({
          x0,
          y0,
          z0,
          x: x0,
          y: y0,
          z: z0,
          phase: rng() * Math.PI * 2,
          speed: 0.35 + rng() * 0.35,
          isPrimary: rng() < 0.65,
        });
      }
    }

    const nodeCount = this.latticeNodes.length;
    this.latticeMaxSegments = this.tier === 'tier2' ? 96 : 140;
    this.latticeDotPos = new Float32Array(nodeCount * 3);
    this.latticeDotCol = new Float32Array(nodeCount * 3);
    this.latticeDotPosAttr = new THREE.BufferAttribute(this.latticeDotPos, 3);
    this.latticeDotColAttr = new THREE.BufferAttribute(this.latticeDotCol, 3);

    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', this.latticeDotPosAttr);
    dotGeo.setAttribute('aColor', this.latticeDotColAttr);

    this.latticeDotMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPixelRatio: { value: this.getTargetPixelRatio() },
        uOpacity: { value: pal.latticeDotOpacity },
      },
      vertexShader: LATTICE_DOT_VERT,
      fragmentShader: LATTICE_DOT_FRAG,
    });
    const latticePoints = new THREE.Points(dotGeo, this.latticeDotMat);
    latticePoints.frustumCulled = false;
    this.latticeGroup.add(latticePoints);

    this.latticeLinePos = new Float32Array(this.latticeMaxSegments * 6);
    this.latticeLineCol = new Float32Array(this.latticeMaxSegments * 6);
    this.latticeLineAlpha = new Float32Array(this.latticeMaxSegments * 2);
    this.latticeLinePosAttr = new THREE.BufferAttribute(this.latticeLinePos, 3);
    this.latticeLineColAttr = new THREE.BufferAttribute(this.latticeLineCol, 3);
    this.latticeLineAlphaAttr = new THREE.BufferAttribute(this.latticeLineAlpha, 1);

    this.latticeLineGeo = new THREE.BufferGeometry();
    this.latticeLineGeo.setAttribute('position', this.latticeLinePosAttr);
    this.latticeLineGeo.setAttribute('aColor', this.latticeLineColAttr);
    this.latticeLineGeo.setAttribute('aAlpha', this.latticeLineAlphaAttr);
    this.latticeLineGeo.setDrawRange(0, 0);

    const lineMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: LATTICE_LINE_VERT,
      fragmentShader: LATTICE_LINE_FRAG,
    });
    const latticeLines = new THREE.LineSegments(this.latticeLineGeo, lineMat);
    latticeLines.frustumCulled = false;
    this.latticeGroup.add(latticeLines);

    // 7. AI Playground Target Sphere & Halo Ring
    this.aiTargetOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 20, 20),
      new THREE.MeshStandardMaterial({
        color: '#ff3b30',
        emissive: '#ff2a1f',
        emissiveIntensity: 1.9,
        roughness: 0.22,
      })
    );
    this.aiTargetOrb.visible = false;
    this.scene.add(this.aiTargetOrb);

    this.aiTargetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.015, 0.0185, 32),
      new THREE.MeshBasicMaterial({
        color: '#71c9c2',
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.aiTargetRing.visible = false;
    this.scene.add(this.aiTargetRing);

    // 8. GLTF + Draco Loader (worker limit capped to 2; disposed after both GLBs load)
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
    this.dracoLoader.setWorkerLimit(2);
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    // 9. Observers & Listeners
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();

    if (this.mode === 'workcell') {
      this.bootActive = false;
      const isMobile = this.viewportWidth < MOBILE_BREAKPOINT;
      const startPos = isMobile ? WORKCELL_CAM_HERO_MOBILE_POS : WORKCELL_CAM_HERO_DESKTOP_POS;
      const startLook = isMobile ? WORKCELL_CAM_HERO_MOBILE_LOOK : WORKCELL_CAM_HERO_DESKTOP_LOOK;
      this.camera.position.copy(startPos);
      this.currentLookAt.copy(startLook);
      this.targetCamPos.copy(startPos);
      this.targetCamLook.copy(startLook);
      this.controls.target.copy(startLook);
      this.camera.fov = 37;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.currentLookAt);
      this.controls.update();
    } else {
      const initialHeroCam =
        this.viewportWidth < MOBILE_BREAKPOINT
          ? SECTION_KEYFRAMES.hero.mobile
          : SECTION_KEYFRAMES.hero.desktop;
      this.camera.position.set(...initialHeroCam.position);
      this.currentLookAt.set(...initialHeroCam.lookAt);
      this.targetCamPos.set(...initialHeroCam.position);
      this.targetCamLook.set(...initialHeroCam.lookAt);
      this.camera.fov = initialHeroCam.fov ?? 34;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(this.currentLookAt);
    }

    window.addEventListener('pointermove', this.onWindowPointerMove, { passive: true });
    window.addEventListener('blur', this.onPointerReset);
    document.addEventListener('mouseleave', this.onPointerReset);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    canvas.addEventListener('pointerdown', this.onCanvasPointerDown, { passive: true });
    window.addEventListener('pointerup', this.onCanvasPointerUp, { passive: true });
    canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    canvas.addEventListener('click', this.onCanvasClick);
    canvas.addEventListener('webglcontextlost', this.onWebglContextLost);
    canvas.addEventListener('webglcontextrestored', this.onWebglContextRestored);

    this.syncVisibilityForState();
    this.updateLatticeGeometry(0);

    if (this.mode === 'workcell') {
      this.loadStage = 'robot';
      this.emitTelemetry(true);
      void Promise.all([this.ensureRobotLoaded(), this.ensureWorkcellLoaded()]);
    } else if (this.routeVariant === 'editorial') {
      this.loadStage = 'robot';
      void this.ensureRobotLoaded();
    } else {
      this.isReady = true;
      this.robotProgress = 1;
      this.loadProgress = 1;
      this.loadStage = 'ready';
      this.emitTelemetry(true);
    }

    this.prevTime = performance.now();
    this.startLoop();
  }

  private clonePalette(p: ThemeRigPalette): ThemeRigPalette {
    return {
      keyColor: p.keyColor.clone(),
      keyIntensity: p.keyIntensity,
      rimColor: p.rimColor.clone(),
      rimIntensity: p.rimIntensity,
      fillColor: p.fillColor.clone(),
      fillIntensity: p.fillIntensity,
      hemiSky: p.hemiSky.clone(),
      hemiGround: p.hemiGround.clone(),
      hemiIntensity: p.hemiIntensity,
      envIntensity: p.envIntensity,
      shadowOpacity: p.shadowOpacity,
      exposure: p.exposure,
      latticePrimary: p.latticePrimary.clone(),
      latticeSecondary: p.latticeSecondary.clone(),
      latticeLineOpacity: p.latticeLineOpacity,
      latticeDotOpacity: p.latticeDotOpacity,
      plinthRingColor: p.plinthRingColor.clone(),
      plinthBodyColor: p.plinthBodyColor.clone(),
    };
  }

  private getTargetPixelRatio(): number {
    const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const maxDpr = this.viewportWidth < MOBILE_BREAKPOINT || this.tier !== 'tier1' ? 1.0 : 1.25;
    return Math.min(raw, maxDpr);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 1));
    this.viewportWidth = w;
    this.viewportHeight = h;

    const dpr = this.getTargetPixelRatio();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.latticeDotMat.uniforms.uPixelRatio.value = dpr;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private syncVisibilityForState(): void {
    const isWorkcell = this.mode === 'workcell';
    const showEditorialArm = !isWorkcell && this.routeVariant === 'editorial';

    this.studioFloorGroup.visible = showEditorialArm;
    this.plinthGroup.visible = showEditorialArm;
    this.latticeGroup.visible = !isWorkcell;

    if (this.robotRoot) {
      this.robotRoot.visible = isWorkcell || showEditorialArm;
    }
    if (this.workcellRoot) {
      this.workcellRoot.visible = isWorkcell;
    }

    this.aiTargetOrb.visible = isWorkcell && this.aiActive;
    this.aiTargetRing.visible = isWorkcell && this.aiActive;
    this.controls.enabled = isWorkcell;

    // Mode A uses true 3-point front-left soft fill; Mode B restores calibrated workcell fill position
    if (isWorkcell) {
      this.fillLight.position.set(0.35, 0.28, 0.48);
    } else {
      this.fillLight.position.set(-0.42, 0.36, 0.78);
    }

    // Static interior PointLights remain folded into HemisphereLight + PMREM environment lighting
    this.workcellInteriorFill.intensity = 0;
    this.workcellInteriorFill.visible = false;
    this.workcellBackFill.intensity = 0;
    this.workcellBackFill.visible = false;
    if (!isWorkcell) {
      this.padUplight.intensity = 0;
      this.padUplight.visible = false;
      this.pickupBayLight.intensity = 0;
      this.pickupBayLight.visible = false;
    }

    this.shadowNeedsUpdate = true;

    if (isWorkcell) {
      this.scene.background = this.workcellBgColor;
      this.scene.fog = this.workcellFog;
      this.renderer.setClearColor(this.workcellBgColor, 1);
    } else {
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
    }
  }

  private enhanceRobotMaterials(root: THREE.Object3D): void {
    const patchedMats = new Set<THREE.Material>();

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const isDecalOrLed =
        obj.name.includes('Decal') || obj.name.includes('StatusLED');
      obj.castShadow = !isDecalOrLed;
      obj.receiveShadow = !obj.name.includes('StatusLED');

      // Generate physically uniform box-projected UVs on SolidWorks meshes lacking TEXCOORD_0
      if (!isDecalOrLed && obj.geometry) {
        ensureBoxProjectedUVs(obj.geometry, 0.0095);
      }

      const matList = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of matList) {
        if (!(m instanceof THREE.MeshStandardMaterial) || patchedMats.has(m)) continue;
        patchedMats.add(m);

        const baseName = m.name.replace(/\.\d+$/, '');
        if (CARBON_3K_MATS.has(baseName)) {
          // Deep Stealth Carbon 3K woven links (visible albedo twill + crowned bump + anisotropic roughness)
          m.metalness = clamp(m.metalness || 0.36, 0.32, 0.46);
          if (this.carbonColorTex && this.carbonBumpTex && this.carbonRoughTex) {
            m.color.set('#ffffff');
            m.map = this.carbonColorTex;
            m.bumpMap = this.carbonBumpTex;
            m.bumpScale = 0.0036;
            m.roughnessMap = this.carbonRoughTex;
            // Effective roughness = roughness * roughnessMap [0.24..0.52] => satin 3K carbon sheen
            m.roughness = 0.92;
          } else {
            m.color.set('#1f252e');
            m.roughness = 0.36;
          }
          m.envMapIntensity = 1.4;
          m.needsUpdate = true;
        } else if (TITANIUM_GUNMETAL_MATS.has(baseName)) {
          // Anodized dark titanium-gunmetal brackets, covers & master gear
          m.color.set('#333b47');
          m.metalness = clamp(m.metalness || 0.86, 0.84, 0.9);
          m.roughness = 0.29;
          m.envMapIntensity = 1.4;
          m.needsUpdate = true;
        } else if (BURNISHED_GOLD_MATS.has(baseName)) {
          // Burnished Titanium-Gold caps, J1 labyrinth ring & jaw carriers (controlled satin sheen)
          m.color.set('#cfa046');
          m.metalness = 0.92;
          m.roughness = 0.28;
          m.envMapIntensity = 1.32;
          m.needsUpdate = true;
        } else if (baseName.includes('Decal')) {
          // Technical decals stay ultra-legible without z-fighting
          m.polygonOffset = true;
          m.polygonOffsetFactor = -1;
          m.polygonOffsetUnits = -1;
          m.envMapIntensity = 0.85;
          m.needsUpdate = true;
        } else {
          m.envMapIntensity = Math.max(m.envMapIntensity ?? 1.0, 1.15);
        }
      }
    });

    // Clone Gripper_StatusLED_Bar material so runtime state colors animate cleanly
    const ledBar = root.getObjectByName('Gripper_StatusLED_Bar') as THREE.Mesh | undefined;
    if (ledBar && ledBar.material instanceof THREE.MeshStandardMaterial) {
      const cloned = ledBar.material.clone();
      cloned.emissive.copy(LED_CYAN);
      cloned.color.copy(LED_CYAN);
      cloned.emissiveIntensity = 1.8;
      ledBar.material = cloned;
      this.gripperLedMat = cloned;
    }
  }

  private syncLoadProgress(forceEmit = false): void {
    const prevStage = this.loadStage;
    const trackingWorkcell =
      this.mode === 'workcell' || this.workcellLoadingPromise !== null || this.workcellLoaded;

    if (trackingWorkcell) {
      if (this.workcellReadyToEnter) {
        this.loadStage = 'ready';
        this.loadProgress = 1;
      } else if (this.workcellCompiled) {
        this.loadStage = 'compile';
        this.loadProgress = 0.95;
      } else {
        const weighted = clamp(this.robotProgress * 0.35 + this.workcellProgress * 0.5, 0, 0.85);
        this.loadProgress = Math.max(this.loadProgress, weighted);
        if (!this.robotRoot && this.robotProgress < 0.95) {
          this.loadStage = 'robot';
        } else {
          this.loadStage = 'workcell';
        }
      }
    } else {
      this.loadProgress = this.robotProgress;
      this.loadStage = this.isReady ? 'ready' : 'robot';
    }

    const stageChanged = this.loadStage !== prevStage;
    if (
      forceEmit ||
      stageChanged ||
      Math.abs(this.loadProgress - this.lastEmittedLoadProgress) >= 0.04
    ) {
      this.lastEmittedLoadProgress = this.loadProgress;
      this.emitTelemetry(forceEmit || stageChanged);
    }
  }

  private maybeDisposeDraco(): void {
    if (this.dracoDisposed) return;
    if (this.robotRoot && this.workcellRoot) {
      this.dracoDisposed = true;
      this.dracoLoader.dispose();
    }
  }

  private async maybeFinalizeWorkcellCompile(): Promise<void> {
    if (
      this.disposed ||
      this.mode !== 'workcell' ||
      this.workcellCompiled ||
      this.workcellCompiling ||
      !this.robotRoot ||
      !this.workcellRoot ||
      !this.isReady ||
      !this.workcellLoaded
    ) {
      return;
    }

    this.workcellCompiling = true;
    this.syncVisibilityForState();
    if (this.rig) {
      applyRobotPoseToNodes(this.rig, this.currentQ, this.currentAlpha);
    }

    this.loadStage = 'compile';
    this.loadProgress = 0.95;
    this.lastEmittedLoadProgress = 0.95;
    this.emitTelemetry(true);

    try {
      if (typeof this.renderer.compileAsync === 'function') {
        await this.renderer.compileAsync(this.scene, this.camera);
      } else {
        this.renderer.compile(this.scene, this.camera);
      }
    } catch {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Non-fatal fallback: WebGL driver compiles lazily on the next render call.
      }
    }

    if (this.disposed) return;
    this.workcellCompiling = false;
    this.workcellCompiled = true;
    this.readyFrameCount = 0;
    this.shadowNeedsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
    this.emitTelemetry(true);
  }

  public async ensureRobotLoaded(): Promise<void> {
    if (this.robotRoot) return;
    if (this.robotLoadingPromise) return this.robotLoadingPromise;

    this.robotProgress = Math.max(this.robotProgress, 0.05);
    this.syncLoadProgress(true);

    this.robotLoadingPromise = new Promise<void>((resolve) => {
      this.gltfLoader.load(
        ROBOT_GLB_URL,
        (gltf) => {
          if (this.disposed) {
            disposeObjectTree(gltf.scene);
            resolve();
            return;
          }

          this.enhanceRobotMaterials(gltf.scene);
          this.robotRoot = gltf.scene;
          this.scene.add(gltf.scene);

          const findNode = (name: string): THREE.Object3D | null =>
            gltf.scene.getObjectByName(name) ?? null;

          const j1 = findNode('J1_yaw');
          const j2 = findNode('J2_shoulder');
          const j3 = findNode('J3_elbow');
          const j4 = findNode('J4_wrist');
          const crankL = findNode('J5_crank_L');
          const jawL = findNode('J5_jaw_L_par');
          const crankR = findNode('J5_crank_R');
          const jawR = findNode('J5_jaw_R_par');
          const folL = findNode('J5_fol_L');
          const folR = findNode('J5_fol_R');

          if (j1 && j2 && j3 && j4 && crankL && jawL && crankR && jawR && folL && folR) {
            this.rig = {
              j1,
              j2,
              j3,
              j4,
              crankL,
              jawL,
              crankR,
              jawR,
              folL,
              folR,
              tcp: findNode('TCP_Point') ?? undefined,
            };

            const folded = poseDegToRad(BOOT_FOLDED_POSE);
            if (this.reducedMotion || this.mode === 'workcell') {
              const target =
                this.mode === 'workcell'
                  ? { q: [...WORKCELL_HOME_Q] as Joint4, alpha: ALPHA_OPEN }
                  : poseDegToRad(
                      sampleEditorialKeyframe(
                        this.scrollProgress,
                        this.viewportWidth < MOBILE_BREAKPOINT
                      ).pose
                    );
              this.currentQ = target.q;
              this.currentAlpha = target.alpha;
              this.bootActive = false;
            } else {
              this.currentQ = folded.q;
              this.currentAlpha = folded.alpha;
              this.bootElapsed = 0;
              this.bootActive = true;
            }
            applyRobotPoseToNodes(this.rig, this.currentQ, this.currentAlpha);
          }

          this.robotProgress = 1;
          this.isReady = true;
          this.shadowNeedsUpdate = true;
          this.syncVisibilityForState();
          this.syncLoadProgress(true);
          this.maybeDisposeDraco();
          void this.maybeFinalizeWorkcellCompile();
          resolve();
        },
        (evt) => {
          if (this.disposed) return;
          if (evt.total > 0) {
            this.robotProgress = clamp((evt.loaded / evt.total) * 0.95, 0.05, 0.95);
          } else {
            this.robotProgress = Math.min(0.9, this.robotProgress + 0.12);
          }
          this.syncLoadProgress(false);
        },
        () => {
          this.robotLoadingPromise = null;
          resolve();
        }
      );
    });

    return this.robotLoadingPromise;
  }

  private cloneStandardMaterial(mesh: THREE.Object3D | null | undefined): THREE.MeshStandardMaterial | null {
    if (!(mesh instanceof THREE.Mesh)) return null;
    if (!(mesh.material instanceof THREE.MeshStandardMaterial)) return null;
    const cloned = mesh.material.clone();
    mesh.material = cloned;
    return cloned;
  }

  public async ensureWorkcellLoaded(): Promise<void> {
    if (this.workcellLoaded && this.workcellRoot) return;
    if (this.workcellLoadingPromise) return this.workcellLoadingPromise;

    this.workcellProgress = Math.max(this.workcellProgress, 0.04);
    this.syncLoadProgress(true);

    this.workcellLoadingPromise = new Promise<void>((resolve) => {
      this.gltfLoader.load(
        WORKCELL_GLB_URL,
        (gltf) => {
          if (this.disposed) {
            disposeObjectTree(gltf.scene);
            resolve();
            return;
          }

          // Enclosed 360° room shadow, FrontSide culling, MeshPhysicalMaterial -> MeshStandardMaterial downgrade & static PBR hygiene
          const patchedEnvMats = new Set<THREE.Material>();
          const downgradedMats = new Map<THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial>();
          const remapWorkcellMaterial = (m: THREE.Material, meshName: string): THREE.Material => {
            if (!m) return m;
            let out: THREE.Material = m;
            if (m instanceof THREE.MeshPhysicalMaterial) {
              const cached = downgradedMats.get(m);
              if (cached) {
                out = cached;
              } else {
                const std = downgradePhysicalToStandard(m);
                downgradedMats.set(m, std);
                out = std;
              }
            }
            if (!shouldKeepDoubleSide(meshName, out.name) && out.side === THREE.DoubleSide) {
              out.side = THREE.FrontSide;
            }
            if (
              out instanceof THREE.MeshStandardMaterial &&
              !patchedEnvMats.has(out) &&
              out.name.replace(/\.\d+$/, '') === 'Mat_Wall_TechPanel'
            ) {
              patchedEnvMats.add(out);
              // Matches Blender linear (0.024, 0.032, 0.042) -> sRGB #2b323a dark architectural slate
              out.color.set('#2b323a');
              out.metalness = 0.25;
              out.roughness = 0.58;
              out.envMapIntensity = 0.85;
              out.needsUpdate = true;
            }
            return out;
          };

          const isUnderCartridge = (obj: THREE.Object3D): boolean => {
            let cur: THREE.Object3D | null = obj;
            while (cur && cur !== gltf.scene) {
              if (cur.name.startsWith('Portfolio_Box_')) return true;
              cur = cur.parent;
            }
            return false;
          };

          gltf.scene.traverse((obj) => {
            if (!(obj instanceof THREE.Mesh)) return;
            const name = obj.name;
            const isOpticalOrScan =
              name === 'Inspection_Hologram_Cone' ||
              name.startsWith('Pad_HoloRing_') ||
              name.startsWith('Pad_LaserBeam_') ||
              name.startsWith('Pickup_LaserBeam_') ||
              name === 'Monitor_LiveScanBar' ||
              name === 'Monitor_ScanBar' ||
              name === 'PSU_LiveScanBar' ||
              name.includes('Hologram') ||
              name.includes('Grid') ||
              name.includes('Glow') ||
              name.includes('LED');

            // Only moving cartridges cast shadows in the workcell; static room/desk/PSU/monitor/conveyor props never cast shadows
            obj.castShadow = isUnderCartridge(obj) && !isOpticalOrScan;
            obj.receiveShadow = !isOpticalOrScan && !name.startsWith('LabRoom_Ceil');

            if (Array.isArray(obj.material)) {
              obj.material = obj.material.map((m) => remapWorkcellMaterial(m, name));
            } else if (obj.material) {
              obj.material = remapWorkcellMaterial(obj.material, name);
            }
          });

          // Dispose replaced MeshPhysicalMaterial instances
          for (const oldPhys of downgradedMats.keys()) {
            oldPhys.dispose();
          }

          this.workcellRoot = gltf.scene;
          this.scene.add(gltf.scene);

          this.slatsGroup = gltf.scene.getObjectByName('Conveyor_Slats_Group') ?? null;
          if (this.slatsGroup) {
            mergeMeshesByMaterial(this.slatsGroup, {
              castShadow: false,
              receiveShadow: true,
              namePrefix: 'Merged_Slats',
            });
          }

          // Bind 5 portfolio cartridges + split lids, merge rigid sub-meshes, and cache local pick bounding boxes
          this.boxNodes.clear();
          this.lidNodes.clear();
          this.boxPickBoxes.clear();
          this.boxPickLocalBoxes.clear();

          for (const id of WORKCELL_MODULE_IDS) {
            const meta = WORKCELL_MODULE_NODE_MAP[id];
            const box = gltf.scene.getObjectByName(meta.nodeName);
            if (box) {
              this.boxNodes.set(id, box);
              const lid =
                gltf.scene.getObjectByName(`${meta.nodeName}_Lid`) ??
                box.getObjectByName(`${meta.nodeName}_Lid`) ??
                null;
              if (lid) {
                this.lidNodes.set(id, lid);
                mergeMeshesByMaterial(lid, {
                  castShadow: true,
                  receiveShadow: true,
                  namePrefix: `Merged_${meta.nodeName}_Lid`,
                });
              }

              mergeMeshesByMaterial(box, {
                skipNode: (node) => node === lid || node.name.endsWith('_Lid'),
                castShadow: true,
                receiveShadow: true,
                namePrefix: `Merged_${meta.nodeName}`,
              });

              // Compute exact local bounding box proxy inside `box` local space (handles rotation & parent transforms)
              box.updateMatrixWorld(true);
              const invBox = new THREE.Matrix4().copy(box.matrixWorld).invert();
              const meshToBoxLocal = new THREE.Matrix4();
              const meshBox = new THREE.Box3();
              const localBox = new THREE.Box3();
              box.traverse((ch) => {
                if (!(ch instanceof THREE.Mesh) || !ch.geometry) return;
                if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
                if (!ch.geometry.boundingBox) return;
                meshToBoxLocal.multiplyMatrices(invBox, ch.matrixWorld);
                meshBox.copy(ch.geometry.boundingBox).applyMatrix4(meshToBoxLocal);
                localBox.union(meshBox);
              });
              if (localBox.isEmpty()) {
                this.boxPickLocalBoxes.set(
                  id,
                  new THREE.Box3(
                    new THREE.Vector3(-0.025, -0.02, -0.025),
                    new THREE.Vector3(0.025, 0.02, 0.025)
                  )
                );
              } else {
                localBox.expandByScalar(0.006);
                this.boxPickLocalBoxes.set(id, localBox);
              }
              this.boxPickBoxes.set(id, new THREE.Box3());
            }
          }
          this.boxPickDirty = true;

          // Merge all remaining static non-animated workcell meshes grouped by material
          mergeMeshesByMaterial(gltf.scene, {
            skipNode: (node) => isAnimatedWorkcellNodeName(node.name),
            castShadow: false,
            receiveShadow: true,
            namePrefix: 'Merged_WorkcellStatic',
          });

          // Upgrade Inspection_Hologram_Cone with custom GLSL scanline Fresnel shader
          const hc = gltf.scene.getObjectByName('Inspection_Hologram_Cone') as
            | THREE.Mesh
            | undefined;
          if (hc) {
            if (Array.isArray(hc.material)) {
              hc.material.forEach((m) => m.dispose());
            } else if (hc.material) {
              hc.material.dispose();
            }
            this.holoConeMat = new THREE.ShaderMaterial({
              transparent: true,
              depthWrite: false,
              side: THREE.DoubleSide,
              blending: THREE.AdditiveBlending,
              uniforms: {
                uTime: { value: 0 },
                uColor: { value: new THREE.Color('#5ce1ff') },
                uOpacity: { value: 0 },
              },
              vertexShader: HOLOGRAM_CONE_VERT,
              fragmentShader: HOLOGRAM_CONE_FRAG,
            });
            hc.material = this.holoConeMat;
            hc.position.y = 0.0095;
            hc.scale.set(0.75, 0.02, 0.75);
            hc.visible = false;
            this.holoCone = hc;
          }

          // Bind child hologram rings (Pad_HoloRing_1..3)
          this.holoRings = [];
          for (let i = 1; i <= 3; i += 1) {
            const ring = gltf.scene.getObjectByName(`Pad_HoloRing_${i}`);
            if (ring) {
              const mat = this.cloneStandardMaterial(ring);
              if (mat) {
                mat.transparent = true;
                mat.depthWrite = false;
                mat.blending = THREE.AdditiveBlending;
              }
              this.holoRings.push({ node: ring, mat });
            }
          }

          // Bind 3 converging scanner laser beams (Pad_LaserBeam_1..3)
          this.padLasers = [];
          for (let i = 1; i <= 3; i += 1) {
            const beam = gltf.scene.getObjectByName(`Pad_LaserBeam_${i}`);
            if (beam) {
              const mat = this.cloneStandardMaterial(beam);
              beam.scale.setScalar(0.01);
              beam.visible = false;
              this.padLasers.push({ node: beam, mat });
            }
          }

          // Inspection pad ring & glass lens glow
          this.padRingMat = this.cloneStandardMaterial(
            gltf.scene.getObjectByName('Inspection_Pad_Ring')
          );
          this.padLensMat = this.cloneStandardMaterial(
            gltf.scene.getObjectByName('Inspection_Pad_Lens')
          );

          // Conveyor chaser chevrons (Conveyor_Chevron_1..6)
          this.chevronMats = [];
          for (let i = 1; i <= 6; i += 1) {
            const mat = this.cloneStandardMaterial(
              gltf.scene.getObjectByName(`Conveyor_Chevron_${i}`)
            );
            if (mat) this.chevronMats.push(mat);
          }

          // Pickup bay laser beams
          this.pickupLaserMats = [];
          for (const laserName of ['Pickup_LaserBeam_+0.014', 'Pickup_LaserBeam_-0.014']) {
            const mat = this.cloneStandardMaterial(gltf.scene.getObjectByName(laserName));
            if (mat) this.pickupLaserMats.push(mat);
          }

          // Portal beacon LEDs
          this.portalBeaconMats = [];
          for (const beaconName of ['Portal_NegY_BeaconLED', 'Portal_PosY_BeaconLED']) {
            const mat = this.cloneStandardMaterial(gltf.scene.getObjectByName(beaconName));
            if (mat) this.portalBeaconMats.push(mat);
          }

          // Living HMI & PSU live scan bars + Robot pedestal amber LED
          this.monitorScanBar = gltf.scene.getObjectByName('Monitor_LiveScanBar') ?? null;
          this.psuScanBar = gltf.scene.getObjectByName('PSU_LiveScanBar') ?? null;
          this.workcellPedestalLedMat = this.cloneStandardMaterial(
            gltf.scene.getObjectByName('Robot_Pedestal_LED')
          );

          this.workcellProgress = 1;
          this.workcellLoaded = true;
          this.shadowNeedsUpdate = true;
          this.syncVisibilityForState();
          this.syncLoadProgress(true);
          this.maybeDisposeDraco();
          void this.maybeFinalizeWorkcellCompile();
          resolve();
        },
        (evt) => {
          if (this.disposed) return;
          if (evt.total > 0) {
            this.workcellProgress = clamp((evt.loaded / evt.total) * 0.95, 0.05, 0.95);
          } else {
            this.workcellProgress = Math.min(0.9, this.workcellProgress + 0.1);
          }
          this.syncLoadProgress(false);
        },
        () => {
          this.workcellLoadingPromise = null;
          resolve();
        }
      );
    });

    return this.workcellLoadingPromise;
  }

  public async ensureAiLoaded(): Promise<void> {
    if (this.aiPolicy.ready) return;
    if (this.aiLoadingPromise) return this.aiLoadingPromise;

    this.aiLoadingPromise = this.aiPolicy
      .load(REACH_AI_WEIGHTS_URL)
      .then(() => {
        if (!this.disposed) {
          this.aiPolicy.syncState(this.currentQ);
          this.emitTelemetry(true);
        }
      })
      .catch(() => {
        this.aiLoadingPromise = null;
      });

    return this.aiLoadingPromise;
  }

  // ---- Public Imperative API ----

  public setTheme(theme: Theme): void {
    this.theme = theme;
  }

  public setRouteVariant(variant: StageRouteVariant): void {
    if (this.routeVariant === variant) return;
    this.routeVariant = variant;
    if (variant === 'editorial') {
      void this.ensureRobotLoaded();
    }
    this.syncVisibilityForState();
  }

  public setPaused(paused: boolean): void {
    this.externalPaused = paused;
    if (paused) {
      this.stopLoop();
    } else {
      this.startLoop();
    }
  }

  public setScrollProgress(progress: number): void {
    this.scrollProgress = clamp(progress, 0, 5);
  }

  public setActiveSection(section: RobotSectionId): void {
    this.activeSection = section;
    const kf = SECTION_KEYFRAMES[section];
    if (kf) {
      this.scrollProgress = kf.index;
    }
  }

  public setHoverPose(poseKey: string | null): void {
    this.hoverPoseKey = poseKey;
    const preset = resolveHoverPose(poseKey);
    if (preset?.accentHex) {
      this.accentOverrideColor.set(preset.accentHex);
      this.hasAccentOverride = true;
    } else {
      this.hasAccentOverride = false;
    }
  }

  public setInstantMode(instant: boolean): void {
    this.instantMode = instant;
  }

  public setAudioMuted(muted: boolean): void {
    servoSound.setMuted(muted);
  }

  public setMode(mode: RobotStageMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.userOrbiting = false;

    if (mode === 'workcell') {
      this.bootActive = false;
      const isMobile = this.viewportWidth < MOBILE_BREAKPOINT;
      const startPos = isMobile ? WORKCELL_CAM_HERO_MOBILE_POS : WORKCELL_CAM_HERO_DESKTOP_POS;
      const startLook = isMobile ? WORKCELL_CAM_HERO_MOBILE_LOOK : WORKCELL_CAM_HERO_DESKTOP_LOOK;
      this.camera.position.copy(startPos);
      this.currentLookAt.copy(startLook);
      this.controls.target.copy(startLook);
      this.camera.fov = 37;
      this.camera.updateProjectionMatrix();
      this.controls.update();

      if (this.aiActive) {
        void this.ensureAiLoaded();
        this.aiPolicy.syncState(this.currentQ);
      }
      this.syncVisibilityForState();
      if (!this.workcellReadyToEnter) {
        if (!this.robotRoot) {
          this.isReady = false;
          this.robotProgress = 0;
        }
        if (!this.workcellRoot) {
          this.workcellLoaded = false;
          this.workcellProgress = 0;
        }
        this.loadProgress = this.robotRoot ? 0.35 : 0;
        this.syncLoadProgress(true);
        void Promise.all([this.ensureRobotLoaded(), this.ensureWorkcellLoaded()]).then(() => {
          void this.maybeFinalizeWorkcellCompile();
        });
      }
    } else {
      this.activeModule = null;
      this.queuedModule = null;
      this.enterWorkcellStage('IDLE');
      this.lidOpenAmount = 0;
      this.laserBeamAmount = 0;
      const sampled = sampleEditorialKeyframe(
        this.scrollProgress,
        this.viewportWidth < MOBILE_BREAKPOINT
      );
      this.targetCamPos.set(...sampled.camera.position);
      this.targetCamLook.set(...sampled.camera.lookAt);
      this.syncVisibilityForState();
    }

    this.emitTelemetry(true);
  }

  public selectWorkcellModule(moduleId: WorkcellModuleId | null): void {
    this.userOrbiting = false;

    if (moduleId === null) {
      this.queuedModule = null;
      if (this.activeModule && this.workcellStage === 'INSPECTING') {
        if (this.instantMode || this.reducedMotion) {
          this.activeModule = null;
          this.enterWorkcellStage('IDLE');
        } else {
          this.enterWorkcellStage('RET_PICK');
        }
      } else {
        this.activeModule = null;
        this.enterWorkcellStage('IDLE');
      }
      this.emitTelemetry(true);
      return;
    }

    if (this.aiActive) {
      this.aiActive = false;
      this.syncVisibilityForState();
    }

    if (moduleId === this.activeModule && this.workcellStage === 'INSPECTING') {
      return;
    }

    if (this.activeModule && this.workcellStage === 'INSPECTING') {
      if (this.instantMode || this.reducedMotion) {
        this.startPickingModule(moduleId);
      } else {
        this.queuedModule = moduleId;
        this.enterWorkcellStage('RET_PICK');
      }
    } else {
      this.queuedModule = null;
      this.startPickingModule(moduleId);
    }
    this.emitTelemetry(true);
  }

  private computeCurrentAiErrorMm(): number {
    const tcpM = computeFkTcp(this.currentQ, L4_TCP);
    return (
      Math.hypot(
        this.aiTargetMm[0] / 1000 - tcpM[0],
        this.aiTargetMm[1] / 1000 - tcpM[1],
        this.aiTargetMm[2] / 1000 - tcpM[2]
      ) * 1000
    );
  }

  public setAiActive(active: boolean): void {
    this.aiActive = active;
    if (active) {
      this.userOrbiting = false;
      void this.ensureRobotLoaded();
      if (this.aiMode === 'ppo') {
        void this.ensureAiLoaded();
      }
      this.aiPolicy.syncState(this.currentQ);
      this.aiAccum = 0;
      this.aiErrorMm = this.computeCurrentAiErrorMm();
      if (this.mode === 'workcell') {
        this.controls.target.copy(WORKCELL_CAM_AI_LOOK);
      }
    }
    this.syncVisibilityForState();
    this.emitTelemetry(true);
  }

  public setAiMode(mode: AiControlMode): void {
    this.aiMode = mode;
    if (mode === 'ppo' && this.aiActive) {
      void this.ensureAiLoaded();
      this.aiPolicy.syncState(this.currentQ);
    }
    this.emitTelemetry(true);
  }

  public setAiTargetMm(xyz: Vec3Tuple): void {
    this.aiTargetMm = [xyz[0], xyz[1], xyz[2]];
    if (this.aiActive) {
      this.aiErrorMm = this.computeCurrentAiErrorMm();
      this.emitTelemetry(true);
    }
  }

  // ---- Workcell State Machine Helpers ----

  private enterWorkcellStage(next: ChoreoStage): void {
    this.workcellStage = next;
    this.workcellStageTime = 0;
    this.workcellStageStartQ = [...this.currentQ];
    this.workcellPhaseLabel = next;

    if (next === 'DESCEND' || next === 'CARRY' || next === 'RET_CARRY') {
      servoSound.playServoMove(0.32, 220, 310);
    } else if (next === 'GRASP') {
      servoSound.playClampClick();
    } else if (next === 'INSPECTING') {
      servoSound.playScanChime();
    }
  }

  private getBoxConveyorY(id: WorkcellModuleId): number {
    return wrapConveyorY((this.baseSlotY.get(id) ?? 0) + this.conveyorOffset);
  }

  private startPickingModule(id: WorkcellModuleId): void {
    this.activeModule = id;
    this.landedNotifiedId = null;

    if (this.instantMode || this.reducedMotion) {
      const curY = this.getBoxConveyorY(id);
      this.conveyorOffset -= curY;
      this.currentQ = [...Q_RETREAT];
      this.currentAlpha = ALPHA_OPEN;
      this.lidOpenAmount = 1;
      this.laserBeamAmount = 1;
      this.enterWorkcellStage('INSPECTING');
      this.landedNotifiedId = id;
      this.callbacks.onWorkcellModuleLanded?.(id);
      return;
    }

    this.alignStartOffset = this.conveyorOffset;
    const curY = this.getBoxConveyorY(id);
    this.alignTargetOffset = this.conveyorOffset - curY;
    this.enterWorkcellStage('ALIGN');
  }

  private getGripperPadMidGl(out: THREE.Vector3): THREE.Vector3 {
    if (!this.rig) {
      return blToGl(CONVEYOR_X, PICKUP_Y, CONVEYOR_BOX_Z, out);
    }
    this.rig.j1.updateWorldMatrix(true, true);
    this.rig.jawL.getWorldPosition(this.tmpVecA);
    this.rig.jawR.getWorldPosition(this.tmpVecB);
    out.copy(this.tmpVecA).add(this.tmpVecB).multiplyScalar(0.5);

    this.tmpVecC.set(0.013, -0.007, 0.0);
    this.rig.j4.getWorldQuaternion(this.tmpQuat);
    this.tmpVecC.applyQuaternion(this.tmpQuat);
    return out.add(this.tmpVecC);
  }

  // ---- Input & Lifecycle Listeners ----

  private onControlsStart = (): void => {
    this.userOrbiting = true;
    this.userDragging = true;
    this.lastInteractionMs = performance.now();
  };

  private onControlsEnd = (): void => {
    this.userDragging = false;
    this.lastInteractionMs = performance.now();
  };

  private onCanvasPointerDown = (): void => {
    this.userDragging = true;
    this.lastInteractionMs = performance.now();
  };

  private onCanvasPointerUp = (): void => {
    this.userDragging = false;
    this.lastInteractionMs = performance.now();
  };

  private onWindowPointerMove = (ev: PointerEvent): void => {
    if (!this.isFinePointer || this.mode !== 'editorial') return;
    const nx = (ev.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
    const ny = (ev.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
    this.pointerNormX = clamp(nx, -1, 1);
    this.pointerNormY = clamp(ny, -1, 1);
  };

  private onPointerReset = (): void => {
    this.pointerNormX = 0;
    this.pointerNormY = 0;
  };

  private syncBoxPickBoxes(): void {
    if (!this.boxPickDirty) return;
    this.boxPickDirty = false;
    for (const id of WORKCELL_MODULE_IDS) {
      const box = this.boxNodes.get(id);
      const localBox = this.boxPickLocalBoxes.get(id);
      const worldBox = this.boxPickBoxes.get(id);
      if (!box || !localBox || !worldBox) continue;
      if (!box.visible) {
        worldBox.makeEmpty();
        continue;
      }
      box.updateMatrixWorld(true);
      worldBox.copy(localBox).applyMatrix4(box.matrixWorld);
    }
  }

  private pickWorkcellModuleUnderPointer(): WorkcellModuleId | null {
    if (this.mode !== 'workcell' || this.aiActive || this.boxPickBoxes.size === 0) return null;
    this.syncBoxPickBoxes();
    this.raycaster.setFromCamera(this.rayPointer, this.camera);
    const ray = this.raycaster.ray;
    let bestId: WorkcellModuleId | null = null;
    let bestDistSq = Infinity;

    for (const id of WORKCELL_MODULE_IDS) {
      const aabb = this.boxPickBoxes.get(id);
      if (!aabb || aabb.isEmpty()) continue;
      const hit = ray.intersectBox(aabb, this.tmpRayHit);
      if (hit) {
        const dSq = hit.distanceToSquared(ray.origin);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestId = id;
        }
      }
    }
    return bestId;
  }

  private onCanvasPointerMove = (ev: PointerEvent): void => {
    if (this.mode !== 'workcell') return;
    const now = performance.now();
    this.lastInteractionMs = now;
    // Skip raycasting while orbiting/dragging and throttle to ~16 Hz (62 ms)
    if (this.userDragging || now - this.lastRaycastMs < 62) return;
    this.lastRaycastMs = now;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.rayPointer.x = ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    this.rayPointer.y = -((ev.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;

    const hitId = this.pickWorkcellModuleUnderPointer();
    if (hitId !== this.hoveredWorkcellId) {
      this.hoveredWorkcellId = hitId;
      this.renderer.domElement.style.cursor = hitId
        ? 'pointer'
        : this.aiActive
          ? 'grab'
          : 'default';
    }
  };

  private onCanvasClick = (ev: MouseEvent): void => {
    if (this.mode !== 'workcell' || this.aiActive) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.rayPointer.x = ((ev.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    this.rayPointer.y = -((ev.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;

    const hitId = this.pickWorkcellModuleUnderPointer();
    if (hitId) {
      this.selectWorkcellModule(hitId);
      this.callbacks.onSelectWorkcellModule?.(hitId);
    }
  };

  private onVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.stopLoop();
    } else {
      this.startLoop();
    }
  };

  private onWebglContextLost = (ev: Event): void => {
    ev.preventDefault();
    this.contextLost = true;
    this.stopLoop();
    this.callbacks.onContextLost?.();
  };

  private onWebglContextRestored = (): void => {
    this.contextLost = false;
    this.startLoop();
  };

  // ---- Per-Frame Update Pipelines ----

  private updateLighting(dt: number, darkLabBlend: number): void {
    const basePal = THEME_PALETTES[this.theme];
    const labPal = THEME_PALETTES.darkLab;
    const b = clamp(darkLabBlend, 0, 1);

    const targetKeyColor = this.tmpColorA.copy(basePal.keyColor).lerp(labPal.keyColor, b);
    const targetRimColor = this.tmpColorB.copy(basePal.rimColor).lerp(labPal.rimColor, b);
    // Subtle cyan rim kiss on the inverse workflow band in Light Mode without darkening studio shadows
    const wfRim = this.mode === 'editorial' && this.theme === 'light' ? this.workflowRimTint : 0;
    if (wfRim > 0.001) {
      targetRimColor.lerp(WORKFLOW_RIM_CYAN, wfRim);
    }
    const alpha = Math.min(1, dt / THEME_TRANSITION_SECONDS);

    this.currentPalette.keyColor.lerp(targetKeyColor, alpha);
    this.currentPalette.keyIntensity +=
      (basePal.keyIntensity + (labPal.keyIntensity - basePal.keyIntensity) * b -
        this.currentPalette.keyIntensity) *
      alpha;

    this.currentPalette.rimColor.lerp(targetRimColor, alpha);
    this.currentPalette.rimIntensity +=
      (basePal.rimIntensity +
        (labPal.rimIntensity - basePal.rimIntensity) * b +
        wfRim * 0.45 -
        this.currentPalette.rimIntensity) *
      alpha;

    this.currentPalette.fillColor.lerp(b > 0.5 ? labPal.fillColor : basePal.fillColor, alpha);
    this.currentPalette.fillIntensity +=
      (basePal.fillIntensity + (labPal.fillIntensity - basePal.fillIntensity) * b -
        this.currentPalette.fillIntensity) *
      alpha;

    this.currentPalette.hemiSky.lerp(b > 0.5 ? labPal.hemiSky : basePal.hemiSky, alpha);
    this.currentPalette.hemiGround.lerp(b > 0.5 ? labPal.hemiGround : basePal.hemiGround, alpha);
    this.currentPalette.hemiIntensity +=
      (basePal.hemiIntensity + (labPal.hemiIntensity - basePal.hemiIntensity) * b -
        this.currentPalette.hemiIntensity) *
      alpha;

    this.currentPalette.envIntensity +=
      (basePal.envIntensity + (labPal.envIntensity - basePal.envIntensity) * b -
        this.currentPalette.envIntensity) *
      alpha;
    this.currentPalette.shadowOpacity +=
      (basePal.shadowOpacity + (labPal.shadowOpacity - basePal.shadowOpacity) * b -
        this.currentPalette.shadowOpacity) *
      alpha;
    this.currentPalette.exposure +=
      (basePal.exposure + (labPal.exposure - basePal.exposure) * b -
        this.currentPalette.exposure) *
      alpha;

    this.currentPalette.latticePrimary.lerp(
      b > 0.5 ? labPal.latticePrimary : basePal.latticePrimary,
      alpha
    );
    this.currentPalette.latticeSecondary.lerp(
      b > 0.5 ? labPal.latticeSecondary : basePal.latticeSecondary,
      alpha
    );
    this.currentPalette.latticeLineOpacity +=
      (basePal.latticeLineOpacity +
        (labPal.latticeLineOpacity - basePal.latticeLineOpacity) * b -
        this.currentPalette.latticeLineOpacity) *
      alpha;
    this.currentPalette.latticeDotOpacity +=
      (basePal.latticeDotOpacity +
        (labPal.latticeDotOpacity - basePal.latticeDotOpacity) * b -
        this.currentPalette.latticeDotOpacity) *
      alpha;

    const ringTarget = this.hasAccentOverride
      ? this.accentOverrideColor
      : b > 0.5
        ? labPal.plinthRingColor
        : basePal.plinthRingColor;
    this.currentPalette.plinthRingColor.lerp(ringTarget, alpha);
    this.currentPalette.plinthBodyColor.lerp(
      b > 0.5 ? labPal.plinthBodyColor : basePal.plinthBodyColor,
      alpha
    );

    this.keyLight.color.copy(this.currentPalette.keyColor);
    this.keyLight.intensity = this.currentPalette.keyIntensity;
    this.rimLight.color.copy(this.currentPalette.rimColor);
    this.rimLight.intensity = this.currentPalette.rimIntensity;
    this.fillLight.color.copy(this.currentPalette.fillColor);
    this.fillLight.intensity = this.currentPalette.fillIntensity;
    this.hemiLight.color.copy(this.currentPalette.hemiSky);
    this.hemiLight.groundColor.copy(this.currentPalette.hemiGround);
    this.hemiLight.intensity = this.currentPalette.hemiIntensity;
    this.scene.environmentIntensity = this.currentPalette.envIntensity;
    this.shadowCatcherMat.opacity = this.currentPalette.shadowOpacity;
    this.contactDiscMat.opacity = this.theme === 'light' && b < 0.5 ? 0.26 : 0.48;
    this.reachRingMat.opacity = this.theme === 'light' && b < 0.5 ? 0.11 : 0.15;
    this.renderer.toneMappingExposure = this.currentPalette.exposure;

    this.plinthBodyMat.color.copy(this.currentPalette.plinthBodyColor);
    this.plinthLedMat.color.copy(this.currentPalette.plinthRingColor);
    this.plinthLedMat.emissive.copy(this.currentPalette.plinthRingColor);
    this.reachRingMat.color.copy(this.currentPalette.latticeSecondary);
    this.latticeDotMat.uniforms.uOpacity.value = this.currentPalette.latticeDotOpacity;
  }

  private updateGripperStatusLed(dt: number, nowSec: number): void {
    if (!this.gripperLedMat) return;

    let targetColor = LED_CYAN;
    let targetIntensity = 1.7 + Math.sin(nowSec * 2.6) * 0.25;

    if (this.mode === 'workcell') {
      if (this.aiActive) {
        targetColor = LED_BRIGHT_CYAN;
        targetIntensity = 2.8 + Math.sin(nowSec * 7.5) * 0.55;
      } else if (this.workcellStage === 'INSPECTING' || this.workcellStage === 'RELEASE') {
        targetColor = LED_BRIGHT_CYAN;
        targetIntensity = 2.9 + Math.sin(nowSec * 5.2) * 0.4;
      } else if (this.workcellStage !== 'IDLE') {
        // Active pick, grasp, carry, place, or return cycle
        targetColor = LED_AMBER;
        targetIntensity = 2.6 + Math.sin(nowSec * 9.0) * 0.45;
      }
    } else if (this.hoverPoseKey) {
      targetColor = LED_AMBER;
      targetIntensity = 2.35 + Math.sin(nowSec * 4.5) * 0.3;
    }

    const lerpAmt = Math.min(1, dt * 8.0);
    this.tmpLedColor.copy(this.gripperLedMat.emissive).lerp(targetColor, lerpAmt);
    this.gripperLedMat.emissive.copy(this.tmpLedColor);
    this.gripperLedMat.color.copy(this.tmpLedColor);
    this.gripperLedMat.emissiveIntensity +=
      (targetIntensity - this.gripperLedMat.emissiveIntensity) * lerpAmt;
  }

  private updateLatticeGeometry(t: number): void {
    if (!this.latticeGroup.visible) return;

    const nodes = this.latticeNodes;
    const count = nodes.length;
    const pR = this.currentPalette.latticePrimary.r;
    const pG = this.currentPalette.latticePrimary.g;
    const pB = this.currentPalette.latticePrimary.b;
    const sR = this.currentPalette.latticeSecondary.r;
    const sG = this.currentPalette.latticeSecondary.g;
    const sB = this.currentPalette.latticeSecondary.b;

    const motionAmp = this.reducedMotion ? 0 : 1;
    for (let i = 0; i < count; i += 1) {
      const n = nodes[i];
      n.x = n.x0 + Math.sin(t * n.speed + n.phase) * 0.022 * motionAmp;
      n.y = n.y0 + Math.cos(t * n.speed * 0.8 + n.phase) * 0.012 * motionAmp;
      n.z = n.z0 + Math.cos(t * n.speed * 0.9 + n.phase) * 0.022 * motionAmp;

      const idx = i * 3;
      this.latticeDotPos[idx] = n.x;
      this.latticeDotPos[idx + 1] = n.y;
      this.latticeDotPos[idx + 2] = n.z;
      this.latticeDotCol[idx] = n.isPrimary ? pR : sR;
      this.latticeDotCol[idx + 1] = n.isPrimary ? pG : sG;
      this.latticeDotCol[idx + 2] = n.isPrimary ? pB : sB;
    }
    this.latticeDotPosAttr.needsUpdate = true;
    this.latticeDotColAttr.needsUpdate = true;

    const maxDist = 0.34;
    const maxDistSq = maxDist * maxDist;
    const lineOp = this.currentPalette.latticeLineOpacity;
    let vertexCount = 0;
    let posOff = 0;
    let colOff = 0;
    let alphaOff = 0;

    for (let i = 0; i < count; i += 1) {
      const a = nodes[i];
      const rA = a.isPrimary ? pR : sR;
      const gA = a.isPrimary ? pG : sG;
      const bA = a.isPrimary ? pB : sB;
      for (let j = i + 1; j < count; j += 1) {
        const b = nodes[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = a.z - b.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq >= maxDistSq) continue;

        const d = Math.sqrt(dSq);
        const alpha = Math.pow(1 - d / maxDist, 1.3) * lineOp;
        if (alpha <= 0.004) continue;

        const rB = b.isPrimary ? pR : sR;
        const gB = b.isPrimary ? pG : sG;
        const bB = b.isPrimary ? pB : sB;
        const mR = (rA + rB) * 0.5;
        const mG = (gA + gB) * 0.5;
        const mB = (bA + bB) * 0.5;

        this.latticeLinePos[posOff] = a.x;
        this.latticeLinePos[posOff + 1] = a.y;
        this.latticeLinePos[posOff + 2] = a.z;
        this.latticeLinePos[posOff + 3] = b.x;
        this.latticeLinePos[posOff + 4] = b.y;
        this.latticeLinePos[posOff + 5] = b.z;
        posOff += 6;

        this.latticeLineCol[colOff] = mR;
        this.latticeLineCol[colOff + 1] = mG;
        this.latticeLineCol[colOff + 2] = mB;
        this.latticeLineCol[colOff + 3] = mR;
        this.latticeLineCol[colOff + 4] = mG;
        this.latticeLineCol[colOff + 5] = mB;
        colOff += 6;

        this.latticeLineAlpha[alphaOff] = alpha;
        this.latticeLineAlpha[alphaOff + 1] = alpha;
        alphaOff += 2;

        vertexCount += 2;
        if (vertexCount >= this.latticeMaxSegments * 2) break;
      }
      if (vertexCount >= this.latticeMaxSegments * 2) break;
    }

    this.latticeLineGeo.setDrawRange(0, vertexCount);
    const lineFloatCount = vertexCount * 3;
    if (lineFloatCount > 0) {
      this.latticeLinePosAttr.clearUpdateRanges();
      this.latticeLinePosAttr.addUpdateRange(0, lineFloatCount);
      this.latticeLinePosAttr.needsUpdate = true;

      this.latticeLineColAttr.clearUpdateRanges();
      this.latticeLineColAttr.addUpdateRange(0, lineFloatCount);
      this.latticeLineColAttr.needsUpdate = true;

      this.latticeLineAlphaAttr.clearUpdateRanges();
      this.latticeLineAlphaAttr.addUpdateRange(0, vertexCount);
      this.latticeLineAlphaAttr.needsUpdate = true;
    }
  }

  private stepEditorialMode(dt: number, nowSec: number): number {
    const isMobile = this.viewportWidth < MOBILE_BREAKPOINT;

    if (this.routeVariant === 'ambient') {
      this.workflowRimTint = 0;
      const ptrDamp = 1 - Math.exp(-4.5 * dt);
      this.dampedPointerX += (this.pointerNormX - this.dampedPointerX) * ptrDamp;
      this.dampedPointerY += (this.pointerNormY - this.dampedPointerY) * ptrDamp;

      this.targetCamPos.set(
        this.dampedPointerX * 0.08,
        0.58 - this.dampedPointerY * 0.05,
        0.72
      );
      this.targetCamLook.set(0, -0.02, 0);
      const camDamp = 1 - Math.exp(-4.5 * dt);
      this.camera.position.lerp(this.targetCamPos, camDamp);
      this.currentLookAt.lerp(this.targetCamLook, camDamp);
      this.camera.lookAt(this.currentLookAt);
      return 0;
    }

    const sampled = sampleEditorialKeyframe(this.scrollProgress, isMobile);
    this.activeSection = sampled.activeSection;

    const hoverPreset = resolveHoverPose(this.hoverPoseKey);
    const basePoseRad = poseDegToRad(hoverPreset ? hoverPreset.pose : sampled.pose);
    let targetQ: Joint4 = [...basePoseRad.q];
    const targetAlpha = basePoseRad.alpha;

    const ptrDamp = 1 - Math.exp(-5.0 * dt);
    this.dampedPointerX += (this.pointerNormX - this.dampedPointerX) * ptrDamp;
    this.dampedPointerY += (this.pointerNormY - this.dampedPointerY) * ptrDamp;

    if (
      !this.reducedMotion &&
      !hoverPreset &&
      !this.bootActive &&
      this.isFinePointer &&
      !isMobile
    ) {
      const ptrMag = Math.hypot(this.dampedPointerX, this.dampedPointerY);
      const ikBlend = clamp(ptrMag * 0.28, 0, 0.28);
      if (ikBlend > 0.002) {
        const baseTcp = computeFkTcp(targetQ, L4_TCP);
        const rawX = baseTcp[0] + this.dampedPointerY * -0.018;
        const rawY = baseTcp[1] + this.dampedPointerX * -0.032;
        const rawZ = clamp(baseTcp[2] - this.dampedPointerY * 0.02, 0.068, 0.255);

        const rRaw = Math.hypot(rawX, rawY);
        const rSafe = clamp(rRaw, WORKSPACE_R_MIN, WORKSPACE_R_MAX);
        const scale = rRaw > 1e-4 ? rSafe / rRaw : 1;
        const ikQ = solveIk4Dof([rawX * scale, rawY * scale, rawZ], 12.0, L4_TCP);

        targetQ = clampJoint4Rad(lerpJoint4(targetQ, ikQ, ikBlend));
      }
    }

    if (!this.reducedMotion && !this.bootActive) {
      const breath = Math.sin(nowSec * 1.65) * degToRad(1.3);
      targetQ = clampJoint4Rad([
        targetQ[0] + Math.sin(nowSec * 0.7) * degToRad(0.9),
        targetQ[1] + breath,
        targetQ[2] - breath,
        targetQ[3] + breath * 0.5,
      ]);
    }

    if (this.bootActive) {
      this.bootElapsed += dt;
      const u = smoothstep(this.bootElapsed / BOOT_UNFOLD_SECONDS);
      const folded = poseDegToRad(BOOT_FOLDED_POSE);
      this.currentQ = clampJoint4Rad(lerpJoint4(folded.q, targetQ, u));
      this.currentAlpha = folded.alpha + (targetAlpha - folded.alpha) * u;
      if (this.bootElapsed >= BOOT_UNFOLD_SECONDS) {
        this.bootActive = false;
      }
    } else {
      const jointDamp = this.reducedMotion ? 1 : 1 - Math.exp(-6.5 * dt);
      this.currentQ = clampJoint4Rad(lerpJoint4(this.currentQ, targetQ, jointDamp));
      this.currentAlpha += (targetAlpha - this.currentAlpha) * jointDamp;
    }

    if (this.rig) {
      applyRobotPoseToNodes(this.rig, this.currentQ, this.currentAlpha);
    }

    this.targetCamPos.set(...sampled.camera.position);
    this.targetCamLook.set(...sampled.camera.lookAt);
    const camDamp = this.reducedMotion ? 1 : 1 - Math.exp(-4.5 * dt);
    this.camera.position.lerp(this.targetCamPos, camDamp);
    this.currentLookAt.lerp(this.targetCamLook, camDamp);
    this.camera.lookAt(this.currentLookAt);

    const targetFov = sampled.camera.fov ?? 34;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov += (targetFov - this.camera.fov) * camDamp;
      this.camera.updateProjectionMatrix();
    }

    // Subtle <= 0.30 cyan rim accent around the workflow band (index 4) in Light Mode
    const workflowProx = smoothstep(clamp(1 - Math.abs(this.scrollProgress - 4), 0, 1));
    this.workflowRimTint = workflowProx * 0.28;

    this.plinthLedMat.emissiveIntensity =
      this.theme === 'light'
        ? 0.48 + Math.sin(nowSec * 2.4) * 0.08
        : 0.7 + Math.sin(nowSec * 2.4) * 0.12;
    this.updateGripperStatusLed(dt, nowSec);

    return sampled.darkLabBlend;
  }

  private updateWorkcellSyncedEffects(dt: number, nowSec: number): void {
    const stage = this.workcellStage;
    const isInspecting = !this.aiActive && (stage === 'INSPECTING' || stage === 'RELEASE');
    const isAlignOrDescend = !this.aiActive && (stage === 'ALIGN' || stage === 'DESCEND');
    const isGraspActive =
      !this.aiActive && (stage === 'GRASP' || stage === 'LIFT' || stage === 'RET_PLACE');
    const isConveyorBusy = !this.aiActive && stage !== 'IDLE' && stage !== 'INSPECTING';

    const glowAmt = this.aiActive ? 0 : smoothstep(this.lidOpenAmount);
    const activeMeta = this.activeModule ? WORKCELL_MODULE_NODE_MAP[this.activeModule] : null;
    const accentHex = activeMeta?.accentHex ?? '#5ce1ff';

    // 1. GLSL Scanning Hologram Cone + 3 Sweeping Out-of-Phase Rings
    if (this.holoCone && this.holoConeMat) {
      this.holoConeMat.uniforms.uTime.value = nowSec;
      this.holoConeMat.uniforms.uColor.value.set(accentHex);
      this.holoConeMat.uniforms.uOpacity.value = 0.72 * glowAmt;

      this.holoCone.position.y = 0.0095 + 0.036 * glowAmt;
      const sxz = 0.78 + 0.22 * glowAmt;
      this.holoCone.scale.set(sxz, Math.max(0.02, glowAmt), sxz);
      this.holoCone.visible = glowAmt > 0.02;

      // Animate child Pad_HoloRing_1..3 rising out-of-phase inside the cone
      for (let i = 0; i < this.holoRings.length; i += 1) {
        const { node, mat } = this.holoRings[i];
        node.visible = glowAmt > 0.04;
        if (node.visible) {
          const cycle = this.reducedMotion ? (i + 0.5) / 3 : (nowSec * 0.52 + i / 3) % 1.0;
          node.position.y = -0.032 + cycle * 0.062;
          const ringScale = 0.8 + cycle * 0.32;
          node.scale.set(ringScale, 1, ringScale);
          if (mat) {
            const edgeAlpha = Math.sin(cycle * Math.PI);
            mat.emissive.set(accentHex);
            mat.color.set(accentHex);
            mat.emissiveIntensity = (1.6 + 2.2 * edgeAlpha) * glowAmt;
            mat.opacity = clamp(edgeAlpha * 0.85 * glowAmt, 0.05, 0.9);
          }
        }
      }
    }

    // 2. Three Converging Inspection Laser Beams (Pad_LaserBeam_1..3)
    const targetLaser = isInspecting ? 1 : 0;
    this.laserBeamAmount += (targetLaser - this.laserBeamAmount) * Math.min(1, dt * 11.0);
    const laserOn = this.laserBeamAmount > 0.05;
    for (let i = 0; i < this.padLasers.length; i += 1) {
      const { node, mat } = this.padLasers[i];
      node.visible = laserOn;
      const s = laserOn ? 0.01 + 0.99 * smoothstep(this.laserBeamAmount) : 0.01;
      node.scale.setScalar(s);
      if (mat && laserOn) {
        const pulse = 2.4 + Math.sin(nowSec * 12.0 + i * 2.1) * 0.85;
        mat.emissive.set(accentHex);
        mat.emissiveIntensity = pulse * this.laserBeamAmount;
      }
    }

    // 3. Inspection Pad LED Ring, Glass Lens & Real Cyan Dynamic Uplight
    if (this.padRingMat) {
      if (activeMeta && glowAmt > 0.02) {
        this.padRingMat.emissive.set(accentHex);
        this.padRingMat.emissiveIntensity = 1.6 + 3.1 * glowAmt;
      } else {
        this.padRingMat.emissive.copy(LED_PEDESTAL_AMBER);
        this.padRingMat.emissiveIntensity = 1.35 + Math.sin(nowSec * 2.5) * 0.25;
      }
    }
    if (this.padLensMat) {
      this.padLensMat.emissive.set(accentHex);
      this.padLensMat.emissiveIntensity = 0.55 + 2.2 * glowAmt;
    }

    const targetPadLight = isInspecting ? 1.85 * glowAmt : 0.18;
    this.padUplight.color.set(activeMeta && glowAmt > 0.05 ? accentHex : '#5ce1ff');
    this.padUplight.intensity += (targetPadLight - this.padUplight.intensity) * Math.min(1, dt * 8);
    this.padUplight.visible = this.padUplight.intensity >= 0.05;

    // 4. Pickup Bay Dynamic PointLight (amber idle -> cyan lock-on flash -> energized amber grasp)
    let pickupColor = LED_AMBER;
    let pickupIntensity = 0.32;
    if (isAlignOrDescend) {
      pickupColor = LED_BRIGHT_CYAN;
      pickupIntensity = 1.45 + Math.sin(nowSec * 14.0) * 0.35;
    } else if (isGraspActive) {
      pickupColor = LED_AMBER;
      pickupIntensity = 1.9 + Math.sin(nowSec * 10.0) * 0.3;
    }
    this.pickupBayLight.color.lerp(pickupColor, Math.min(1, dt * 10));
    this.pickupBayLight.intensity +=
      (pickupIntensity - this.pickupBayLight.intensity) * Math.min(1, dt * 10);
    this.pickupBayLight.visible = this.pickupBayLight.intensity >= 0.05;

    // 5. Pickup Bay Laser Beams (Pickup_LaserBeam_+0.014 / -0.014)
    for (let i = 0; i < this.pickupLaserMats.length; i += 1) {
      const mat = this.pickupLaserMats[i];
      if (isAlignOrDescend) {
        mat.emissive.copy(LED_BRIGHT_CYAN);
        mat.emissiveIntensity = 2.5 + Math.sin(nowSec * 15.0 + i * 1.4) * 0.9;
      } else if (isGraspActive) {
        mat.emissive.copy(LED_AMBER);
        mat.emissiveIntensity = 2.8 + Math.sin(nowSec * 12.0) * 0.6;
      } else {
        mat.emissive.copy(LED_AMBER);
        mat.emissiveIntensity = 0.55 + Math.sin(nowSec * 3.0 + i) * 0.18;
      }
    }

    // 6. Conveyor Directional Chaser Chevrons (Conveyor_Chevron_1..6)
    const chaserSpeed = isConveyorBusy ? 9.5 : 3.2;
    for (let i = 0; i < this.chevronMats.length; i += 1) {
      const mat = this.chevronMats[i];
      const wave = 0.5 + 0.5 * Math.sin(nowSec * chaserSpeed - i * 0.95);
      const sharp = Math.pow(wave, 2.2);
      mat.emissiveIntensity = isConveyorBusy ? 0.5 + sharp * 2.7 : 0.35 + sharp * 1.35;
    }

    // 7. Portal Safety Beacon LEDs (double-flash when active, gentle heartbeat when idle)
    const beaconCycle = (nowSec * 1.35) % 1.0;
    const doubleFlash =
      beaconCycle < 0.12 || (beaconCycle > 0.22 && beaconCycle < 0.34) ? 1.0 : 0.0;
    const beaconInt = isConveyorBusy
      ? 0.45 + doubleFlash * 3.1
      : 0.75 + Math.sin(nowSec * 2.2) * 0.35;
    for (const mat of this.portalBeaconMats) {
      mat.emissiveIntensity = beaconInt;
    }

    // 8. Living HMI Monitor & PSU OLED Live Scan Bars (glTF Y sweep)
    if (!this.reducedMotion) {
      if (this.monitorScanBar) {
        const mFrac = (nowSec * 0.36) % 1.0;
        this.monitorScanBar.position.y = 0.044 - mFrac * 0.08;
      }
      if (this.psuScanBar) {
        const pFrac = (nowSec * 0.52) % 1.0;
        this.psuScanBar.position.y = 0.048 - pFrac * 0.02;
      }
    }

    // 9. Workcell Robot Pedestal Amber LED Breathing
    if (this.workcellPedestalLedMat) {
      this.workcellPedestalLedMat.emissiveIntensity =
        1.35 + Math.sin(nowSec * 2.2) * 0.45 + (this.aiActive ? 0.6 : 0);
    }

    // 10. Gripper Status LED Bar
    this.updateGripperStatusLed(dt, nowSec);
  }

  private stepWorkcellMode(dt: number, nowSec: number): number {
    const isMobile = this.viewportWidth < MOBILE_BREAKPOINT;

    if (this.aiActive) {
      // Mode B — AI Playground (50 Hz Genesis PPO RL or Analytical 4-DOF IK)
      const targetM: Vec3Tuple = [
        this.aiTargetMm[0] / 1000,
        this.aiTargetMm[1] / 1000,
        this.aiTargetMm[2] / 1000,
      ];
      blToGl(targetM[0], targetM[1], targetM[2], this.aiTargetOrb.position);
      this.aiTargetRing.position.copy(this.aiTargetOrb.position);
      this.aiTargetRing.lookAt(this.camera.position);
      const pulse = 1 + Math.sin(nowSec * 5.0) * 0.14;
      this.aiTargetRing.scale.setScalar(pulse);

      if (this.aiMode === 'ppo' && this.aiPolicy.ready) {
        this.aiAccum += dt;
        while (this.aiAccum >= 0.02) {
          this.aiAccum -= 0.02;
          const stepRes = this.aiPolicy.step50Hz(targetM);
          this.currentQ = clampJoint4Rad(stepRes.q);
          this.aiErrorMm = stepRes.distMm;
        }
        this.workcellPhaseLabel = `PPO 50 Hz · ERR ${this.aiErrorMm.toFixed(1)} mm`;
      } else {
        const ikQ = solveIk4Dof(targetM, 26.0, L4_TCP);
        const damp = 1 - Math.exp(-10.0 * dt);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.currentQ, ikQ, damp));
        const tcpM = computeFkTcp(this.currentQ, L4_TCP);
        this.aiErrorMm =
          Math.hypot(targetM[0] - tcpM[0], targetM[1] - tcpM[1], targetM[2] - tcpM[2]) * 1000;
        this.workcellPhaseLabel =
          this.aiMode === 'ppo'
            ? 'Loading Genesis PPO weights...'
            : `Analytical IK · ERR ${this.aiErrorMm.toFixed(1)} mm`;
      }

      const targetAlpha = this.aiErrorMm < 15 ? degToRad(14) : degToRad(38);
      this.currentAlpha += (targetAlpha - this.currentAlpha) * Math.min(1, dt * 8);
      this.lidOpenAmount = Math.max(0, this.lidOpenAmount - dt * 4);
    } else {
      // Mode B — 12-Stage Interruptible Pick-and-Place State Machine (~1.9s)
      this.workcellStageTime += dt;
      const stage = this.workcellStage;

      if (stage === 'IDLE') {
        const speed = this.hoveredWorkcellId ? 0.012 : 0.042;
        if (!this.reducedMotion) {
          this.conveyorOffset += speed * dt;
        }
        const breath = this.reducedMotion ? 0 : Math.sin(nowSec * 1.8) * 0.025;
        const targetIdle: Joint4 = [
          this.reducedMotion ? 0 : Math.sin(nowSec * 0.7) * 0.08,
          WORKCELL_HOME_Q[1] + breath,
          WORKCELL_HOME_Q[2] - breath,
          WORKCELL_HOME_Q[3],
        ];
        this.currentQ = clampJoint4Rad(lerpJoint4(this.currentQ, targetIdle, Math.min(1, dt * 4.5)));
        this.currentAlpha += (ALPHA_OPEN - this.currentAlpha) * Math.min(1, dt * 6);
        this.lidOpenAmount = Math.max(0, this.lidOpenAmount - dt * 5);
        this.workcellPhaseLabel = 'IDLE';
      } else if (stage === 'ALIGN') {
        const dur = 0.36;
        const u = smoothstep(this.workcellStageTime / dur);
        this.conveyorOffset =
          this.alignStartOffset + (this.alignTargetOffset - this.alignStartOffset) * u;
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_PRE_PICK, u));
        this.currentAlpha += (ALPHA_OPEN - this.currentAlpha) * Math.min(1, dt * 10);
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('DESCEND');
      } else if (stage === 'DESCEND') {
        const dur = 0.3;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_PICK, u));
        this.currentAlpha = ALPHA_OPEN;
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('GRASP');
      } else if (stage === 'GRASP') {
        const dur = 0.22;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = [...Q_PICK];
        this.currentAlpha = ALPHA_OPEN + (ALPHA_CLAMP - ALPHA_OPEN) * u;
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('LIFT');
      } else if (stage === 'LIFT') {
        const dur = 0.24;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_LIFT, u));
        this.currentAlpha = ALPHA_CLAMP;
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('CARRY');
      } else if (stage === 'CARRY') {
        const dur = 0.42;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_ABOVE_PAD, u));
        this.currentAlpha = ALPHA_CLAMP;
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('PLACE');
      } else if (stage === 'PLACE') {
        const dur = 0.28;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_PLACE, u));
        this.currentAlpha = ALPHA_CLAMP;
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('RELEASE');
      } else if (stage === 'RELEASE') {
        const dur = 0.22;
        this.currentQ = clampJoint4Rad(
          lerpJoint4(
            this.workcellStageStartQ,
            Q_RETREAT,
            smoothstep(Math.max(0, (this.workcellStageTime - 0.06) / 0.16))
          )
        );
        this.currentAlpha =
          ALPHA_CLAMP + (ALPHA_OPEN - ALPHA_CLAMP) * smoothstep(this.workcellStageTime / 0.14);
        if (this.workcellStageTime >= dur) {
          this.enterWorkcellStage('INSPECTING');
          if (this.activeModule && this.landedNotifiedId !== this.activeModule) {
            this.landedNotifiedId = this.activeModule;
            this.callbacks.onWorkcellModuleLanded?.(this.activeModule);
          }
        }
      } else if (stage === 'INSPECTING') {
        const breath = this.reducedMotion ? 0 : Math.sin(nowSec * 2.2) * 0.015;
        const watchQ: Joint4 = [
          Q_RETREAT[0],
          Q_RETREAT[1] + breath,
          Q_RETREAT[2] - breath,
          Q_RETREAT[3],
        ];
        this.currentQ = clampJoint4Rad(lerpJoint4(this.currentQ, watchQ, Math.min(1, dt * 5)));
        this.currentAlpha = ALPHA_OPEN;
        this.lidOpenAmount = Math.min(1, this.lidOpenAmount + dt * 4.5);
        if (!this.reducedMotion) {
          this.conveyorOffset += 0.016 * dt;
        }
      } else if (stage === 'RET_PICK') {
        this.lidOpenAmount = Math.max(0, this.lidOpenAmount - dt * 8);
        const dur = 0.28;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_PLACE, u));
        this.currentAlpha =
          this.workcellStageTime > 0.16
            ? ALPHA_OPEN +
              (ALPHA_CLAMP - ALPHA_OPEN) * smoothstep((this.workcellStageTime - 0.16) / 0.12)
            : ALPHA_OPEN;
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('RET_CARRY');
      } else if (stage === 'RET_CARRY') {
        const dur = 0.38;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_LIFT, u));
        this.currentAlpha = ALPHA_CLAMP;
        if (this.workcellStageTime >= dur) this.enterWorkcellStage('RET_PLACE');
      } else if (stage === 'RET_PLACE') {
        const dur = 0.26;
        const u = smoothstep(this.workcellStageTime / dur);
        this.currentQ = clampJoint4Rad(lerpJoint4(this.workcellStageStartQ, Q_PICK, u));
        this.currentAlpha =
          this.workcellStageTime > 0.16
            ? ALPHA_CLAMP +
              (ALPHA_OPEN - ALPHA_CLAMP) * smoothstep((this.workcellStageTime - 0.16) / 0.1)
            : ALPHA_CLAMP;
        if (this.workcellStageTime >= dur) {
          const nextMod = this.queuedModule;
          this.activeModule = null;
          this.queuedModule = null;
          if (nextMod) {
            this.startPickingModule(nextMod);
          } else {
            this.enterWorkcellStage('IDLE');
          }
        }
      }
    }

    if (this.rig) {
      applyRobotPoseToNodes(this.rig, this.currentQ, this.currentAlpha);
    }

    // Animate conveyor slats (pitch = 30mm along Blender +Y -> glTF -Z)
    if (this.slatsGroup) {
      const slatShift = ((this.conveyorOffset % 0.03) + 0.03) % 0.03;
      this.slatsGroup.position.z = -slatShift;
    }

    // Update 5 portfolio cartridges + split-lid pop-open animation
    const stage = this.workcellStage;
    for (const id of WORKCELL_MODULE_IDS) {
      const box = this.boxNodes.get(id);
      const lid = this.lidNodes.get(id);
      if (!box) continue;

      const isHeld =
        !this.aiActive &&
        id === this.activeModule &&
        (stage === 'LIFT' ||
          stage === 'CARRY' ||
          stage === 'PLACE' ||
          stage === 'RET_CARRY' ||
          stage === 'RET_PLACE');
      const isOnPad =
        !this.aiActive &&
        id === this.activeModule &&
        (stage === 'RELEASE' || stage === 'INSPECTING' || stage === 'RET_PICK');

      if (isHeld) {
        box.visible = true;
        this.getGripperPadMidGl(box.position);
        box.rotation.set(0, this.currentQ[0], 0);
        box.scale.setScalar(1.0);
      } else if (isOnPad) {
        box.visible = true;
        blToGl(INSPECTION_PAD_X, INSPECTION_PAD_Y, INSPECTION_BOX_Z, box.position);
        box.rotation.set(0, Q_PLACE[0], 0);
        box.scale.setScalar(1.0);
      } else {
        const yBl = this.getBoxConveyorY(id);
        const isHov = !this.aiActive && this.hoveredWorkcellId === id;
        const zLift = isHov ? 0.005 : 0.0;
        blToGl(CONVEYOR_X, yBl, CONVEYOR_BOX_Z + zLift, box.position);
        box.rotation.set(0, 0, 0);
        const edgeFade = clamp((0.285 - Math.abs(yBl)) / 0.045, 0, 1);
        box.visible = edgeFade > 0.05;
        box.scale.setScalar(0.75 + 0.25 * edgeFade);
      }

      if (lid) {
        const openAmt = !this.aiActive && id === this.activeModule ? smoothstep(this.lidOpenAmount) : 0;
        lid.position.y = 0.009 + openAmt * 0.012;
        lid.rotation.z = openAmt * 0.22;
      }
    }
    this.boxPickDirty = true;

    // Update all synchronized Workcell v2 lighting, hologram, lasers, chevrons, beacons & scan bars
    this.updateWorkcellSyncedEffects(dt, nowSec);

    // Split-Stage Workcell Camera Director (yields smoothly when user orbits via OrbitControls)
    if (!this.userOrbiting) {
      if (this.aiActive) {
        this.targetCamPos.copy(WORKCELL_CAM_AI_POS);
        this.targetCamLook.copy(WORKCELL_CAM_AI_LOOK);
      } else {
        const drawerOpen = Boolean(this.activeModule);
        if (drawerOpen) {
          this.targetCamPos.copy(
            isMobile ? WORKCELL_CAM_INSPECT_MOBILE_POS : WORKCELL_CAM_INSPECT_DESKTOP_POS
          );
          this.targetCamLook.copy(
            isMobile ? WORKCELL_CAM_INSPECT_MOBILE_LOOK : WORKCELL_CAM_INSPECT_DESKTOP_LOOK
          );
        } else {
          this.targetCamPos.copy(
            isMobile ? WORKCELL_CAM_HERO_MOBILE_POS : WORKCELL_CAM_HERO_DESKTOP_POS
          );
          this.targetCamLook.copy(
            isMobile ? WORKCELL_CAM_HERO_MOBILE_LOOK : WORKCELL_CAM_HERO_DESKTOP_LOOK
          );
        }
      }
      const camDamp = 1 - Math.exp(-4.2 * dt);
      this.camera.position.lerp(this.targetCamPos, camDamp);
      this.controls.target.lerp(this.targetCamLook, camDamp);
    }

    this.controls.update();

    // Clamp camera strictly inside the 360° enclosed architectural room so orbiting never clips a wall
    this.camera.position.x = clamp(this.camera.position.x, ROOM_CAM_MIN_X, ROOM_CAM_MAX_X);
    this.camera.position.y = clamp(this.camera.position.y, ROOM_CAM_MIN_Y, ROOM_CAM_MAX_Y);
    this.camera.position.z = clamp(this.camera.position.z, ROOM_CAM_MIN_Z, ROOM_CAM_MAX_Z);

    return 1.0;
  }

  private emitTelemetry(force = false): void {
    const tcpM = computeFkTcp(this.currentQ, L4_TCP);
    const q0 = Number(radToDeg(this.currentQ[0]).toFixed(1));
    const q1 = Number(radToDeg(this.currentQ[1]).toFixed(1));
    const q2 = Number(radToDeg(this.currentQ[2]).toFixed(1));
    const q3 = Number(radToDeg(this.currentQ[3]).toFixed(1));
    const gripperMm = Number(alphaRadToGripperMm(this.currentAlpha).toFixed(1));
    const alphaDeg = Number(radToDeg(this.currentAlpha).toFixed(1));
    const tcp0 = Math.round(tcpM[0] * 1000);
    const tcp1 = Math.round(tcpM[1] * 1000);
    const tcp2 = Math.round(tcpM[2] * 1000);
    const aiErr = Number(this.aiErrorMm.toFixed(1));
    const fps = Math.round(this.fpsSmooth);
    // Only track FPS in change signature where UI displays it (AI Lab & Classic); keeps Workcell IDLE at true 0 Hz
    const fpsSig = this.aiActive || this.mode !== 'workcell' ? fps : 0;

    const sig = `${q0}|${q1}|${q2}|${q3}|${gripperMm}|${alphaDeg}|${tcp0}|${tcp1}|${tcp2}|${this.activeSection}|${this.mode}|${this.workcellPhaseLabel}|${this.activeModule ?? ''}|${this.aiActive ? 1 : 0}|${this.aiMode}|${this.aiTargetMm[0]},${this.aiTargetMm[1]},${this.aiTargetMm[2]}|${aiErr}|${this.loadProgress.toFixed(2)}|${this.loadStage}|${this.isReady ? 1 : 0}|${this.workcellLoaded ? 1 : 0}|${this.workcellReadyToEnter ? 1 : 0}|${fpsSig}|${this.tier}`;
    if (!force && sig === this.lastTelemetrySig) {
      return;
    }
    this.lastTelemetrySig = sig;

    const snapshot: TelemetrySnapshot = {
      qDeg: [q0, q1, q2, q3],
      gripperMm,
      alphaDeg,
      tcpMm: [tcp0, tcp1, tcp2],
      activeSection: this.activeSection,
      mode: this.mode,
      workcellPhase: this.workcellPhaseLabel,
      activeModule: this.activeModule,
      aiActive: this.aiActive,
      aiMode: this.aiMode,
      aiTargetMm: [...this.aiTargetMm],
      aiErrorMm: aiErr,
      loadProgress: this.loadProgress,
      loadStage: this.loadStage,
      isReady: this.isReady,
      workcellLoaded: this.workcellLoaded,
      workcellReadyToEnter: this.workcellReadyToEnter,
      fps,
      tier: this.tier,
    };
    this.callbacks.onTelemetry(snapshot);
  }

  private tick = (now: number): void => {
    if (
      this.disposed ||
      this.contextLost ||
      this.externalPaused ||
      document.visibilityState === 'hidden'
    ) {
      this.rafId = 0;
      return;
    }

    this.rafId = requestAnimationFrame(this.tick);

    // Adaptive FPS: 30 FPS during Workcell IDLE & on mobile/tier2; ramp back to 60 FPS on interaction, animation, or AI Lab
    const isInteractiveOrActive =
      this.userDragging ||
      now - this.lastInteractionMs < 1200 ||
      (this.mode === 'workcell' && (this.workcellStage !== 'IDLE' || this.aiActive));
    const use30Fps =
      !isInteractiveOrActive &&
      ((this.mode === 'workcell' &&
        this.workcellStage === 'IDLE' &&
        !this.aiActive &&
        this.workcellReadyToEnter) ||
        this.tier === 'tier2' ||
        this.viewportWidth < MOBILE_BREAKPOINT);
    const minFrameMs = use30Fps ? 32.0 : 0;
    if (minFrameMs > 0 && now - this.lastRenderMs < minFrameMs) {
      return;
    }
    this.lastRenderMs = now;

    const rawDtMs = Math.max(1, now - this.prevTime);
    const dt = Math.min(0.05, rawDtMs / 1000);
    this.prevTime = now;
    this.elapsed += dt;

    // Moving-average FPS & automatic shadow downgrade guardrail (> 28ms for 2s when targeting 60 FPS)
    const instFps = 1000 / Math.min(rawDtMs, 250);
    this.fpsSmooth += (instFps - this.fpsSmooth) * 0.08;
    if (!this.shadowDowngraded && !use30Fps) {
      if (rawDtMs > 28) {
        this.slowFrameSeconds += dt;
        if (this.slowFrameSeconds > 2.0) {
          this.shadowDowngraded = true;
          this.keyLight.castShadow = false;
        }
      } else {
        this.slowFrameSeconds = Math.max(0, this.slowFrameSeconds - dt * 0.5);
      }
    }

    const darkLabBlend =
      this.mode === 'workcell'
        ? this.stepWorkcellMode(dt, this.elapsed)
        : this.stepEditorialMode(dt, this.elapsed);

    this.updateLighting(dt, darkLabBlend);

    // Throttle lattice buffer uploads to ~20 Hz (or immediately on theme/palette change)
    if (this.latticeGroup.visible) {
      const palKey = `${this.theme}|${this.mode}`;
      this.latticeAccum += dt;
      if (this.latticeAccum >= 0.05 || palKey !== this.lastLatticePaletteKey) {
        this.latticeAccum = 0;
        this.lastLatticePaletteKey = palKey;
        this.updateLatticeGeometry(this.elapsed);
      }
    }

    // Only regenerate shadow map when robot joints, gripper, active cartridge, or conveyor actually moved
    const shadowKey = `${this.mode}|${this.currentQ[0].toFixed(3)},${this.currentQ[1].toFixed(3)},${this.currentQ[2].toFixed(3)},${this.currentQ[3].toFixed(3)}|${this.currentAlpha.toFixed(3)}|${this.conveyorOffset.toFixed(3)}|${this.lidOpenAmount.toFixed(2)}|${this.activeModule ?? ''}|${this.workcellStage}`;
    if (this.shadowNeedsUpdate || shadowKey !== this.prevShadowKey) {
      this.prevShadowKey = shadowKey;
      this.shadowNeedsUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
    }

    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      this.stopLoop();
      return;
    }

    // Real render-gated Workcell readiness: require >= 2 rendered WebGL frames post-compile
    if (
      this.mode === 'workcell' &&
      this.workcellCompiled &&
      !this.workcellReadyToEnter
    ) {
      this.readyFrameCount += 1;
      if (this.readyFrameCount >= 2) {
        this.workcellReadyToEnter = true;
        this.loadStage = 'ready';
        this.loadProgress = 1;
        this.lastEmittedLoadProgress = 1;
        this.emitTelemetry(true);
      }
    }

    // Throttled 5 Hz (200 ms) telemetry emission; 0 Hz when values are unchanged
    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.2) {
      this.telemetryAccum = 0;
      this.emitTelemetry(false);
    }
  };

  private startLoop(): void {
    if (
      this.disposed ||
      this.contextLost ||
      this.externalPaused ||
      document.visibilityState === 'hidden'
    ) {
      return;
    }
    if (this.rafId === 0) {
      this.prevTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private stopLoop(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();

    this.resizeObserver.disconnect();
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('blur', this.onPointerReset);
    document.removeEventListener('mouseleave', this.onPointerReset);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    window.removeEventListener('pointerup', this.onCanvasPointerUp);
    canvas.removeEventListener('pointermove', this.onCanvasPointerMove);
    canvas.removeEventListener('click', this.onCanvasClick);
    canvas.removeEventListener('webglcontextlost', this.onWebglContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onWebglContextRestored);

    this.controls.removeEventListener('start', this.onControlsStart);
    this.controls.removeEventListener('end', this.onControlsEnd);
    this.controls.dispose();
    if (!this.dracoDisposed) {
      this.dracoDisposed = true;
      this.dracoLoader.dispose();
    }

    disposeObjectTree(this.scene);

    // Explicitly dispose procedural carbon weave & AO contact shadow textures
    this.carbonColorTex?.dispose();
    this.carbonBumpTex?.dispose();
    this.carbonRoughTex?.dispose();
    this.contactShadowTex?.dispose();
    this.carbonColorTex = null;
    this.carbonBumpTex = null;
    this.carbonRoughTex = null;
    this.contactShadowTex = null;

    this.envRenderTarget.dispose();
    this.pmrem.dispose();

    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}

export { DEFAULT_TELEMETRY_SNAPSHOT };
