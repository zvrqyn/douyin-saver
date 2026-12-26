import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as turn } from 'node:timers/promises';
import { prepare } from '../download/prepare.js';

const url = key => 'https://p.douyinpic.com/' + key;
const photo = (key, size) => ({ key, kind: 'image', choices: [{ urls: [url(key)], size }] });
const response = (body, headers = {}) => new Response(body, {
  headers: { 'Content-Type': 'image/jpeg', ...headers }
});

// El verificador real comprueba los marcadores JPEG. Solo se simula el decodificador.
function jpeg(size) {
  const bytes = Buffer.alloc(size, 42);
  bytes.set([255, 216, 255]);
  bytes.set([255, 217], size - 2);
  return bytes;
}

function media(t, fetch) {
  globalThis.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  t.after(() => { delete globalThis.createImageBitmap; });
  return t.mock.method(globalThis, 'fetch', fetch);
}

function channel(headers) {
  let input;
  const body = new ReadableStream({ start(controller) { input = controller; } });
  return { input, response: response(body, headers) };
}

test('individual mide el flujo, limita avisos y conserva el Blob, el MIME y los datos verificados', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = jpeg(1024);
  const { input, response: source } = channel({ 'Content-Length': '1024' });
  const fetch = media(t, async () => source);
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const states = [];
  const pending = new Promise(() => {});
  const result = prepare({ items: [photo('a')], bundle: false }, state => {
    states.push(state);
    return pending; // El transporte de avisos no debe bloquear la descarga.
  });
  await turn();
  assert.deepEqual(states[0], { phase: 'downloading', loaded: 0, total: null, ready: 0, count: 1 });
  assert.equal(states.at(-1).total, data.length);
  input.enqueue(data.subarray(0, 7));
  await turn();
  assert.deepEqual(states.at(-1), { phase: 'downloading', loaded: 7, total: 1024, ready: 0, count: 1 });
  const notices = states.length;
  for (let i = 7; i < 400; i++) input.enqueue(data.subarray(i, i + 1));
  await turn();
  assert.equal(states.length, notices);
  now += 150;
  t.mock.timers.tick(150);
  assert.equal(states.at(-1).loaded, 400);
  now += 250;
  input.enqueue(data.subarray(400, 717));
  await turn();
  assert.equal(states.at(-1).loaded, 717);
  input.enqueue(data.subarray(717));
  input.close();
  const { blob, ...info } = await result;
  assert.deepEqual(states.slice(-2), [
    { phase: 'verifying', loaded: 1024, total: 1024, ready: 0, count: 1 },
    { phase: 'saving', loaded: 1024, total: 1024, ready: 1, count: 1 }
  ]);
  assert.deepEqual(info, { name: 'a.jpg', ext: 'jpg', width: 640, height: 480, alternate: false });
  assert.equal(blob.type, 'image/jpeg');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), data);
  const [, options] = fetch.mock.calls[0].arguments;
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'error');
  assert.equal(options.referrerPolicy, 'no-referrer');
  const finalCount = states.length;
  t.mock.timers.tick(500);
  assert.equal(states.length, finalCount);
});

test('solo anuncia tamaños enteros fiables y al finalizar usa los bytes decodificados', async t => {
  let headers;
  media(t, async () => response(jpeg(31), headers));
  const encoded = { 'Content-Encoding': 'gzip', 'Content-Length': '12' };
  for (const [size, fields, total] of [
    [undefined, {}, null], [0, encoded, null], [31, encoded, 31], [31, {}, 31],
    [-1, { 'Content-Length': '1e2' }, null], [2.5, { 'Content-Length': '0x10' }, null],
    ['31', { 'Content-Length': '9007199254740992' }, null], [Infinity, {}, null]
  ]) {
    headers = fields;
    const states = [];
    await prepare({ items: [photo('a', size)] }, s => states.push(s));
    assert.ok(states.some(s => s.phase === 'downloading' && s.loaded === 31));
    assert.ok(states.filter(s => s.phase === 'downloading').every(s => s.total === total));
    assert.deepEqual(states.slice(-2), [
      { phase: 'verifying', loaded: 31, total: 31, ready: 0, count: 1 },
      { phase: 'saving', loaded: 31, total: 31, ready: 1, count: 1 }
    ]);
  }
});

