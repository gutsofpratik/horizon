import { readFile, writeFile } from 'node:fs/promises';

const release = JSON.parse(await readFile(process.argv[2], 'utf8'));
const tag = release.tag_name;
if (release.draft || release.prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) {
  throw new Error('Expected a published stable desktop release');
}
const version = tag.slice(1);
const packages = [
  'windows-x64-setup.exe', 'windows-x64-portable.zip',
  'macos-arm64.dmg', 'darwin-arm64.zip',
  'linux-x64.deb', 'linux-x64.AppImage', 'linux-x64.zip',
];
const uploaded = new Set(release.assets
  .filter(asset => asset.state === 'uploaded' && asset.size > 0)
  .map(asset => asset.name));
const prefix = 'Horizon-' + version + '-';
const required = [...packages.map(name => prefix + name), 'SHA256SUMS.txt'];
const missing = required.filter(name => !uploaded.has(name));
if (missing.length) throw new Error('Missing release assets: ' + missing.join(', '));

const original = await readFile('README.md', 'utf8');
const base = release.html_url.split('/releases/tag/')[0];
const links = new Set();
const updated = original.replace(/https:\/\/github\.com\/[^/]+\/horizon\/releases\/download\/v\d+\.\d+\.\d+\/(Horizon-\d+\.\d+\.\d+-)?([\w.-]+)/gi,
  (url, product, suffix) => {
    if (!url.toLowerCase().startsWith(base.toLowerCase() + '/')) return url;
    const name = product ? prefix + suffix : suffix;
    if (!uploaded.has(name)) return url;
    links.add(name);
    return base + '/releases/download/' + tag + '/' + name;
  })
  .replace(/^Download \[Horizon v\d+\.\d+\.\d+\]\([^)]+\)/m, () => 'Download [Horizon ' + tag + '](' + release.html_url + ')');
for (const name of required) {
  if (!links.has(name)) throw new Error('README download link missing for ' + name);
}
if (updated !== original) await writeFile('README.md', updated);
console.log('Verified README downloads for ' + tag);
