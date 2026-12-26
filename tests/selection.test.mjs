import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const root = 'chrome-extension://prueba/';
const id = '9000000000000000001123';
const tab = { id: 'prueba', frameId: 0, url: 'https://www.douyin.com/note/' + id,
  tab: { id: 17 }, documentId: 'documento-nota' };
const hidden = { id: 'prueba', url: root + 'download/offscreen.html' };
const job = { id, tabId: tab.tab.id, documentId: tab.documentId, token: 'lote-1' };
const refs = [
  { key: 'img_01', mediaId: 'foto_A' },
  { key: 'img_02', mediaId: '0001234567890123456789012345678901' },
  { key: 'live_02', mediaId: '0001234567890123456789012345678902' },
  { key: 'img_03', mediaId: 'foto_B' }
];
const [first, photo, clip, last] = refs;
const stillJob = { ...job, itemKey: photo.key };
const liveJob = { ...job, itemKey: clip.key };

function gallery(expires = 4102444800) {
  const query = '?x-expires=' + expires + '&x-signature=firma%2F' + expires;
  const images = [first, photo, last].map(({ mediaId }) => ({
    mediaId, urls: ['https://p3-pc-sign.douyinpic.com/tos/' + mediaId + '.jpg' + query]
  }));
  images[1].motion = { mediaId: clip.mediaId, variants: [
    { format: 'mp4', same: true, urls: ['https://v3-dy-o.zjcdn.com/test/video/clip' + query] }
  ] };
  return { id, href: tab.url, title: 'Galería', images };
}

function signal() {
  return { addListener(callback) { this.emit = callback; } };
}

async function worker(t, page = gallery()) {
  const messages = signal(), changes = signal(), erased = signal();
  const scripts = [], sent = [], statuses = [], downloads = [];
  const session = new Map(), states = new Map();
  globalThis.chrome = {
    runtime: {
      id: tab.id, getURL: path => root + path, onMessage: messages, getContexts: async () => [{}],
      sendMessage: async msg => { sent.push(msg); return { ok: true }; }
    },
    scripting: { executeScript: async ({ target, args, world }) => {
      scripts.push({ target, args, world });
      return [{ result: structuredClone(page) }];
    } },
    tabs: { sendMessage: async (tabId, msg, options) => {
      statuses.push({ tabId, msg, options });
      return { ok: true };
    } },
    storage: { session: {
      get: async key => ({ [key]: session.get(key) }),
      set: async obj => { for (const [key, value] of Object.entries(obj)) session.set(key, value); },
      remove: async key => session.delete(key)
    } },
    downloads: {
      onChanged: changes, onErased: erased,
      download: async options => {
        const downloadId = downloads.push(options);
        states.set(downloadId, 'in_progress');
        return downloadId;
      },
      search: async ({ id }) => states.has(id) ? [{ id, state: states.get(id) }] : []
    }
  };
  t.after(() => { delete globalThis.chrome; });
  // Cada caso registra sus propios listeners y parte sin descargas pendientes.
  await import('../core/worker.js?selection=' + encodeURIComponent(t.name));
  const request = (data, sender = hidden) => new Promise(resolve => {
    assert.equal(messages.emit(structuredClone(data), sender, resolve), true, data.type);
  });
  const start = (selection, options) => request({
    type: 'start', id, token: job.token, key: 'individual', count: refs.length, selection, ...options
  }, tab);
  const save = (job, name, options) => request({
    type: 'save', job, name, url: 'blob:' + root + job.itemKey, text: name, bytes: 123, ...options
  });
  async function change(id, delta) {
    if (delta.state) states.set(id, delta.state.current);
    changes.emit({ id, ...delta });
    await nextTurn();
  }
  async function erase(id) {
    states.delete(id);
    erased.emit(id);
    await nextTurn();
  }
  return { page, scripts, sent, statuses, downloads, session, request, start, save, change, erase };
}

