import test from 'node:test';
import assert from 'node:assert/strict';

const root = 'chrome-extension://prueba/';
const id = '9000000000000000001';
const tab = { id: 'prueba', frameId: 0, url: 'https://www.douyin.com/video/' + id, tab: { id: 7 }, documentId: 'abc' };
const hidden = { id: 'prueba', url: root + 'download/offscreen.html' };
const page = {
  id, href: tab.url, title: 'Prueba', images: [],
  video: { covers: [], variants: [{ format: 'mp4', same: true, urls: ['https://v3-dy-o.zjcdn.com/a/video/tos/example'] }] }
};

function signal() {
  return { addListener(callback) { this.emit = callback; } };
}

test('MV3 serializa el arranque y recupera un fin de descarga durante search', async t => {
  const messages = signal(), changes = signal(), erased = signal();
  const session = new Map();
  const notifications = [], delivered = [], downloads = [];
  let documents = 0, ready = false, searches = 0, nextDownloadId = 42;
  globalThis.chrome = {
    runtime: {
      id: 'prueba', getURL: s => root + s, onMessage: messages,
      getContexts: async () => documents ? [{}] : [],
      sendMessage: async msg => {
        assert.equal(ready, true, 'el receptor debe estar listo para escuchar');
        delivered.push(msg);
        return { ok: true };
      }
    },
    offscreen: { createDocument: async () => {
      documents++;
      await new Promise(resolve => setImmediate(resolve));
      ready = true;
    } },
    scripting: { executeScript: async () => [{ result: page }] },
    tabs: { sendMessage: async (tabId, msg) => {
      notifications.push({ tabId, ...msg });
      return { ok: true };
    } },
    storage: { session: {
      get: async k => ({ [k]: session.get(k) }),
      set: async obj => Object.entries(obj).forEach(([k, v]) => session.set(k, v)),
      remove: async k => session.delete(k)
    } },
    downloads: {
      download: async options => {
        downloads.push(options);
        return nextDownloadId++;
      },
      onChanged: changes, onErased: erased,
      search: async () => {
        if (++searches === 1) {
          changes.emit({ id: 42, state: { current: 'complete' } });
          return [{ state: 'in_progress' }];
        }
        return [{ state: 'complete' }];
      }
    }
  };
  t.after(() => { delete globalThis.chrome; });
  await import('../core/worker.js');
  const request = (data, sender) => new Promise(resolve => messages.emit(data, sender, resolve));
  const { post } = await request({ type: 'scan', id }, tab);
  assert.ok(post.items[0].reference);
  const start = token => request({
    type: 'start', token, id, key: 'video_' + id, count: 1, selection: [{ key: 'video_' + id, mediaId: post.items[0].reference }]
  }, tab);
  const a = start('a');
  await Promise.resolve();
  await Promise.resolve();
  const b = start('b');
  for (const response of await Promise.all([a, b])) assert.equal(response.accepted, true);
  assert.equal(documents, 1);
  assert.equal(delivered.length, 2);
  assert.equal(delivered[0].items.length, 1);

  const job = delivered[0].job;
  const reply = await request({
    type: 'save', job, name: 'video_' + id + '.mp4', url: 'blob:' + root + '123', width: 3840, height: 2160
  }, hidden);
  assert.equal(reply.ok, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(searches, 2);
  assert.equal(session.size, 0);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].state, 'ok');
  assert.equal(notifications[0].width, 3840);
  assert.equal(notifications[0].height, 2160);
  assert.equal(notifications[0].tabId, 7);
  assert.equal(delivered.at(-1).type, 'release');
  assert.equal(delivered.at(-1).token, job.token);

  const names = ['img_01.jpg', 'live_01.mp4', 'douyin_note_' + id + '.zip'];
  for (const name of names) {
    const saved = await request({ type: 'save', job, name, url: 'blob:' + root + '123' }, hidden);
    assert.equal(saved.ok, true);
  }
  assert.deepEqual(downloads.map(d => d.filename),
    ['video_' + id + '.mp4', ...names].map(name => 'douyin/' + name));
  assert.ok(downloads.every(d => d.conflictAction === 'uniquify' && d.saveAs === false));

  const badFile = await request({ type: 'save', job, name: '../x.mp4', url: 'blob:' + root + '123' }, hidden);
  assert.ok(badFile.error);
  assert.ok((await request({ type: 'scan', id }, { ...tab, frameId: 2 })).error);
  assert.equal(messages.emit({ type: 'save' }, tab, () => assert.fail('origen no permitido')), undefined);
});