function mp4() {
  function box(type, ...parts) {
    const bytes = Buffer.concat([Buffer.alloc(8), ...parts]);
    bytes.writeUInt32BE(bytes.length);
    bytes.write(type, 4);
    return bytes;
  }
  function track(type, codec) {
    const dimensions = Buffer.alloc(84);
    dimensions.writeUInt32BE(720 * 65536, 76);
    dimensions.writeUInt32BE(1280 * 65536, 80);
    const handler = box('hdlr', Buffer.alloc(8), Buffer.from(type));
    const stsd = box('stsd', Buffer.from('0000000000000001', 'hex'), box(codec));
    return box('trak', box('tkhd', dimensions), box('mdia', handler, box('minf', box('stbl', stsd))));
  }
  return Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('mdat', Buffer.alloc(512)),
    box('moov', track('vide', 'avc1'), track('soun', 'mp4a'))]);
}

test('en vídeo se conserva la verificación de la resolución y de la pista de audio', async t => {
  const data = mp4();
  const item = { key: 'video_1', kind: 'video', choices: [1080, 720].map(width => ({
    urls: ['https://a.zjcdn.com/video/' + width], width, height: 1280, size: data.length
  })) };
  t.mock.method(globalThis, 'fetch', async () => new Response(data, { headers: { 'Content-Type': 'video/mp4' } }));
  const states = [];
  const { blob, ...info } = await prepare({ items: [item] }, s => states.push(s));
  assert.equal(blob.type, 'video/mp4');
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), data);
  assert.deepEqual(info, { name: 'video_1.mp4', ext: 'mp4', width: 720, height: 1280, sound: true, alternate: true });
  assert.deepEqual(states.filter(s => s.phase === 'downloading' && !s.loaded).map(s => s.total),
    [data.length, data.length]);
  assert.ok(states.every(s => s.total === data.length && s.loaded <= data.length));
  assert.equal(states.at(-1).ready, 1);
});

test('ZIP suma bytes de tres carriles, incluye la cola y conserva el orden pese a terminar al revés', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const data = [jpeg(10000), jpeg(29), jpeg(11), jpeg(60)];
  const items = data.map((bytes, i) => photo('img_' + i, i === 3 ? undefined : bytes.length));
  const streams = data.map(bytes => channel({ 'Content-Length': String(bytes.length) }));
  const calls = [];
  media(t, async address => {
    calls.push(address);
    return streams[items.findIndex(item => url(item.key) === address)].response;
  });
  const states = [];
  const result = prepare({ items, bundle: true, id: '123' }, s => states.push(s));
  const partial = [3010, 13, 5, 0];
  for (let i = 0; i < 3; i++) streams[i].input.enqueue(data[i].subarray(0, partial[i]));
  await turn();
  t.mock.timers.tick(150);
  assert.deepEqual(calls, items.slice(0, 3).map(item => url(item.key)));
  assert.ok(states.every(s => s.total === null && s.ready === 0));
  assert.equal(states.at(-1).loaded, 3028);
  for (const i of [2, 3, 1, 0]) {
    streams[i].input.enqueue(data[i].subarray(partial[i]));
    streams[i].input.close();
    await turn();
    if (i === 2) {
      assert.equal(calls[3], url(items[3].key));
      assert.deepEqual(states.at(-1), { phase: 'downloading', loaded: 3034, total: 10100, ready: 1, count: 4 });
    }
  }
  const file = await result;
  assert.equal(file.name, 'douyin_note_123.zip');
  assert.equal(file.alternate, false);
  assert.equal(file.blob.type, 'application/zip');
  assert.deepEqual(states.slice(-3), [
    { phase: 'verifying', loaded: 10100, total: 10100, ready: 3, count: 4 },
    { phase: 'zipping', loaded: 10100, total: 10100, ready: 4, count: 4 },
    { phase: 'saving', loaded: 10100, total: 10100, ready: 4, count: 4 }
  ]);
  const archive = Buffer.from(await file.blob.arrayBuffer());
  let offset = 0;
  for (const [i, bytes] of data.entries()) {
    const start = offset + 30 + archive.readUInt16LE(offset + 26);
    assert.equal(archive.toString('utf8', offset + 30, start), items[i].key + '.jpg');
    assert.deepEqual(archive.subarray(start, start + bytes.length), bytes);
    offset = start + bytes.length;
  }
});

test('en un ZIP de fotos pequeñas se limitan los avisos por lote sin perder las fases', async t => {
  t.mock.method(performance, 'now', () => 0);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const items = Array.from({ length: 40 }, (_, i) => photo('foto_' + i));
  media(t, async () => response(jpeg(20), { 'Content-Length': '20' }));
  const states = [];
  await prepare({ items, bundle: true }, s => states.push(s));
  assert.ok(states.length < 10);
  assert.deepEqual([...new Set(states.map(s => s.phase))], ['downloading', 'verifying', 'zipping', 'saving']);
  assert.deepEqual(states.at(-1), { phase: 'saving', loaded: 800, total: 800, ready: 40, count: 40 });
});

