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
      if (m.type() === 'error') errors.push(hand + ': ' + m.text());
    });
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(hand + ': ' + r.status() + ' ' + r.url());
    });
    await page.goto(url);
    await page.waitForFunction(() => window.digestive?.ready, null, { timeout: 60000 });
    await page.locator('#enter-mr').click();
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
      // Return the test hand in front of the model after a fitting movement.
      // Leaving it inside the torso can occlude rays to other separated organs.
      await page.evaluate(() => {
        window.xrTestDevice.controllers[window.xrTestHand].position.set(
          window.xrTestHand === 'left' ? -0.23 : 0.23,
          1.05,
          -0.25,
        );
      });
      await frames();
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
    const removed = ['smaller', 'larger', 'tilt', 'turn', 'roll', 'library'];
    ok(
      hand + ': marked exploration controls removed',
      await page.evaluate(
        (ids) => ids.every((id) => !window.digestive.panel.buttons.some((b) => b.id === id)),
        removed,
      ),
    );
    await aimOrgan('liver');
    await tap('trigger');
    ok(
      hand + ': pointer selects the liver',
      await page.evaluate(() => window.digestive.selected === 'liver'),
    );
    await press('squeeze');
    await page.waitForFunction(
      () =>
        window.digestive.holds.size === 1 && window.digestive.manipulation.transitions.size === 0,
    );
    ok(
      hand + ': far grab arrives within 12cm of the hand',
      await page.evaluate(() => [...window.digestive.holds.values()][0].position.length() < 0.12),
    );
    const before = await page.evaluate(() => {
      const d = window.digestive,
        p = d.parts.get('liver');
      return {
        point: p.getWorldPosition(p.position.clone()).toArray(),
        quaternion: p.getWorldQuaternion(p.quaternion.clone()).toArray(),
        z: p.position.z,
      };
    });
    await page.evaluate(() => {
      window.xrTestDevice.controllers[window.xrTestHand].position.x += 0.12;
    });
    await frames(3);
    ok(
      hand + ': hand translation transfers one-to-one',
      await page.evaluate(
        (point) =>
          Math.abs(
            window.digestive.parts
              .get('liver')
              .getWorldPosition(window.digestive.parts.get('liver').position.clone()).x -
              point[0] -
              0.12,
          ) < 0.002,
        before.point,
      ),
    );
    await page.evaluate(() => {
      window.xrTestDevice.controllers[window.xrTestHand].quaternion.set(0, 0.22, 0, 0.9754999);
    });
    await frames(3);
    ok(
      hand + ': wrist rotation turns the organ',
      await page.evaluate((q) => {
        const p = window.digestive.parts.get('liver');
        return (
          p.getWorldQuaternion(p.quaternion.clone()).angleTo(p.quaternion.clone().fromArray(q)) >
          0.2
        );
      }, before.quaternion),
    );
    await page.evaluate(() =>
      window.xrTestDevice.controllers[window.xrTestHand].updateAxes('thumbstick', 0.8, 0),
    );
    await frames(4);
    await page.evaluate(() =>
      window.xrTestDevice.controllers[window.xrTestHand].updateAxes('thumbstick', 0, 0),
    );
    ok(
      hand + ': sideways stick no longer pushes the organ away',
      await page.evaluate(
        (z) => Math.abs(window.digestive.parts.get('liver').position.z - z) < 1e-6,
        before.z,
      ),
    );
    await click('torso');
    ok(
      hand + ': menu works while holding',
      await page.evaluate(
        () => window.digestive.holds.size === 1 && !window.digestive.torso.visible,
      ),
    );
    await click('torso');
    await tap(hand === 'right' ? 'a-button' : 'x-button');
    await press('squeeze', 0);
    ok(
      hand + ': A/X returns the held organ',
      await page.evaluate(() => {
        const d = window.digestive,
          p = d.parts.get('liver');
        return (
          d.holds.size === 0 &&
          p.userData.assembled &&
          p.position.distanceTo(p.userData.home.position) < 1e-6
        );
      }),
    );
    await click('spread');
    ok(
      hand + ': all organs can be separated',
      await page.evaluate(() =>
        [...window.digestive.parts.values()].every((p) => !p.userData.assembled),
      ),
    );
    await aimOrgan('liver');
    await press('squeeze');
    await page.waitForFunction(() => window.digestive.manipulation.transitions.size === 0);
    await page.evaluate(() => {
      const d = window.digestive,
        p = d.parts.get('liver'),
        input = window.xrTestDevice.controllers[window.xrTestHand];
      const target = d.actor.localToWorld(p.userData.home.position.clone()),
        current = p.getWorldPosition(p.position.clone()),
        delta = target.sub(current);
      input.position.x += delta.x;
      input.position.y += delta.y;
      input.position.z += delta.z;
    });
    await frames(4);
    ok(
      hand + ': matching outline signals ready to fit',
      await page.evaluate(() => window.digestive.parts.get('liver').userData.fitReady),
    );
    await press('squeeze', 0);
    await page.waitForFunction(() => window.digestive.parts.get('liver').userData.assembled);
    ok(
      hand + ': release magnetically fits the organ',
      await page.evaluate(() => {
        const p = window.digestive.parts.get('liver');
        return (
          p.position.distanceTo(p.userData.home.position) < 1e-6 &&
          p.quaternion.angleTo(p.userData.home.quaternion) < 1e-6
        );
      }),
    );
    await click('reset');
    await frames(3);
    ok(
      hand + ': assembly counter resets to ten',
      await page.evaluate(
        () => document.querySelector('#assembly-status').textContent === '10 / 10 organs in place',
      ),
    );
    await click('practice');
    ok(
      hand + ': assessment waits for Start in MR',
      await page.evaluate(() => window.digestive.assessment.status === 'ready'),
    );
    await click('assessment-next', 'taskPanel');
    ok(
      hand + ': Start opens question one',
      await page.evaluate(
        () =>
          window.digestive.assessment.index === 0 &&
          window.digestive.assessment.status === 'question',
      ),
    );
    ok(
      hand + ': Next is disabled before an answer',
      await page.evaluate(
        () => !window.digestive.taskPanel.buttons.find((b) => b.id === 'assessment-next').enabled,
      ),
    );
    await click('spread');
    for (let i = 0; i < 10; i++) {
      const target = await page.evaluate(
        () => window.digestive.assessment.order[window.digestive.assessment.index],
      );
      const response = i < 7 ? target : target === 'mouth' ? 'liver' : 'mouth';
      await aimOrgan(response);
      if (i === 0) {
        await press('squeeze');
        await page.waitForFunction(
          () =>
            window.digestive.holds.size === 1 &&
            window.digestive.manipulation.transitions.size === 0,
        );
        ok(
          hand + ': gripping alone does not grade an answer',
          await page.evaluate(() => window.digestive.assessment.answers.length === 0),
        );
      }
      await tap('trigger');
      ok(
        hand + ': question ' + (i + 1) + ' accepts one response',
        await page.evaluate(
          (i) =>
            window.digestive.assessment.status === 'answered' &&
            window.digestive.assessment.answers.length === i + 1,
          i,
        ),
      );
      if (i === 0) {
        await tap('trigger');
        ok(
          hand + ': repeated trigger cannot change the answer',
          await page.evaluate(() => window.digestive.assessment.answers.length === 1),
        );
        await press('squeeze', 0);
      }
      await tap(hand === 'right' ? 'a-button' : 'x-button');
      await click('assessment-next', i % 2 ? 'panel' : 'taskPanel');
    }
    ok(
      hand + ': Finish displays the correct 7/10 grade',
      await page.evaluate(
        () =>
          window.digestive.assessment.status === 'complete' &&
          document.querySelector('#assessment-grade').textContent === '7 / 10',
      ),
    );
    ok(
      hand + ': assessment remains silent',
      await page.evaluate(() => !window.digestive.audioPlaying),
    );
    await page.screenshot({ path: `assets/review/digestive-mr-grade-${hand}.png`, fullPage: true });
    await click('assessment-next');
    ok(
      hand + ': Start again clears the completed attempt',
      await page.evaluate(
        () =>
          window.digestive.assessment.status === 'question' &&
          window.digestive.assessment.answers.length === 0,
      ),
    );
    await click('journey');
    ok(
      hand + ': marked simulation controls removed',
      await page.evaluate(() =>
        ['slower', 'torso', 'help', 'library'].every(
          (id) => !window.digestive.panel.buttons.some((b) => b.id === id),
        ),
      ),
    );
    await click('pause');
    const paused = await page.evaluate(() => window.digestive.simulation.time);
    await frames(3);
    ok(
      hand + ': simulation pause still works',
      await page.evaluate(
        (t) => !window.digestive.simulation.running && window.digestive.simulation.time === t,
        paused,
      ),
    );
    await click('speed');
    ok(
      hand + ': remaining speed control cycles',
      await page.evaluate(() => window.digestive.simulation.speed === 1.5),
    );
    for (let i = 0; i < 4; i++) await click('next-stage');
    ok(
      hand + ': nutrient absorption remains functional',
      await page.evaluate(() => window.digestive.simulation.nutrients.visible),
    );
    await click('next-stage');
    ok(
      hand + ': water absorption remains functional',
      await page.evaluate(() => window.digestive.simulation.water.visible),
    );
    await click('restart');
    ok(
      hand + ': simulation restarts',
      await page.evaluate(() => window.digestive.simulation.state.stage === 0),
    );
    await click('exit');
    await page.waitForFunction(() => !window.digestive.renderer.xr.isPresenting);
    ok(
      hand + ': leaving MR releases every hold',
      await page.evaluate(
        () => window.digestive.holds.size === 0 && !window.digestive.panel.mesh.visible,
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
