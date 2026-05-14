import { Crosshair, Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject, PointerEvent } from 'react';
import type { LoadInstance, StatusFilter } from '../types';
import { statusLabels } from '../data/simulation';
import { formatDuration } from '../utils/format';

interface HiveCanvasProps {
  filter: StatusFilter;
  focusInstanceId?: string | null;
  instancesRef: MutableRefObject<LoadInstance[]>;
  onSelect: (instance: LoadInstance) => void;
  running: boolean;
  runId: number;
}

interface TooltipState {
  instance: LoadInstance;
  x: number;
  y: number;
}

const STATUS_CODE: Record<string, number> = {
  queued: 0,
  running: 1,
  success: 2,
  failed: 3,
  timeout: 4,
  stalled: 5
};

export function HiveCanvas({ filter, focusInstanceId, instancesRef, onSelect, running, runId }: HiveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<HiveRenderer | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const filterCode = filter === 'all' ? -1 : STATUS_CODE[filter];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return undefined;
    }
    const renderer = new HiveRenderer(canvas, instancesRef);
    rendererRef.current = renderer;
    renderer.start();

    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, [instancesRef]);

  useEffect(() => {
    rendererRef.current?.setFilter(filterCode);
  }, [filterCode]);

  useEffect(() => {
    rendererRef.current?.setRunning(running);
  }, [running]);

  useEffect(() => {
    if (runId > 0) {
      rendererRef.current?.resetView();
    }
  }, [runId]);

  useEffect(() => {
    if (focusInstanceId) {
      rendererRef.current?.focusInstance(focusInstanceId);
    }
  }, [focusInstanceId]);

  const handlers = useMemo(
    () => ({
      onMove(event: PointerEvent<HTMLCanvasElement>) {
        const hit = rendererRef.current?.hitTest(event.nativeEvent.offsetX, event.nativeEvent.offsetY) ?? null;
        if (!hit) {
          setTooltip(null);
          return;
        }
        setTooltip({
          instance: hit,
          x: event.clientX,
          y: event.clientY
        });
      },
      onLeave() {
        setTooltip(null);
      },
      onClick(event: PointerEvent<HTMLCanvasElement>) {
        if (rendererRef.current?.consumeDragClick()) {
          return;
        }
        const hit = rendererRef.current?.hitTest(event.nativeEvent.offsetX, event.nativeEvent.offsetY);
        if (hit) {
          onSelect(hit);
        }
      }
    }),
    [onSelect]
  );

  return (
    <section className="hive-stage">
      <div className="canvas-toolbar">
        <div>
          <p className="overline">WebGL Honeycomb</p>
          <h2>实例蜂巢看板</h2>
        </div>
        <div className="canvas-tools">
          <div className="legend">
            {(['queued', 'running', 'success', 'failed', 'timeout', 'stalled'] as const).map((status) => (
              <span key={status}>
                <i className={`dot ${status}`} />
                {statusLabels[status]}
              </span>
            ))}
          </div>
          <div className="zoom-controls" aria-label="蜂巢视图控制">
            <button type="button" onClick={() => rendererRef.current?.zoomBy(0.84)} aria-label="缩小蜂巢">
              <Minus size={15} />
            </button>
            <button type="button" onClick={() => rendererRef.current?.resetView()} aria-label="适配蜂巢">
              <Crosshair size={15} />
              适配
            </button>
            <button type="button" onClick={() => rendererRef.current?.zoomBy(1.18)} aria-label="放大蜂巢">
              <Plus size={15} />
            </button>
          </div>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="hive-canvas"
        aria-label="压测实例蜂巢图"
        onClick={handlers.onClick}
        onPointerLeave={handlers.onLeave}
        onPointerMove={handlers.onMove}
      />
      <div className="stage-hint">滚轮缩放，拖拽平移，hover 查看实例摘要，点击打开详情。</div>
      {tooltip ? (
        <div className="hive-tooltip" style={{ left: tooltip.x + 16, top: tooltip.y + 16 }}>
          <strong>{tooltip.instance.id}</strong>
          <span>{statusLabels[tooltip.instance.status]} / {tooltip.instance.phase}</span>
          <span>运行 {formatDuration(tooltip.instance.durationMs)} / {tooltip.instance.latencyMs}ms</span>
          <span>{tooltip.instance.workerId}</span>
          {tooltip.instance.errorCode ? <em>{tooltip.instance.errorCode}</em> : null}
        </div>
      ) : null}
    </section>
  );
}

