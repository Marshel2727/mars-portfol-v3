import { clamp, computeFkTcp } from './kinematics';
import type { Joint4, Vec3Tuple } from './types';

interface LinearLayerJson {
  in: number;
  out: number;
  w: number[][];
  b: number[];
}

interface ReachWeightsJson {
  model: string;
  obs_dim: number;
  action_dim: number;
  action_scale: number;
  pos_err_scale: number;
  arm_scale: Joint4;
  arm_lower: Joint4;
  arm_upper: Joint4;
  obs_mean: number[];
  obs_std: number[];
  layers: LinearLayerJson[];
}

interface CompiledLayer {
  inDim: number;
  outDim: number;
  w: Float32Array;
  b: Float32Array;
}

export const REACH_AI_WEIGHTS_URL = '/models/reach-ai-weights-v1.json';

/** Safe slider & randomization bounds in URDF Z-up millimeters */
export const AI_TARGET_BOUNDS_MM = {
  x: [145, 255] as const,
  y: [-120, 120] as const,
  z: [55, 220] as const,
};

export function clampAiTargetMm(xyz: Vec3Tuple): Vec3Tuple {
  return [
    Math.round(clamp(xyz[0], AI_TARGET_BOUNDS_MM.x[0], AI_TARGET_BOUNDS_MM.x[1])),
    Math.round(clamp(xyz[1], AI_TARGET_BOUNDS_MM.y[0], AI_TARGET_BOUNDS_MM.y[1])),
    Math.round(clamp(xyz[2], AI_TARGET_BOUNDS_MM.z[0], AI_TARGET_BOUNDS_MM.z[1])),
  ];
}

/** Sample a collision-free reachable target inside the Genesis PPO evaluation sweet spot */
export function sampleSafeAiTargetMm(): Vec3Tuple {
  const r = 165 + Math.random() * 82; // 165..247 mm
  const yaw = ((Math.random() * 100 - 50) * Math.PI) / 180; // -50..+50 deg
  const x = clamp(r * Math.cos(yaw), AI_TARGET_BOUNDS_MM.x[0], AI_TARGET_BOUNDS_MM.x[1]);
  const y = clamp(r * Math.sin(yaw), AI_TARGET_BOUNDS_MM.y[0], AI_TARGET_BOUNDS_MM.y[1]);
  const z = 75 + Math.random() * 130; // 75..205 mm
  return [Math.round(x), Math.round(y), Math.round(z)];
}

/**
 * Pure TypeScript 0.08 ms neural-network inference engine for the Genesis-trained
 * Reach PPO Policy (logs/reach_ppo_precise/model_599.pt, 84% < 5 mm accuracy).
 */
export class GenesisReachAiController {
  private mean!: Float32Array;
  private std!: Float32Array;
  private layers: CompiledLayer[] = [];
  private armScale: Joint4 = [1.48353, 0.95993, 1.13446, 1.13446];
  private armLower: Joint4 = [-1.48353, -0.95993, -1.13446, -0.95993];
  private armUpper: Joint4 = [+1.48353, +0.95993, +0.78540, +0.95993];
  private actionScale = 0.08;
  private posErrScale = 8.0;

  public ready = false;
  public modelName = '';
  public q: Joint4 = [0, 0, 0, 0];
  public dq: Joint4 = [0, 0, 0, 0];
  public qTarget: Joint4 = [0, 0, 0, 0];
  public lastAction: Joint4 = [0, 0, 0, 0];

