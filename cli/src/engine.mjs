import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const name = process.platform === 'win32' ? 'horizon-harness.exe' : 'horizon-harness';
const target = process.platform + '-' + process.arch;
const bundled = join(import.meta.dirname, '..', 'native', target, name);

export function startEngine(args, onEvent) {
  const macDesktop = '/Applications/Horizon.app/Contents/Resources/backend/engine/horizon-harness';
  const executable = process.env.HORIZON_HARNESS ||
    (target === 'darwin-arm64' && !existsSync(bundled) ? macDesktop : bundled);
  if (!existsSync(executable)) {
    if (executable === macDesktop) {
      throw new Error('Install Horizon in /Applications or set HORIZON_HARNESS to your horizon-harness binary.');
    }
    throw new Error('No Horizon engine for ' + target + '. Set HORIZON_HARNESS to your compiled horizon-harness binary.');
  }
  const child = spawn(executable, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map();
  let sequence = 0, failure, diagnostics = '';

  function fail(error) {
    failure ??= error;
    for (const request of pending.values()) request.reject(failure);
    pending.clear();
  }
  const closed = new Promise(resolve => child.once('close', code => {
    fail(new Error(diagnostics.trim() || 'Horizon engine closed (exit ' + code + ')'));
    resolve();
  }));
  child.once('error', fail);
  child.stdin.on('error', fail);
  child.stderr.setEncoding('utf8').on('data', chunk => {
    diagnostics = (diagnostics + chunk).slice(-2000);
  });
  createInterface({ input: child.stdout }).on('line', line => {
    try {
      const message = JSON.parse(line);
      if (message.method === 'run.event') return onEvent(message.params);
      if (message.method === 'run.gap') return;
      const request = pending.get(message.id);
      if (!request) throw new Error(message.error?.message || 'Unexpected engine response');
      pending.delete(message.id);
      if (message.error) request.reject(new Error(message.error.message));
      else request.resolve(message.result);
    } catch (error) {
      fail(error);
      child.stdin.end();
    }
  });

  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  async function close() {
    child.stdin.end();
    const timeout = setTimeout(() => child.kill(), 5000);
    await closed;
    clearTimeout(timeout);
  }
  return { call, close };
}

export async function runTurn(call, session, prompt, ask, signal) {
  const { id } = await call('run.start', { session_id: session, prompt });
  const run = { run_id: id };
  for (;;) {
    if (signal.aborted) {
      await call('run.cancel', run);
      throw signal.reason;
    }
    const state = await call('run.get', run);
    if (state.status !== 'running') return state;
    const approval = await call('run.approval', run);
    if (approval) {
      const allow = await ask(approval);
      if (!signal.aborted) await call('run.approve', { ...run, approval_id: approval.id, allow });
    }
    await delay(150);
  }
}
