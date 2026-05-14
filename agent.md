# AI Coding 接入指南

本文档给 AI Coding agent 或后续开发者使用，目标是把 Hive Load Lab 从“纯前端模拟展示”逐步接入真实压测、任务编排或 AI 应用链路验证系统。

## 项目定位

Hive Load Lab 当前是一个静态前端实验项目：

- 不发起真实压测流量
- 不上传账号池文件
- 不连接真实任务队列
- 不依赖后端、数据库或登录态
- 所有实例状态都由浏览器内存中的模拟器生成

接入真实系统时，应把它视为“可视化控制台原型”，而不是现成的压测引擎。

## 接入目标

推荐的接入目标是：

1. 保留现有 UI 体验。
2. 把本地模拟状态替换为真实任务状态。
3. 让配置面板可以创建真实压测任务。
4. 让事件流、指标、实例详情来自后端。
5. 保留 demo/mock 模式，方便 GitHub 展示和本地无凭证预览。

## 优先阅读文件

```text
src/types.ts
src/hooks/useLoadSimulation.ts
src/data/simulation.ts
src/components/ConfigPanel.tsx
src/components/HiveCanvas.tsx
src/components/MetricStrip.tsx
src/components/StatusRail.tsx
src/components/InstanceModal.tsx
src/components/BottomStream.tsx
```

关键职责：

- `src/types.ts`: 前端数据契约。
- `src/hooks/useLoadSimulation.ts`: 当前状态入口，最适合替换成 adapter。
- `src/data/simulation.ts`: 本地模拟器，可保留为 demo mode。
- `src/components/HiveCanvas.tsx`: WebGL 蜂巢渲染，不建议重写为 DOM 列表。
- `src/components/ConfigPanel.tsx`: 创建任务时需要提交的表单来源。

## 建议架构

不要直接在组件中写后端请求。先新增 adapter 层：

```text
src/
├── services/
│   ├── loadLabAdapter.ts
│   ├── mockLoadLabAdapter.ts
│   └── apiLoadLabAdapter.ts
└── hooks/
    └── useLoadLabRun.ts
```

建议接口：

```ts
import type { EventItem, LoadInstance, LoadTestConfig, TaskStats } from '../types';

export interface LoadLabRunSnapshot {
  instances: LoadInstance[];
  stats: TaskStats;
  events: EventItem[];
  running: boolean;
}

export interface LoadLabAdapter {
  start(config: LoadTestConfig): Promise<{ runId: string }>;
  stop(runId: string): Promise<void>;
  getSnapshot(runId: string): Promise<LoadLabRunSnapshot>;
  subscribe?(
    runId: string,
    onMessage: (patch: Partial<LoadLabRunSnapshot>) => void
  ): () => void;
}
```

实现顺序：

1. 先把现有 `useLoadSimulation` 封装成 `mockLoadLabAdapter`。
2. 再实现 `apiLoadLabAdapter`。
3. 在 hook 中按环境变量选择 mock 或 API。
4. 组件只消费 hook 输出，不关心数据来源。

## 后端 API 建议

最小可用 API：

```http
POST /api/load-runs
GET  /api/load-runs/:runId
POST /api/load-runs/:runId/stop
GET  /api/load-runs/:runId/events
GET  /api/load-runs/:runId/instances
GET  /api/load-runs/:runId/instances/:instanceId
```

如果后端支持实时推送，优先使用：

```http
GET /api/load-runs/:runId/stream
```

推送协议可选：

- Server-Sent Events: 简单，适合单向事件流。
- WebSocket: 适合需要双向控制、实时命令或更高频状态同步。
- Polling: 最容易落地，但要控制实例列表体积和刷新频率。

## API 数据契约

前端最希望接收的数据结构与 `src/types.ts` 对齐。

创建任务请求：

```json
{
  "scenarioId": "creator-main-flow",
  "targetEnv": "loadtest-east-1",
  "concurrency": 10000,
  "rampSeconds": 90,
  "durationSeconds": 600,
  "accountPoolId": "accounts-2026-05.csv",
  "thresholds": {
    "timeoutMs": 120000,
    "p95Ms": 4500,
    "errorRate": 2
  },
  "successRule": "HTTP 2xx + task_success=true + preview_url reachable",
  "safetyConfirm": true
}
```

任务快照响应：

```json
{
  "runId": "run_20260514_001",
  "running": true,
  "stats": {
    "total": 10000,
    "queued": 4200,
    "running": 5200,
    "success": 500,
    "failed": 40,
    "timeout": 30,
    "stalled": 30,
    "elapsedMs": 65000,
    "avgLatency": 1220,
    "p95Latency": 4300,
    "errorRate": 1,
    "throughput": 7.7
  },
  "instances": [],
  "events": []
}
```

