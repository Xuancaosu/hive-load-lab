# Hive Load Lab

Hive Load Lab is an experimental, frontend-only load-test visualization lab. It does not run real traffic by itself. The project focuses on showing how a large-scale task can be configured, observed, filtered, inspected, and later connected to a real AI coding or backend execution pipeline.

![Hive Load Lab running view](artifacts/hive-running-20k-v2.png)

## What It Is

This repository is a pure React/Vite UI prototype for visualizing high-concurrency load-test jobs. It simulates thousands of task instances in the browser, renders them as a WebGL honeycomb, and exposes the product surface that a real load-test system would need:

- Scenario and environment configuration
- Concurrency, ramp-up, duration, account-pool, and threshold controls
- Live status distribution across queued, running, success, failed, timeout, and stalled instances
- WebGL2 honeycomb rendering for up to 24,000 simulated instances
- Hover tooltip, click-to-inspect, zoom, pan, filtering, and instance lookup
- Event stream, progress bar, trace-like detail modal, latency sparkline, and request-chain view

The current implementation is intentionally local and deterministic. It is meant to be a UI and integration experiment, not a real load generator.

## Demo Screens

| Running board | Instance detail | Mobile layout |
| --- | --- | --- |
| ![Running board](artifacts/hive-running-20k-v2.png) | ![Instance modal](artifacts/hive-modal-v2.png) | ![Mobile layout](artifacts/hive-mobile.png) |

## Tech Stack

- React 19
- TypeScript
- Vite 6
- Tailwind CSS
- WebGL2 canvas renderer
- lucide-react icons

There is no backend service, database, queue, or authentication layer in this repository.

## Quick Start

```bash
npm install
npm run dev
```

The development server defaults to:

```text
http://localhost:5173
```

Build the static site:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Project Structure

```text
.
├── src/
│   ├── App.tsx
│   ├── components/
│   │   ├── BottomStream.tsx
│   │   ├── ConfigPanel.tsx
│   │   ├── HiveCanvas.tsx
│   │   ├── InstanceModal.tsx
│   │   ├── MetricStrip.tsx
│   │   └── StatusRail.tsx
│   ├── data/
│   │   └── simulation.ts
│   ├── hooks/
│   │   └── useLoadSimulation.ts
│   ├── types.ts
│   ├── utils/
│   │   └── format.ts
│   └── styles.css
├── artifacts/
├── assets/
├── public/
├── index.html
├── vite.config.ts
└── package.json
```

## How The Simulation Works

The app keeps all task state in browser memory:

1. `ConfigPanel` edits the load-test configuration.
2. `useLoadSimulation` starts, pauses, and advances a synthetic run.
3. `data/simulation.ts` creates instance positions, updates lifecycle status, calculates metrics, and emits event items.
4. `HiveCanvas` renders the instance cluster with WebGL2 and handles zoom, pan, hover, hit-test, and focus.
5. `MetricStrip`, `StatusRail`, `BottomStream`, and `InstanceModal` display derived state.

No network request is made during the current simulation.

## Current Data Model

The main entities are defined in `src/types.ts`:

- `LoadTestConfig`: scenario, target environment, concurrency, ramp-up, duration, account pool, thresholds, success rule, and safety confirmation.
- `LoadInstance`: a single simulated task instance with position, status, phase, latency, worker, progress, and optional error fields.
- `TaskStats`: aggregate metrics for status counts, elapsed time, latency, error rate, and throughput.
- `EventItem`: a compact lifecycle event shown in the rail and bottom stream.

## AI Coding Integration

This project is designed so an AI coding agent can connect the display layer to a real control plane later. Start from [agent.md](agent.md).

The recommended integration path is:

1. Keep the current frontend as the visual shell.
2. Introduce a small adapter layer between `useLoadSimulation` and the UI.
3. Replace the local synthetic simulator with real APIs, Server-Sent Events, WebSocket events, or polling.
4. Keep `LoadTestConfig`, `LoadInstance`, `TaskStats`, and `EventItem` as the frontend contract unless the backend requires a clear change.
5. Preserve safety guards so this UI cannot accidentally target production traffic.

## Deployment

This is a static frontend. Any static host can serve the `dist/` directory after build:

```bash
npm run build
```

For GitHub Pages under a repository subpath, set Vite `base` before building, for example:

```ts
// vite.config.ts
export default defineConfig({
  base: '/hive-load-lab/',
  plugins: [react()],
  server: {
    port: 5173
  }
});
```

If the site is served from a root domain, the current Vite config can stay as-is.

## Experimental Scope

This repository intentionally does not include:

- Real load generation
- Real account-pool upload
- Real trace copying or log expansion
- Backend task orchestration
- Auth, RBAC, audit logs, or quota controls
- Production safety enforcement outside the UI checkbox

Those pieces should be added only when connecting the prototype to an actual backend or AI coding execution environment.

## Development Notes

- Do not commit `node_modules/`, `dist/`, or TypeScript build info files.
- Keep the UI usable as a standalone static demo.
- Keep large-scale rendering work inside `HiveCanvas` instead of turning every instance into a React DOM node.
- Use the shared types in `src/types.ts` when adding API contracts.
- When adding real execution support, add a mock/demo mode so the GitHub demo remains runnable without credentials.

## License

MIT License. See [LICENSE](LICENSE).
