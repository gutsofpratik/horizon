import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { runTurn } from '../src/engine.mjs';

function invoke(t, args, input = '') {
  const dir = mkdtempSync(join(tmpdir(), 'horizon-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  const cwd = join(dir, 'project');
  mkdirSync(cwd);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, '../src/horizon.mjs'), ...args], {
      cwd, timeout: 15000, env: { ...process.env, HORIZON_CLI_HOME: join(dir, 'state'),
        HORIZON_URL: '', HORIZON_MODEL: '', HORIZON_MODEL_API_KEY: '' }
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => stdout += data);
    child.stderr.on('data', data => stderr += data);
    child.on('error', reject);
    child.on('close', code => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

test('help works offline and remote endpoints are rejected', async t => {
  assert.match((await invoke(t, ['--help'])).stdout, /Horizon CLI/);
  const result = await invoke(t, ['doctor', '--url', 'http://example.org/v1']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /local HTTP/);
});

test('local model discovery, engine, streaming response and piped prompts', async t => {
  const received = [];
  const server = createServer(async (req, res) => {
    if (req.url === '/v1/models') return res.end('{"data":[{"id":"test-model"}]}');
    let body = '';
    for await (const chunk of req) body += chunk;
    received.push({ url: req.url, ...JSON.parse(body) });
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end('data: {"choices":[{"index":0,"delta":{"content":"Local answer"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const endpoint = ['--url', 'http://127.0.0.1:' + server.address().port + '/v1'];
  const doctor = await invoke(t, ['doctor', ...endpoint]);
  assert.equal(doctor.code, 0, doctor.stderr);
  assert.match(doctor.stderr, /server is ready/);
  for (const [args, input] of [[['Explain the project'], ''], [[], 'Summarize this folder']]) {
    const result = await invoke(t, [...endpoint, ...args], input);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'Local answer');
    assert.equal(received.at(-1).url, '/v1/chat/completions');
    assert.equal(received.at(-1).model, 'test-model');
    assert.ok(JSON.stringify(received.at(-1).messages).includes(input || args[0]));
    assert.ok(received.at(-1).tools.length > 0);
  }
});

test('approval decisions are scoped to the active run and approval', async () => {
  let decision;
  const call = async (method, params) => {
    if (method === 'run.start') return { id: 'run1' };
    if (method === 'run.get') return { status: decision ? 'verified' : 'running' };
    if (method === 'run.approval') return { id: 'op1' };
    if (method === 'run.approve') decision = params;
  };
  await runTurn(call, 'session', 'task', async () => false, new AbortController().signal);
  assert.deepEqual(decision, { run_id: 'run1', approval_id: 'op1', allow: false });
});