class HiveRenderer {
  private animationFrame = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly instancesRef: MutableRefObject<LoadInstance[]>;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly unitBuffer: WebGLBuffer;
  private readonly positionBuffer: WebGLBuffer;
  private readonly packedBuffer: WebGLBuffer;
  private readonly vao: WebGLVertexArrayObject;
  private readonly packedData = new Float32Array(24000 * 4);
  private readonly positionData = new Float32Array(24000 * 2);
  private readonly buckets = new Map<string, number[]>();
  private readonly reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly worldHexRadius = 7.6;
  private devicePixelRatio = 1;
  private filterCode = -1;
  private running = true;
  private width = 1;
  private height = 1;
  private zoom = 1;
  private minZoom = 0.18;
  private maxZoom = 12;
  private panX = 0;
  private panY = 0;
  private initializedCount = 0;
  private dragging = false;
  private dragX = 0;
  private dragY = 0;
  private dragDistance = 0;
  private ignoreNextClick = false;

  constructor(canvas: HTMLCanvasElement, instancesRef: MutableRefObject<LoadInstance[]>) {
    this.canvas = canvas;
    this.instancesRef = instancesRef;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
    if (!gl) {
      throw new Error('WebGL2 is required for the honeycomb renderer.');
    }
    this.gl = gl;
    this.program = createProgram(gl, vertexShaderSource, fragmentShaderSource);
    this.unitBuffer = mustBuffer(gl);
    this.positionBuffer = mustBuffer(gl);
    this.packedBuffer = mustBuffer(gl);
    this.vao = mustVertexArray(gl);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.bindGeometry();
    this.attachInteraction();
    this.resize();
  }

  start() {
    const tick = () => {
      this.render();
      this.animationFrame = window.requestAnimationFrame(tick);
    };
    tick();
  }

  dispose() {
    window.cancelAnimationFrame(this.animationFrame);
    this.gl.deleteProgram(this.program);
    this.gl.deleteBuffer(this.unitBuffer);
    this.gl.deleteBuffer(this.positionBuffer);
    this.gl.deleteBuffer(this.packedBuffer);
    this.gl.deleteVertexArray(this.vao);
  }

  setFilter(filterCode: number) {
    this.filterCode = filterCode;
  }

  setRunning(running: boolean) {
    this.running = running;
  }

  resetView() {
    this.fitToContent(true);
  }

  zoomBy(multiplier: number) {
    this.zoom = this.clampZoom(this.zoom * multiplier);
  }

  focusInstance(id: string) {
    const item = this.instancesRef.current.find((instance) => instance.id === id);
    if (!item) {
      return;
    }
    this.panX = -item.x;
    this.panY = -item.y;
    const focusZoom = this.getReadableZoom(this.instancesRef.current.length).focus;
    this.zoom = this.clampZoom(Math.max(this.zoom, focusZoom));
  }

  consumeDragClick() {
    const shouldIgnore = this.ignoreNextClick;
    this.ignoreNextClick = false;
    return shouldIgnore;
  }

  hitTest(offsetX: number, offsetY: number): LoadInstance | null {
    const world = this.screenToWorld(offsetX, offsetY);
    const bucketSize = 42;
    const bx = Math.floor(world.x / bucketSize);
    const by = Math.floor(world.y / bucketSize);
    let best: LoadInstance | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    for (let y = by - 1; y <= by + 1; y += 1) {
      for (let x = bx - 1; x <= bx + 1; x += 1) {
        const indices = this.buckets.get(`${x}:${y}`);
        if (!indices) {
          continue;
        }
        for (const index of indices) {
          const item = this.instancesRef.current[index];
          if (!item) {
            continue;
          }
          const dx = item.x - world.x;
          const dy = item.y - world.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance < this.worldHexRadius * 1.3 && distance < bestDistance) {
            best = item;
            bestDistance = distance;
          }
        }
      }
    }

