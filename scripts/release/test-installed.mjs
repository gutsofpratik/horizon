import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { appendFileSync } from 'node:fs';

const origin = 'http://127.0.0.1:3001';
async function checkDesktop() {
  const health = await fetch(origin + '/api/health', {signal: AbortSignal.timeout(3000)});
  assert.equal(health.status, 200);
  const info = await health.json();
  assert.equal(info.app, 'Horizon');
  assert.equal(info.version, process.env.RELEASE_TAG.slice(1));
  assert.equal(info.status, 'ok');
  assert.equal(info.storage, 'ready');
  assert.equal(info.desktopOwned, true);
  const page = await fetch(origin + '/desktop/new');
  assert.equal(page.status, 200);
  const script = (await page.text()).match(/<script\b[^>]*\bsrc="(\/desktop\/assets\/[^"]+\.js)"/);
  assert.ok(script, 'Missing packaged UI');
  const asset = await fetch(origin + script[1]);
  assert.match(asset.headers.get('content-type') ?? '', /javascript/);
  assert.ok((await asset.arrayBuffer()).byteLength > 1000);
  const session = await fetch(origin + '/api/session');
  assert.equal((await session.json()).desktopManaged, true);
}
for (let i = 0; ; i++) {
  try {
    await checkDesktop();
    break;
  } catch (error) {
    if (i >= 89 || error.code === 'ERR_ASSERTION') throw error;
    await pause(1000);
  }
}
await pause(5000);
await checkDesktop();
const result = process.env.INSTALLER + ' passed desktop startup, storage, session and UI asset checks twice.';
console.log(result);
appendFileSync(process.env.GITHUB_STEP_SUMMARY, result + '\n');
