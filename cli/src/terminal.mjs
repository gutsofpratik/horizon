import { createInterface } from 'node:readline/promises';

export const clean = text => String(text).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, '');
export const interactive = process.stdin.isTTY && process.stderr.isTTY;
export const info = text => console.error(clean(text));

export function openTerminal() {
  const terminal = interactive ? createInterface({ input: process.stdin, output: process.stderr }) : null;
  const stop = new AbortController();
  function interrupt() { stop.abort(new Error('Interrupted')); }
  terminal?.on('SIGINT', interrupt);
  terminal?.on('close', interrupt);
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);

  async function approve({ command, absolute_cwd }) {
    const argv = JSON.stringify([command.executable, ...command.args]);
    if (!terminal) {
      info('Denied command without a terminal · ' + argv);
      return false;
    }
    info('\nDirectory  ' + absolute_cwd + '\nCommand    ' + argv);
    const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(110000)]);
    const answer = await terminal.question('Allow this command once? [y/N] ', { signal }).catch(() => '');
    return /^(y|yes)$/i.test(answer.trim());
  }

  function close() {
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    terminal?.close();
  }
  async function question() {
    return (await terminal.question('horizon › ', { signal: stop.signal })).trim();
  }
  return { question, approve, close, signal: stop.signal };
}
