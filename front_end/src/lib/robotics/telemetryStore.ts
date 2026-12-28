import { useSyncExternalStore } from 'react';

import { DEFAULT_TELEMETRY_SNAPSHOT, type TelemetrySnapshot } from './types';

type Listener = () => void;

const listeners = new Set<Listener>();
let currentSnapshot: TelemetrySnapshot = { ...DEFAULT_TELEMETRY_SNAPSHOT };

function notifyListeners(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

export function getTelemetrySnapshot(): TelemetrySnapshot {
  return currentSnapshot;
}

export function subscribeTelemetry(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publishTelemetry(snapshot: TelemetrySnapshot): void {
  currentSnapshot = snapshot;
  notifyListeners();
}

export function patchTelemetry(patch: Partial<TelemetrySnapshot>): void {
  let changed = false;
  for (const key of Object.keys(patch) as (keyof TelemetrySnapshot)[]) {
    if (!Object.is(currentSnapshot[key], patch[key])) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  currentSnapshot = { ...currentSnapshot, ...patch };
  notifyListeners();
}

export function useRobotTelemetry(): TelemetrySnapshot {
  return useSyncExternalStore(
    subscribeTelemetry,
    getTelemetrySnapshot,
    () => DEFAULT_TELEMETRY_SNAPSHOT
  );
}
