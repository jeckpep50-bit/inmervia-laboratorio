import { chromium } from 'playwright';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { makePractice, answerPractice, nextPractice, ORGANS } from '../docs/digestive/content.js';

const checks = [],
  errors = [];
let browser, server;
function ok(name, value) {
  assert.ok(value, name);
  checks.push(name);
  console.log('PASS: ' + name);
}
const deterministic = makePractice(() => 0.4);
ok('Practice covers all ten names exactly once', new Set(deterministic.order).size === 10);
ok('Cannot skip an unanswered question', nextPractice(deterministic) === false);
for (let i = 0; i < 10; i++) {
  const target = deterministic.order[deterministic.index];
  ok('Question accepts correct organ ' + i, answerPractice(deterministic, target) === true);
  ok('Repeated selection does not advance ' + i, answerPractice(deterministic, target) === null);
  nextPractice(deterministic);
}
ok(
  'Practice finishes only after all ten organs',
  deterministic.complete && deterministic.firstTry === 10,
);
try {
  process.env.PORT = '0';
  ({ server } = await import('../server.mjs'));
  if (!server.listening) await once(server, 'listening');
  const base = process.env.TEST_URL || `http://127.0.0.1:${server.address().port}/digestive/`;
  browser = await chromium.launch({
    executablePath:
      process.env.TEST_BROWSER ||
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  await page.goto(base);
  await page.waitForFunction(() => window.digestive?.ready, null, { timeout: 60000 });
  ok(
    'Ten independent anatomy structures load',
    await page.evaluate(() => window.digestive.parts.size === 10),
  );
  ok('Translucent torso is present', await page.evaluate(() => window.digestive.torso.visible));
  ok('All learning content is English', (await page.locator('html').getAttribute('lang')) === 'en');
  await page.locator('[data-organ="stomach"]').click();
  await page.waitForFunction(() => document.querySelector('#organ-name').textContent === 'Stomach');
  ok(
    'Organ information and pronunciation selection',
    await page.evaluate(() => window.digestive.selected === 'stomach'),
  );
  await page.locator('#inspect').click();
  const before = await page.evaluate(() => {
    const d = window.digestive,
      p = d.parts.get('stomach');
    return { position: p.position.toArray(), quaternion: p.quaternion.toArray() };
  });
  await page.locator('[data-rotate="x"]').click();
  ok(
    'Inspection rotates the selected organ',
    await page.evaluate(
      (q) =>
        JSON.stringify(window.digestive.parts.get('stomach').quaternion.toArray()) !==
        JSON.stringify(q),
      before.quaternion,
    ),
  );
  await page.locator('#organ-scale').fill('2.1');
  await page.locator('#organ-scale').dispatchEvent('input');
  ok(
    'Inspection magnification works',
    await page.evaluate(() => Math.abs(window.digestive.parts.get('stomach').scale.x - 2.1) < 0.01),
  );
  const point = await page.evaluate(() => {
    const d = window.digestive,
      p = d.parts.get('stomach'),
      v = p.getWorldPosition(p.position.clone()).project(d.camera),
      r = d.renderer.domElement.getBoundingClientRect();
    return {
      x: r.x + (v.x * 0.5 + 0.5) * r.width,
      y: r.y + (-v.y * 0.5 + 0.5) * r.height,
      position: p.position.toArray(),
    };
  });
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 35, point.y + 25, { steps: 8 });
  await page.mouse.up();
  ok(
    'Real pointer drag moves an inspected organ',
    await page.evaluate(
      (p) =>
        window.digestive.parts
          .get('stomach')
          .position.distanceTo(
            window.digestive.parts.get('stomach').position.clone().fromArray(p),
          ) > 0.005,
      point.position,
    ),
  );
  await page.locator('#return-organ').click();
  ok(
    'Return restores anatomy position and size',
    await page.evaluate(() => {
      const p = window.digestive.parts.get('stomach');
      return (
        p.position.distanceTo(p.userData.home.position) < 1e-6 &&
        p.scale.distanceTo(p.userData.home.scale) < 1e-6
      );
    }),
  );
  await page.locator('#torso').click();
  ok('Torso can be hidden', await page.evaluate(() => !window.digestive.torso.visible));
  await page.locator('#torso').click();
  await page.locator('#spread').click();
  ok(
    'Separation exposes the hidden organs',
    await page.evaluate(
      () =>
        window.digestive.parts
          .get('pancreas')
          .position.distanceTo(window.digestive.parts.get('pancreas').userData.home.position) >
        0.05,
    ),
  );
  await page.locator('#reset').click();
  await page.locator('[data-mode="practice"]').click();
  ok('Large written challenge is visible', await page.locator('#challenge').isVisible());
  ok('Questions cannot be skipped', await page.locator('#next-question').isDisabled());
  ok(
    'Names and library cannot reveal the answer',
    (await page.locator('#labels').isDisabled()) &&
      (await page.locator('[data-organ="liver"]').isDisabled()),
  );
  ok(
    'Practice stops every pronunciation clip',
    await page.evaluate(() => !window.digestive.audioPlaying),
  );
  await page.locator('#hint').click();
  ok('Written hint appears', (await page.locator('#challenge-message').textContent()).length > 10);
  const target = await page.evaluate(() => window.digestive.practice.order[0]);
  const wrong = ORGANS.find((o) => o.id !== target).id;
  await page.evaluate((id) => window.digestive.select(id), wrong);
  ok('Wrong answer keeps the challenge active', await page.locator('#next-question').isDisabled());
  await page.evaluate((id) => window.digestive.select(id), target);
  ok(
    'Correct answer unlocks the next written challenge',
    await page.locator('#next-question').isEnabled(),
  );
  ok(
    'Selecting in practice never plays audio',
    await page.evaluate(() => !window.digestive.audioPlaying),
  );
  await page.locator('#next-question').click();
  ok(
    'Next challenge advances once',
    await page.evaluate(() => window.digestive.practice.index === 1),
  );
  for (let i = 1; i < 10; i++) {
    await page.evaluate(() => {
      const d = window.digestive;
      d.select(d.practice.order[d.practice.index]);
    });
    await page.locator('#next-question').click();
  }
  ok(
    'All ten correct answers produce completion',
    await page.evaluate(() => window.digestive.practice.complete),
  );
  await page.locator('[data-mode="journey"]').click();
  await page.evaluate(() => window.digestive.stepJourney(3));
  ok(
    'Helper stage explains food does not pass through helpers',
    (await page.locator('#journey-text').textContent()).includes('food does not go through'),
  );
  const processChecks = await page.evaluate(() => {
    const d = window.digestive,
      sim = d.simulation;
    sim.running = false;
    const test = {};
    sim.setTime(9);
    const first = sim.position.clone();
    sim.setTime(10);
    test.foodTravelsThroughEsophagus = sim.position.distanceTo(first) > 0.005;
    test.esophagealContraction = [...sim.base].some(
      ([mesh, base]) =>
        mesh.userData.organRoot.userData.id === 'esophagus' &&
        mesh.geometry.attributes.position.array.some((x, i) => Math.abs(x - base[i]) > 0.0001),
    );
    sim.setTime(19);
    test.stomachMixesAndContracts = [...sim.base].some(
      ([mesh, base]) =>
        mesh.userData.organRoot.userData.id === 'stomach' &&
        mesh.geometry.attributes.position.array.some((x, i) => Math.abs(x - base[i]) > 0.0001),
    );
    sim.setTime(29);
    test.helperFluidsReachIntestine = sim.bile.visible && sim.juice.visible && sim.links.visible;
    test.foodAvoidsHelperOrgans = !['liver', 'gallbladder', 'pancreas'].some((id) =>
      sim.group.userData.foodPath.includes(id),
    );
    sim.setTime(40);
    test.nutrientAbsorption = sim.nutrients.visible && !sim.water.visible;
    const nutrientBefore = sim.nutrients.instanceMatrix.array.slice();
    sim.setTime(41);
    test.nutrientsMoveOutward = sim.nutrients.instanceMatrix.array.some(
      (x, i) => x !== nutrientBefore[i],
    );
    sim.setTime(57);
    test.waterAbsorption = sim.water.visible && !sim.nutrients.visible;
    sim.setTime(67);
    test.rectalStorage = sim.state.stage === 6;
    sim.setTime(74);
    test.wasteLeavesAtTheEnd =
      sim.state.stage === 7 && sim.position.y < sim.rectum.getPointAt(0.85).y;
    const frozen = sim.food.instanceMatrix.array.slice(),
      pausedTime = sim.time;
    sim.update(2);
    test.pauseFreezesMotion =
      sim.time === pausedTime && sim.food.instanceMatrix.array.every((x, i) => x === frozen[i]);
    sim.setTime(sim.state.total);
    test.simulationStopsAtEnd = sim.state.complete && !sim.running;
    sim.toggle();
    test.replayRestarts = sim.running && sim.time === 0;
    d.setMode('explore');
    test.anatomyRestoredAfterSimulation = [...sim.base].every(([mesh, base]) =>
      mesh.geometry.attributes.position.array.every((x, i) => x === base[i]),
    );
    return test;
  });
  for (const [name, value] of Object.entries(processChecks))
    ok('Digestive simulation: ' + name, value);
  await page.locator('[data-mode="journey"]').click();
  await page.locator('#journey-play').click();
  const pausedTime = await page.evaluate(() => window.digestive.simulation.time);
  await page.waitForTimeout(150);
  ok(
    'Pause button freezes the simulation',
    await page.evaluate((t) => window.digestive.simulation.time === t, pausedTime),
  );
  await page.locator('#journey-progress').fill('40');
  await page.locator('#journey-progress').dispatchEvent('input');
  ok(
    'Timeline seeks to nutrient absorption',
    await page.evaluate(() => window.digestive.simulation.state.stage === 4),
  );
  await page.locator('#journey-speed').selectOption('2');
  ok('Speed selector works', await page.evaluate(() => window.digestive.simulation.speed === 2));
  await page.screenshot({ path: 'assets/review/digestive-simulation.png', fullPage: true });
  await page.locator('#journey-restart').click();
  ok(
    'Restart button works',
    await page.evaluate(
      () => window.digestive.simulation.state.stage === 0 && window.digestive.simulation.running,
    ),
  );
  await page.locator('[data-mode="explore"]').click();
  // Exercise actual Three.js squeeze event handlers using synthetic controller poses.
  const grabResult = await page.evaluate(() => {
    const d = window.digestive,
      p = d.parts.get('liver');
    d.inspect();
    d.restoreAll();
    // Isolate an organ in front of all other anatomy for an unambiguous ray.
    p.position.set(0, 0.45, 0.7);
    d.actor.updateMatrixWorld(true);
    d.controllers[0].matrixAutoUpdate = true;
    d.grips[0].matrixAutoUpdate = true;
    d.controllers[0].position.set(0, 0.45, 1.2);
    d.grips[0].position.set(0, 0.45, 1.2);
    d.controllers[0].quaternion.identity();
    d.grips[0].quaternion.identity();
    d.scene.updateMatrixWorld(true);
    d.controllers[0].dispatchEvent({ type: 'squeezestart' });
    const held = d.holds.get(0) === p;
    const before = p.getWorldPosition(p.position.clone());
    d.grips[0].position.x += 0.2;
    d.grips[0].rotation.y = 0.7;
    d.scene.updateMatrixWorld(true);
    const moved = p.getWorldPosition(p.position.clone()).distanceTo(before) > 0.05;
    const turned =
      p.getWorldQuaternion(p.quaternion.clone()).angleTo(p.userData.home.quaternion) > 0.4;
    d.controllers[0].dispatchEvent({ type: 'squeezeend' });
    const released = d.holds.size === 0 && p.parent === d.actor;
    d.restore('liver');
    return {
      held,
      moved,
      turned,
      released,
      returned: p.position.distanceTo(p.userData.home.position) < 1e-6,
    };
  });
  for (const [name, value] of Object.entries(grabResult))
    ok('Controller simulation: ' + name, value);
  for (const o of ORGANS) {
    const result = await page.request.get(new URL(`assets/audio/${o.id}.mp3`, base).href);
    ok(
      o.name + ' pronunciation file available',
      result.ok() && (await result.body()).length > 1000,
    );
  }
  const stats = await page.evaluate(() => ({
    triangles: window.digestive.renderer.info.render.triangles,
    drawCalls: window.digestive.renderer.info.render.calls,
  }));
  ok('Rendering budget below 200k triangles', stats.triangles < 200000);
  ok('Rendering budget below 60 draw calls', stats.drawCalls < 60);
  await page.screenshot({ path: 'assets/review/digestive-desktop.png', fullPage: true });
  await page.locator('[data-mode="practice"]').click();
  await page.screenshot({ path: 'assets/review/digestive-practice.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'assets/review/digestive-mobile.png', fullPage: true });
  ok(
    'Mobile layout has no horizontal overflow',
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  ok('No browser runtime or asset errors', errors.length === 0);
  const report = {
    pass: true,
    checks,
    stats,
    errors,
    hardware:
      'Synthetic input tests and desktop browser only. Physical Quest 2 headset validation is pending.',
  };
  await fs.writeFile(
    'assets/review/digestive-browser-checks.json',
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} catch (e) {
  console.error(e);
  await fs.writeFile(
    'assets/review/digestive-browser-checks.json',
    JSON.stringify({ pass: false, checks, errors, error: e.stack }, null, 2),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.close();
}
