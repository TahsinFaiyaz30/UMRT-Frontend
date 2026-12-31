// Browser compositing, DOM and input all need headroom inside a 16.7 ms frame.
// Use the median rather than reacting to a shader compile or a single long task.
const scales = [1, 0.92, 0.84, 0.76];
const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];

export function surfaceBudget(onScale: (scale: number) => void) {
  let level = 0, fast = 0, elapsed = 0, freeze = 0, idle = 0;
  const gpu: number[] = [];
  const frames: number[] = [];
  function reset() {
    elapsed = gpu.length = frames.length = 0;
  }
  function change(next: number) {
    if (next === level) return;
    level = next;
    fast = 0;
    freeze = 0.7;
    onScale(scales[level]);
  }
  return (dt: number, active: boolean, gpuMs = 0) => {
    if (dt <= 0 || dt > 0.25) {
      reset();
      fast = idle = 0;
      return;
    }
    freeze -= dt;
    if (!active) {
      idle += dt;
      if (idle > 0.4) {
        reset();
        fast = 0;
      }
      // Restore sharpness once the camera has been at rest for a while.
      if (idle >= 4) change(0);
      return;
    }
    idle = 0;
    if (freeze > 0) return;
    frames.push(dt * 1000);
    if (gpuMs > 0 && gpuMs < 250) gpu.push(gpuMs);
    elapsed += dt;
    if (elapsed < 1.1) return;
    const frame = middle(frames);
    const cost = gpu.length >= 3 ? middle(gpu) : 0;
    const slow = cost > 11.5 || (frame > 22 && (!cost || cost > 8));
    fast = frame < 18.5 && cost < 7.7 ? fast + 1 : 0;
    if (slow) change(Math.min(scales.length - 1, level + 1));
    else if (fast >= 4) change(Math.max(0, level - 1));
    reset();
  };
}

type Timer = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };

// Keep one query in flight. Poll its availability on a later frame. Never
// wait for a result, allocate per render, or query an idle GPU.
export function sampleSurfaceCost(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Timer | null;
  let query: WebGLQuery | null = null;
  let pending = false, measuring = false, untilPoll = 0;
  return {
    begin(active: boolean) {
      if (!ext || !active || --untilPoll > 0 || gl.isContextLost()) return 0;
      untilPoll = 5;
      let ms = 0;
      if (pending && query) {
        if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return 0;
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          ms = gl.getQueryParameter(query, gl.QUERY_RESULT) * 1e-6;
        }
        pending = false;
      }
      query ??= gl.createQuery();
      if (query) {
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        measuring = true;
      }
      return ms;
    },
    end() {
      if (!ext || !measuring) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      measuring = false;
      pending = true;
    },
    dispose() {
      if (query) gl.deleteQuery(query);
      query = null;
      pending = measuring = false;
    },
  };
}