test('un fallo de lectura y uno de verificación reinician solo su entrada del ZIP', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const primary = channel({ 'Content-Length': '80' });
  const mirror = jpeg(54);
  mirror[53] = 0; // JPEG truncado pese a coincidir la longitud.
  const retry = photo('b');
  retry.choices[0].urls.push(url('b'), url('mirror'));
  retry.choices.push({ urls: [url('alternate')], size: 40 });
  const fetch = media(t, async address => {
    if (address === url('a')) return response(jpeg(17));
    if (address === url('b')) return primary.response;
    if (address === url('mirror')) return response(mirror, { 'Content-Length': '54' });
    return response(jpeg(40));
  });
  const states = [];
  const result = prepare({ items: [photo('a', 17), retry], bundle: true, id: '5' }, s => states.push(s));
  await turn();
  primary.input.enqueue(jpeg(30));
  await turn();
  t.mock.timers.tick(150);
  assert.deepEqual(states.at(-1), { phase: 'downloading', loaded: 47, total: 97, ready: 1, count: 2 });
  const before = states.length;
  primary.input.error(new Error('conexión interrumpida'));
  const file = await result;
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), ['a', 'b', 'mirror', 'alternate'].map(url));
  assert.equal(file.alternate, true);
  const attempts = states.slice(before);
  assert.deepEqual(attempts[0], { phase: 'downloading', loaded: 17, total: null, ready: 1, count: 2 });
  const failed = attempts.findIndex(s => s.phase === 'verifying' && s.loaded === 71 && s.ready === 1);
  assert.ok(failed >= 0);
  assert.deepEqual(attempts[failed + 1], { phase: 'downloading', loaded: 17, total: 57, ready: 1, count: 2 });
  assert.deepEqual(states.at(-1), { phase: 'saving', loaded: 57, total: 57, ready: 2, count: 2 });
});

test('rechaza respuestas parciales, tipos no válidos y tamaños contradictorios o truncados', async t => {
  const item = photo('a', 20);
  const replies = [
    new Response(jpeg(20), { status: 206 }),
    response(jpeg(20), { 'Content-Range': 'bytes 0-19/60' }),
    response(jpeg(20), { 'Content-Type': 'text/html' }),
    response(jpeg(20), { 'Content-Length': '21' }),
    response(jpeg(15), { 'Content-Length': '20' }),
    response(jpeg(25), { 'Content-Length': '20' }),
    response(jpeg(19)),
    new Response(null, { status: 403 })
  ];
  item.choices[0].urls = Array.from({ length: 9 }, (_, i) => url(i));
  const fetch = media(t, async () => replies.shift() ?? response(jpeg(20)));
  const states = [];
  await assert.rejects(prepare({ items: [item] }, s => states.push(s)), /Could not verify a/);
  assert.equal(fetch.mock.callCount(), 8);
  assert.ok(states.every(s => s.ready === 0 && s.loaded <= 20 && s.total === 20 && s.phase !== 'saving'));
  const invalid = photo('origen');
  invalid.choices[0].urls = ['https://example.org/a.jpg'];
  await assert.rejects(prepare({ items: [invalid] }), /Could not verify origen/);
  assert.equal(fetch.mock.callCount(), 8);
});

test('al fallar el lote aborta los otros flujos y no arranca el cuarto', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = channel();
  const cancelled = [];
  const fetch = media(t, async address => {
    if (address === url('a')) return first.response;
    return response(new ReadableStream({ cancel() { cancelled.push(address); } }));
  });
  const states = [];
  const items = ['a', 'b', 'c', 'd'].map(key => photo(key));
  const result = prepare({ items, bundle: true }, s => states.push(s));
  await turn();
  first.input.enqueue(Buffer.from('falso '));
  first.input.enqueue(Buffer.from('JPEG'));
  first.input.close();
  await assert.rejects(result, /Could not verify a/);
  const notices = states.length;
  t.mock.timers.tick(500);
  await turn();
  assert.equal(fetch.mock.callCount(), 3);
  assert.ok(fetch.mock.calls.every(call => call.arguments[1].signal.aborted));
  assert.deepEqual(cancelled.sort(), [url('b'), url('c')]);
  assert.equal(states.length, notices);
  assert.ok(states.every(s => s.phase === 'downloading' && !s.ready));
});

function networkClock(t) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  t.mock.method(performance, 'now', () => Date.now());
  return ms => t.mock.timers.tick(ms);
}

