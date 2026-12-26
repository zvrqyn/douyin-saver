import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';

const root = 'chrome-extension://prueba/';
const worker = { id: 'prueba', url: root + 'core/worker.js' };
const id = '9000000000000000001';
const source = item => item.choices[0].urls[0];

function request(token, count = 1, mode = 'single', { first = 1, ...context } = {}) {
  const job = { id, token, tabId: 7, documentId: 'abc', ...context };
  const items = Array.from({ length: count }, (_, i) => {
    const key = 'img_' + String(first + i).padStart(2, '0');
    const url = 'https://p3-pc-sign.douyinpic.com/prueba/' + token + '/' + key + '.jpg';
    return { key, kind: 'image', choices: [{ format: 'jpg', urls: [url] }] };
  });
  return { type: 'prepare', job, items, bundle: mode === 'zip', individual: mode === 'individual' };
}

// JPEG gris de 8 × 8. El comentario identifica el origen incluso si se cruzan dos Blob del mismo tamaño.
function jpeg(url) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0, url.length + 2]), Buffer.from(url),
    Buffer.from('ffdb004300', 'hex'), Buffer.alloc(64, 1),
    Buffer.from('ffc0000b080008000801011100ffc400260001', 'hex'), Buffer.alloc(16),
    Buffer.from('1001', 'hex'), Buffer.alloc(16), Buffer.from('ffda0008010100003f003fffd9', 'hex')
  ]);
}

async function offscreen(t, { bad, early } = {}) {
  const onMessage = { addListener(callback) { this.emit = callback; } };
  const log = { save: [], failed: [], progress: [] };
  const fetched = [], revoked = [], blobs = new Map();
  const expected = new Set();
  let draining = false;

  function send(message, sender = worker) {
    let reply;
    onMessage.emit(structuredClone(message), sender, value => { reply = value; });
    if (message.type === 'prepare' && reply?.ok) {
      const { job, individual, items } = message;
      if (individual) {
        for (const { key } of items) expected.add({ ...job, itemKey: key });
      } else expected.add({ ...job });
    }
    return reply;
  }
  function release({ token, itemKey }, sender) {
    return send({ type: 'release', token, itemKey }, sender);
  }
  // Un ZIP puede leer varios streams de Blob antes de emitir su único save o failed.
  function waitForResults(count = expected.size) {
    return t.waitFor(() => {
      assert.equal(log.save.length + log.failed.length, count);
      // Un mensaje duplicado de otra tarea no sustituye el resultado del ZIP.
      if (count === expected.size) {
        assert.deepEqual(new Set([...log.save, ...log.failed].map(m => m.job)), expected);
      }
    }, { interval: 1, timeout: 1000 });
  }

  globalThis.chrome = { runtime: {
    id: worker.id, getURL: path => root + path, onMessage,
    sendMessage: async message => {
      log[message.type].push(structuredClone(message));
      if ((early || draining) && message.type === 'save') release(message.job);
      return { ok: true };
    }
  } };
  globalThis.createImageBitmap = async () => ({ width: 8, height: 8, close() {} });
  t.after(async () => {
    try {
      // Si falla una aserción, dejar terminar también los trabajos en cola antes de quitar los mocks.
      if (log.save.length + log.failed.length < expected.size) {
        draining = true;
        for (const { job, url } of log.save) if (!revoked.includes(url)) release(job);
      }
      await waitForResults();
    } finally {
      delete globalThis.chrome;
      delete globalThis.createImageBitmap;
    }
  });
  t.mock.method(globalThis, 'fetch', async url => {
    fetched.push(url);
    if (bad && url === source(bad)) return new Response(null, { status: 503 });
    const bytes = jpeg(url);
    return new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'content-length': String(bytes.length) } });
  });
  t.mock.method(URL, 'createObjectURL', blob => {
    const url = 'blob:' + root + blobs.size;
    blobs.set(url, blob);
    return url;
  });
  t.mock.method(URL, 'revokeObjectURL', url => { revoked.push(url); });
  // Cada prueba carga un documento independiente con su propia cola.
  await import('../download/offscreen.js?' + encodeURIComponent(t.name));
  return { send, release, waitForResults, log, fetched, blobs, revoked };
}

