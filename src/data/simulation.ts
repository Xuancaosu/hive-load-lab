import type { EventItem, InstanceStatus, LoadInstance, LoadTestConfig, TaskStats } from '../types';

export const defaultConfig: LoadTestConfig = {
  scenarioId: 'creator-main-flow',
  targetEnv: 'loadtest-east-1',
  concurrency: 10000,
  rampSeconds: 90,
  durationSeconds: 600,
  accountPoolId: 'accounts-2026-05.csv',
  thresholds: {
    timeoutMs: 120000,
    p95Ms: 4500,
    errorRate: 2
  },
  successRule: 'HTTP 2xx + task_success=true + preview_url reachable',
  safetyConfirm: true
};

export const statusLabels: Record<InstanceStatus, string> = {
  queued: '排队',
  running: '运行中',
  success: '成功',
  failed: '失败',
  timeout: '超时',
  stalled: '停滞'
};

export const phaseLabels = [
  '登录认证',
  '准备账号池',
  '创建任务',
  '等待流式响应',
  '拉取预览',
  '发布确认',
  '收集指标'
];

export function createInstances(total: number): LoadInstance[] {
  const count = Math.max(1, Math.min(total, 24000));
  const hexRadius = 7.6;
  const spacingX = hexRadius * 1.85;
  const spacingY = hexRadius * 2.14;
  const cells = createHexClusterCells(count, spacingX, spacingY);

  return cells.map((cell, index) => {
    const seed = seededNoise(index + 17);

    return {
      id: `inst-${String(index + 1).padStart(5, '0')}`,
      index,
      x: cell.x,
      y: cell.y,
      row: cell.ring,
      col: cell.order,
      status: 'queued',
      phase: '排队等待',
      startedAt: Date.now(),
      durationMs: 0,
      latencyMs: 0,
      workerId: `worker-${String((index % 64) + 1).padStart(2, '0')}`,
      updatedAt: Date.now(),
      seed,
      progress: 0
    };
  });
}

function createHexClusterCells(count: number, spacingX: number, spacingY: number) {
  const fullRadius = getFullHexRadius(count);
  const cells = collectHexRingCells(fullRadius, spacingX, spacingY);
  const remaining = count - cells.length;

  if (remaining > 0) {
    const outerRing = collectSingleRingCells(fullRadius + 1, spacingX, spacingY);
    for (let index = 0; index < remaining; index += 1) {
      const outerIndex = Math.floor((index * outerRing.length) / remaining);
      cells.push(outerRing[outerIndex]);
    }
  }

  const centerX = cells.reduce((sum, cell) => sum + cell.x, 0) / cells.length;
  const centerY = cells.reduce((sum, cell) => sum + cell.y, 0) / cells.length;

  return cells
    .map((cell) => ({
      ...cell,
      x: cell.x - centerX,
      y: cell.y - centerY,
      distance: Math.hypot(cell.x - centerX, cell.y - centerY)
    }))
    .sort((a, b) => a.ring - b.ring || a.distance - b.distance || a.angle - b.angle)
    .map((cell, order) => ({ ...cell, order }));
}

function collectHexRingCells(radius: number, spacingX: number, spacingY: number) {
  const cells: Array<{ q: number; r: number; ring: number; x: number; y: number; angle: number }> = [];

  for (let q = -radius; q <= radius; q += 1) {
    const minR = Math.max(-radius, -q - radius);
    const maxR = Math.min(radius, -q + radius);
    for (let r = minR; r <= maxR; r += 1) {
      cells.push(toHexCell(q, r, spacingX, spacingY));
    }
  }

  return cells;
}

function collectSingleRingCells(radius: number, spacingX: number, spacingY: number) {
  return collectHexRingCells(radius, spacingX, spacingY)
    .filter((cell) => cell.ring === radius)
    .sort((a, b) => a.angle - b.angle);
}

function toHexCell(q: number, r: number, spacingX: number, spacingY: number) {
  const s = -q - r;
  const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
  const x = q * spacingX;
  const y = (r + q * 0.5) * spacingY;
  return {
    q,
    r,
    ring,
    x,
    y,
    angle: Math.atan2(y, x)
  };
}

function getFullHexRadius(count: number) {
  let radius = 0;
  while (hexCellCount(radius + 1) <= count) {
    radius += 1;
  }
  return radius;
}

function hexCellCount(radius: number) {
  return 1 + 3 * radius * (radius + 1);
}

