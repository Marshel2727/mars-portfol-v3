import * as THREE from 'three';

import { clampAlphaRad, clampJoint4Rad } from './kinematics';
import type { Joint4, Vec3Tuple } from './types';

/** Convert Blender/URDF Z-up (x, y, z) -> Three.js/glTF Y-up (x, z, -y) */
export function blToGl(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(x, z, -y);
}

/** Convert Three.js/glTF Y-up Vector3 -> Blender/URDF Z-up [x, y, z] */
export function glToBl(v: THREE.Vector3): Vec3Tuple {
  return [v.x, -v.z, v.y];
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