test('scan espera la dirección de un MP4 propio sin retrasar las variantes disponibles o descartadas', async t => {
  const h = await worker(t);
  const location = { href: 'https://www.douyin.com/video/' + id };
  const video = { uri: 'clip' };
  const item = { awemeId: id, video };
  const element = { __reactFiber$test: { memoizedProps: { item } } };
  const document = { querySelectorAll: () => [element], scripts: [] };
  t.mock.method(chrome.scripting, 'executeScript', async ({ func }) => [{
    result: structuredClone(runInNewContext('(' + func + ')(id)', { id, document, location }))
  }]);
  const scan = (...bitRateList) => {
    video.bitRateList = bitRateList;
    return h.request({ type: 'scan', id }, { ...tab, url: location.href });
  };
  const pending = { format: 'mp4', uri: 'clip', width: 1080, height: 1920, playAddr: [] };
  const ready = { ...pending, playAddr: ['https://v3.zjcdn.com/video/clip'] };
  assert.deepEqual(await scan(pending), { waiting: true });
  assert.equal((await scan(ready)).post.items[0].info, '1080 × 1920');
  assert.equal((await scan(pending, ready)).post.items[0].available, true);
  for (const fields of [{ uri: 'otro' }, { format: 'dash' }, { playerAccessKey: 'clave' },
    { gearName: 'vip_hd' }, { playAddr: ['https://example.org/video/clip'] }]) {
    assert.equal((await scan({ ...pending, ...fields })).post.items[0].available, false);
  }
  assert.equal(h.sent.length, 0);
});

test('scan y start conservan los IDs de texto y renuevan enlaces caducados en orden de publicación', async t => {
  const h = await worker(t, gallery(1));
  const { post } = await h.request({ type: 'scan', id }, tab);
  assert.equal(post.id, id);
  const selection = post.items.map(({ key, mediaId }) => ({ key, mediaId }));
  assert.deepEqual(selection, refs);
  assert.equal(post.items[1].preview, post.items[2].preview);
  assert.match(post.items[1].preview, /x-expires=1&/);

  const fresh = gallery();
  Object.assign(h.page, fresh);
  assert.deepEqual(await h.start([selection[3], selection[0], selection[2]]), { accepted: true });
  const read = { target: { tabId: job.tabId, documentIds: [job.documentId] }, args: [id], world: 'MAIN' };
  assert.deepEqual(h.scripts, [read, read]);
  assert.equal(h.sent.length, 1);
  const { items, ...prepare } = h.sent[0];
  assert.deepEqual(prepare, { type: 'prepare', job, individual: true, bundle: false });
  assert.deepEqual(items.map(({ key, mediaId }) => ({ key, mediaId })), [first, clip, last]);
  assert.deepEqual(items.flatMap(item => item.choices.map(choice => choice.urls)),
    [fresh.images[0].urls, fresh.images[1].motion.variants[0].urls, fresh.images[2].urls]);
});

test('sin URI se renueva la firma pero se rechaza un cambio de foto en la misma posición', async t => {
  const page = gallery(1);
  page.images[0].mediaId = page.images[2].mediaId = '';
  const h = await worker(t, page);
  const { post } = await h.request({ type: 'scan', id }, tab);
  const { key, reference } = post.items[0];
  assert.match(reference, /^~[a-zA-Z0-9+/]{43}=$/);
  assert.notEqual(reference, post.items.at(-1).reference);
  const selection = [{ key, mediaId: reference }];
  page.images[0].urls = gallery().images[0].urls;
  assert.deepEqual(await h.start(selection), { accepted: true });
  assert.match((await h.start([{ key, mediaId: '' }])).error, /changed/);
  page.images[0].urls[0] += '&photo=otra';
  assert.match((await h.start(selection)).error, /changed/);
  page.images.reverse();
  assert.match((await h.start(selection)).error, /changed/);
  assert.equal(h.sent.length, 1);
});

test('el ID largo debe coincidir como texto en la solicitud, la URL y la publicación leída', async t => {
  const h = await worker(t);
  const other = '9000000000000000001124';
  assert.equal(Number(id), Number(other));
  assert.ok((await h.start([photo], { id: Number(id) })).error);
  assert.equal(h.scripts.length, 0);
  h.page.id = other;
  assert.ok((await h.start([photo])).error);
  h.page.id = id;
  h.page.href = tab.url.replace(id, other);
  assert.ok((await h.start([photo])).error);
  assert.equal(h.sent.length, 0);
});

test('la foto Live puede marcarse sola aunque el clip no esté disponible', async t => {
  const h = await worker(t);
  h.page.images[1].motion.variants = [];
  const { post } = await h.request({ type: 'scan', id }, tab);
  assert.equal(post.items[2].available, false);
  assert.ok((await h.start([clip], { key: clip.key })).error);
  assert.ok((await h.start([photo, clip])).error);
  assert.ok((await h.start(refs, { key: 'zip' })).error);
  assert.equal(h.sent.length, 0);
  assert.deepEqual(await h.start([photo]), { accepted: true });
  assert.deepEqual(h.sent[0].items.map(item => item.key), [photo.key]);
  assert.equal(h.sent[0].individual, true);
});

