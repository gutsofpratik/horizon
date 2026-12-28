import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const home = resolve(process.env.HORIZON_CLI_HOME || join(homedir(), '.horizon', 'cli'));
const file = join(home, 'config.json');

function modelConfig(options) {
  if (options.url || options.model || options['strata-profile']) {
    if (options['strata-profile'] && (options.url || options.model)) {
      throw new Error('Choose a Strata profile or a model endpoint.');
    }
    return options;
  }
  if (process.env.HORIZON_URL || process.env.HORIZON_MODEL) {
    return { url: process.env.HORIZON_URL, model: process.env.HORIZON_MODEL };
  }
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

export async function selectModel(options, save) {
  const config = modelConfig(options);
  const profile = config['strata-profile'];
  let label, args, settings;
  if (profile) {
    const path = resolve(profile);
    const root = resolve(config['strata-root'] || dirname(dirname(path)));
    const runtime = join(root, 'terminal', '0.1.79');
    if (!existsSync(join(runtime, 'serve', 'server.py'))) {
      throw new Error('Strata runtime missing. Specify --strata-root with --strata-profile.');
    }
    label = JSON.parse(readFileSync(path, 'utf8')).model_name;
    if (!label) throw new Error('Missing model_name in Strata profile.');
    settings = { 'strata-root': root, 'strata-profile': path };
    args = ['--strata-root', root, '--strata-profile', path];
  } else {
    const url = new URL(config.url || 'http://127.0.0.1:1234/v1');
    if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname)
        || url.username || url.password || url.search || url.hash) {
      throw new Error('Use a local HTTP endpoint such as http://127.0.0.1:1234/v1');
    }
    const base = url.href.replace(/\/+$/, '');
    let model = config.model;
    if (!model) {
      try {
        const key = process.env.HORIZON_MODEL_API_KEY;
        const response = await fetch(base + '/models', {
          headers: key ? { authorization: 'Bearer ' + key } : {},
          redirect: 'error', signal: AbortSignal.timeout(4000)
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        model = (await response.json()).data?.[0]?.id;
        if (!model) throw new Error('No loaded model');
      } catch (error) {
        throw new Error('Cannot find a model at ' + base + ' (' + error.message + ').\n' +
          'Start a local model server or run horizon setup --url http://127.0.0.1:11434/v1 --model MODEL_ID\n' +
          'For Strata use horizon setup --strata-profile PATH. See horizon --help.');
      }
    }
    label = model + ' at ' + base;
    settings = { url: base, model };
    args = ['--url', base, '--model', model];
    if (/qwen/i.test(model)) args.push('--qwen', 'yes');
  }
  if (save) {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
  }
  return { label, args };
}
