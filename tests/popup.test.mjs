import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [route, popup] = await Promise.all([read('core/route.js'), read('ui/popup.js')]);

test('el popup reconoce las pestañas y ofrece una indicación en inglés para cada caso', async () => {
  const cases = [
    ['/video/123456', 'video', 'Video detected', 'best available quality'],
    ['/note/123456', 'note', 'Photo post detected', 'ZIP'],
    ['/?modal_id=123456', 'post', 'Post detected', 'blue button'],
    ['/user/example', 'profile', 'Douyin profile', 'Open a post'],
    ['/', 'home', 'On Douyin', 'Open a video'],
    ['', 'outside', 'Not on Douyin', 'www.douyin.com'],
    [null, 'error', 'Tab unavailable', 'Reload the page']
  ];
  for (const [path, kind, label, hint] of cases) {
    const statusLabel = {}, statusDetail = {}, details = { querySelector: () => ({}) };
    const document = {
      body: { dataset: {} },
      querySelector: () => ({ addEventListener() {} }),
      getElementById: id => ({ statusLabel, statusDetail, details })[id]
    };
    const tabs = { async query() {
      if (path === null) throw new Error('Tab closed');
      return [{ url: path ? 'https://www.douyin.com' + path : 'https://example.org/' }];
    }};
    runInNewContext(route + '\n' + popup, { URL, document, chrome: { tabs } });
    await setImmediate();
    assert.equal(document.body.dataset.kind, kind);
    assert.equal(statusLabel.textContent, label);
    assert.ok(statusDetail.textContent.includes(hint), kind);
  }
});