export function advanceSimulation(
  instances: LoadInstance[],
  startedAt: number,
  now: number,
  config: LoadTestConfig
): EventItem[] {
  const elapsed = now - startedAt;
  const events: EventItem[] = [];
  const rampWindow = Math.max(1, config.rampSeconds * 1000);
  const durationWindow = Math.max(1, config.durationSeconds * 1000);

  for (const item of instances) {
    const was = item.status;
    const activationDelay = (item.index / Math.max(1, instances.length - 1)) * rampWindow;
    const life = elapsed - activationDelay;
    const inRamp = life >= 0;
    const phaseIndex = Math.max(0, Math.min(phaseLabels.length - 1, Math.floor((life / 9000) % phaseLabels.length)));

    item.durationMs = inRamp ? Math.max(0, life) : 0;
    item.latencyMs = inRamp ? Math.floor(160 + item.seed * 850 + Math.abs(Math.sin(life / 1300 + item.seed)) * 2600) : 0;
    item.phase = inRamp ? phaseLabels[phaseIndex] : '排队等待';
    item.updatedAt = now;
    item.progress = inRamp ? Math.min(1, life / durationWindow) : 0;

    if (!inRamp) {
      item.status = 'queued';
    } else if (life < 18000 + item.seed * 12000) {
      item.status = item.seed > 0.992 ? 'stalled' : 'running';
    } else {
      const failureMark = seededNoise(item.index * 13.31 + Math.floor(elapsed / 10000));
      if (failureMark > 0.985) {
        item.status = 'timeout';
        item.errorCode = 'TIMEOUT_PREVIEW_READY';
        item.errorMessage = 'preview readiness exceeded configured timeout';
      } else if (failureMark > 0.945) {
        item.status = 'failed';
        item.errorCode = 'TASK_ASSERTION_FAILED';
        item.errorMessage = 'task_success assertion returned false';
      } else {
        item.status = 'success';
        item.errorCode = undefined;
        item.errorMessage = undefined;
      }
    }

    if (was !== item.status && events.length < 16) {
      events.push({
        id: `${now}-${item.id}-${events.length}`,
        at: now,
        instanceId: item.id,
        status: item.status,
        phase: item.phase,
        message: eventMessage(item)
      });
    }
  }

  return events;
}

export function calculateStats(instances: LoadInstance[], startedAt: number): TaskStats {
  const stats: TaskStats = {
    total: instances.length,
    queued: 0,
    running: 0,
    success: 0,
    failed: 0,
    timeout: 0,
    stalled: 0,
    elapsedMs: Date.now() - startedAt,
    avgLatency: 0,
    p95Latency: 0,
    errorRate: 0,
    throughput: 0
  };
  const latencies: number[] = [];

  for (const instance of instances) {
    stats[instance.status] += 1;
    if (instance.latencyMs > 0) {
      latencies.push(instance.latencyMs);
    }
  }

  latencies.sort((a, b) => a - b);
  const totalLatency = latencies.reduce((sum, item) => sum + item, 0);
  stats.avgLatency = latencies.length ? Math.round(totalLatency / latencies.length) : 0;
  stats.p95Latency = latencies.length ? latencies[Math.floor(latencies.length * 0.95)] : 0;
  stats.errorRate = stats.total ? ((stats.failed + stats.timeout + stats.stalled) / stats.total) * 100 : 0;
  stats.throughput = Math.round((stats.success / Math.max(1, stats.elapsedMs / 1000)) * 10) / 10;
  return stats;
}

export function createInitialStats(total: number): TaskStats {
  return {
    total,
    queued: total,
    running: 0,
    success: 0,
    failed: 0,
    timeout: 0,
    stalled: 0,
    elapsedMs: 0,
    avgLatency: 0,
    p95Latency: 0,
    errorRate: 0,
    throughput: 0
  };
}

function eventMessage(instance: LoadInstance): string {
  if (instance.status === 'failed') {
    return '任务断言失败，已写入详情队列';
  }
  if (instance.status === 'timeout') {
    return '预览可用性超时，等待 trace 回收';
  }
  if (instance.status === 'stalled') {
    return '阶段停滞，worker heartbeat 延迟';
  }
  if (instance.status === 'success') {
    return '任务链路完成，preview_url 已确认';
  }
  if (instance.status === 'running') {
    return '实例进入执行窗口';
  }
  return '实例回到排队态';
}

function seededNoise(value: number): number {
  const x = Math.sin(value * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
