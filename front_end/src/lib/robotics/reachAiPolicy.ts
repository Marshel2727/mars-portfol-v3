import { clamp, computeFkTcp } from './kinematics';
import type { Joint4, Vec3Tuple } from './types';

interface ReachBinaryHeader {
  model: string;
  obs_dim: number;
  action_dim: number;
  action_scale: number;
  pos_err_scale: number;
  arm_scale: Joint4;
  arm_lower: Joint4;
  arm_upper: Joint4;
  layers: { in: number; out: number }[];
}

interface CompiledLayer {
  inDim: number;
  outDim: number;
  w: Float32Array;
  b: Float32Array;
}

const MAGIC = 0x4941524d; // "MRAI" little-endian

export const REACH_AI_WEIGHTS_URL = '/models/reach-ai-weights-v1.bin';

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
 * Loads compact 184 KB Float32 binary weights and uses pre-allocated scratch buffers (0 GC).
 */
export class GenesisReachAiController {
  private mean!: Float32Array;
  private std!: Float32Array;
  private layers: CompiledLayer[] = [];
  private obsBuf!: Float32Array;
  private normBuf!: Float32Array;
  private layerBufs: Float32Array[] = [];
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
  private readonly stepResult: { q: Joint4; distMm: number } = { q: this.q, distMm: 0 };

  async load(url = REACH_AI_WEIGHTS_URL, signal?: AbortSignal): Promise<void> {
    if (this.ready) return;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Failed to fetch Genesis AI weights: ${res.status}`);

    const ab = await res.arrayBuffer();
    if (ab.byteLength < 12) {
      throw new Error('Invalid Genesis AI weights binary: truncated header');
    }

    const dv = new DataView(ab);
    if (dv.getUint32(0, true) !== MAGIC) {
      throw new Error('Invalid Genesis AI weights binary: bad magic');
    }

    const headerLen = dv.getUint32(4, true);
    const headerEnd = 8 + headerLen;
    if (headerEnd > ab.byteLength) {
      throw new Error('Invalid Genesis AI weights binary: corrupted header length');
    }

    const headerText = new TextDecoder().decode(new Uint8Array(ab, 8, headerLen));
    const header: ReachBinaryHeader = JSON.parse(headerText);
    const payloadOffset = (headerEnd + 3) & ~3;
    if (payloadOffset > ab.byteLength) {
      throw new Error('Invalid Genesis AI weights binary: corrupted payload offset');
    }

    const floats = new Float32Array(ab, payloadOffset);
    let offset = 0;

    const mean = floats.subarray(offset, offset + header.obs_dim);
    offset += header.obs_dim;
    const std = floats.subarray(offset, offset + header.obs_dim);
    offset += header.obs_dim;

    const layers: CompiledLayer[] = [];
    const layerBufs: Float32Array[] = [];
    for (let i = 0; i < header.layers.length; i++) {
      const spec = header.layers[i];
      const wLen = spec.out * spec.in;
      const w = floats.subarray(offset, offset + wLen);
      offset += wLen;
      const b = floats.subarray(offset, offset + spec.out);
      offset += spec.out;
      if (offset > floats.length) {
        throw new Error('Invalid Genesis AI weights binary: truncated tensor data');
      }
      layers.push({ inDim: spec.in, outDim: spec.out, w, b });
      layerBufs.push(new Float32Array(spec.out));
    }

    this.modelName = header.model;
    this.actionScale = header.action_scale;
    this.posErrScale = header.pos_err_scale;
    this.armScale = header.arm_scale;
    this.armLower = header.arm_lower;
    this.armUpper = header.arm_upper;
    this.mean = mean;
    this.std = std;
    this.layers = layers;
    // Pre-allocate all inference scratch buffers once for 0-GC 50 Hz execution
    this.obsBuf = new Float32Array(header.obs_dim);
    this.normBuf = new Float32Array(header.obs_dim);
    this.layerBufs = layerBufs;
    this.ready = true;
  }

  syncState(qCurrent: Joint4): void {
    this.q[0] = qCurrent[0];
    this.q[1] = qCurrent[1];
    this.q[2] = qCurrent[2];
    this.q[3] = qCurrent[3];
    this.qTarget[0] = qCurrent[0];
    this.qTarget[1] = qCurrent[1];
    this.qTarget[2] = qCurrent[2];
    this.qTarget[3] = qCurrent[3];
    this.dq[0] = 0;
    this.dq[1] = 0;
    this.dq[2] = 0;
    this.dq[3] = 0;
    this.lastAction[0] = 0;
    this.lastAction[1] = 0;
    this.lastAction[2] = 0;
    this.lastAction[3] = 0;
  }

  private forward(obs: Float32Array): void {
    const norm = this.normBuf;
    const mean = this.mean;
    const std = this.std;
    for (let i = 0; i < obs.length; i++) {
      norm[i] = (obs[i] - mean[i]) / (std[i] + 1e-8);
    }

    let x = norm;
    const layerCount = this.layers.length;
    for (let li = 0; li < layerCount; li++) {
      const L = this.layers[li];
      const y = this.layerBufs[li];
      const isLast = li === layerCount - 1;
      const w = L.w;
      const b = L.b;
      const inDim = L.inDim;
      const outDim = L.outDim;
      for (let r = 0; r < outDim; r++) {
        let sum = b[r];
        const rowOff = r * inDim;
        for (let c = 0; c < inDim; c++) {
          sum += w[rowOff + c] * x[c];
        }
        // ELU(alpha = 1.0) on hidden layers
        y[r] = isLast ? sum : sum >= 0 ? sum : Math.exp(sum) - 1.0;
      }
      x = y;
    }

    this.lastAction[0] = clamp(x[0], -1, 1);
    this.lastAction[1] = clamp(x[1], -1, 1);
    this.lastAction[2] = clamp(x[2], -1, 1);
    this.lastAction[3] = clamp(x[3], -1, 1);
  }

  /** Step 1 control tick (50 Hz, dt = 0.02s) chasing targetXyz in URDF Z-up meters */
  step50Hz(targetXyz: Vec3Tuple): { q: Joint4; distMm: number } {
    if (!this.ready) {
      this.stepResult.q = this.q;
      this.stepResult.distMm = 0;
      return this.stepResult;
    }

    const tcp = computeFkTcp(this.q);
    const ex = targetXyz[0] - tcp[0];
    const ey = targetXyz[1] - tcp[1];
    const ez = targetXyz[2] - tcp[2];

    const obs = this.obsBuf;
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

    this.forward(obs);

    // Smooth critically-damped PD dynamics matching Genesis 50 Hz step
    const dt = 0.02;
    for (let i = 0; i < 4; i++) {
      this.qTarget[i] = clamp(
        this.qTarget[i] + this.lastAction[i] * this.actionScale,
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
    this.stepResult.q = this.q;
    this.stepResult.distMm =
      Math.hypot(
        targetXyz[0] - tcpAfter[0],
        targetXyz[1] - tcpAfter[1],
        targetXyz[2] - tcpAfter[2]
      ) * 1000.0;
    return this.stepResult;
  }
}