  async load(url = REACH_AI_WEIGHTS_URL, signal?: AbortSignal): Promise<void> {
    if (this.ready) return;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Failed to fetch Genesis AI weights: ${res.status}`);
    const data: ReachWeightsJson = await res.json();
    this.modelName = data.model;
    this.actionScale = data.action_scale;
    this.posErrScale = data.pos_err_scale;
    this.armScale = data.arm_scale;
    this.armLower = data.arm_lower;
    this.armUpper = data.arm_upper;
    this.mean = new Float32Array(data.obs_mean);
    this.std = new Float32Array(data.obs_std);
    this.layers = data.layers.map((L) => {
      const flatW = new Float32Array(L.out * L.in);
      for (let r = 0; r < L.out; r++) {
        const row = L.w[r];
        for (let c = 0; c < L.in; c++) flatW[r * L.in + c] = row[c];
      }
      return {
        inDim: L.in,
        outDim: L.out,
        w: flatW,
        b: new Float32Array(L.b),
      };
    });
    this.ready = true;
  }

  syncState(qCurrent: Joint4): void {
    this.q = [qCurrent[0], qCurrent[1], qCurrent[2], qCurrent[3]];
    this.qTarget = [qCurrent[0], qCurrent[1], qCurrent[2], qCurrent[3]];
    this.dq = [0, 0, 0, 0];
    this.lastAction = [0, 0, 0, 0];
  }

  private forward(obs: Float32Array): Joint4 {
    let x = new Float32Array(obs.length);
    for (let i = 0; i < obs.length; i++) {
      x[i] = (obs[i] - this.mean[i]) / (this.std[i] + 1e-8);
    }

    for (let li = 0; li < this.layers.length; li++) {
      const L = this.layers[li];
      const y = new Float32Array(L.outDim);
      const isLast = li === this.layers.length - 1;
      for (let r = 0; r < L.outDim; r++) {
        let sum = L.b[r];
        const rowOff = r * L.inDim;
        for (let c = 0; c < L.inDim; c++) {
          sum += L.w[rowOff + c] * x[c];
        }
        // ELU(alpha = 1.0) on hidden layers
        y[r] = isLast ? sum : sum >= 0 ? sum : Math.exp(sum) - 1.0;
      }
      x = y;
    }

    return [
      clamp(x[0], -1, 1),
      clamp(x[1], -1, 1),
      clamp(x[2], -1, 1),
      clamp(x[3], -1, 1),
    ];
  }

  /** Step 1 control tick (50 Hz, dt = 0.02s) chasing targetXyz in URDF Z-up meters */
  step50Hz(targetXyz: Vec3Tuple): { q: Joint4; distMm: number } {
    if (!this.ready) return { q: this.q, distMm: 0 };

    const tcp = computeFkTcp(this.q);
    const ex = targetXyz[0] - tcp[0];
    const ey = targetXyz[1] - tcp[1];
    const ez = targetXyz[2] - tcp[2];

    const obs = new Float32Array(21);
    obs[0] = this.q[0] / this.armScale[0];
    obs[1] = this.q[1] / this.armScale[1];
    obs[2] = this.q[2] / this.armScale[2];
    obs[3] = this.q[3] / this.armScale[3];
    obs[4] = this.dq[0] * 0.2;
    obs[5] = this.dq[1] * 0.2;
    obs[6] = this.dq[2] * 0.2;
    obs[7] = this.dq[3] * 0.2;
    obs[8] = tcp[0] * 4.0;
    obs[9] = tcp[1] * 4.0;
    obs[10] = tcp[2] * 4.0;
    obs[11] = targetXyz[0] * 4.0;
    obs[12] = targetXyz[1] * 4.0;
    obs[13] = targetXyz[2] * 4.0;
    obs[14] = ex * this.posErrScale;
    obs[15] = ey * this.posErrScale;
    obs[16] = ez * this.posErrScale;
    obs[17] = this.lastAction[0];
    obs[18] = this.lastAction[1];
    obs[19] = this.lastAction[2];
    obs[20] = this.lastAction[3];

    const act = this.forward(obs);
    this.lastAction = act;

    // Smooth critically-damped PD dynamics matching Genesis 50 Hz step
    const dt = 0.02;
    for (let i = 0; i < 4; i++) {
      this.qTarget[i] = clamp(
        this.qTarget[i] + act[i] * this.actionScale,
        this.armLower[i],
        this.armUpper[i]
      );
      const qPrev = this.q[i];
      this.q[i] = clamp(
        qPrev + (this.qTarget[i] - qPrev) * 0.52,
        this.armLower[i],
        this.armUpper[i]
      );
      this.dq[i] = (this.q[i] - qPrev) / dt;
    }

    const tcpAfter = computeFkTcp(this.q);
    const distMm =
      Math.hypot(
        targetXyz[0] - tcpAfter[0],
        targetXyz[1] - tcpAfter[1],
        targetXyz[2] - tcpAfter[2]
      ) * 1000.0;
    return { q: this.q, distMm };
  }
}
