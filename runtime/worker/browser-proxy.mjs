import http from 'node:http';
import {lookup} from 'node:dns/promises';
import {BlockList, connect, isIP} from 'node:net';

const denied = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) denied.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
  denied.addSubnet(address, prefix, 'ipv6');
}
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

export function isPublicBrowserAddress(address) {
  const family = isIP(address);
  if (family === 4) return !denied.check(address, 'ipv4');
  return family === 6 && globalIpv6.check(address, 'ipv6') && !denied.check(address, 'ipv6');
}

export async function resolveBrowserTarget(url, resolver = lookup) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const name = host.toLowerCase().replace(/\.$/, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || !name || name === 'localhost' || /\.(localhost|local|internal)$/.test(name)) {
    throw new Error('Browser destinations must be public HTTP(S) addresses');
  }
  const family = isIP(host);
  const addresses = family ? [{address: host, family}] : await resolver(host, {all: true});
  if (!addresses.length || addresses.some(({address}) => !isPublicBrowserAddress(address))) {
    throw new Error('Browser destinations must resolve exclusively to public addresses');
  }
  // Connect using the checked address so the request cannot trigger a second DNS lookup.
  return addresses.find(item => item.family === 4) ?? addresses[0];
}

function forwardHeaders(headers) {
  const result = {...headers};
  for (const name of String(headers.connection ?? '').toLowerCase().split(',')) delete result[name.trim()];
  for (const name of ['connection', 'proxy-connection', 'proxy-authorization', 'keep-alive', 'upgrade', 'te', 'trailer', 'transfer-encoding']) {
    delete result[name];
  }
  return result;
}

export async function startBrowserProxy() {
  const server = http.createServer(async (request, response) => {
    let url, target;
    try {
      url = new URL(request.url);
      if (url.protocol !== 'http:') throw new Error('Expected an HTTP proxy request');
      target = await resolveBrowserTarget(url);
    } catch {
      response.writeHead(403).end('Browser destination blocked');
      return;
    }
    if (response.destroyed) return;
    const upstream = http.request({
      hostname: target.address,
      family: target.family,
      port: Number(url.port || 80),
      method: request.method,
      path: url.pathname + url.search,
      headers: {...forwardHeaders(request.headers), host: url.host},
      timeout: 30000,
    }, result => {
      response.writeHead(result.statusCode ?? 502, forwardHeaders(result.headers));
      result.on('error', () => response.destroy());
      result.pipe(response);
    });
    upstream.on('timeout', () => upstream.destroy(new Error('Browser request timed out')));
    upstream.on('error', () => {
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    });
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  });
  server.on('connect', async (request, client, head) => {
    client.on('error', () => client.destroy());
    let url, target;
    try {
      if (!/^(?:\[[\da-f:.]+\]|[\w.-]+):\d+$/i.test(request.url)) throw new Error('Invalid CONNECT target');
      url = new URL('https://' + request.url);
      target = await resolveBrowserTarget(url);
    } catch {
      client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    if (client.destroyed) return;
    const upstream = connect({host: target.address, family: target.family, port: Number(url.port || 443)});
    const deadline = setTimeout(() => upstream.destroy(new Error('Browser connection timed out')), 30000);
    deadline.unref();
    upstream.on('error', () => client.destroy());
    upstream.on('close', () => {clearTimeout(deadline);client.destroy();});
    client.on('close', () => upstream.destroy());
    upstream.once('connect', () => {
      clearTimeout(deadline);
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      client.pipe(upstream).pipe(client);
    });
  });
  // Plain WebSocket upgrades are rejected. Secure WebSockets use the checked CONNECT path.
  server.on('upgrade', (_request, socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {url: 'http://127.0.0.1:' + server.address().port, close: () => server.close()};
}
