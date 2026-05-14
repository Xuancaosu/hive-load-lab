import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { advanceSimulation, calculateStats, createInitialStats, createInstances, defaultConfig } from '../data/simulation';
import type { EventItem, LoadInstance, LoadTestConfig, TaskStats } from '../types';

export function useLoadSimulation() {
  const [config, setConfig] = useState<LoadTestConfig>(defaultConfig);
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [runId, setRunId] = useState(0);
  const [stats, setStats] = useState<TaskStats>(() => createInitialStats(defaultConfig.concurrency));
  const instancesRef = useRef<LoadInstance[]>(createInstances(defaultConfig.concurrency));
  const startedAtRef = useRef(Date.now());

  const start = useCallback((nextConfig: LoadTestConfig) => {
    const cappedConfig = {
      ...nextConfig,
      concurrency: Math.max(100, Math.min(nextConfig.concurrency, 24000))
    };
    const now = Date.now();
    const instances = createInstances(cappedConfig.concurrency);
    instancesRef.current = instances;
    startedAtRef.current = now;
    setConfig(cappedConfig);
    setStats(createInitialStats(cappedConfig.concurrency));
    setEvents([
      {
        id: `${now}-start`,
        at: now,
        instanceId: 'task',
        status: 'running',
        phase: '任务启动',
        message: `并发 ${cappedConfig.concurrency.toLocaleString()}，ramp-up ${cappedConfig.rampSeconds}s，目标 ${cappedConfig.targetEnv}`
      }
    ]);
    setRunId((value) => value + 1);
    setRunning(true);
  }, []);

  const stop = useCallback(() => {
    setRunning(false);
  }, []);

  useEffect(() => {
    if (!running) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      const now = Date.now();
      const nextEvents = advanceSimulation(instancesRef.current, startedAtRef.current, now, config);
      setStats(calculateStats(instancesRef.current, startedAtRef.current));
      if (nextEvents.length) {
        setEvents((items) => [...nextEvents, ...items].slice(0, 80));
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [config, running]);

  const locateById = useCallback((id: string) => {
    return instancesRef.current.find((item) => item.id === id);
  }, []);

  return useMemo(
    () => ({
      config,
      events,
      instancesRef,
      locateById,
      running,
      runId,
      setConfig,
      start,
      stats,
      stop
    }),
    [config, events, locateById, running, runId, start, stats, stop]
  );
}
