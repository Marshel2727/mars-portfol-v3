import * as THREE from 'three';
import type { Joint4, Vec3Tuple } from './types';

export type { Joint4, Vec3Tuple };

// Exact CAD-verified collision-free joint limits (rad) matching robot_arm_4dof_j5.urdf
// J1 ∈ [-85°, +85°], J2 ∈ [-55°, +55°], J3 ∈ [-65°, +45°], J4 ∈ [-55°, +55°]
export const ARM_LOWER: Joint4 = [-1.48353, -0.95993, -1.13446, -0.95993];
export const ARM_UPPER: Joint4 = [+1.48353, +0.95993, +0.78540, +0.95993];

export const ARM_LOWER_DEG: Joint4 = [-85, -55, -65, -55];
export const ARM_UPPER_DEG: Joint4 = [85, 55, 45, 55];

// Exact link lengths from SOLIDWORKS URDF (meters)
export const D1_BASE_H = 0.080;
export const L2_UPPER = 0.110;
export const L3_FORE = 0.110;
export const L4_GRASP = 0.1055;
export const L4_TCP = 0.1085;

// Workcell verified physical coordinates in URDF/Blender Z-up meters
export const CONVEYOR_X = 0.215;
export const CONVEYOR_BELT_Z = 0.032;
export const CONVEYOR_BOX_Z = 0.048; // belt top (0.032) + half box height (0.016)
export const PICKUP_Y = 0.0;

export const INSPECTION_PAD_X = 0.085;
export const INSPECTION_PAD_Y = -0.195;
export const INSPECTION_PAD_TOP_Z = 0.008;
export const INSPECTION_BOX_Z = 0.024; // pad top (0.008) + half box height (0.016)

// Parallel 4-bar gripper crank angle bounds (rad & deg)
export const ALPHA_MIN_DEG = 0.0;
export const ALPHA_MAX_DEG = 65.0;
export const ALPHA_OPEN_DEG = 52.0;
export const ALPHA_CLAMP_DEG = 22.1;

export const ALPHA_MIN = 0.0;
export const ALPHA_MAX = (ALPHA_MAX_DEG * Math.PI) / 180.0;
export const ALPHA_OPEN = (ALPHA_OPEN_DEG * Math.PI) / 180.0;
export const ALPHA_CLAMP = (ALPHA_CLAMP_DEG * Math.PI) / 180.0;

// Collision-free radial sweet spot (meters)
export const WORKSPACE_R_MIN = 0.145;
export const WORKSPACE_R_MAX = 0.265;

export const DEG_TO_RAD = Math.PI / 180.0;
export const RAD_TO_DEG = 180.0 / Math.PI;

export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD_TO_DEG;
}

/** Convert Blender/URDF Z-up (x, y, z) -> Three.js/glTF Y-up (x, z, -y) */
export function blToGl(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, z, -y);
}