test('rechaza sustituciones y reordenaciones con el mismo número de medios', async t => {
  const h = await worker(t);
  const { post } = await h.request({ type: 'scan', id }, tab);
  const selection = post.items.map(({ key, mediaId }) => ({ key, mediaId }));
  // Ambos IDs coincidirían si se convirtieran en Number.
  h.page.images[1].motion.mediaId = photo.mediaId;
  assert.ok((await h.start([selection[2]])).error);
  assert.ok((await h.start(selection, { key: 'zip' })).error);
  h.page.images[1].motion.mediaId = '';
  assert.ok((await h.start([selection[2]])).error);
  h.page.images[1].motion.mediaId = clip.mediaId;
  h.page.images.reverse();
  assert.ok((await h.start([selection[0], selection[3]])).error);
  assert.equal(h.sent.length, 0);
});

test('bloquea duplicados, referencias incompletas, claves ajenas y recuentos desfasados', async t => {
  const h = await worker(t);
  for (const selection of [[], [photo, photo], [photo, { ...photo, mediaId: clip.mediaId }],
    [{ key: photo.key }], [{ ...photo, mediaId: Number(photo.mediaId) }], [{ ...clip, key: 'live_03' }]]) {
    assert.ok((await h.start(selection)).error, JSON.stringify(selection));
  }
  assert.ok((await h.start([photo], { count: 3 })).error);
  assert.ok((await h.start([clip], { key: photo.key })).error);
  assert.equal(h.sent.length, 0);
});

test('ZIP exige todas las entradas sin repetir y recupera su orden original', async t => {
  const h = await worker(t);
  const zip = { key: 'zip' };
  assert.ok((await h.start([first, photo, last], zip)).error);
  assert.ok((await h.start([first, photo, photo, last], zip)).error);
  assert.equal(h.sent.length, 0);
  assert.deepEqual(await h.start([...refs].reverse(), zip), { accepted: true });
  assert.deepEqual(h.sent[0].items.map(item => item.key), refs.map(ref => ref.key));
  assert.equal(h.sent[0].bundle, true);
  assert.equal(h.sent[0].individual, false);
});

function status({ tabId, documentId, id, token, itemKey }, state, text, details) {
  return { tabId, options: { documentId }, msg: { type: 'status', id, token, itemKey, state, text, ...details } };
}

test('progreso, seq y fallo llegan al documento y al itemKey de cada archivo del lote', async t => {
  const h = await worker(t);
  const progress = { phase: 'downloading', loaded: 120, total: 500, ready: 0, count: 1 };
  const saving = { phase: 'saving', loaded: 53, total: 53, ready: 1, count: 1 };
  await h.request({ type: 'progress', job: liveJob, seq: 9, progress });
  await h.request({ type: 'progress', job: stillJob, seq: 3, progress: saving });
  assert.deepEqual(await h.request({ type: 'failed', job: liveJob, text: 'Clip incompleto' }), { ok: true });
  assert.deepEqual(h.statuses, [
    status(liveJob, 'busy', '', { seq: 9, progress }),
    status(stillJob, 'busy', '', { seq: 3, progress: saving }),
    status(liveJob, 'err', 'Clip incompleto')
  ]);
  assert.equal(h.downloads.length, 0);
});

