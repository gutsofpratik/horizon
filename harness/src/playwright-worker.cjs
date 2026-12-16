
const readline = require('node:readline');
const modulePath = process.argv[2];
let browser, context, page, origins, executable;
const logs = [], network = [];
const pendingBodies = new Set();

function bounded(list, record) {
  list.push(record);
  if (list.length > 60) list.shift();
}
function allowed(url) {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol) &&
      !parsed.username && !parsed.password &&
      origins.has(parsed.origin.replace(/^ws:/, 'http:').replace(/^wss:/, 'https:'));
  } catch {
    return false;
  }
}
function safeUrl(value) {
  const url = new URL(value);
  url.search = '';
  url.hash = '';
  return url.href;
}
async function getPage() {
  if (page) return page;
  const { chromium } = require(modulePath);
  browser = await chromium.launch({ headless: true, ...(executable ? { executablePath: executable } : {}) });
  context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false });
  await context.route('**/*', route => allowed(route.request().url()) ? route.continue() : route.abort('blockedbyclient'));
  await context.routeWebSocket('**/*', route => {
    if (allowed(route.url())) route.connectToServer();
    else route.close();
  });
  page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('console', message => bounded(logs, { level: message.type(), text: message.text().slice(0, 800) }));
  page.on('pageerror', error => bounded(logs, { level: 'error', text: error.message.slice(0, 800) }));
  page.on('requestfailed', request => bounded(network, { url: safeUrl(request.url()), method: request.method(), failed: request.failure()?.errorText }));
  page.on('response', response => {
    const entry = { url: safeUrl(response.url()), method: response.request().method(), status: response.status() };
    bounded(network, entry);
    const headers = response.headers();
    const size = Number(headers['content-length'] || 0);
    if (!size || size > 4096 || !headers['content-type']?.includes('application/json')) return;
    const preview = response.text().then(body => { entry.preview = body.slice(0, 1000); }).catch(() => {});
    pendingBodies.add(preview);
    void preview.finally(() => pendingBodies.delete(preview));
  });
  return page;
}

async function call(method, params) {
  if (method === 'configure') {
    origins = new Set(params.allowed_origins);
    executable = params.executable || undefined;
    return {};
  }
  if (!origins) throw new Error('Browser worker has not been configured');
  if (method === 'browser_open') {
    if (!allowed(params.url)) throw new Error('Browser URL is outside the authorized origins');
    const tab = await getPage();
    const response = await tab.goto(params.url, { waitUntil: 'domcontentloaded' });
    if (!allowed(tab.url())) throw new Error('Browser redirected outside authorized origins');
    return { url: safeUrl(tab.url()), title: await tab.title(), status: response?.status() };
  }
  const tab = await getPage();
  if (!allowed(tab.url())) throw new Error('Open an authorized page first');
  switch (method) {
    case 'browser_interact': {
      const locator = params.selector && tab.locator(params.selector);
      switch (params.action) {
        case 'click': if (!locator) throw new Error('Click needs a selector'); await locator.click(); break;
        case 'type': if (!locator) throw new Error('Type needs a selector'); await locator.fill(params.text ?? ''); break;
        case 'press': if (!params.key) throw new Error('Press needs a key'); await (locator || tab.keyboard).press(params.key); break;
        case 'scroll': await tab.mouse.wheel(0, Math.max(-6000, Math.min(6000, params.pixels ?? 600))); break;
        default: throw new Error('Unknown interaction');
      }
      return { url: safeUrl(tab.url()) };
    }
    case 'browser_snapshot': return { snapshot: (await tab.locator('body').ariaSnapshot()).slice(0, 20000) };
    case 'browser_screenshot': await tab.screenshot({ path: params.path }); return { path: params.path, media_type: 'image/png' };
    case 'browser_console': return { messages: logs };
    case 'browser_network':
      await Promise.race([Promise.allSettled([...pendingBodies]), new Promise(resolve => setTimeout(resolve, 400))]);
      return { requests: network };
    case 'browser_evaluate': {
      const value = await tab.evaluate(params.expression);
      const encoded = JSON.stringify(value ?? null);
      return encoded.length <= 12000 ? { value } : { truncated_json: encoded.slice(0, 12000) };
    }
    default: throw new Error('Unknown browser method');
  }
}
(async () => {
  try {
    for await (const line of readline.createInterface({ input: process.stdin, crlfDelay: Infinity })) {
      const request = JSON.parse(line);
      let response;
      try {
        response = { result: await call(request.method, request.params ?? {}) };
      } catch (error) {
        response = { error: { code: -32000, message: String(error.message).slice(0, 800) } };
      }
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, ...response }) + '\n');
    }
  } finally {
    await browser?.close();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
