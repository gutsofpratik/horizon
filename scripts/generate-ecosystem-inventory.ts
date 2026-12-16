import { readFile, writeFile } from 'node:fs/promises';
import { providerProfiles } from '../server/providers/catalog.ts';
import { bundledAssistants } from '../server/skills/conversation-bindings.ts';

const source = await readFile('harness/src/tools.rs', 'utf8');
const definition = /^\s*\w+\(\w+\), "([a-z_]+)", "([a-z_]+)", "([^"]+)";\s*$/gm;
const tools = [...source.matchAll(definition)].map(([, name, category, description]) => ({
  name,
  category,
  description: name === 'discover'
    ? 'List the eight session tools in desktop Code. In the standalone harness, find and activate optional tools for later turns.'
    : description,
  availability: category === 'core' ? 'Desktop Code and standalone' : 'Standalone optional'
}));
const core = tools.filter(tool => tool.category === 'core');
if (tools.length !== 48 || core.length !== 8 || new Set(tools.map(tool => tool.name)).size !== tools.length) {
  throw new Error('Expected 48 unique Rust harness tools, including eight core tools');
}

const inventory = {
  schemaVersion: 1,
  verification: 'Source inventory. The runtime determines which tools a session can call.',
  workspaces: ['chat', 'work', 'code', 'teams', 'automations'],
  channels: ['telegram', 'lark', 'dingtalk', 'discord', 'slack'],
  platforms: JSON.parse(await readFile('src-tauri/platform-requirements.json', 'utf8')),
  providerProfiles,
  bundledAssistants,
  tools,
  upstream: JSON.parse(await readFile('third-party/engine/sources.json', 'utf8'))
};

const headings = {
  core: 'Core tools',
  code: 'Code intelligence',
  process: 'Terminal and processes',
  git: 'Git and edit recovery',
  browser: 'Browser',
  memory: 'Project memory and skills',
  web: 'Web and MCP',
  orchestration: 'Task orchestration'
};

const sections = Object.entries(headings).map(([category, title]) => {
  const entries = tools.filter(tool => tool.category === category);
  return [
    '## ' + title + ' (' + entries.length + ')',
    '',
    '| Tool | Purpose |',
    '| --- | --- |',
    ...entries.map(tool => '| \x60' + tool.name + '\x60 | ' + tool.description.replaceAll('|', '\\|') + ' |')
  ].join('\n');
});

const catalog = [
  '# Horizon v2.0.0 coding tool catalog',
  '',
  'The Rust harness implements 48 tools. Horizon desktop Code sessions send the eight core tools to the Copilot SDK. The standalone harness can activate the other 40 tools for later turns. Availability depends on the workspace, configuration, and approvals.',
  '',
  sections.join('\n\n'),
  '',
  '[Rust tool definitions](../harness/src/tools.rs) · [Desktop Copilot tool registration](../harness/src/engine/copilot.rs)',
  ''
].join('\n');
await writeFile('docs/TOOL_CATALOG.md', catalog);
await writeFile('docs/inventory/ecosystem.json', JSON.stringify(inventory, null, 2) + '\n');
console.log(tools.length + ' Rust harness tools, including ' + core.length + ' core tools.');
