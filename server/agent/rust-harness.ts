import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import type { AppContext } from '../app.ts';
import { requestApproval } from '../tools/approvals.ts';
import type { ToolContext } from '../tools/registry.ts';
import type { Provider } from '../providers/adapter.ts';

type Reply = { result?: unknown; error?: { message: string } };
type Pending = (reply: Reply) => void;
type Run = {
  id: string;
  status: 'running' | 'verified' | 'unverified' | 'failed' | 'cancelled' | 'interrupted';
  result?: { response: string; changed_files: string[]; reason?: string };
};
type Event = { sequence: number; type: string; data: Record<string, unknown> };
type Approval = {
  id: string;
  command: { executable: string; args: string[] };
  absolute_cwd: string;
};

class HarnessConnection {
  private readonly process: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, Pending>();
  private sequence = 0;
  private closed = false;

  constructor(executable: string, args: string[], dataDirectory: string, apiKey?: string) {
    this.process = spawn(executable, [...args, '--data-dir', dataDirectory], {
      env: { ...process.env, HORIZON_ORCHESTRATOR: 'copilot',
        HORIZON_MODEL_API_KEY: apiKey ?? process.env.HORIZON_MODEL_API_KEY },
      windowsHide: true,
    });
    this.process.stderr.resume();
    const lines = createInterface({ input: this.process.stdout });
    lines.on('line', line => {
      try {
        const reply = JSON.parse(line);
        if (typeof reply.id === 'number') this.pending.get(reply.id)?.(reply);
      } catch {
        this.fail('The Rust harness returned an invalid protocol message');
        this.process.kill();
      }
    });
    this.process.once('error', error => this.fail(error.message));
    this.process.once('close', () => this.fail('The Rust harness stopped'));
    this.process.stdin.on('error', error => this.fail(error.message));
  }

  private fail(message: string) {
    this.closed = true;
    for (const finish of this.pending.values()) finish({ error: { message } });
  }

  get ended() { return this.closed; }

  rpc<T>(method: string, params: Record<string, unknown>): Promise<T> {
    if (this.closed) return Promise.reject(new Error('The Rust harness is unavailable'));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const finish: Pending = reply => {
        clearTimeout(timer);
        this.pending.delete(id);
        if (reply.error) reject(new Error(reply.error.message));
        else resolve(reply.result as T);
      };
      const timer = setTimeout(() => finish({ error: { message: 'Rust harness request timed out: ' + method } }), 12_000);
      this.pending.set(id, finish);
      this.process.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async close() {
    if (this.closed) return;
    this.process.stdin.end();
    const exited = new Promise<void>(resolve => this.process.once('close', resolve));
    await Promise.race([exited, delay(5000, undefined, { ref: false })]);
    if (!this.closed) this.process.kill();
  }
}

const connections = new WeakMap<AppContext, Map<string, HarnessConnection>>();

function harnessExecutable(app: AppContext) {
  const configured = process.env.HORIZON_RUST_HARNESS;
  if (configured) return configured;
  if (process.env.OPENCLAUDE_DESKTOP_OWNED !== '1') return;
  const name = process.platform === 'win32' ? 'horizon-harness.exe' : 'horizon-harness';
  const bundled = join(app.root, 'engine', name);
  if (existsSync(bundled)) return bundled;
}

function localEndpoint(provider: Provider) {
  if (!['openai', 'ollama', 'responses'].includes(provider.type)) return;
  try {
    const url = new URL(provider.baseUrl);
    if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ||
        url.username || url.password || url.search || url.hash) return;
    if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
    if (url.pathname === '/') url.pathname = '/v1';
    return url.href;
  } catch { return undefined; }
}

export function rustHarnessWorkspace(ctx: ToolContext, settings: any, provider: Provider): string | undefined {
  if (!harnessExecutable(ctx.app) || (!process.env.HORIZON_RUST_HARNESS_ARGS && !localEndpoint(provider)) ||
      ctx.mode !== 'code' || !ctx.projectId ||
      !ctx.toolsEnabled || ctx.signal.aborted || ctx.incognito || ctx.remoteGrantId ||
      ctx.executionEnvironmentId || ctx.enabledToolNames?.length || settings.toolSelection?.mode === 'specific' ||
      settings.composerMode !== 'chat' || settings.researchStrategy !== 'standard' ||
      settings.attachments?.length || settings.approvedPlanId || settings.retryMessageId) return;
  const roots = ctx.app.store.get('projects', ctx.projectId)?.repositories;
  if (Array.isArray(roots) && roots.length === 1 && typeof roots[0] === 'string' && isAbsolute(roots[0])) return roots[0];
}