function checkProgress(messages, job, bytes) {
  const updates = messages.filter(m => m.job.token === job.token && m.job.itemKey === job.itemKey);
  assert.ok(updates.length, 'falta progreso para ' + (job.itemKey || job.token));
  let previous = -1;
  for (const { job: target, seq, progress } of updates) {
    assert.deepEqual(target, job);
    assert.ok(Number.isSafeInteger(seq) && seq > previous);
    previous = seq;
    assert.ok(Number.isSafeInteger(progress.loaded) && progress.loaded >= 0 && progress.loaded <= bytes);
    assert.ok(progress.total === null || progress.total === bytes);
  }
  assert.equal(updates.at(-1).progress.loaded, bytes);
  assert.equal(updates.at(-1).progress.total, bytes);
}

async function checkPhoto({ log, blobs }, job, item) {
  const file = log.save.find(m => m.job.token === job.token && m.job.itemKey === item.key);
  assert.ok(file, 'falta save para ' + job.token + '/' + item.key);
  assert.deepEqual(file.job, { ...job, itemKey: item.key });
  assert.equal(file.name, item.key + '.jpg');
  assert.deepEqual([file.width, file.height], [8, 8]);
  assert.ok(file.url.startsWith('blob:' + root));
  const bytes = jpeg(source(item));
  const blob = blobs.get(file.url);
  assert.ok(blob instanceof Blob);
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), bytes);
  checkProgress(log.progress, file.job, bytes.length);
}

for (const fail of [false, true]) {
  test(fail ? 'un fallo individual informa de su clave y deja paso a la siguiente foto sin release'
    : 'un lote de ocho fotos mantiene tres descargas hasta que Chrome las libera', async t => {
    const batch = request('fotos', 8, 'individual');
    const bad = fail ? batch.items[1] : null;
    const good = batch.items.filter(item => item !== bad);
    const doc = await offscreen(t, { bad });
    const { send, release, waitForResults, log, fetched, revoked } = doc;
    assert.deepEqual(send(batch), { ok: true });

    const finished = [];
    for (let i = 0; i < good.length; i++) {
      const started = Math.min(i + 3, good.length);
      await waitForResults(started + Number(fail));
      assert.deepEqual(log.failed.map(m => m.job), bad ? [{ ...batch.job, itemKey: bad.key }] : []);
      assert.equal(fetched.length, started + Number(fail));
      assert.equal(log.save.length, started);
      assert.deepEqual(revoked, finished);
      // Terminar fuera de orden deja las primeras URL en uso mientras avanza la cola.
      const file = log.save.findLast(m => !finished.includes(m.url));
      assert.ok(file, 'falta una URL pendiente de release');
      finished.push(file.url);
      release(file.job);
    }
    assert.deepEqual(revoked, finished);
    assert.deepEqual(fetched.sort(), batch.items.map(source).sort());
    assert.equal(log.failed.length, Number(fail));
    assert.equal(log.save.length, good.length);
    assert.equal(new Set(log.save.map(m => m.url)).size, good.length);
    for (const item of good) await checkPhoto(doc, batch.job, item);
  });
}

test('informa de las dimensiones verificadas de la alternativa y conserva el detalle completo', async t => {
  const { send, waitForResults, log, fetched, release } = await offscreen(t);
  const photo = request('alternativa');
  const item = photo.items[0];
  Object.assign(item.choices[0], { width: 400, height: 300 });
  item.choices.unshift({ format: 'jpg', size: 1, urls: [source(item) + '?principal'] });
  assert.deepEqual(send(photo), { ok: true });
  await waitForResults();
  assert.equal(fetched.length, 2);
  const [file] = log.save;
  assert.equal(file.text, 'img_01.jpg · 8 × 8 · alternate version');
  assert.equal(file.alternate, true);
  assert.deepEqual([file.width, file.height], [8, 8]);
  release(file.job);
});

