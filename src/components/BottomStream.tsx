import { ListTree } from 'lucide-react';
import type { EventItem, TaskStats } from '../types';
import { statusLabels } from '../data/simulation';
import { formatTime } from '../utils/format';

interface BottomStreamProps {
  events: EventItem[];
  stats: TaskStats;
}

export function BottomStream({ events, stats }: BottomStreamProps) {
  const progress = stats.total ? ((stats.success + stats.failed + stats.timeout + stats.stalled) / stats.total) * 100 : 0;

  return (
    <section className="bottom-stream">
      <div className="stream-header">
        <span>
          <ListTree size={16} aria-hidden />
          阶段进度
        </span>
        <strong>{progress.toFixed(1)}%</strong>
      </div>
      <div className="progress-track">
        <i style={{ width: `${Math.min(100, progress)}%` }} />
      </div>
      <div className="stream-events">
        {events.slice(0, 8).map((event) => (
          <div className="stream-item" key={event.id}>
            <time>{formatTime(event.at)}</time>
            <span className={event.status}>{statusLabels[event.status]}</span>
            <strong>{event.instanceId}</strong>
            <em>{event.message}</em>
          </div>
        ))}
      </div>
    </section>
  );
}
