import { useMemo, useState } from 'react';
import { BottomStream } from './components/BottomStream';
import { ConfigPanel } from './components/ConfigPanel';
import { HiveCanvas } from './components/HiveCanvas';
import { InstanceModal } from './components/InstanceModal';
import { MetricStrip } from './components/MetricStrip';
import { StatusRail } from './components/StatusRail';
import { useLoadSimulation } from './hooks/useLoadSimulation';
import type { LoadInstance, StatusFilter } from './types';

export function App() {
  const simulation = useLoadSimulation();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [selected, setSelected] = useState<LoadInstance | null>(null);
  const [focusInstanceId, setFocusInstanceId] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(true);

  const handleStart = () => {
    setSelected(null);
    setFocusInstanceId(null);
    setFilter('all');
    simulation.start(simulation.config);
    setShowConfig(false);
  };

  const handleLocate = (id: string) => {
    const found = simulation.locateById(id);
    if (found) {
      setFocusInstanceId(found.id);
      setSelected(found);
      setFilter(found.status);
    }
  };

  const configPanel = useMemo(
    () => (
      <ConfigPanel
        compact={!showConfig}
        config={simulation.config}
        onChange={simulation.setConfig}
        onStart={handleStart}
      />
    ),
    [showConfig, simulation.config, simulation.setConfig]
  );

  return (
    <main className="app-shell">
      <MetricStrip config={simulation.config} running={simulation.running} stats={simulation.stats} onStop={simulation.stop} />

      <div className={showConfig ? 'workspace start-mode' : 'workspace'}>
        <div className="left-column">
          {configPanel}
          {!showConfig ? (
            <button className="secondary-button" type="button" onClick={() => setShowConfig(true)}>
              修改压测配置
            </button>
          ) : null}
        </div>

        <HiveCanvas
          filter={filter}
          focusInstanceId={focusInstanceId}
          instancesRef={simulation.instancesRef}
          running={simulation.running}
          runId={simulation.runId}
          onSelect={(instance) => {
            setFocusInstanceId(instance.id);
            setSelected(instance);
          }}
        />

        <StatusRail events={simulation.events} filter={filter} stats={simulation.stats} onFilterChange={setFilter} onLocate={handleLocate} />
      </div>

      <BottomStream events={simulation.events} stats={simulation.stats} />
      {selected ? <InstanceModal instance={selected} onClose={() => setSelected(null)} /> : null}
    </main>
  );
}