test('si se pierde failed deja avanzar el lote y reintenta solo el aviso de la foto fallida', async t => {
  const batch = request('perdido', 4, 'individual');
  const { send, waitForResults, log, fetched, release, revoked } = await offscreen(t, { bad: batch.items[0] });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const deliver = chrome.runtime.sendMessage;
  const attempts = [];
  t.mock.method(chrome.runtime, 'sendMessage', async msg => {
    if (msg.type === 'failed') {
      attempts.push(msg);
      if (attempts.length === 1) throw Error('worker suspendido');
      if (attempts.length === 2) return undefined;
    }
    return deliver(msg);
  });
  assert.deepEqual(send(batch), { ok: true });
  await nextTurn();
  assert.equal(log.save.length, 3);
  assert.equal(attempts.length, 1);
  for (let i = 0; i < 3; i++) {
    t.mock.timers.runAll();
    await nextTurn();
  }
  await waitForResults();
  assert.deepEqual(attempts, Array(3).fill(log.failed[0]));
  assert.deepEqual(log.failed[0].job, { ...batch.job, itemKey: 'img_01' });
  assert.deepEqual(fetched.sort(), batch.items.map(source).sort());
  for (const file of log.save) release(file.job);
  assert.deepEqual(revoked, log.save.map(file => file.url));
});

