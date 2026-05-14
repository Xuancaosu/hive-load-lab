export type InstanceStatus = 'queued' | 'running' | 'success' | 'failed' | 'timeout' | 'stalled';

export type StatusFilter = InstanceStatus | 'all';

export interface LoadTestConfig {
  scenarioId: string;
  targetEnv: string;
  concurrency: number;
  rampSeconds: number;
  durationSeconds: number;
  accountPoolId: string;
  thresholds: {
    timeoutMs: number;
    p95Ms: number;
    errorRate: number;
  };
  successRule: string;
  safetyConfirm: boolean;
}

export interface LoadInstance {
  id: string;
  index: number;
  x: number;
  y: number;
  row: number;
  col: number;
  status: InstanceStatus;
  phase: string;
  startedAt: number;
  durationMs: number;
  latencyMs: number;
  workerId: string;
  errorCode?: string;
  errorMessage?: string;
  updatedAt: number;
  seed: number;
  progress: number;
}

export interface TaskStats {
  total: number;
  queued: number;
  running: number;
  success: number;
  failed: number;
  timeout: number;
  stalled: number;
  elapsedMs: number;
  avgLatency: number;
  p95Latency: number;
  errorRate: number;
  throughput: number;
}

export interface EventItem {
  id: string;
  at: number;
  instanceId: string;
  status: InstanceStatus;
  phase: string;
  message: string;
}