    return best;
  }

  private bindGeometry() {
    const gl = this.gl;
    const vertices: number[] = [-1.14, -1.14, 1.14, -1.14, -1.14, 1.14, 1.14, 1.14];

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.unitBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    const unitLocation = gl.getAttribLocation(this.program, 'aUnit');
    gl.enableVertexAttribArray(unitLocation);
    gl.vertexAttribPointer(unitLocation, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
    const positionLocation = gl.getAttribLocation(this.program, 'aPosition');
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(positionLocation, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.packedBuffer);
    const packedLocation = gl.getAttribLocation(this.program, 'aPacked');
    gl.enableVertexAttribArray(packedLocation);
    gl.vertexAttribPointer(packedLocation, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(packedLocation, 1);
    gl.bindVertexArray(null);
  }

  private attachInteraction() {
    const resizeObserver = new ResizeObserver(() => this.resize());
    resizeObserver.observe(this.canvas);

    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const next = this.zoom * (event.deltaY > 0 ? 0.91 : 1.1);
      this.zoom = this.clampZoom(next);
    }, { passive: false });

    this.canvas.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
      this.dragDistance = 0;
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('pointerup', () => {
      if (this.dragDistance > 8) {
        this.ignoreNextClick = true;
      }
      this.dragging = false;
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (!this.dragging) {
        return;
      }
      const dx = event.clientX - this.dragX;
      const dy = event.clientY - this.dragY;
      this.dragDistance += Math.hypot(dx, dy);
      this.panX += dx / this.zoom;
      this.panY -= dy / this.zoom;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
    });
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.devicePixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.floor(rect.width * this.devicePixelRatio));
    this.height = Math.max(1, Math.floor(rect.height * this.devicePixelRatio));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.gl.viewport(0, 0, this.width, this.height);

    this.fitToContent(false);
  }

  private render() {
    const instances = this.instancesRef.current;
    if (instances.length !== this.initializedCount) {
      this.rebuildStaticBuffers(instances);
    }

    const gl = this.gl;
    gl.clearColor(0.015, 0.018, 0.021, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    for (let index = 0; index < instances.length; index += 1) {
      const item = instances[index];
      const base = index * 4;
      this.packedData[base] = this.worldHexRadius;
      this.packedData[base + 1] = STATUS_CODE[item.status];
      this.packedData[base + 2] = item.seed;
      this.packedData[base + 3] = item.progress;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.packedBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.packedData.subarray(0, instances.length * 4), gl.DYNAMIC_DRAW);

    gl.uniform2f(gl.getUniformLocation(this.program, 'uResolution'), this.width, this.height);
    gl.uniform2f(gl.getUniformLocation(this.program, 'uPan'), this.panX, this.panY);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uZoom'), this.zoom);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uTime'), this.reduceMotion || !this.running ? 0 : performance.now() / 1000);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uFilter'), this.filterCode);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instances.length);
    gl.bindVertexArray(null);
  }

  private rebuildStaticBuffers(instances: LoadInstance[]) {
    const bucketSize = 42;
    this.buckets.clear();

    for (let index = 0; index < instances.length; index += 1) {
      const item = instances[index];
      const base = index * 2;
      this.positionData[base] = item.x;
      this.positionData[base + 1] = item.y;
      const bx = Math.floor(item.x / bucketSize);
      const by = Math.floor(item.y / bucketSize);
      const key = `${bx}:${by}`;
      const bucket = this.buckets.get(key);
      if (bucket) {
        bucket.push(index);
      } else {
        this.buckets.set(key, [index]);
      }
    }

    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.positionBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, this.positionData.subarray(0, instances.length * 2), this.gl.STATIC_DRAW);
    this.initializedCount = instances.length;
    this.fitToContent(true);
  }

  private fitToContent(force: boolean) {
    const instances = this.instancesRef.current;
    if (!instances.length) {
      return;
    }

    const bounds = getBounds(instances);
    const padding = getFitPadding(instances.length);
    const fitX = this.width / Math.max(1, bounds.width + padding);
    const fitY = this.height / Math.max(1, bounds.height + padding);
    const fitZoom = Math.min(fitX, fitY);
    const readable = this.getReadableZoom(instances.length);
    const previousMinZoom = this.minZoom;

    this.minZoom = Math.max(0.04, fitZoom);
    this.maxZoom = Math.max(this.minZoom, readable.max);
    const nextZoom = this.minZoom;
    const hasDefaultView = this.panX === 0 && this.panY === 0 && this.zoom === 1;
    const wasAtFitView = this.panX === 0 && this.panY === 0 && Math.abs(this.zoom - previousMinZoom) < 0.001;

    if (force || hasDefaultView || wasAtFitView || this.initializedCount !== instances.length) {
      this.zoom = nextZoom;
      this.panX = 0;
      this.panY = 0;
    } else {
      this.zoom = this.clampZoom(this.zoom);
    }
  }

  private clampZoom(value: number) {
    return Math.max(this.minZoom, Math.min(value, this.maxZoom));
  }

  private getReadableZoom(count: number) {
    const cssWidth = this.width / this.devicePixelRatio;
    const narrow = cssWidth < 560;
    const toZoom = (cssRadius: number) => (cssRadius * this.devicePixelRatio) / this.worldHexRadius;
    const inspect = narrow ? toZoom(22) : toZoom(30);
    if (narrow && count > 10000) {
      return { min: toZoom(3.2), max: inspect, focus: inspect };
    }
    if (narrow && count > 5000) {
      return { min: toZoom(3.8), max: inspect, focus: inspect };
    }
    if (count <= 150) {
      return { min: toZoom(18), max: inspect, focus: inspect };
    }
    if (count <= 1000) {
      return { min: toZoom(12), max: inspect, focus: inspect };
    }
    if (count <= 5000) {
      return { min: toZoom(8), max: inspect, focus: inspect };
    }
    if (count <= 10000) {
      return { min: toZoom(6.2), max: inspect, focus: inspect };
    }
    return { min: toZoom(5.4), max: inspect, focus: inspect };
  }

  private screenToWorld(offsetX: number, offsetY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (offsetX / rect.width) * this.width;
    const y = (offsetY / rect.height) * this.height;
    return {
      x: (x - this.width * 0.5) / this.zoom - this.panX,
      y: -(y - this.height * 0.5) / this.zoom - this.panY
    };
  }
}