test('si Chrome rechaza save revoca la URL una vez y no repite el guardado aunque falte el acuse de failed', async t => {
  const { send, log, revoked, blobs, fetched } = await offscreen(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const deliver = chrome.runtime.sendMessage;
  let saves = 0, failures = 0;
  t.mock.method(chrome.runtime, 'sendMessage', async msg => {
    if (msg.type === 'save') {
      saves++;
      return { error: 'Chrome no acepta el archivo' };
    }
    if (msg.type === 'failed') {
      if (++failures === 1) await deliver(msg);
      return { ok: false };
    }
    return deliver(msg);
  });
  assert.deepEqual(send(request('rechazada')), { ok: true });
  await nextTurn();
  assert.equal(log.failed[0].text, 'Chrome no acepta el archivo');
  assert.deepEqual(revoked, [...blobs.keys()]);
  for (let i = 0; i < 4; i++) {
    t.mock.timers.runAll();
    await nextTurn();
  }
  assert.equal(failures, 3);
  assert.equal(saves, 1);
  assert.equal(fetched.length, 1);
  assert.equal(revoked.length, 1);
});

async function checkIndependentBatches(t, context) {
  const doc = await offscreen(t);
  const { send, release, waitForResults, log, revoked, fetched } = doc;
  const a = request('uno', 4, 'individual'), b = request('dos', 4, 'individual', context);
  for (const batch of [a, b]) assert.deepEqual(send(batch), { ok: true });
  await waitForResults(6);
  assert.equal(log.save.length, 6);
  const finished = [];
  for (const batch of [b, a]) {
    const first = log.save.find(m => m.job.token === batch.job.token && m.job.itemKey === 'img_01');
    assert.ok(first);
    release(first.job);
    finished.push(first.url);
    await waitForResults(6 + finished.length);
    assert.deepEqual(revoked, finished);
    for (const item of batch.items) await checkPhoto(doc, batch.job, item);
  }
  assert.deepEqual(fetched.sort(), [...a.items, ...b.items].map(source).sort());
  assert.equal(log.save.length, 8);
  assert.deepEqual(log.failed, []);
  for (const file of log.save) if (!finished.includes(file.url)) release(file.job);
  assert.equal(new Set(revoked).size, 8);
}

test('dos lotes con las mismas claves del mismo documento conservan sus URL y turnos por separado',
  t => checkIndependentBatches(t, {}));
test('dos pestañas con la misma publicación y claves mantienen sus URL y sus turnos por separado',
  t => checkIndependentBatches(t, { tabId: 8, documentId: 'def' }));

test('tras F5 se rechaza la foto activa y se admite la misma clave de otra publicación o pestaña', async t => {
  const { send, release, waitForResults, log, fetched, revoked } = await offscreen(t);
  const photo = request('original');
  const retry = request('recarga', 1, 'single', { documentId: 'def' });
  const other = request('otra', 1, 'single', { documentId: 'def', id: '9000000000000000002' });
  const tab = request('pestana', 1, 'single', { documentId: 'ghi', tabId: 8 });
  assert.deepEqual(send(photo), { ok: true });
  assert.ok(send(retry).error);
  assert.deepEqual(send(other), { ok: true });
  assert.deepEqual(send(tab), { ok: true });
  await waitForResults();
  assert.ok(send(retry).error);
  assert.deepEqual(fetched.sort(), [photo, other, tab].map(data => source(data.items[0])).sort());
  assert.deepEqual(release(photo.job), { ok: true });
  assert.deepEqual(send(retry), { ok: true });
  await waitForResults();
  assert.equal(log.save.length, 4);
  assert.deepEqual(log.failed, []);
  assert.deepEqual(release(photo.job), { ok: true });
  assert.deepEqual(revoked, [log.save.find(m => m.job.token === photo.job.token).url]);
  assert.ok(send(request('duplicada')).error);
  for (const data of [other, tab, retry]) release(data.job);
});

test('tras F5 un lote protege las fotos en cola y en curso, pero permite otras y las ya liberadas', async t => {
  const { send, release, waitForResults, log, fetched } = await offscreen(t);
  const batch = request('lote', 4, 'individual');
  const reload = { documentId: 'def' };
  const first = request('primera', 1, 'single', reload);
  const overlap = request('parcial', 2, 'zip', { ...reload, first: 4 });
  const separate = request('quinta', 1, 'single', { ...reload, first: 5 });
  assert.deepEqual(send(batch), { ok: true });
  // Solo la cuarta foto coincide con el ZIP y aún espera su turno.
  assert.ok(send(overlap).error);
  assert.deepEqual(send(separate), { ok: true });
  await waitForResults(4);
  assert.deepEqual(fetched.sort(), [...batch.items.slice(0, 3), ...separate.items].map(source).sort());
  assert.ok(send(first).error);
  const saved = log.save.find(m => m.job.itemKey === first.items[0].key);
  assert.deepEqual(release(saved.job), { ok: true });
  assert.deepEqual(send(first), { ok: true });
  await waitForResults();
  assert.equal(log.save.length, 6);
  assert.deepEqual(log.failed, []);
  assert.ok(send(overlap).error);
  for (const file of log.save) if (file !== saved) release(file.job);
  assert.deepEqual(send(overlap), { ok: true });
  await waitForResults();
  assert.deepEqual(log.failed, []);
  assert.equal(log.save.length, 7);
  assert.deepEqual(log.save.at(-1).job, overlap.job);
  assert.deepEqual(release(overlap.job), { ok: true });
});

test('tras F5 se puede reintentar una foto fallida mientras el resto del lote sigue activo', async t => {
  const batch = request('lote', 2, 'individual');
  const { send, release, waitForResults, log } = await offscreen(t, { bad: batch.items[0] });
  const retry = request('reintento', 1, 'single', { documentId: 'def' });
  assert.deepEqual(send(batch), { ok: true });
  await waitForResults();
  assert.deepEqual(log.failed.map(m => m.job.itemKey), ['img_01']);
  assert.ok(send(request('pendiente', 1, 'single', { documentId: 'def', first: 2 })).error);
  assert.deepEqual(send(retry), { ok: true });
  await waitForResults();
  assert.deepEqual(log.save.map(m => m.job), [{ ...batch.job, itemKey: 'img_02' }, retry.job]);
  for (const file of log.save) release(file.job);
});

test('un ZIP protege todas sus claves hasta release frente a una selección individual tras F5', async t => {
  const { send, release, waitForResults, log, fetched } = await offscreen(t);
  const zip = request('zip', 3, 'zip');
  const overlap = request('individual', 2, 'individual', { documentId: 'def', first: 3 });
  overlap.items.reverse(); // La única coincidencia es la última clave de ambas selecciones.
  assert.deepEqual(send(zip), { ok: true });
  assert.ok(send(overlap).error);
  await waitForResults();
  assert.equal(log.save.length, 1);
  assert.ok(send(overlap).error);
  assert.deepEqual(fetched.sort(), zip.items.map(source).sort());
  assert.deepEqual(release(zip.job), { ok: true });
  assert.deepEqual(send(overlap), { ok: true });
  await waitForResults();
  assert.equal(log.save.length, 3);
  assert.deepEqual(log.failed, []);
  for (const file of log.save.slice(1)) release(file.job);
});

test('release puede llegar antes de que el worker responda a save', async t => {
  const { send, waitForResults, log, fetched, revoked } = await offscreen(t, { early: true });
  const batch = request('rapido', 8, 'individual');
  assert.deepEqual(send(batch), { ok: true });
  await waitForResults();
  assert.deepEqual(fetched.sort(), batch.items.map(source).sort());
  assert.deepEqual(log.failed, []);
  assert.deepEqual(log.save.map(m => m.job.itemKey).sort(), batch.items.map(item => item.key));
  assert.deepEqual(revoked, log.save.map(m => m.url));
  assert.deepEqual(send(request(batch.job.token)), { ok: true });
  await waitForResults();
  assert.equal(log.save.length, 9);
});

test('rechaza un token activo y solo el worker puede preparar o liberar archivos', async t => {
  const { send, release, waitForResults, log, fetched, revoked } = await offscreen(t);
  const batch = request('activo', 4, 'individual');
  const others = [{ ...worker, id: 'otra' }, { ...worker, url: root + 'ui/popup.html' }];
  for (const sender of others) assert.equal(send(batch, sender), undefined);
  assert.deepEqual(send(batch), { ok: true });
  assert.ok(send(request(batch.job.token, 1, 'single', { first: 5 })).error);
  await waitForResults(3);
  const first = log.save[0];
  for (const sender of others) assert.equal(release(first.job, sender), undefined);
  assert.deepEqual(release({ ...first.job, token: 'otro' }), { ok: true });
  assert.deepEqual(release({ ...first.job, itemKey: 'img_99' }), { ok: true });
  await waitForResults(3);
  assert.deepEqual(revoked, []);
  assert.equal(fetched.length, 3);
  assert.deepEqual(release(first.job), { ok: true });
  assert.deepEqual(release(first.job), { ok: true });
  await waitForResults();
  assert.deepEqual(revoked, [first.url]);
  assert.equal(log.save.length, 4);
  assert.ok(send(batch).error);
  for (const file of log.save.slice(1)) release(file.job);
});

test('una foto y un ZIP generan un save por solicitud y conservan el job sin itemKey', async t => {
  const { send, release, waitForResults, log, blobs, revoked } = await offscreen(t);
  const single = request('foto'), zip = request('archivo', 3, 'zip');
  for (const data of [single, zip]) assert.deepEqual(send(data), { ok: true });
  await waitForResults();
  assert.deepEqual(log.failed, []);
  assert.equal(log.save.length, 2);
  for (const data of [single, zip]) {
    const file = log.save.find(m => m.job.token === data.job.token);
    assert.deepEqual(file.job, data.job);
    assert.equal(file.name, data.bundle ? 'douyin_note_' + id + '.zip' : 'img_01.jpg');
    const blob = blobs.get(file.url);
    assert.ok(blob instanceof Blob);
    const bytes = Buffer.from(await blob.arrayBuffer());
    if (data.bundle) {
      assert.equal('width' in file || 'height' in file, false);
      assert.equal(blob.type, 'application/zip');
      assert.equal(bytes.readUInt32LE(0), 0x04034b50);
      for (const item of data.items) assert.ok(bytes.includes(jpeg(source(item))));
    } else assert.deepEqual(bytes, jpeg(source(data.items[0])));
    checkProgress(log.progress, data.job, data.items.reduce((n, item) => n + jpeg(source(item)).length, 0));
    release(file.job);
    assert.equal(revoked.at(-1), file.url);
  }
});

test('se admiten seis prepare y un lote cuenta como uno hasta su último release', async t => {
  const { send, release, waitForResults, log } = await offscreen(t);
  const batch = request('lote', 3, 'individual');
  const singles = Array.from({ length: 6 }, (_, i) => request('foto' + i));
  for (const data of [batch, ...singles.slice(0, 5)]) assert.deepEqual(send(data), { ok: true });
  const seventh = singles[5];
  assert.ok(send(seventh).error);
  await waitForResults(6);
  assert.equal(log.save.length, 6);
  const files = log.save.filter(m => m.job.token === batch.job.token);
  assert.equal(files.length, 3);
  release(files[0].job);
  release(files[1].job);
  await waitForResults();
  assert.ok(send(seventh).error);
  release(files[2].job);
  await waitForResults();
  assert.deepEqual(send(seventh), { ok: true });
  await waitForResults();
  const photos = log.save.filter(m => m.job.token !== batch.job.token);
  assert.deepEqual(photos.map(m => m.job.token).sort(), singles.map(data => data.job.token));
  for (const file of photos) release(file.job);
});