/** Convert Three.js/glTF Y-up Vector3 -> Blender/URDF Z-up [x, y, z] */
export function glToBl(v: THREE.Vector3): Vec3Tuple {
  return [v.x, -v.z, v.y];
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function clampJoint4Rad(q: Joint4): Joint4 {
  return [
    clamp(q[0], ARM_LOWER[0], ARM_UPPER[0]),
    clamp(q[1], ARM_LOWER[1], ARM_UPPER[1]),
    clamp(q[2], ARM_LOWER[2], ARM_UPPER[2]),
    clamp(q[3], ARM_LOWER[3], ARM_UPPER[3]),
  ];
}

export function clampJoint4Deg(qDeg: Joint4): Joint4 {
  return [
    clamp(qDeg[0], ARM_LOWER_DEG[0], ARM_UPPER_DEG[0]),
    clamp(qDeg[1], ARM_LOWER_DEG[1], ARM_UPPER_DEG[1]),
    clamp(qDeg[2], ARM_LOWER_DEG[2], ARM_UPPER_DEG[2]),
    clamp(qDeg[3], ARM_LOWER_DEG[3], ARM_UPPER_DEG[3]),
  ];
}

export function clampAlphaRad(alpha: number): number {
  return clamp(alpha, ALPHA_MIN, ALPHA_MAX);
}

export function clampAlphaDeg(alphaDeg: number): number {
  return clamp(alphaDeg, ALPHA_MIN_DEG, ALPHA_MAX_DEG);
}

/** Convert 4-bar parallel crank angle alpha (rad) to physical jaw opening (mm) */
export function alphaRadToGripperMm(alphaRad: number): number {
  const safeAlpha = clampAlphaRad(alphaRad);
  // Matches CAD parallel linkage (52.0 deg -> 46.8 mm, 22.1 deg -> 22.3 mm, max 58 mm)
  return clamp(2.0 * 29.7 * Math.sin(safeAlpha), 0, 58.0);
}

/** Minimum-jerk 5th-order smoothstep S-curve in [0, 1] */
export function smoothstep(u: number): number {
  const t = clamp(u, 0, 1);
  return t * t * t * (10 + t * (-15 + 6 * t));
}

export function lerpJoint4(a: Joint4, b: Joint4, u: number): Joint4 {
  return [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
    a[3] + (b[3] - a[3]) * u,
  ];
}

/** Exact Forward Kinematics in URDF Z-up coordinates (verified to 0.01 mm vs Genesis) */
export function computeFkTcp(q: Joint4, l4 = L4_TCP): Vec3Tuple {
  const [q1, q2, q3, q4] = q;
  const th3 = q2 + q3;
  const th4 = th3 + q4;
  const r = L2_UPPER * Math.sin(q2) + L3_FORE * Math.cos(th3) + l4 * Math.cos(th4);
  const z = D1_BASE_H + L2_UPPER * Math.cos(q2) - L3_FORE * Math.sin(th3) - l4 * Math.sin(th4);
  return [r * Math.cos(q1), r * Math.sin(q1), z];
}

/** Exact analytical 4-DOF Inverse Kinematics with automatic collision-free wrist pitch selection */
export function solveIk4Dof(
  targetXyz: Vec3Tuple,
  preferredPitchDeg = 28.0,
  l4 = L4_GRASP
): Joint4 {
  const [x, y, z] = targetXyz;
  const q1 = clamp(Math.atan2(y, x), ARM_LOWER[0], ARM_UPPER[0]);
  const r = Math.hypot(x, y);

  let bestQ: Joint4 | null = null;
  let bestScore = -1e9;

  for (let k = 0; k < 56; k++) {
    const pitchDeg = 6.0 + k * 0.95;
    const th4 = (pitchDeg * Math.PI) / 180.0;
    const rw = r - l4 * Math.cos(th4);
    const zwRel = z + l4 * Math.sin(th4) - D1_BASE_H;
    const zwAbs = zwRel + D1_BASE_H;

    if (zwAbs < 0.036) continue;
    if (rw < 0.088 && zwAbs < 0.095) continue;

    const d = Math.hypot(rw, zwRel);
    if (d > L2_UPPER + L3_FORE - 0.002 || d < 0.035) continue;

    const cosA = (d * d + L2_UPPER * L2_UPPER - L3_FORE * L3_FORE) / (2.0 * L2_UPPER * d);
    if (Math.abs(cosA) > 1.0) continue;

    const q2 = Math.atan2(rw, zwRel) - Math.acos(cosA);
    const dx = rw - L2_UPPER * Math.sin(q2);
    const dz = zwRel - L2_UPPER * Math.cos(q2);
    const th3 = Math.atan2(-dz, dx);
    const q3 = th3 - q2;
    const q4 = th4 - th3;

    const q: Joint4 = [q1, q2, q3, q4];
    const margin = Math.min(
      q[0] - ARM_LOWER[0],
      ARM_UPPER[0] - q[0],
      q[1] - ARM_LOWER[1],
      ARM_UPPER[1] - q[1],
      q[2] - ARM_LOWER[2],
      ARM_UPPER[2] - q[2],
      q[3] - ARM_LOWER[3],
      ARM_UPPER[3] - q[3]
    );
    if (margin < 0.01) continue;

    const score = margin - 0.008 * Math.abs(pitchDeg - preferredPitchDeg);
    if (score > bestScore) {
      bestScore = score;
      bestQ = q;
    }
  }

  if (bestQ) return bestQ;

  // Safe clipped fallback
  const th4 = (preferredPitchDeg * Math.PI) / 180.0;
  const rw = Math.max(0.06, r - l4 * Math.cos(th4));
  const zwRel = z + l4 * Math.sin(th4) - D1_BASE_H;
  const d = clamp(Math.hypot(rw, zwRel), 0.04, L2_UPPER + L3_FORE - 0.003);
  const cosA = clamp((d * d + L2_UPPER * L2_UPPER - L3_FORE * L3_FORE) / (2.0 * L2_UPPER * d), -1, 1);
  const q2 = Math.atan2(rw, zwRel) - Math.acos(cosA);
  const dx = rw - L2_UPPER * Math.sin(q2);
  const dz = zwRel - L2_UPPER * Math.cos(q2);
  const th3 = Math.atan2(-dz, dx);
  return clampJoint4Rad([q1, q2, th3 - q2, th4 - th3]);
}

export interface RobotRigNodes {
  j1: THREE.Object3D;
  j2: THREE.Object3D;
  j3: THREE.Object3D;
  j4: THREE.Object3D;
  crankL: THREE.Object3D;
  jawL: THREE.Object3D;
  crankR: THREE.Object3D;
  jawR: THREE.Object3D;
  folL: THREE.Object3D;
  folR: THREE.Object3D;
  tcp?: THREE.Object3D;
}

/**
 * Apply exact URDF joint angles (rad) to Three.js glTF Y-up robot pivot nodes.
 * Blender Z -> Three.js +Y, Blender +Y -> Three.js -Z.
 */
export function applyRobotPoseToNodes(nodes: RobotRigNodes, q: Joint4, alpha: number): void {
  const safeQ = clampJoint4Rad(q);
  const safeAlpha = clampAlphaRad(alpha);

  nodes.j1.rotation.set(0, safeQ[0], 0);
  nodes.j2.rotation.set(0, 0, -safeQ[1]);
  nodes.j3.rotation.set(0, 0, -safeQ[2]);
  nodes.j4.rotation.set(0, 0, -safeQ[3]);

  // Synchronized 4-bar parallel linkage (0.00 deg lag)
  nodes.crankL.rotation.set(0, -safeAlpha, 0);
  nodes.jawL.rotation.set(0, +safeAlpha, 0);
  nodes.crankR.rotation.set(0, +safeAlpha, 0);
  nodes.jawR.rotation.set(0, -safeAlpha, 0);
  nodes.folL.rotation.set(0, -safeAlpha, 0);
  nodes.folR.rotation.set(0, +safeAlpha, 0);
}
