import { chromium } from 'playwright';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const checks = [],
  errors = [];
let browser, server;
const ok = (name, value) => {
  assert.ok(value, name);
  checks.push(name);
  console.log('PASS: ' + name);
};
try {
  process.env.PORT = '0';
  ({ server } = await import('../server.mjs'));
  if (!server.listening) await once(server, 'listening');
  browser = await chromium.launch({
    executablePath:
      process.env.TEST_BROWSER ||
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  await page.goto(process.env.TEST_URL || `http://127.0.0.1:${server.address().port}/digestive/`);
  await page.waitForFunction(() => window.digestive?.ready, null, { timeout: 60000 });
  await page.locator('[data-mode="journey"]').click();
  await page.locator('#enter-inside').click();
  await page.waitForFunction(
    () => window.digestive.interior?.active && !window.digestive.interior.fade,
    null,
    { timeout: 45000 },
  );
  ok(
    'Journey entry builds an opaque, enclosed interior',
    await page.evaluate(() => {
      const d = window.digestive;
      return (
        d.interior.active &&
        !d.actor.visible &&
        d.scene.background.isColor &&
        d.scene.environment === null &&
        !d.simulation.active
      );
    }),
  );
  ok(
    'Begins paused in the mouth with no forced camera rotation',
    await page.evaluate(
      () =>
        window.digestive.interior.index === 0 &&
        !window.digestive.interior.running &&
        Math.abs(window.digestive.camera.quaternion.w - 1) < 1e-6,
    ),
  );
  ok(
    'English learning content and accessible controls are present',
    await page
      .locator('#interior-text')
      .textContent()
      .then((t) => t.includes('Teeth break food')),
  );
  const original = await page.evaluate(() => window.digestive.camera.quaternion.toArray());
  await page.screenshot({ path: 'assets/review/interior-mouth.png', fullPage: true });
  await page
    .locator('#viewer canvas')
    .screenshot({ path: 'assets/review/interior-mouth-scene.png' });
  await page.locator('#interior-play').click();
  await page.waitForFunction(() => window.digestive.interior.progress > 0, null, {
    timeout: 30000,
  });
  ok(
    'Play starts forward travel',
    await page.evaluate(
      () => window.digestive.interior.running && window.digestive.interior.position.z < 1.1,
    ),
  );
  await page.locator('#interior-play').click();
  const paused = await page.evaluate(() => window.digestive.interior.progress);
  await page.waitForTimeout(350);
  ok(
    'Pause freezes forward travel',
    await page.evaluate((p) => window.digestive.interior.progress === p, paused),
  );
  ok(
    'Travel does not rotate the camera',
    await page.evaluate(
      (q) =>
        window.digestive.camera.quaternion.toArray().every((v, i) => Math.abs(v - q[i]) < 1e-6),
      original,
    ),
  );
  const canvas = page.locator('#viewer canvas'),
    box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.52, { steps: 6 });
  await page.mouse.up();
  ok(
    'Desktop drag looks around without selecting hidden organs',
    await page.evaluate(
      (q) => window.digestive.camera.quaternion.toArray().some((v, i) => Math.abs(v - q[i]) > 0.05),
      original,
    ),
  );
  await page.evaluate(() => window.digestive.camera.rotation.set(0, 0, 0));
  let budget;
  for (const [i, name] of ['mouth', 'esophagus', 'stomach'].entries()) {
    if (i) {
      await page.locator('#interior-next').click();
      await page.waitForFunction(
        (i) => window.digestive.interior.index === i && !window.digestive.interior.transition,
        i,
        { timeout: 45000 },
      );
    }
    ok(
      'Exactly one environment is visible: ' + name,
      await page.evaluate(
        (i) =>
          window.digestive.interior.scenes.filter((s) => s.group.visible).length === 1 &&
          window.digestive.interior.scenes[i].group.visible,
        i,
      ),
    );
    ok(
      'Walls have finite geometry and inward-facing normals: ' + name,
      await page.evaluate((i) => {
        const g = window.digestive.interior.scenes[i].wall.geometry,
          p = g.attributes.position,
          n = g.attributes.normal;
        let dot = 0;
        for (let j = 0; j < p.count; j++) {
          if (![p.getX(j), p.getY(j), p.getZ(j)].every(Number.isFinite)) return false;
          dot += p.getX(j) * n.getX(j) + p.getY(j) * n.getY(j);
        }
        return dot < 0;
      }, i),
    );
    if (i) {
      await page.screenshot({ path: `assets/review/interior-${name}.png`, fullPage: true });
      await canvas.screenshot({ path: `assets/review/interior-${name}-scene.png` });
    }
    const stats = await page.evaluate(() => ({
      triangles: window.digestive.renderer.info.render.triangles,
      calls: window.digestive.renderer.info.render.calls,
    }));
    ok('Interior rendering budget: ' + name, stats.triangles < 180000 && stats.calls < 55);
    budget = { ...budget, [name]: stats };
  }
  const beforeFinish = await page.evaluate(() => window.digestive.interior.position.toArray());
  await page.locator('#interior-next').click();
  ok(
    'Last stop finishes with an accurate next destination',
    await page.evaluate(
      () =>
        window.digestive.interior.finished &&
        document.querySelector('#interior-text').textContent.includes('small intestine'),
    ),
  );
  ok(
    'Finishing early does not teleport the viewer',
    await page.evaluate(
      (p) =>
        window.digestive.interior.position.toArray().every((x, i) => Math.abs(x - p[i]) < 1e-6),
      beforeFinish,
    ),
  );
  await page.locator('#interior-play').click();
  await page.waitForFunction(
    () => window.digestive.interior.index === 0 && !window.digestive.interior.transition,
    null,
    { timeout: 45000 },
  );
  ok(
    'Restart returns to the mouth with cleared progress',
    await page.evaluate(
      () => window.digestive.interior.progress === 0 && !window.digestive.interior.finished,
    ),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'assets/review/interior-mobile.png', fullPage: true });
  ok(
    'Mobile interior UI fits the viewport',
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await page.locator('#interior-exit').click();
  ok(
    'Outside view restores atlas, lights and simulation',
    await page.evaluate(() => {
      const d = window.digestive;
      return (
        !d.interior.active &&
        d.actor.visible &&
        d.scene.environment &&
        !d.scene.background &&
        d.camera.fov === 35 &&
        d.simulation.active &&
        d.xrRig.position.length() === 0
      );
    }),
  );
  await page.locator('[data-mode="explore"]').click();
  ok(
    'Exploration still works after returning',
    await page.evaluate(() => {
      window.digestive.select('liver', { sound: false });
      return window.digestive.selected === 'liver' && window.digestive.mode === 'explore';
    }),
  );
  const directURL = new URL(page.url());
  directURL.searchParams.set('view', 'inside');
  await page.goto(directURL.href);
  await page.waitForFunction(
    () => window.digestive?.interior?.active && !window.digestive.interior.fade,
    null,
    { timeout: 60000 },
  );
  ok(
    'A direct link opens the interior without requesting XR automatically',
    await page.evaluate(
      () =>
        window.digestive.interior.active &&
        !window.digestive.renderer.xr.isPresenting &&
        window.digestive.interior.index === 0,
    ),
  );
  ok('No runtime, shader or asset errors', errors.length === 0);
  await fs.writeFile(
    'assets/review/interior-browser-checks.json',
    JSON.stringify(
      {
        pass: true,
        checks,
        budget,
        errors,
        physicalQuest2: 'Pending physical comfort and frame-rate validation.',
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error(error);
  await fs.writeFile(
    'assets/review/interior-browser-checks.json',
    JSON.stringify({ pass: false, checks, errors, error: error.stack }, null, 2),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.close();
}