实例字段建议保持：

```json
{
  "id": "inst-00042",
  "index": 41,
  "x": 0,
  "y": 0,
  "row": 0,
  "col": 41,
  "status": "running",
  "phase": "等待流式响应",
  "startedAt": 1778755200000,
  "durationMs": 18000,
  "latencyMs": 980,
  "workerId": "worker-02",
  "updatedAt": 1778755218000,
  "seed": 0.42,
  "progress": 0.3
}
```

如果后端没有 `x/y/row/col/seed`，前端可以继续用 `createInstances(total)` 生成布局，然后按 `id` 合并真实状态。

## 安全要求

真实接入时必须保留并加强安全约束：

- 默认只能选择隔离压测环境，不能默认指向生产环境。
- `safetyConfirm` 只是 UI 提示，后端仍必须校验环境、权限、配额和白名单。
- 创建任务接口需要鉴权、审计和幂等键。
- 并发上限不能只依赖前端限制，后端必须再次限制。
- 账号池文件上传要做格式校验、脱敏和生命周期清理。
- 停止任务必须可靠，避免 orphan worker 持续发压。

## AI Coding 实施步骤

建议让 agent 按以下顺序改，不要一次性重写全项目：

1. 新增 `src/services/loadLabAdapter.ts`，定义 adapter 接口。
2. 新增 `src/services/mockLoadLabAdapter.ts`，迁移现有模拟逻辑。
3. 新增 `src/hooks/useLoadLabRun.ts`，输出与当前 `useLoadSimulation` 接近的状态。
4. 修改 `src/App.tsx` 使用新 hook。
5. 确认现有 demo 行为不变。
6. 新增 `src/services/apiLoadLabAdapter.ts`，用环境变量控制 API base URL。
7. 接入创建任务、停止任务、轮询或 SSE。
8. 补充错误、加载、断线重连、空状态和只读失败态。
9. 运行构建并做浏览器验证。

## 推荐环境变量

```text
VITE_LOAD_LAB_MODE=mock
VITE_LOAD_LAB_API_BASE=http://localhost:8080
```

行为建议：

- `mock`: 使用本地模拟器，适合 GitHub demo。
- `api`: 使用真实后端，适合联调。
- 未设置时默认 `mock`。

## Agent Prompt 模板

可以把下面的提示交给 AI Coding 工具：

```text
你正在修改 Hive Load Lab。它是 React + Vite + TypeScript 的纯前端项目。

目标：
- 保留现有 UI 和 WebGL 蜂巢展示。
- 新增 adapter 层，让 demo mock 和真实 API 可以切换。
- 不要把请求逻辑直接写进展示组件。
- 当前 mock 行为必须继续可用。

请优先阅读：
- src/types.ts
- src/hooks/useLoadSimulation.ts
- src/data/simulation.ts
- src/App.tsx
- src/components/HiveCanvas.tsx

实现要求：
- 新增 services adapter 接口。
- 先迁移 mock adapter。
- 再接入 API adapter。
- 使用 VITE_LOAD_LAB_MODE 和 VITE_LOAD_LAB_API_BASE。
- 运行 npm run build 验证。
```

## 验证清单

每次接入改动后至少执行：

```bash
npm run build
```

人工验证：

- 启动后默认仍可无后端运行。
- 点击“开始压测”后蜂巢实例会变化。
- 状态筛选能过滤画布实例。
- 搜索 `inst-00042` 能定位实例。
- 点击实例能打开详情弹窗。
- 暂停模拟后指标停止推进。
- 小屏布局不出现横向溢出。

API 模式额外验证：

- 后端不可用时 UI 显示可理解的错误。
- SSE/WebSocket 断开后可重连或降级。
- 停止任务后后端确实停止执行。
- 大规模实例更新不会造成明显卡顿。

## 不建议做的事

- 不要把每个实例渲染成 React DOM 节点。
- 不要删除 mock/demo 模式。
- 不要绕过 `src/types.ts` 随意拼字段。
- 不要只在前端做并发和环境限制。
- 不要在 README 中宣称本项目已经具备真实压测能力。
- 不要把密钥、账号池、token、真实 trace 放进仓库。

## 后续可扩展方向

- 真实任务创建和停止
- SSE/WebSocket 实时事件
- 实例详情日志查询
- 账号池上传和校验
- 压测报告导出
- 失败实例聚类分析
- 历史 run 对比
- 多环境权限和审计
