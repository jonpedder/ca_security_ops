import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');

test('personal and channel tabs open the production persistent host', async () => {
  const manifest = JSON.parse(await read('teams-app/manifest.json'));
  const config = await read('teams-config.html');
  const base = 'https://jonpedder.github.io/ca_security_ops/';
  assert.equal(manifest.id, 'e9a39147-0fae-4e95-a448-8c1d318a0998');
  assert.equal(manifest.version, '1.1.0');
  assert.equal(manifest.staticTabs[0].contentUrl, `${base}teams-host.html`);
  assert.equal(manifest.configurableTabs[0].configurationUrl, `${base}teams-config.html`);
  assert.ok(config.includes(`contentUrl: "${base}teams-host.html"`));
  assert.equal(manifest.supportsChannelFeatures, 'tier1');
  for (const [file, size] of [['color.png', 192], ['outline.png', 32]]) {
    const png = await readFile(new URL(`teams-app/${file}`, root));
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});

test('all pages start blocked and hosted pages signal host sign-out', async () => {
  for (const page of ['index.html', 'approval.html']) {
    const html = await read(page);
    assert.match(html, /<div class="app" inert>/);
    assert.match(html, /notifyHostSignOut\(\)/);
    assert.match(html, /document\.querySelector\('\.app'\)\.inert=false/);
  }
  const settings = await read('settings.html');
  assert.match(settings, /id="authGate"/);
  assert.match(settings, /id="appContent" inert/);
  assert.match(settings, /src="\.\/src\/settings-auth\.js"/);
});
