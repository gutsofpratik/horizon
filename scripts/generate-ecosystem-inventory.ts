import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../server/storage/database.ts';
import { createTools } from '../server/tools/index.ts';
import { groupForLeaf, isToolGroup } from '../server/tools/groups.ts';
import { providerProfiles } from '../server/providers/catalog.ts';
import { bundledAssistants } from '../server/skills/conversation-bindings.ts';
import type { AppContext } from '../server/app.ts';

const store = new Store(':memory:');
const dataDirectory = await mkdtemp(join(tmpdir(), 'horizon-inventory-'));
const catalogPath = 'docs/TOOL_CATALOG.md';
const marker = '<!-- TOOL_INVENTORY -->';

try {
  const app: AppContext = { store, root: process.cwd(), dataDirectory, ephemeral: new Map() };
  const registry = createTools(app);
  const tools = [...registry.tools.values()]
    .filter(tool => tool.name !== 'toolkit' && !isToolGroup(tool.name))
    .map(({ name, description, requires }) => ({ name, description, requirements: requires ?? null }));

  const inventory = {
    schemaVersion: 1,
    verification: 'Source inventory. The running application reports tool availability.',
    workspaces: ['chat', 'work', 'code', 'teams', 'automations'],
    channels: ['telegram', 'lark', 'dingtalk', 'discord', 'slack'],
    platforms: JSON.parse(await readFile('src-tauri/platform-requirements.json', 'utf8')),
    providerProfiles,
    bundledAssistants,
    tools,
    upstream: JSON.parse(await readFile('third-party/engine/sources.json', 'utf8')),
    limitations: {
      defaultExecutor: 'CopilotKit and AG-UI for application turns. Eligible desktop Code turns use the Rust harness and Copilot SDK.',
      liveCloudVerified: false,
      externalAgentStatus: 'The running backend reports installation and authentication.',
      officeUpgrade: 'Office, PDF and GUI operations require the matching runtime on the host.',
      historyUpgrade: 'Cursor history with 50 messages per page, turn snapshots and buffered streaming.'
    }
  };

  const families = new Map<string, typeof tools>();
  for (const tool of tools) {
    const family = groupForLeaf(tool.name) ?? 'Other';
    const entries = families.get(family) ?? [];
    entries.push(tool);
    families.set(family, entries);
  }

  const cell = (value: string) => value.replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
  const sections = [...families].sort(([a], [b]) => a.localeCompare(b)).map(([family, entries]) => [
    '<details>',
    '<summary>' + family + ' (' + entries.length + ' actions)</summary>',
    '',
    '| Action | Purpose | Runtime requirement |',
    '| --- | --- | --- |',
    ...entries.map(tool => '| <code>' + tool.name + '</code> | ' + cell(tool.description) + ' | ' + cell(tool.requirements ?? '—') + ' |'),
    '',
    '</details>'
  ].join('\n')).join('\n\n');

  const previous = await readFile(catalogPath, 'utf8');
  const inventoryStart = previous.indexOf(marker);
  if (inventoryStart === -1) throw new Error('Missing tool inventory marker in ' + catalogPath);
  const catalog = previous.slice(0, inventoryStart) + marker + '\n\n' + sections + '\n';
  await writeFile('docs/inventory/ecosystem.json', JSON.stringify(inventory, null, 2) + '\n');
  await writeFile(catalogPath, catalog);
  console.log(tools.length + ' application tool actions in ' + families.size + ' groups.');
} finally {
  store.close();
}
