#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync, mkdirSync, realpathSync } from 'node:fs';
import { join, resolve, sep, parse } from 'node:path';
import { createHash } from 'node:crypto';
import { startEngine, runTurn } from './engine.mjs';
import { home, selectModel } from './model.mjs';
import { openTerminal, clean, info, interactive } from './terminal.mjs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const help = [
  'Horizon CLI ' + version + '  ·  Local AI for your code',
  '',
  '  horizon                     Start a conversation in this folder',
  '  horizon "Explain this repo" Run one prompt',
  '  horizon doctor              Check the engine and model configuration',
  '  horizon setup --url URL --model ID',
  '  horizon setup --strata-profile PATH [--strata-root PATH]',
  '',
  '  -C, --cwd DIR     Work in a different folder',
  '  -m, --model ID    Select a local model',
  '      --url URL     Local OpenAI-compatible API (default http://127.0.0.1:1234/v1)',
  '  -h, --help        Show this guide',
  '  -v, --version     Print the CLI version',
  '',
  'Pipe text into horizon to run it as a prompt. Use -- before prompts starting with a dash.',
  'Horizon can edit workspace files. Commands require approval and are denied without a terminal.'
].join('\n');

function workspace(cwd) {
  let root = realpathSync(resolve(cwd || '.'));
  if (!cwd && (root === parse(root).root || home.startsWith(root + sep))) {
    root = join(home, 'scratch');
    mkdirSync(root, { recursive: true });
    info('Using a scratch workspace at ' + root + '. Use -C to select a project.');
  }
  return root;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      cwd: { type: 'string', short: 'C' },
      model: { type: 'string', short: 'm' },
      url: { type: 'string' },
      'strata-profile': { type: 'string' },
      'strata-root': { type: 'string' }
    }
  });
  if (values.help) return console.log(help);
  if (values.version) return console.log(version);
  if (values['strata-root'] && !values['strata-profile']) throw new Error('--strata-root requires --strata-profile');
  const command = positionals.join(' ').trim();
  let prompt = command;
  if (!prompt && !process.stdin.isTTY) {
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      prompt += chunk;
      if (Buffer.byteLength(prompt) > 24000) throw new Error('Prompt exceeds 24000 bytes.');
    }
    if (!prompt.trim()) return console.log(help);
  }
  if (!prompt && !interactive) return console.log(help);
  const { label, args } = await selectModel(values, command === 'setup');
  if (command === 'setup') return info('Saved model for Horizon CLI · ' + label);
  const root = workspace(values.cwd);
  const key = createHash('sha256').update(root).digest('hex').slice(0, 24);
  const data = join(home, 'state', key);
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const conversation = !prompt;
  let streamed = '';
  const engine = startEngine([...args, '--data-dir', data], event => {
    if (conversation && event.type === 'model.delta') {
      process.stdout.write(clean(event.data.text));
      streamed += event.data.text;
    }
    if (interactive && event.type === 'tool.started') {
      if (streamed) console.log();
      streamed = '';
      info('  › ' + event.data.name);
    }
  });
  const terminal = openTerminal();
  try {
    const { call } = engine;
    const protocol = await call('protocol.info');
    if (protocol.version !== 1) throw new Error('Unsupported Horizon engine protocol.');
    if (command === 'doctor') {
      info('Horizon CLI ' + version + ' · Engine protocol ' + protocol.version + '\nModel  ' + label);
      if (args.includes('--url')) {
        if (!(await call('model.status')).ready) throw new Error('Model is missing from the local server.');
        info('Model server is ready.');
      } else info('Strata profile configured. The model loads on the first prompt.');
      return;
    }
    const { id: workspace_id } = await call('workspace.open', { root });
    let session;
    if (conversation) {
      info('\nHorizon ' + version + '  ·  ' + label + '\n' + root +
        '\nFiles can be edited here. Commands require approval.\n/new  New chat    /exit  Quit    /help  Help\n');
    }
    do {
      if (conversation) {
        prompt = await terminal.question();
        if (!prompt) continue;
        if (['/exit', '/quit'].includes(prompt)) break;
        if (prompt === '/help') { info(help); continue; }
        if (prompt === '/new') { session = undefined; info('New conversation'); continue; }
      }
      session ??= await call('session.create', { workspace_id, title: 'Horizon CLI' });
      streamed = '';
      if (interactive) info('Working…');
      const { status, result } = await runTurn(call, session.id, prompt, terminal.approve, terminal.signal);
      if (streamed) console.log();
      if (result.response && !streamed.endsWith(result.response)) console.log(clean(result.response));
      for (const path of result.changed_files) info('Edited  ' + path);
      if (result.reason && (result.changed_files.length || result.reason !== 'No verification command was run')) {
        info(result.reason);
      }
      if (!['verified', 'unverified'].includes(status) || !result.response) {
        if (!conversation) process.exitCode = 1;
        info('Run ' + status + '.');
      }
    } while (conversation && !terminal.signal.aborted);
  } catch (error) {
    if (!terminal.signal.aborted) throw error;
    process.exitCode = 130;
  } finally {
    terminal.close();
    await engine.close();
  }
}

main().catch(error => {
  info('horizon · ' + error.message);
  process.exitCode = 1;
});