test('sin respuesta del panel no confirma failed ni repite avances y libera el registro de Chrome', async t => {
  const h = await worker(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const attempts = [];
  t.mock.method(chrome.tabs, 'sendMessage', async (tabId, msg) => { attempts.push(msg.state); });
  await h.request({ type: 'progress', job: liveJob, seq: 1, progress: { loaded: 120 } });
  assert.deepEqual(await h.request({ type: 'failed', job: liveJob, text: 'Clip incompleto' }), { ok: false });
  assert.deepEqual(attempts, ['busy', 'err']);
  await h.save(stillJob, 'img_02.jpg');
  await h.change(1, { state: { current: 'complete' } });
  assert.equal(h.session.size, 1);
  for (let i = 0; i < 4; i++) {
    t.mock.timers.runAll();
    await nextTurn();
  }
  assert.deepEqual(attempts, ['busy', 'err', 'ok', 'ok', 'ok']);
  assert.equal(h.downloads.length, 1);
  assert.equal(h.sent.length, 1);
  assert.equal(h.session.size, 0);
});

test('si falla la sesión recupera las dimensiones de memoria y descarta el registro tras el resultado', async t => {
  const h = await worker(t);
  t.mock.method(chrome.storage.session, 'set', async () => { throw Error('sesión no disponible'); });
  const details = { width: 1920, height: 1080, bytes: 7900, alternate: false };
  assert.ok((await h.save(liveJob, 'live_02.mp4', details)).ok);
  assert.equal(h.session.size, 0);
  await h.change(1, { state: { current: 'complete' } });
  await h.erase(1);
  assert.deepEqual(h.statuses, [status(liveJob, 'ok', 'live_02.mp4', details)]);
  assert.equal(h.sent.length, 1);
});

test('save rechaza traversal, nombres de otro medio, ZIP individual y blobs ajenos', async t => {
  const h = await worker(t);
  for (const name of ['../img_02.jpg', '..\\img_02.jpg', 'img_02.jpg/../../img_02.jpg', 'img_01.jpg', 'live_02.mp4']) {
    assert.ok((await h.save(stillJob, name)).error, name);
  }
  assert.ok((await h.save({ ...stillJob, id: '../' + id }, 'img_02.jpg')).error);
  assert.ok((await h.save({ ...stillJob, id: Number(id) }, 'img_02.jpg')).error);
  const zip = 'douyin_note_' + id;
  assert.ok((await h.save({ ...job, itemKey: zip }, zip + '.zip')).error);
  assert.ok((await h.save(stillJob, 'img_02.jpg', { url: 'blob:https://www.douyin.com/otro' })).error);
  assert.deepEqual(h.downloads, []);
  assert.equal(h.session.size, 0);
});

test('reservar un nombre repetido con uniquify no da por terminada ninguna descarga', async t => {
  const h = await worker(t);
  const other = { ...stillJob, token: 'lote-2', documentId: 'otra-nota' };
  const name = 'img_02.jpg';
  assert.ok((await h.save(stillJob, name)).ok);
  assert.ok((await h.save(other, name, { url: 'blob:' + root + 'segunda' })).ok);
  assert.equal(h.downloads.length, 2);
  for (const options of h.downloads) {
    assert.equal(options.filename, 'douyin/' + id + '/' + name);
    assert.equal(options.conflictAction, 'uniquify');
    assert.equal(options.saveAs, false);
  }
  await h.change(2, { filename: { current: 'douyin/' + id + '/img_02 (1).jpg' } });
  assert.equal(h.session.size, 2);
  assert.deepEqual(h.statuses, []);
  assert.deepEqual(h.sent, []);
  await h.change(2, { state: { current: 'complete' } });
  await h.change(1, { state: { current: 'complete' } });
  assert.deepEqual(h.statuses, [other, stillJob].map(file => status(file, 'ok', name, { bytes: 123, alternate: false })));
  assert.deepEqual(h.sent, [other, stillJob].map(({ token, itemKey }) => ({ type: 'release', token, itemKey })));
  assert.equal(h.session.size, 0);
});

test('dos archivos del mismo token terminan en orden inverso sin cruzar claves, bytes ni dimensiones', async t => {
  const h = await worker(t);
  assert.deepEqual(await h.start([clip, photo]), { accepted: true });
  const batch = h.sent.shift();
  assert.deepEqual(batch.items.map(item => item.key), [photo.key, clip.key]);
  const [still, live] = batch.items.map(item => ({ ...batch.job, itemKey: item.key }));
  const replies = await Promise.all([
    h.save(still, 'img_02.jpg', { width: 1200, height: 1600 }),
    h.save(live, 'live_02.mp4', { bytes: 9876, alternate: true, width: 1080, height: 1920 })
  ]);
  assert.deepEqual(replies, [{ ok: true }, { ok: true }]);
  assert.deepEqual(h.downloads, ['img_02.jpg', 'live_02.mp4'].map(name => ({
    url: 'blob:' + root + name.split('.')[0], filename: 'douyin/' + id + '/' + name,
    conflictAction: 'uniquify', saveAs: false
  })));
  await h.change(2, { state: { current: 'in_progress' } });
  assert.equal(h.session.size, 2);
  assert.deepEqual(h.statuses, []);
  assert.deepEqual(h.sent, []);

  await h.change(2, { state: { current: 'complete' } });
  assert.equal(h.session.size, 1);
  assert.deepEqual(h.sent, [{ type: 'release', token: job.token, itemKey: clip.key }]);
  assert.deepEqual(h.statuses, [status(liveJob, 'ok', 'live_02.mp4',
    { bytes: 9876, alternate: true, width: 1080, height: 1920 })]);
  await h.change(1, { state: { current: 'complete' } });
  await h.erase(2);
  assert.equal(h.session.size, 0);
  assert.equal(h.sent.length, 2);
  assert.deepEqual(h.sent[1], { type: 'release', token: job.token, itemKey: photo.key });
  assert.equal(h.statuses.length, 2);
  assert.deepEqual(h.statuses[1], status(stillJob, 'ok', 'img_02.jpg',
    { bytes: 123, alternate: false, width: 1200, height: 1600 }));
});

for (const reason of ['NETWORK_FAILED', 'USER_CANCELED', 'onErased']) {
  test(reason + ' libera solo el archivo afectado y nunca anuncia éxito', async t => {
    const h = await worker(t);
    assert.ok((await h.save(stillJob, 'img_02.jpg', { width: 1200, height: 1600 })).ok);
    assert.ok((await h.save(liveJob, 'live_02.mp4')).ok);
    if (reason === 'onErased') await h.erase(1);
    else await h.change(1, { state: { current: 'interrupted' }, error: { current: reason } });
    await h.change(1, { state: { current: 'complete' } });
    assert.equal(h.session.size, 1);
    assert.deepEqual(h.sent, [{ type: 'release', token: job.token, itemKey: photo.key }]);
    assert.equal(h.statuses.length, 1);
    assert.match(h.statuses[0].msg.text, /canceled|interrupted/i);
    assert.deepEqual(h.statuses[0], status(stillJob, 'err', h.statuses[0].msg.text, { bytes: 123, alternate: false }));
    await h.change(2, { state: { current: 'complete' } });
    assert.equal(h.session.size, 0);
    assert.equal(h.sent.length, 2);
    assert.deepEqual(h.sent[1], { type: 'release', token: job.token, itemKey: clip.key });
    assert.equal(h.statuses.length, 2);
    assert.deepEqual(h.statuses[1], status(liveJob, 'ok', 'live_02.mp4', { bytes: 123, alternate: false }));
  });
}

test('una foto única sin URI también se identifica al descargar', async t => {
  const page = gallery(1);
  page.images = [{ ...page.images[0], mediaId: '' }];
  const h = await worker(t, page);
  const { post } = await h.request({ type: 'scan', id }, tab);
  const { key, reference } = post.items[0];
  assert.ok(reference);
  const selection = [{ key, mediaId: reference }];
  assert.deepEqual(await h.start(selection, { key, count: 1 }), { accepted: true });
  page.images[0].urls = gallery().images[1].urls;
  const result = await h.start(selection, { key, count: 1 });
  assert.equal(result.stale, true);
  assert.equal(h.sent.length, 1);
});

test('recupera el turno y el resultado cuando se pierden mensajes sin volver a guardar', async t => {
  const h = await worker(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let releases = 0, results = 0;
  const send = chrome.runtime.sendMessage;
  const deliver = chrome.tabs.sendMessage;
  t.mock.method(chrome.runtime, 'sendMessage', async msg => {
    if (++releases === 1) throw Error('desconectado');
    if (releases === 2) return undefined;
    return send(msg);
  });
  t.mock.method(chrome.tabs, 'sendMessage', async (...args) => {
    if (++results === 1) throw Error('una pausa');
    if (results === 2) return undefined;
    return deliver(...args);
  });
  assert.ok((await h.save(stillJob, 'img_02.jpg')).ok);
  await h.change(1, { state: { current: 'complete' } });
  assert.equal(h.session.size, 1);
  for (let i = 0; i < 4; i++) {
    assert.equal(h.session.size, 1);
    t.mock.timers.runAll();
    await nextTurn();
  }
  assert.equal(releases, 3);
  assert.equal(results, 3);
  assert.equal(h.session.size, 0);
  assert.equal(h.downloads.length, 1);
  assert.deepEqual(h.sent, [{ type: 'release', token: job.token, itemKey: photo.key }]);
  assert.deepEqual(h.statuses, [status(stillJob, 'ok', 'img_02.jpg', { bytes: 123, alternate: false })]);
});

test('un fallo transitorio de downloads.search conserva el Blob hasta confirmar complete al reintentar', async t => {
  const h = await worker(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const queries = [];
  t.mock.method(chrome.downloads, 'search', async query => {
    queries.push(query);
    if (queries.length === 1) throw new Error('Consulta temporalmente no disponible');
    return [{ id: query.id, state: 'complete' }];
  });
  assert.deepEqual(await h.save(liveJob, 'live_02.mp4'), { ok: true });
  assert.deepEqual(queries, [{ id: 1 }]);
  assert.equal(h.session.size, 1);
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.statuses, []);
  t.mock.timers.runAll();
  await nextTurn();
  assert.deepEqual(queries, [{ id: 1 }, { id: 1 }]);
  assert.equal(h.session.size, 0);
  assert.deepEqual(h.sent, [{ type: 'release', token: job.token, itemKey: clip.key }]);
  assert.deepEqual(h.statuses, [status(liveJob, 'ok', 'live_02.mp4', { bytes: 123, alternate: false })]);
});