test('30 s sin respuesta desde la solicitud permiten probar otro servidor de la misma foto', async t => {
  const tick = networkClock(t);
  const fetch = media(t, async (address, { signal }) => {
    if (address === url('backup')) return response(jpeg(22));
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  });
  const item = photo('slow', 22);
  item.choices[0].urls.push(url('backup'));
  const result = prepare({ items: [item] });
  await turn();
  tick(29999);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, false);
  tick(1);
  const file = await result;
  assert.equal(file.alternate, false);
  assert.equal(file.blob.size, 22);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  assert.equal(fetch.mock.callCount(), 2);
});

test('un vídeo activo puede tardar más de cuatro minutos y conservar todos sus bytes', async t => {
  const tick = networkClock(t);
  const data = mp4();
  const { input, response: stream } = channel({ 'Content-Type': 'video/mp4' });
  const fetch = media(t, async () => stream);
  const video = { key: 'video', kind: 'video', choices: [{ urls: ['https://a.zjcdn.com/video/1'], size: data.length }] };
  const result = prepare({ items: [video] });
  await turn();
  const signal = fetch.mock.calls[0].arguments[1].signal;
  for (let i = 0; i < 10; i++) {
    tick(29000);
    assert.equal(signal.aborted, false);
    input.enqueue(data.subarray(i, i === 9 ? data.length : i + 1));
    await turn();
  }
  input.close();
  const { blob } = await result;
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), data);
  assert.equal(fetch.mock.callCount(), 1);
});

test('una foto que se interrumpe después de cuatro minutos todavía puede usar el espejo', async t => {
  const tick = networkClock(t);
  const first = channel();
  const data = jpeg(24);
  const item = photo('large', data.length);
  item.choices[0].urls.push(url('mirror'));
  const fetch = media(t, async address => address === url('large') ? first.response : response(data));
  const result = prepare({ items: [item] });
  await turn();
  for (let i = 0; i < 9; i++) {
    tick(29000);
    first.input.enqueue(data.subarray(i, i + 1));
    await turn();
  }
  assert.equal(fetch.mock.callCount(), 1);
  tick(30000);
  const file = await result;
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(file.alternate, false);
  assert.deepEqual(Buffer.from(await file.blob.arrayBuffer()), data);
});

test('solo los bloques con bytes renuevan el plazo y el espejo comienza con su propio contador', async t => {
  const tick = networkClock(t);
  const data = mp4();
  const headers = { 'Content-Type': 'video/mp4' };
  const primary = channel(headers), mirror = channel(headers);
  const fetch = media(t, async address => address.endsWith('/1') ? primary.response : mirror.response);
  const video = { key: 'video', kind: 'video', choices: [{
    urls: ['https://a.zjcdn.com/video/1', 'https://a.zjcdn.com/video/2'], size: data.length
  }] };
  const states = [];
  const pending = prepare({ items: [video] }, state => states.push(state));
  await turn();
  tick(25000);
  primary.input.enqueue(data.subarray(0, 21));
  await turn();
  tick(20000);
  primary.input.enqueue(new Uint8Array(0));
  await turn();
  tick(9999);
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, false);
  tick(1);
  await turn();
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(states.at(-1).loaded, 0);
  tick(29999);
  assert.equal(fetch.mock.calls[1].arguments[1].signal.aborted, false);
  mirror.input.enqueue(data);
  mirror.input.close();
  const result = await pending;
  assert.equal(result.alternate, false);
  assert.deepEqual(Buffer.from(await result.blob.arrayBuffer()), data);
});

test('la validación y el ZIP no consumen el plazo de red ni dejan temporizadores pendientes', async t => {
  const tick = networkClock(t);
  const abort = t.mock.method(AbortController.prototype, 'abort');
  const fetch = media(t, async () => response(jpeg(20)));
  const events = [];
  const result = await prepare({ items: [photo('a')], bundle: true, id: '4' }, state => {
    events.push(state.phase);
    if (state.phase === 'verifying') {
      tick(30001);
      assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, false);
    }
    if (state.phase === 'zipping') tick(30001);
  });
  assert.equal(result.name, 'douyin_note_4.zip');
  assert.deepEqual(events.slice(-3), ['verifying', 'zipping', 'saving']);
  const calls = abort.mock.callCount();
  tick(300000);
  assert.equal(abort.mock.callCount(), calls);
});

test('si falla el empaquetado no anuncia que se va a guardar', async t => {
  media(t, async () => response(jpeg(10)));
  const states = [];
  const items = [photo('a'), photo('a')];
  await assert.rejects(prepare({ items, bundle: true }, s => states.push(s)), /Duplicate/);
  assert.deepEqual(states.at(-1), { phase: 'zipping', loaded: 20, total: 20, ready: 2, count: 2 });
  assert.ok(!states.some(s => s.phase === 'saving'));
});