export async function closeRustHarness(context: AppContext) {
  await Promise.all([...(connections.get(context)?.values() ?? [])].map(connection => connection.close()));
}

export async function runRustTurn(ctx: ToolContext, root: string, prompt: string, provider: Provider, model: string, onText: (text: string) => void) {
  if ([...prompt].length > 200) throw new Error('Copilot messages must be 200 characters or less');
  const executable = harnessExecutable(ctx.app);
  if (!executable || !isAbsolute(executable)) throw new Error('The Rust harness executable must have an absolute path');
  const override = process.env.HORIZON_RUST_HARNESS_ARGS;
  const endpoint = localEndpoint(provider);
  if (!override && !endpoint) throw new Error('Select a local OpenAI-compatible endpoint');
  const args: unknown = override ? JSON.parse(override) : ['--url', endpoint, '--model', model];
  if (!Array.isArray(args) || !args.every(item => typeof item === 'string')) {
    throw new Error('HORIZON_RUST_HARNESS_ARGS must be a JSON array of launch arguments');
  }
  const apiKey = override ? undefined : provider.apiKey ?? (provider.apiKeyEnv ? process.env[provider.apiKeyEnv] : undefined);
  const identity = override ? 'configured' : createHash('sha256').update(JSON.stringify([args,apiKey])).digest('hex');
  let pool = connections.get(ctx.app);
  if (!pool) connections.set(ctx.app, pool = new Map());
  let connection = pool.get(identity);
  if (!connection || connection.ended) {
    connection = new HarnessConnection(executable, args, join(ctx.app.dataDirectory, 'rust-harness', identity), apiKey);
    pool.set(identity, connection);
  }
  const workspace = await connection.rpc<{id: string}>('workspace.open', { root });
  const title = 'Horizon conversation ' + ctx.conversationId;
  const sessions = await connection.rpc<{id: string; title: string}[]>('session.list', { workspace_id: workspace.id });
  const session = sessions.find(item => item.title === title) ?? await connection.rpc<{id: string}>(
    'session.create', { workspace_id: workspace.id, title },
  );

  ctx.signal.throwIfAborted();
  let run = await connection.rpc<Run>('run.start', {
    session_id: session.id, prompt, intent: ctx.approvalMode === 'ask' ? 'inspect' : 'auto',
  });
  const key = { run_id: run.id };
  const cancel = () => { void connection.rpc('run.cancel', key).catch(() => {}); };
  ctx.signal.addEventListener('abort', cancel, { once: true });
  let after = 0;
  try {
    for (;;) {
      ctx.signal.throwIfAborted();
      run = await connection.rpc<Run>('run.get', key);
      const events = await connection.rpc<Event[]>('run.events', { ...key, after, limit: 100 });
      for (const event of events) {
        after = event.sequence;
        if (event.type === 'model.delta' && typeof event.data.text === 'string') onText(event.data.text);
        if (event.type === 'tool.started') ctx.emit('tool.started', { name: event.data.name, callId: event.data.call_id });
        if (event.type === 'tool.finished') ctx.emit('tool.completed', {
          name: event.data.name, callId: event.data.call_id,
          result: { status: event.data.success ? 'succeeded' : 'failed', data: { changed_files: event.data.changed_files } },
        });
      }
      if (events.length === 100) continue;
      if (run.status !== 'running') return run;
      const approval = await connection.rpc<Approval | null>('run.approval', key);
      if (approval) {
        const { executable, args } = approval.command;
        if (args.length > 20 || [executable, approval.absolute_cwd, ...args].some(value => value.length > 2000)) {
          await connection.rpc('run.approve', { ...key, approval_id: approval.id, allow: false });
          continue;
        }
        let allowed = false;
        try {
          await requestApproval('terminal_run', {
            executable: approval.command.executable, args: approval.command.args, cwd: approval.absolute_cwd,
          }, ctx);
          allowed = true;
        } catch (error) {
          ctx.signal.throwIfAborted();
          if ((error as {code?: string}).code !== 'APPROVAL_DENIED') throw error;
        }
        await connection.rpc('run.approve', { ...key, approval_id: approval.id, allow: allowed });
      }
      await delay(140, undefined, { signal: ctx.signal });
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    ctx.signal.removeEventListener('abort', cancel);
  }
}
