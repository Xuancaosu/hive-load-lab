import { Filter, LocateFixed, Search } from 'lucide-react';
import { statusLabels } from '../data/simulation';
import type { EventItem, InstanceStatus, StatusFilter, TaskStats } from '../types';
import { formatDuration, formatNumber } from '../utils/format';

interface StatusRailProps {
  events: EventItem[];
  filter: StatusFilter;
  onFilterChange: (filter: StatusFilter) => void;
  onLocate: (id: string) => void;
  stats: TaskStats;
}

const statuses: InstanceStatus[] = ['queued', 'running', 'success', 'failed', 'timeout', 'stalled'];

export function StatusRail({ events, filter, onFilterChange, onLocate, stats }: StatusRailProps) {
  const counts: Record<InstanceStatus, number> = {
    queued: stats.queued,
    running: stats.running,
    success: stats.success,
    failed: stats.failed,
    timeout: stats.timeout,
    stalled: stats.stalled
  };

  return (
    <aside className="panel status-rail">
      <div className="panel-heading">
        <div>
          <p className="overline">状态分布</p>
          <h2>实例筛选</h2>
        </div>
        <Filter size={18} aria-hidden />
      </div>

      <button className={filter === 'all' ? 'status-filter active' : 'status-filter'} type="button" onClick={() => onFilterChange('all')}>
        <span>全部实例</span>
        <strong>{formatNumber(stats.total)}</strong>
      </button>
      {statuses.map((status) => (
        <button
          className={filter === status ? `status-filter active ${status}` : `status-filter ${status}`}
          key={status}
          type="button"
          onClick={() => onFilterChange(status)}
        >
          <span>
            <i className={`dot ${status}`} />
            {statusLabels[status]}
          </span>
          <strong>{formatNumber(counts[status])}</strong>
        </button>
      ))}

      <div className="locate-box">
        <label>
          <Search size={15} aria-hidden />
          <input
            placeholder="定位 inst-00042"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                onLocate(event.currentTarget.value.trim());
              }
            }}
          />
        </label>
        <button type="button" onClick={() => onLocate('inst-00042')} aria-label="定位示例实例">
          <LocateFixed size={16} />
        </button>
      </div>

      <div className="rail-section">
        <div className="section-heading">
          <span>实时事件</span>
          <small>{formatDuration(stats.elapsedMs)}</small>
        </div>
        <div className="event-list">
          {events.slice(0, 12).map((event) => (
            <button className="event-row" key={event.id} type="button" onClick={() => onLocate(event.instanceId)}>
              <span className={`event-status ${event.status}`} />
              <span>
                <strong>{event.instanceId}</strong>
                <small>{event.phase} / {event.message}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
