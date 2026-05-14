import { Activity, Clock3, Gauge, RadioTower, ShieldAlert, TimerReset } from 'lucide-react';
import type { ReactNode } from 'react';
import type { LoadTestConfig, TaskStats } from '../types';
import { formatDuration, formatNumber } from '../utils/format';

interface MetricStripProps {
  config: LoadTestConfig;
  running: boolean;
  stats: TaskStats;
  onStop: () => void;
}

export function MetricStrip({ config, running, stats, onStop }: MetricStripProps) {
  const active = stats.running + stats.success + stats.failed + stats.timeout + stats.stalled;
  const successRate = stats.total ? (stats.success / stats.total) * 100 : 0;

  return (
    <header className="metric-strip">
      <div className="brand">
        <div className="brand-mark" aria-hidden>
          H
        </div>
        <div>
          <h1>Hive Load Lab</h1>
          <p>{config.targetEnv} / {config.scenarioId}</p>
        </div>
      </div>
      <div className="metric-row">
        <Metric icon={<RadioTower size={17} />} label="目标并发" value={formatNumber(config.concurrency)} />
        <Metric icon={<Activity size={17} />} label="活跃实例" value={formatNumber(active)} />
        <Metric icon={<Gauge size={17} />} label="成功率" value={`${successRate.toFixed(1)}%`} />
        <Metric icon={<TimerReset size={17} />} label="P95" value={`${formatNumber(stats.p95Latency)}ms`} />
        <Metric icon={<ShieldAlert size={17} />} label="错误率" value={`${stats.errorRate.toFixed(2)}%`} tone={stats.errorRate > config.thresholds.errorRate ? 'warn' : 'normal'} />
        <Metric icon={<Clock3 size={17} />} label="运行时间" value={formatDuration(stats.elapsedMs)} />
      </div>
      <button className={running ? 'stop-button' : 'stop-button muted'} type="button" onClick={onStop}>
        {running ? '暂停模拟' : '已暂停'}
      </button>
    </header>
  );
}

function Metric({ icon, label, value, tone = 'normal' }: { icon: ReactNode; label: string; value: string; tone?: 'normal' | 'warn' }) {
  return (
    <div className={`metric ${tone}`}>
      <span className="metric-icon">{icon}</span>
      <span>
        <small>{label}</small>
        <strong>{value}</strong>
      </span>
    </div>
  );
}
