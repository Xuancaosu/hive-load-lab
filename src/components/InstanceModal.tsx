import { Copy, LocateFixed, ScrollText, X } from 'lucide-react';
import type { LoadInstance } from '../types';
import { statusLabels } from '../data/simulation';
import { formatDuration, formatNumber } from '../utils/format';

interface InstanceModalProps {
  instance: LoadInstance;
  onClose: () => void;
}

export function InstanceModal({ instance, onClose }: InstanceModalProps) {
  const timeline = [
    ['排队', '账号池分配完成', 0],
    ['启动', `${instance.workerId} 接管执行`, 18],
    ['执行', instance.phase, 52],
    ['校验', instance.errorCode ? '触发异常分支' : '成功判定通过', 78]
  ];
  const isProblem = instance.status === 'failed' || instance.status === 'timeout' || instance.status === 'stalled';

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <article className="instance-modal" role="dialog" aria-modal="true" aria-labelledby="instance-title" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <p className="overline">实例详情</p>
            <h2 id="instance-title">{instance.id}</h2>
          </div>
          <div className={`modal-status ${instance.status}`}>{statusLabels[instance.status]}</div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭详情">
            <X size={18} />
          </button>
        </header>

        <div className="modal-actions">
          <button type="button"><Copy size={16} />复制 trace</button>
          <button type="button"><LocateFixed size={16} />定位蜂巢</button>
          <button type="button"><ScrollText size={16} />展开日志</button>
        </div>

        <div className="detail-grid">
          <section className="detail-card">
            <h3>运行摘要</h3>
            <dl>
              <div><dt>运行时间</dt><dd>{formatDuration(instance.durationMs)}</dd></div>
              <div><dt>当前阶段</dt><dd>{instance.phase}</dd></div>
              <div><dt>延迟</dt><dd>{formatNumber(instance.latencyMs)}ms</dd></div>
              <div><dt>Worker</dt><dd>{instance.workerId}</dd></div>
              <div><dt>Trace ID</dt><dd>trace-{instance.id}-{Math.round(instance.seed * 10000)}</dd></div>
            </dl>
          </section>

          <section className="detail-card">
            <h3>延迟曲线</h3>
            <svg className="sparkline" viewBox="0 0 360 130" role="img" aria-label="实例延迟曲线">
              <polyline
                fill="none"
                points={createSparkline(instance.seed)}
                stroke={isProblem ? '#ef5b49' : '#f5b543'}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="4"
              />
              <line x1="0" x2="360" y1="92" y2="92" stroke="rgba(255,255,255,.13)" strokeDasharray="6 7" />
            </svg>
          </section>

          <section className="detail-card wide">
            <h3>生命周期</h3>
            <div className="timeline">
              {timeline.map(([title, detail, offset]) => (
                <div className="timeline-item" key={title}>
                  <i style={{ left: `${offset}%` }} />
                  <strong>{title}</strong>
                  <span>{detail}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="detail-card wide">
            <h3>请求链路</h3>
            <div className="request-chain">
              <span>POST /api/auth/loginByEmail</span>
              <span>POST /api/chat/v2</span>
              <span>GET /api/sandbox/ensure-ready</span>
              <span>GET /preview-url</span>
              <span>POST /api/deployments/vercel</span>
            </div>
          </section>

          <section className={`detail-card wide ${isProblem ? 'problem' : ''}`}>
            <h3>{isProblem ? '失败诊断' : '日志片段'}</h3>
            <pre>{createLogs(instance)}</pre>
          </section>
        </div>
      </article>
    </div>
  );
}

function createSparkline(seed: number) {
  const points: string[] = [];
  for (let i = 0; i < 24; i += 1) {
    const x = (i / 23) * 360;
    const wave = Math.abs(Math.sin(i * 0.8 + seed * 6));
    const y = 106 - wave * 72 - seed * 16;
    points.push(`${x.toFixed(1)},${Math.max(16, y).toFixed(1)}`);
  }
  return points.join(' ');
}

function createLogs(instance: LoadInstance) {
  const trace = `trace-${instance.id}-${Math.round(instance.seed * 10000)}`;
  if (instance.errorCode) {
    return [
      `[${trace}] phase=${instance.phase}`,
      `[${trace}] latency=${instance.latencyMs}ms status=${instance.status}`,
      `[${trace}] error_code=${instance.errorCode}`,
      `[${trace}] message=${instance.errorMessage}`,
      `[${trace}] retry=1 next_action=collect-artifacts`
    ].join('\n');
  }
  return [
    `[${trace}] phase=${instance.phase}`,
    `[${trace}] latency=${instance.latencyMs}ms status=${instance.status}`,
    `[${trace}] assertion=task_success:true`,
    `[${trace}] preview_url=reachable`,
    `[${trace}] artifacts=metrics, logs, trace`
  ].join('\n');
}
