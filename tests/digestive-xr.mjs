import { chromium } from 'playwright';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const checks = [],
  errors = [];
let browser, server;
function ok(name, value) {
  assert.ok(value, name);
  checks.push(name);
  console.log('PASS: ' + name);
}
try {
  process.env.PORT = '0';
  ({ server } = await import('../server.mjs'));
  if (!server.listening) await once(server, 'listening');
  const url = process.env.TEST_URL || `http://127.0.0.1:${server.address().port}/digestive/`;
  browser = await chromium.launch({
    executablePath:
      process.env.TEST_BROWSER ||
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const runtime = await fs.readFile('node_modules/iwer/build/iwer.min.js', 'utf8');
  for (const hand of ['right', 'left']) {
    const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
    await context.addInitScript({ content: runtime });
    await context.addInitScript(
      ({ hand }) => {
        const device = new IWER.XRDevice(IWER.metaQuest2);
        device.installRuntime({ forceInstall: true });
        device.stereoEnabled = false;
        device.ipd = 0;
        device.position.set(0, 1.3, 0);
        device.controllers[hand === 'right' ? 'left' : 'right'].connected = false;
        device.controllers[hand].position.set(hand === 'left' ? -0.23 : 0.23, 1.05, -0.25);
        window.xrTestDevice = device;
        window.xrTestHand = hand;
      },
      { hand },
    );
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(hand + ': ' + e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') console.log('BROWSER ERROR: ' + m.text());
    });
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(hand + ': ' + r.status() + ' ' + r.url());
    });
    await page.goto(url);
    await page.waitForFunction(() => window.digestive?.ready, null, { timeout: 60000 });
    await page.locator('#enter-mr').click();
    await page.waitForTimeout(1500);
    console.log(
      JSON.stringify(
        await page.evaluate(() => ({
          xr: window.digestive.renderer.xr.isPresenting,
          status: document.querySelector('#status').textContent,
          inputs: window.digestive.renderer.xr.getSession()?.inputSources.length,
          device: !!window.xrTestDevice,
          controllers: Object.fromEntries(
            Object.entries(window.xrTestDevice?.controllers || {}).map(([k, c]) => [
              k,
              c.connected,
            ]),
          ),
        })),
      ),
    );
    await page.waitForFunction(
      () =>
        window.digestive.renderer.xr.isPresenting &&
        window.digestive.renderer.xr.getSession().inputSources.length === 1,
      null,
      { timeout: 20000 },
    );
    await page.waitForTimeout(200);
    ok(
      hand + ': actual immersive-ar session with one input source',
      await page.evaluate(
        () => window.digestive.renderer.xr.getSession().environmentBlendMode === 'alpha-blend',
      ),
    );
    ok(
      hand + ': 3D controls visible',
      await page.evaluate(() => window.digestive.panel.mesh.visible),
    );
    async function frames(count = 2) {
      const before = await page.evaluate(() => window.digestive.renderer.info.render.frame);
      await page.waitForFunction(
        ({ before, count }) => window.digestive.renderer.info.render.frame >= before + count,
        { before, count },
        { timeout: 30000 },
      );
    }
    async function press(button, value = 1) {
      await page.evaluate(
        ({ button, value }) =>
          window.xrTestDevice.controllers[window.xrTestHand].updateButtonValue(button, value),
        { button, value },
      );
      await frames();
    }
    async function tap(button) {
      await press(button);
      await press(button, 0);
    }
    async function click(id, target = 'panel') {
      const found = await page.evaluate(
        async ({ id, target }) => {
          const THREE = await import('/vendor/three/three.module.js'),
            d = window.digestive,
            p = d[target],
            b = p.buttons.find((b) => b.id === id);
          if (!b || !b.enabled) return false;
          p.mesh.updateWorldMatrix(true, false);
          const width = p.mesh.geometry.parameters.width,
            height = p.mesh.geometry.parameters.height;
          const point = new THREE.Vector3(
            ((b.x + b.w / 2) / p.width - 0.5) * width,
            (0.5 - (b.y + b.h / 2) / p.height) * height,
            0.002,
          ).applyMatrix4(p.mesh.matrixWorld);
          const input = window.xrTestDevice.controllers[window.xrTestHand];
          const origin = new THREE.Vector3(input.position.x, input.position.y, input.position.z),
            direction = point.sub(origin).normalize();
          input.quaternion.copy(
            new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction),
          );
          return true;
        },
        { id, target },
      );
      assert.ok(found, hand + ': enabled 3D button ' + id);
      await frames();
      await tap('trigger');
    }
    async function aimOrgan(id) {
      const found = await page.evaluate(async (id) => {
        const THREE = await import('/vendor/three/three.module.js'),
          d = window.digestive,
          part = d.parts.get(id),
          input = window.xrTestDevice.controllers[window.xrTestHand],
          origin = new THREE.Vector3(input.position.x, input.position.y, input.position.z),
          meshes = [];
        d.scene.updateMatrixWorld(true);
        for (const p of d.parts.values())
          p.traverse((n) => {
            if (n.isMesh) meshes.push(n);
          });
        const points = [part.getWorldPosition(new THREE.Vector3())];
        part.traverse((n) => {
          if (n.isMesh) {
            const a = n.geometry.attributes.position;
            for (let i = 0; i < a.count; i += Math.max(1, Math.floor(a.count / 120)))
              points.push(
                new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(n.matrixWorld),
              );
          }
        });
        for (const point of points) {
          const dir = point.clone().sub(origin).normalize(),
            ray = new THREE.Raycaster(origin, dir, 0, 5),
            hit = ray.intersectObjects(meshes, false)[0];
          if (hit?.object.userData.organRoot === part) {
            input.quaternion.copy(
              new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir),
            );
            return true;
          }
        }
        return false;
      }, id);
      assert.ok(found, hand + ': visible organ ray ' + id);
      await frames();
    }
    await click('library');
    await click('organ:liver');
    ok(
      hand + ': library selection via real trigger',
      await page.evaluate(() => window.digestive.selected === 'liver'),
    );
    await click('inspect');
    await aimOrgan('liver');
    await press('squeeze');
    ok(
      hand + ': grip picks up selected organ',
      await page.evaluate(() => window.digestive.holds.size === 1),
    );
    const before = await page.evaluate(() => {
      const d = window.digestive,
        p = d.parts.get('liver');
      return { matrix: p.matrixWorld.toArray(), scale: p.scale.x };
    });
    await page.evaluate(() => {
      const c = window.xrTestDevice.controllers[window.xrTestHand];
      c.position.x += 0.1;
      c.quaternion.set(0, 0.25, 0, 0.9682458);
    });
    await page.waitForTimeout(150);
    ok(
      hand + ': one grip controls movement and rotation',
      await page.evaluate(
        (before) =>
          JSON.stringify(window.digestive.parts.get('liver').matrixWorld.toArray()) !==
          JSON.stringify(before),
        before.matrix,
      ),
    );
    await click('larger');
    ok(
      hand + ': menu remains usable while holding an organ',
      await page.evaluate(
        (s) => window.digestive.holds.size === 1 && window.digestive.parts.get('liver').scale.x > s,
        before.scale,
      ),
    );
    await page.evaluate(() =>
      window.xrTestDevice.controllers[window.xrTestHand].updateAxes('thumbstick', 0.8, -0.8),
    );
    await page.waitForTimeout(250);
    await page.evaluate(() =>
      window.xrTestDevice.controllers[window.xrTestHand].updateAxes('thumbstick', 0, 0),
    );
    ok(
      hand + ': thumbstick adjusts held size and distance',
      await page.evaluate(() => {
        const d = window.digestive,
          p = d.parts.get('liver');
        return d.holds.size === 1 && p.position.z < -0.33;
      }),
    );
    await tap(hand === 'right' ? 'a-button' : 'x-button');
    await press('squeeze', 0);
    ok(
      hand + ': same-controller A/X returns the organ',
      await page.evaluate(() => {
        const d = window.digestive,
          p = d.parts.get('liver');
        return d.holds.size === 0 && p.position.distanceTo(p.userData.home.position) < 1e-6;
      }),
    );
    for (const id of ['tilt', 'turn', 'roll']) {
      const q = await page.evaluate(() => window.digestive.parts.get('liver').quaternion.toArray());
      await click(id);
      ok(
        hand + ': ' + id + ' available in MR',
        await page.evaluate(
          (q) =>
            JSON.stringify(window.digestive.parts.get('liver').quaternion.toArray()) !==
            JSON.stringify(q),
          q,
        ),
      );
    }
    await click('return');
    await click('smaller');
    await click('larger');
    await click('hear');
    await click('torso');
    ok(hand + ': torso hidden from MR', await page.evaluate(() => !window.digestive.torso.visible));
    await click('torso');
    await click('spread');
    ok(
      hand + ': organs separated from MR',
      await page.evaluate(
        () =>
          window.digestive.parts
            .get('pancreas')
            .position.distanceTo(window.digestive.parts.get('pancreas').userData.home.position) >
          0.05,
      ),
    );
    await click('reset');
    await page.waitForTimeout(150);
    await click('names');
    ok(
      hand + ': names enabled from MR',
      await page.evaluate(
        () => document.querySelector('#labels').getAttribute('aria-pressed') === 'true',
      ),
    );
    await click('names');
    await click('library');
    await click('help');
    ok(
      hand + ': in-headset help opens',
      await page.evaluate(() => window.digestive.panelPage === 'help'),
    );
    await click('help-more');
    await click('tools');
    const panelBefore = await page.evaluate(() => {
      window.digestive.panel.mesh.position.x += 0.4;
      return window.digestive.panel.mesh.position.toArray();
    });
    await tap(hand === 'right' ? 'b-button' : 'y-button');
    ok(
      hand + ': B/Y recalls controls without a second controller',
      await page.evaluate(
        (p) =>
          window.digestive.panel.mesh.position.distanceTo(
            window.digestive.panel.mesh.position.clone().fromArray(p),
          ) > 0.1,
        panelBefore,
      ),
    );
    await click('practice');
    ok(
      hand + ': written practice task is visible in MR',
      await page.evaluate(() => window.digestive.taskPanel.mesh.visible),
    );
    ok(
      hand + ': unanswered Next is disabled in 3D',
      await page.evaluate(
        () => !window.digestive.taskPanel.buttons.find((b) => b.id === 'next').enabled,
      ),
    );
    await click('hint', 'taskPanel');
    await click('spread');
    const target = await page.evaluate(() => window.digestive.practice.order[0]);
    await aimOrgan(target);
    await tap('trigger');
    ok(
      hand + ': task answered by pointing with the sole controller',
      await page.evaluate(() => window.digestive.practice.solved),
    );
    ok(
      hand + ': practice stays silent in immersive mode',
      await page.evaluate(() => !window.digestive.audioPlaying),
    );
    await click('next', 'taskPanel');
    ok(
      hand + ': task advances from the written MR panel',
      await page.evaluate(() => window.digestive.practice.index === 1),
    );
    await click('journey');
    ok(
      hand + ': simulation mode entered',
      await page.evaluate(() => window.digestive.mode === 'journey'),
    );
    await click('pause');
    const paused = await page.evaluate(() => window.digestive.simulation.time);
    await page.waitForTimeout(200);
    ok(
      hand + ': MR pause freezes simulation time',
      await page.evaluate(
        (t) => !window.digestive.simulation.running && window.digestive.simulation.time === t,
        paused,
      ),
    );
    await click('faster');
    ok(
      hand + ': speed changes in MR',
      await page.evaluate(() => window.digestive.simulation.speed === 1.5),
    );
    await click('slower');
    for (let i = 0; i < 3; i++) await click('next-stage');
    ok(
      hand + ': digestive helper flows shown',
      await page.evaluate(
        () =>
          window.digestive.simulation.links.visible &&
          window.digestive.simulation.bile.visible &&
          window.digestive.simulation.juice.visible,
      ),
    );
    await click('next-stage');
    ok(
      hand + ': nutrient absorption shown',
      await page.evaluate(() => window.digestive.simulation.nutrients.visible),
    );
    await click('next-stage');
    ok(
      hand + ': water absorption shown',
      await page.evaluate(() => window.digestive.simulation.water.visible),
    );
    await click('inside');
    ok(
      hand + ': cutaway toggles in MR',
      await page.evaluate(() => !window.digestive.simulation.inside),
    );
    await click('inside');
    await click('back-stage');
    await click('restart');
    ok(
      hand + ': restart returns to mouth',
      await page.evaluate(
        () => window.digestive.simulation.state.stage === 0 && window.digestive.simulation.running,
      ),
    );
    await page.evaluate(() => window.xrTestDevice.updateVisibilityState('visible-blurred'));
    await page.waitForTimeout(150);
    ok(
      hand + ': headset interruption pauses simulation',
      await page.evaluate(() => !window.digestive.simulation.running),
    );
    await page.evaluate(() => window.xrTestDevice.updateVisibilityState('visible'));
    await page.waitForTimeout(150);
    await page.screenshot({ path: `assets/review/digestive-mr-${hand}.png`, fullPage: true });
    await click('exit');
    await page.waitForFunction(() => !window.digestive.renderer.xr.isPresenting);
    ok(
      hand + ': exit cleans up the immersive interface',
      await page.evaluate(
        () =>
          !window.digestive.panel.mesh.visible &&
          !window.digestive.taskPanel.mesh.visible &&
          window.digestive.holds.size === 0,
      ),
    );
    await context.close();
  }
  ok('No immersive application errors', errors.length === 0);
  await fs.writeFile(
    'assets/review/digestive-xr-checks.json',
    JSON.stringify(
      {
        pass: true,
        emulator:
          'Meta IWER 2.8.0, Meta Quest 2 profile, actual immersive-ar sessions; one active controller per session',
        checks,
        errors,
        physicalHardware: 'Not physically tested on a Quest 2 headset.',
      },
      null,
      2,
    ),
  );
  console.log(`Completed ${checks.length} XR checks.`);
} catch (e) {
  console.error(e);
  await fs.writeFile(
    'assets/review/digestive-xr-checks.json',
    JSON.stringify({ pass: false, checks, errors, error: e.stack }, null, 2),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.close();
}
