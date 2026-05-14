import { AlertTriangle, Database, Play, ShieldCheck, SlidersHorizontal, Upload } from 'lucide-react';
import type { ChangeEvent } from 'react';
import type { LoadTestConfig } from '../types';

interface ConfigPanelProps {
  config: LoadTestConfig;
  compact?: boolean;
  onChange: (config: LoadTestConfig) => void;
  onStart: (config: LoadTestConfig) => void;
}

const scenarios = [
  { id: 'creator-main-flow', name: 'Creator 主链路' },
  { id: 'api-read-heavy', name: 'API 读多写少' },
  { id: 'streaming-agent', name: 'AI Streaming Agent' }
];

export function ConfigPanel({ config, compact = false, onChange, onStart }: ConfigPanelProps) {
  const update = <K extends keyof LoadTestConfig>(key: K, value: LoadTestConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const updateNumber = (key: keyof Pick<LoadTestConfig, 'concurrency' | 'rampSeconds' | 'durationSeconds'>) => {
    return (event: ChangeEvent<HTMLInputElement>) => update(key, Number(event.target.value) as never);
  };

  const updateThreshold = (key: keyof LoadTestConfig['thresholds']) => {
    return (event: ChangeEvent<HTMLInputElement>) => {
      onChange({
        ...config,
        thresholds: {
          ...config.thresholds,
          [key]: Number(event.target.value)
        }
      });
    };
  };

  return (
    <section className={`panel config-panel ${compact ? 'config-panel-compact' : ''}`}>
      <div className="config-scroll">
        <div className="panel-heading">
          <div>
            <p className="overline">压测编排</p>
            <h2>配置压测任务</h2>
          </div>
          <SlidersHorizontal size={18} aria-hidden />
        </div>

        <label className="field">
          <span>目标环境</span>
          <select value={config.targetEnv} onChange={(event) => update('targetEnv', event.target.value)}>
            <option value="loadtest-east-1">loadtest-east-1</option>
            <option value="staging-isolated">staging-isolated</option>
            <option value="sandbox-cluster-a">sandbox-cluster-a</option>
          </select>
        </label>

        <label className="field">
          <span>场景 / API 链路</span>
          <select value={config.scenarioId} onChange={(event) => update('scenarioId', event.target.value)}>
            {scenarios.map((scenario) => (
              <option key={scenario.id} value={scenario.id}>
                {scenario.name}
              </option>
            ))}
          </select>
        </label>

        <div className="field-grid">
          <label className="field">
            <span>并发数</span>
            <input min={100} max={24000} step={100} type="number" value={config.concurrency} onChange={updateNumber('concurrency')} />
          </label>
          <label className="field">
            <span>Ramp-up</span>
            <input min={5} max={600} type="number" value={config.rampSeconds} onChange={updateNumber('rampSeconds')} />
          </label>
        </div>

        <div className="quick-scale" aria-label="并发规模快捷选择">
          {[100, 1000, 5000, 10000, 20000].map((size) => (
            <button
              className={config.concurrency === size ? 'scale-button active' : 'scale-button'}
              key={size}
              type="button"
              onClick={() => update('concurrency', size)}
            >
              {size === 100 ? '100' : size >= 10000 ? `${size / 10000}w` : `${size / 1000}k`}
            </button>
          ))}
        </div>

        <label className="field">
          <span>持续时间</span>
          <input min={60} max={7200} type="number" value={config.durationSeconds} onChange={updateNumber('durationSeconds')} />
        </label>

        <label className="field upload-field">
          <span>账号池 / CSV</span>
          <div>
            <Database size={15} aria-hidden />
            <input value={config.accountPoolId} onChange={(event) => update('accountPoolId', event.target.value)} />
            <Upload size={15} aria-hidden />
          </div>
        </label>

        <div className="threshold-box">
          <div className="threshold-title">
            <AlertTriangle size={15} aria-hidden />
            <span>阈值</span>
          </div>
          <div className="field-grid">
            <label className="field">
              <span>超时 ms</span>
              <input type="number" value={config.thresholds.timeoutMs} onChange={updateThreshold('timeoutMs')} />
            </label>
            <label className="field">
              <span>P95 ms</span>
              <input type="number" value={config.thresholds.p95Ms} onChange={updateThreshold('p95Ms')} />
            </label>
          </div>
          <label className="field">
            <span>错误率 %</span>
            <input type="number" value={config.thresholds.errorRate} onChange={updateThreshold('errorRate')} />
          </label>
        </div>

        <label className="field">
          <span>成功判定</span>
          <textarea rows={3} value={config.successRule} onChange={(event) => update('successRule', event.target.value)} />
        </label>
      </div>

      <div className="config-actions">
        <label className="safety-check">
          <input checked={config.safetyConfirm} type="checkbox" onChange={(event) => update('safetyConfirm', event.target.checked)} />
          <span>
            <ShieldCheck size={16} aria-hidden />
            已确认目标为独立压测环境
          </span>
        </label>

        <button className="start-button" type="button" disabled={!config.safetyConfirm} onClick={() => onStart(config)}>
          <Play size={18} fill="currentColor" aria-hidden />
          开始压测
        </button>
      </div>
    </section>
  );
}
