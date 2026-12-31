// Run in Chromium using the Playwright CLI run-code command. The temporary
// context keeps measurements independent of the open tab's session state.
async (page) => {
  const wait = (ms) => page.waitForTimeout(ms);
  const home=page.url().match(/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//)?.[0];
  if(!home)throw Error('Open a local production preview first.');
  const ctx = await page
      .context()
      .browser()
      .newContext({ viewport: { width: 1366, height: 850 } }),
    pg = await ctx.newPage();
  try {
    await pg.addInitScript(() => {
      const webgl = WebGL2RenderingContext.prototype;
      const counter = (window.meter = {
        frames: [],
        calls: 0,
        tris: 0,
        clears: 0,
        enabled: false,
        submits: [],
      });
      for (let key of ['drawElements', 'drawArrays', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const original = webgl[key];
        webgl[key] = function (...args) {
          if (this.canvas.width >= 1000 && this.canvas.height >= 605 && counter.enabled) {
            if (!counter.calls) {
              counter.frames.push(performance.now());
              requestAnimationFrame(() => {
                counter.submits.push([counter.calls, counter.tris, counter.clears]);
                counter.calls = 0;
                counter.tris = 0;
                counter.clears = 0;
              });
            }
            counter.calls++;
            counter.tris +=
              ((key.startsWith('drawElements') ? args[1] : args[2]) / 3) *
              (key.endsWith('Instanced') ? args[args.length - 1] : 1);
          }
          return original.apply(this, args);
        };
      }
      const clear = webgl.clear;
      webgl.clear = function (...args) {
        if (counter.enabled) counter.clears++;
        return clear.apply(this, args);
      };
    });
    await pg.goto(home, { waitUntil: 'domcontentloaded' });
    const b = (name) => pg.getByRole('button', { name, exact: true });
    await pg.locator('.route-flight-enter').click({ timeout: 39000 });
    await b('MAVEN').click({ timeout: 10000 });
    await wait(1250);
    const next = b('Continue');
    if (await next.isVisible()) await next.click();
    // Also profile the previous build for comparison.
    else await b('Explore rover').click({ timeout: 4500 });
    await wait(1700);
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const measure = async (mode) => {
      const metrics = async () =>
        Object.fromEntries(
          (await cdp.send('Performance.getMetrics')).metrics
            .filter((x) => ['ScriptDuration', 'TaskDuration', 'JSHeapUsedSize'].includes(x.name))
            .map((x) => [x.name, x.value]),
        );
      const before = await metrics();
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.start');
      await pg.evaluate(() => {
        Object.assign(window.meter, { frames: [], submits: [], enabled: true });
      });
      if (mode === 'hover')
        await pg.evaluate(async () => {
          const target = document.elementFromPoint(992, 412);
          for (let t = performance.now(); performance.now() - t < 3900;) {
            const x = 975 + 152 * Math.cos(performance.now() * 0.009),
              y = 440 + 88 * Math.sin(performance.now() * 0.009);
            target.dispatchEvent(
              new PointerEvent('pointermove', {
                clientX: x,
                clientY: y,
                pointerType: 'mouse',
                bubbles: true,
              }),
            );
            await new Promise((r) => setTimeout(r, 8));
          }
        });
      else {
        await pg.keyboard.down('w');
        await wait(2260);
        await pg.keyboard.down('d');
        await wait(1350);
        await pg.keyboard.up('d');
        await pg.keyboard.up('w');
        await wait(270);
      }
      const info = await pg.evaluate(() => {
        const m = window.meter;
        m.enabled = false;
        let fs = m.frames
          .slice(1)
          .map((f, i) => f - m.frames[i])
          .sort((a, b) => a - b);
        let calls = m.submits.map((t) => t[0]).sort((a, b) => a - b),
          tris = m.submits.map((t) => t[1]).sort((a, b) => a - b);
        const q = (a, r) => Math.round(a[Math.floor(a.length * r)] * 10) / 10;
        return {
          frames: m.frames.length,
          p50: q(fs, 0.5),
          p95: q(fs, 0.95),
          draws: q(calls, 0.5),
          high: q(calls, 0.95),
          tri: q(tris, 0.5),
          tri95: q(tris, 0.95),
        };
      });
      const { profile } = await cdp.send('Profiler.stop');
      await cdp.send('Profiler.disable');
      const after = await metrics();
      return {
        ...info,
        js: Math.round(1000 * (after.ScriptDuration - before.ScriptDuration)),
        task: Math.round(1000 * (after.TaskDuration - before.TaskDuration)),
        raySamples: profile.nodes
          .filter((n) =>
            /intersectTriangle|_computeIntersections|checkIntersection|checkGeometryIntersection/.test(
              n.callFrame.functionName,
            ),
          )
          .reduce((s, n) => s + n.hitCount, 0),
      };
    };
    const hover = await measure('hover');
    await b('Drive on Mars').click();
    await wait(2400);
    const drive = await measure('drive');
    return { hover, drive };
  } finally {
    await ctx.close();
  }
}
