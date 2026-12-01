import { chromium } from 'playwright';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
let browser, server;
const checks = [],
  errors = [];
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
  const runtime = await fs.readFile('node_modules/iwer/build/iwer.min.js', 'utf8');
  for (const fixture of [
    { hand: 'right', height: 1.75, yaw: 0.55 },
    { hand: 'left', height: 1.1, yaw: -0.4 },
  ]) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    await context.addInitScript({ content: runtime });
    await context.addInitScript((f) => {
      const device = new IWER.XRDevice(IWER.metaQuest2);
      device.installRuntime({ forceInstall: true });
      device.position.set(0.45, f.height, 0.2);
      device.quaternion.set(0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2));
      device.controllers[f.hand === 'right' ? 'left' : 'right'].connected = false;
      window.entryDevice = device;
    }, fixture);
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/digestive/3.0/`);
    await page.waitForFunction(() => window.digestive?.interior?.active, null, { timeout: 60000 });
    await page.locator('#enter-mr').click();
    await page.waitForFunction(
      () =>
        window.digestive.renderer.xr.isPresenting &&
        window.digestive.renderer.xr.getSession().inputSources.length === 1 &&
        window.digestive.renderer.xr.getCamera().cameras.length === 2,
      null,
      { timeout: 45000 },
    );
    const frame = await page.evaluate(() => window.digestive.renderer.info.render.frame);
    await page.waitForFunction((n) => window.digestive.renderer.info.render.frame > n + 3, frame, {
      timeout: 45000,
    });
    const result = await page.evaluate(async () => {
      const THREE = await import('/vendor/three/three.module.js'),
        d = window.digestive,
        device = window.entryDevice;
      const head = d.xrRig.localToWorld(
        new THREE.Vector3(device.position.x, device.position.y, device.position.z),
      );
      return {
        offset: head.distanceTo(d.interior.position),
        head: head.toArray(),
        target: d.interior.position.toArray(),
        blend: d.renderer.xr.getSession().environmentBlendMode,
        scale: d.xrRig.scale.toArray(),
        cardOffset: d.taskPanel.mesh.getWorldPosition(new THREE.Vector3()).sub(head).toArray(),
        mainPanelDistance: d.panel.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(head),
      };
    });
    assert.equal(result.blend, 'opaque');
    checks.push(fixture.hand + ': a fresh page starts stereo immersive VR');
    assert.ok(result.offset < 0.01, JSON.stringify({ fixture, result }));
    checks.push(
      fixture.hand +
        ': stereo head origin stays within 1cm of the viewpoint at ' +
        fixture.height +
        'm height',
    );
    assert.deepEqual(result.scale, [1, 1, 1]);
    checks.push(fixture.hand + ': tracked motion remains at physical scale');
    assert.ok(
      Math.abs(result.cardOffset[0]) < 0.05 &&
        Math.abs(result.cardOffset[1] - 0.39) < 0.05 &&
        Math.abs(result.cardOffset[2] + 1.5) < 0.05 &&
        result.mainPanelDistance < 2,
      JSON.stringify({ fixture, result }),
    );
    checks.push(fixture.hand + ': written card is centered and both menus are within reach');
    console.log('PASS:', fixture.hand, result);
    await page.evaluate(() => window.digestive.closeInterior());
    await page.waitForFunction(
      () => !window.digestive.renderer.xr.isPresenting && !window.digestive.interior.active,
      null,
      { timeout: 30000 },
    );
    await context.close();
  }
  assert.deepEqual(errors, []);
  await fs.writeFile(
    'assets/review/interior-entry-checks.json',
    JSON.stringify(
      {
        pass: true,
        checks,
        errors,
        emulator:
          'Meta IWER 2.8.0, Quest 2 with stereo and native IPD; fresh pages, different initial positions, yaw and standing/seated heights.',
        physicalHardware: 'Pending.',
      },
      null,
      2,
    ),
  );
} catch (e) {
  console.error(e);
  await fs.writeFile(
    'assets/review/interior-entry-checks.json',
    JSON.stringify({ pass: false, checks, errors, error: e.stack }, null, 2),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.close();
}
