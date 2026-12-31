// With a local preview open in Chromium, use Playwright CLI
// run-code --filename=scripts/check-rover-layout.js
async (page) => {
  const home = page.url().match(/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//)?.[0];
  if (!home) throw Error('Open a local production preview first.');
  const sizes = [
    [320, 568], [390, 844], [568, 320], [844, 390], [768, 1024],
    [820, 820], [1024, 768], [1280, 720], [1440, 900], [2560, 1080],
  ];
  const context = await page.context().browser().newContext({ reducedMotion: 'reduce', hasTouch: true });
  const tab = await context.newPage();
  const failures = [];
  tab.on('pageerror', error => failures.push(error.message));
  try {
    await tab.addInitScript(() => {
      sessionStorage.setItem('umrt.expedition.vehicle.v1', 'AURION');
      localStorage.setItem('umrt.sound.enabled', 'false');
    });
    await tab.goto(home, { waitUntil: 'domcontentloaded' });
    // Reduced motion finishes the flight automatically as the terrain is ready.
    await tab.locator('.route-content[data-flight-active="false"]').waitFor({ timeout: 45000 });
    await tab.evaluate(() => document.fonts.ready);
    const links = tab.getByRole('navigation', { name: 'Rover tour' }).getByRole('link');
    await links.first().waitFor();
    const ids = await links.evaluateAll(items => items.map(a => a.hash.slice(1)));
    if (ids.length !== 8) throw Error('The full rover tour should be available.');
    for (const [width, height] of sizes) {
      await tab.setViewportSize({ width, height });
      for (const [index, id] of ids.entries()) {
        await links.nth(index).click({ timeout: 5000 });
        await tab.waitForFunction(key => {
          const section = document.getElementById(key);
          return section && !section.hidden && Number(section.style.opacity) > 0.95;
        }, id, { timeout: 5000 });
        const problems = await tab.evaluate(key => {
          // Text line rectangles matter here. A full-width paragraph box can
          // safely span a control as long as none of the actual text does.
          const header = document.querySelector('header').getBoundingClientRect();
          const frame = document.querySelector('[data-rover-frame="tour"]').getBoundingClientRect();
          const controls = Array.from(document.querySelectorAll('[aria-label="Solar calibration"] button'),
            button => button.getBoundingClientRect()).filter(r => r.width && r.height);
          const overlaps = (a, b) => a.x < b.right - 1 && a.right > b.x + 1 &&
            a.y < b.bottom - 1 && a.bottom > b.y + 1;
          const problems = new Set();
          if (frame.width < 110 || frame.height < 115) problems.add('collapsed rover frame');
          if (document.documentElement.scrollWidth > innerWidth) problems.add('horizontal overflow');
          const selector = '.mission-title span, .mission-kicker, .mission-detail > p, ' +
            '.mission-stat, .mission-control-legend, a, .teardown-console';
          for (const node of document.getElementById(key).querySelectorAll(selector)) {
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of range.getClientRects()) {
              if (!r.width || !r.height) continue;
              if (overlaps(r, frame)) problems.add(node.className + ' covers the rover');
              if (controls.some(c => overlaps(r, c))) problems.add(node.className + ' covers a control');
              if (r.y < header.bottom || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth)
                problems.add(node.className + ' outside safe area');
            }
          }
          return [...problems];
        }, id);
        if (problems.length) failures.push(width + 'x' + height + ' ' + id + ' ' + problems.join(', '));
      }
    }
    if (failures.length) throw Error(failures.join('\n'));
    return { viewports: sizes.length, chapters: ids.length, checked: sizes.length * ids.length };
  } finally {
    await context.close();
  }
}
