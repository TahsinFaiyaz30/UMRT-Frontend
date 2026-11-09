import type { Camera, Material, Object3D, Scene, WebGLRenderer } from 'three';

/** These canvases render directly to screen. Compile only that variant,
 * without a redundant linear offscreen program or temporary render target.
 * Every poll is abortable; no compileAsync orphaned timer. */
export async function prepareFlightShaders(renderer: WebGLRenderer, object: Object3D, camera: Camera, scene: Scene, signal: AbortSignal) {
  signal.throwIfAborted();
  const context = renderer.getContext();
  if (context.isContextLost()) throw new Error('Flight WebGL context unavailable');
  const materials: Set<Material> = renderer.compile(object, camera, scene);
  const parallel = context.getExtension('KHR_parallel_shader_compile');
  if (!parallel) return;
  const programs = new Set<WebGLProgram>();
  for (const material of materials) {
    const properties = renderer.properties.get(material) as { programs?: Map<string, { program?: WebGLProgram }> };
    properties.programs?.forEach(entry => { if (entry.program) programs.add(entry.program); });
  }
  if (!programs.size) return;
  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + 9000;
    let done = false;
    const finish = (error?: Error) => {
      if (done) return;
      done = true; clearTimeout(timer); programs.clear();
      signal.removeEventListener('abort', abort);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      if (error) reject(error); else resolve();
    };
    const abort = () => finish(new DOMException('Flight shader preparation retired', 'AbortError'));
    const lost = () => finish(new Error('Flight WebGL context lost'));
    const poll = () => {
      if (signal.aborted) { abort(); return; }
      if (context.isContextLost()) { lost(); return; }
      try {
        for (const program of programs) {
          if (!context.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) continue;
          if (!context.getProgramParameter(program, context.LINK_STATUS)) { finish(new Error('Flight shader failed to link')); return; }
          programs.delete(program);
        }
        if (!programs.size || Date.now() >= deadline) finish();
        else timer = setTimeout(poll, 16);
      } catch (error) { finish(error instanceof Error ? error : new Error(String(error))); }
    };
    signal.addEventListener('abort', abort, { once: true });
    renderer.domElement.addEventListener('webglcontextlost', lost, { once: true });
    poll();
  });
}