function mustBuffer(gl: WebGL2RenderingContext) {
  const buffer = gl.createBuffer();
  if (!buffer) {
    throw new Error('Unable to allocate WebGL buffer.');
  }
  return buffer;
}

function mustVertexArray(gl: WebGL2RenderingContext) {
  const vao = gl.createVertexArray();
  if (!vao) {
    throw new Error('Unable to allocate WebGL vertex array.');
  }
  return vao;
}

function createProgram(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!program) {
    throw new Error('Unable to create WebGL program.');
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'Unable to link WebGL program.');
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  return program;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Unable to create WebGL shader.');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'Unable to compile WebGL shader.');
  }
  return shader;
}

function getBounds(instances: LoadInstance[]) {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const item of instances) {
    minX = Math.min(minX, item.x);
    maxX = Math.max(maxX, item.x);
    minY = Math.min(minY, item.y);
    maxY = Math.max(maxY, item.y);
  }
  return {
    width: maxX - minX,
    height: maxY - minY
  };
}

function getFitPadding(count: number) {
  if (count <= 150) {
    return 72;
  }
  if (count <= 1000) {
    return 58;
  }
  if (count <= 5000) {
    return 36;
  }
  return 18;
}

const vertexShaderSource = `#version 300 es
precision highp float;
in vec2 aUnit;
in vec2 aPosition;
in vec4 aPacked;
uniform vec2 uResolution;
uniform vec2 uPan;
uniform float uZoom;
out vec2 vUnit;
out vec2 vWorld;
out vec4 vPacked;

void main() {
  vec2 world = (aPosition + uPan + aUnit * aPacked.x) * uZoom;
  vec2 clip = vec2(world.x / (uResolution.x * 0.5), world.y / (uResolution.y * 0.5));
  gl_Position = vec4(clip, 0.0, 1.0);
  vUnit = aUnit;
  vWorld = aPosition;
  vPacked = aPacked;
}
`;

const fragmentShaderSource = `#version 300 es
precision highp float;
in vec2 vUnit;
in vec2 vWorld;
in vec4 vPacked;
uniform float uTime;
uniform float uFilter;
out vec4 outColor;

float hexEdge(vec2 p) {
  p = abs(p);
  return max(p.y, p.x * 0.8660254 + p.y * 0.5);
}

float hash(float n) {
  return fract(sin(n) * 43758.5453123);
}

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2(i);
  float b = hash2(i + vec2(1.0, 0.0));
  float c = hash2(i + vec2(0.0, 1.0));
  float d = hash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float bloomField(vec2 world, float seed) {
  vec2 p = world * 0.018;
  float cloud =
    valueNoise(p) * 0.50 +
    valueNoise(p * 1.85 + vec2(8.4, -3.2)) * 0.30 +
    valueNoise(p * 3.90 + vec2(-2.6, 6.8)) * 0.20;
  float petal = 0.5 + 0.5 * sin(p.x * 0.72 + sin(p.y * 0.88) * 2.3 + seed * 1.1);
  float cellNoise = hash(floor(world.x * 0.080) * 19.0 + floor(world.y * 0.080) * 37.0 + seed * 7.0);
  return smoothstep(0.48, 0.78, cloud + petal * 0.13 + (cellNoise - 0.5) * 0.07);
}

vec3 honeyColor(float bloom, float pulse) {
  vec3 low = vec3(0.52, 0.29, 0.045);
  vec3 mid = vec3(0.92, 0.55, 0.055);
  vec3 high = vec3(1.0, 0.78, 0.20);
  return mix(mix(low, mid, bloom), high, clamp(bloom * 0.72 + pulse * 0.18, 0.0, 1.0));
}

void main() {
  float status = vPacked.y;
  float seed = vPacked.z;
  float progress = vPacked.w;
  vec2 p = vUnit;
  float edge = hexEdge(p);
  float aa = max(fwidth(edge) * 1.08, 0.0015);
  float body = 1.0 - smoothstep(0.925 - aa, 0.925 + aa, edge);
  if (body <= 0.01) {
    discard;
  }

  float bloom = bloomField(vWorld, seed);
  float pulse = 0.5 + 0.5 * sin(uTime * 2.4 + seed * 14.0);
  float grain = hash(floor((p.x + seed) * 9.0) + floor((p.y - seed) * 11.0) * 31.0);
  float sheen = smoothstep(-0.82, 0.76, -p.x * 0.58 + p.y * 0.82);
  float lowerShadow = smoothstep(-0.24, -0.96, p.y + p.x * 0.16);
  float rim = smoothstep(0.735, 0.905, edge) * body;
  float outerRim = smoothstep(0.840, 0.920, edge) * body;
  float face = (1.0 - smoothstep(0.560, 0.800, edge)) * body;
  float core = (1.0 - smoothstep(0.180, 0.620, edge)) * body;
  float insetLine = smoothstep(0.640, 0.666, edge) * (1.0 - smoothstep(0.682, 0.710, edge)) * body;
  float clusterGlow = smoothstep(0.30, 0.96, bloom);
  float fillStrength = smoothstep(0.46, 0.82, bloom + (grain - 0.5) * 0.10 + progress * 0.05);
  float liveCell = step(0.5, status);
  float warning = step(2.5, status) * step(status, 4.5);
  float crack = step(0.955, abs(sin((p.x * 18.0 - p.y * 10.0 + seed * 15.0) * 1.8))) * face;
  vec3 color = vec3(0.014, 0.020, 0.021);
  vec3 darkCell = vec3(0.030, 0.038, 0.039);
  vec3 graphite = vec3(0.150, 0.165, 0.160);
  vec3 amber = honeyColor(clusterGlow, pulse);
  vec3 bevelLight = vec3(1.0, 0.83, 0.34);
  vec3 bevelShadow = vec3(0.13, 0.065, 0.018);

  if (status < 0.5) {
    color = mix(darkCell, graphite, rim * 0.54);
    color = mix(color, vec3(0.66, 0.43, 0.13), outerRim * (0.18 + clusterGlow * 0.38));
    color = mix(color, vec3(0.006, 0.010, 0.010), face * 0.96);
    color += vec3(0.055, 0.045, 0.018) * insetLine;
  } else if (status < 1.5) {
    float flow = 0.74 + 0.26 * pulse;
    color = mix(vec3(0.020, 0.024, 0.021), vec3(0.46, 0.260, 0.040), rim * (0.34 + clusterGlow * 0.30));
    color = mix(color, vec3(0.25, 0.135, 0.020), face * 0.18);
    color = mix(color, amber, face * fillStrength * (0.82 + pulse * 0.16));
    color += amber * core * fillStrength * (0.10 + progress * 0.16) * flow;
    color = mix(color, bevelLight, outerRim * (0.22 + clusterGlow * 0.28));
  } else if (status < 2.5) {
    float doneFill = max(fillStrength, smoothstep(0.58, 0.88, bloom + 0.12));
    color = mix(vec3(0.024, 0.024, 0.018), vec3(0.58, 0.330, 0.050), rim * (0.40 + clusterGlow * 0.28));
    color = mix(color, vec3(0.30, 0.160, 0.024), face * 0.20);
    color = mix(color, amber, face * doneFill * 0.96);
    color += vec3(0.30, 0.17, 0.020) * core * doneFill * (0.18 + clusterGlow * 0.22);
    color = mix(color, vec3(1.0, 0.88, 0.38), outerRim * (0.30 + clusterGlow * 0.34));
  } else if (status < 3.5) {
    vec3 rot = mix(vec3(0.120, 0.056, 0.036), vec3(0.50, 0.13, 0.085), clusterGlow);
    color = mix(vec3(0.030, 0.018, 0.015), rot, rim + face * 0.45);
    color = mix(color, vec3(0.78, 0.20, 0.13), outerRim * 0.50);
    color = mix(color, vec3(0.012, 0.006, 0.005), crack * 0.84);
  } else if (status > 3.5 && status < 4.5) {
    color = mix(vec3(0.22, 0.070, 0.024), vec3(0.98, 0.32, 0.08), face * (0.64 + pulse * 0.28));
    color = mix(color, vec3(1.0, 0.62, 0.15), outerRim * (0.62 + pulse * 0.34));
    color += vec3(0.28, 0.045, 0.0) * pulse * core;
  } else {
    color = mix(vec3(0.16, 0.105, 0.030), vec3(0.76, 0.43, 0.08), face * (0.54 + pulse * 0.18));
    color = mix(color, amber, outerRim * (0.42 + pulse * 0.22));
    color = mix(color, vec3(0.045, 0.030, 0.010), crack * 0.36);
  }

  color = mix(color, bevelLight, rim * sheen * liveCell * 0.14);
  color = mix(color, bevelShadow, outerRim * lowerShadow * 0.46);
  color += vec3(0.052, 0.038, 0.010) * (grain - 0.5) * face * (0.52 + liveCell * 0.48);
  color = mix(color, vec3(0.010, 0.014, 0.014), insetLine * (status < 0.5 ? 0.48 : 0.24));
  color += vec3(0.40, 0.055, 0.018) * warning * crack * 0.45;

  float filtered = (uFilter < -0.5 || abs(status - uFilter) < 0.1) ? 1.0 : 0.16;
  float queuedAlpha = mix(0.05, 0.62, rim + outerRim * (0.78 + clusterGlow * 0.26));
  float activeAlpha = mix(0.76, 1.0, max(face, outerRim));
  float alpha = mix(queuedAlpha, activeAlpha, liveCell) * filtered;
  outColor = vec4(color * mix(0.46, 1.0, filtered), alpha);
}
`;
