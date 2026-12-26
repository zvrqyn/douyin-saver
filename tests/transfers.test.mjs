import test from 'node:test';
import assert from 'node:assert/strict';
import '../ui/transfers.js';

const id = '9000000000000000014';
const items = Array.from({ length: 30 }, (_, i) => ({
  key: 'img_' + String(i + 1).padStart(2, '0'), kind: 'image', available: true, mediaId: 'media' + i
}));
const post = { id, items };
const keys = items.map(m => m.key);
const first = keys[0], second = keys[1];

function setup(t, respond = () => ({ accepted: true })) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const requests = [];
  const queue = new SaverTransfers(async message => {
    requests.push(message);
    return respond(message);
  }, () => {});
  const status = () => queue.snapshot(id);
  const signal = (r, state, data) => queue.receive({ id, token: requests[r].token, state, ...data });
  const progress = (r, seq, loaded, total, phase = 'downloading', more) =>
    signal(r, 'busy', { seq, progress: { loaded, total, phase, ready: 0, ...more } });
  return { queue, requests, status, signal, progress };
}

test('acumula bytes reales, ignora avisos tardíos y conserva éxitos hasta acabar la última rápida', t => {
  const { queue, status, signal, requests, progress } = setup(t);
  assert.ok(queue.start(post, 'direct', [first]));
  assert.equal(queue.start(post, 'direct', [first]), false);
  assert.ok(queue.start(post, 'direct', [second]));
  assert.equal(queue.start(post, 'zip', keys), false);
  assert.equal(requests.length, 2);
  progress(0, 1, 80, 100);
  assert.equal(status().total, null);
  progress(1, 2, 135, 900);
  progress(1, 1, 0, 900);
  assert.equal(status().loaded, 215);
  assert.equal(status().total, 1000);
  assert.equal(status().text, 'Downloading 2 files');
  t.mock.timers.tick(180);
  assert.equal(status().text, 'Downloading 2 files');
  signal(0, 'ok', { bytes: 100 });
  progress(0, 3, 10, 100);
  signal(0, 'err', { text: 'evento tardío' });
  assert.equal(status().loaded, 235);
  assert.equal(status().text, '1 of 2 saved');
  t.mock.timers.tick(5100);
  assert.equal(status().state, 'busy');
  progress(1, 3, 900, 900, 'saving');
  assert.equal(status().loading, false);
  assert.equal(status().state, 'busy');
  signal(1, 'ok', { bytes: 900 });
  assert.equal(status().text, '2 files saved');
  t.mock.timers.tick(3200);
  assert.equal(status(), null);
});

test('entrega 30, falla en tres y reintenta solo esas tres en su carpeta original', t => {
  const { queue, requests, status, signal } = setup(t);
  assert.ok(queue.start(post, 'individual', [...keys].reverse()));
  const failed = [keys[2], keys[8], keys[24]];
  assert.equal(requests[0].key, 'individual');
  assert.deepEqual(requests[0].selection.map(e => e.key), keys);
  assert.equal(requests[0].count, 30);
  assert.equal(queue.start(post, 'direct', [first]), false);
  signal(0, 'ok', { itemKey: 'img_55' });
  for (const key of keys) {
    signal(0, failed.includes(key) ? 'err' : 'ok', { itemKey: key, bytes: 500 });
  }
  t.mock.timers.tick(30000);
  assert.equal(status().text, '27 saved · 3 failed');
  assert.ok(queue.retry(id));
  assert.equal(requests[1].key, 'individual');
  assert.equal(requests[1].id, id);
  assert.equal(requests[1].count, 30);
  assert.notEqual(requests[0].token, requests[1].token);
  assert.deepEqual(requests[1].selection.map(e => e.key), failed);
  signal(0, 'err', { itemKey: failed[0] });
  for (const key of failed) signal(1, 'ok', { itemKey: key, bytes: 500 });
  assert.equal(status().text, '3 files saved');
});

test('no inventa un total y un nuevo servidor sustituye los bytes del intento anterior', t => {
  const { queue, status, progress, signal } = setup(t);
  queue.start(post, 'direct', [first]);
  progress(0, 1, 1024, null);
  assert.equal(status().loaded, 1024);
  assert.equal(status().total, null);
  progress(0, 2, 80, 330);
  assert.equal(status().loaded, 80);
  assert.equal(status().total, 330);
  progress(0, 3, 330, 330, 'verifying');
  assert.equal(status().text, 'Verifying 01');
  assert.equal(status().state, 'busy');
  signal(0, 'ok', { bytes: 330, alternate: true });
  assert.match(status().text, /alternate version/);
});

test('el ZIP se valida, empaqueta y guarda sin confundir el 100 % con el éxito', t => {
  const { queue, status, requests, progress, signal } = setup(t);
  assert.equal(queue.start(post, 'zip', [first]), false);
  assert.equal(queue.start(post, 'individual', []), false);
  assert.equal(queue.start(post, 'individual', [first, first]), false);
  assert.equal(queue.start(post, 'individual', ['falta']), false);
  queue.start(post, 'zip', keys);
  progress(0, 1, 240, null, 'downloading', { ready: 7 });
  assert.equal(status().text, 'Collecting 7 of 30');
  assert.equal(status().rows.size, 0);
  progress(0, 2, 600, 600, 'zipping');
  assert.equal(status().text, 'Creating ZIP');
  progress(0, 3, 600, 600, 'saving');
  assert.equal(status().text, 'Saving ZIP');
  signal(0, 'err', { text: 'Cancelada' });
  assert.equal(status().state, 'err');
  assert.ok(queue.retry(id));
  assert.deepEqual(requests[1].selection, requests[0].selection);
  signal(1, 'ok');
  assert.equal(status().text, 'ZIP saved · 30 files');
  assert.equal(status().rows.size, 0);
});

test('aislamiento por publicación, fallo de arranque, reintento y limpieza de avisos', async t => {
  let n = 0;
  const { queue, status, signal } = setup(t, () => {
    if (!n++) throw Error('sin receptor');
    return { accepted: true };
  });
  queue.start(post, 'individual', [first, second]);
  await Promise.resolve();
  assert.equal(status().state, 'err');
  assert.ok(queue.retry(id));
  const other = { ...post, id: '9000000000000000001' };
  queue.start(other, 'direct', [second]);
  queue.clear(id);
  assert.equal(status().state, 'busy');
  signal(1, 'ok', { itemKey: first, bytes: 300 });
  signal(1, 'ok', { itemKey: second, bytes: 500 });
  assert.equal(status().state, 'ok');
  queue.clear(id);
  assert.equal(status().state, 'idle');
  assert.equal(status().rows.size, 2);
  t.mock.timers.tick(1400);
  assert.equal(status(), null);
  assert.equal(queue.snapshot(other.id).state, 'busy');
});

test('un resultado instantáneo no cancela el siguiente lote', t => {
  const { queue, status, signal } = setup(t);
  queue.start(post, 'direct', [first]);
  signal(0, 'ok', { bytes: 1234 });
  t.mock.timers.tick(170);
  assert.equal(status().state, 'ok');
  queue.start(post, 'individual', [second]);
  t.mock.timers.tick(4000);
  assert.equal(status().state, 'busy');
  signal(1, 'ok', { itemKey: second, bytes: 2345 });
  assert.equal(status().text, 'Photo 02 saved');
});

test('una segunda flecha pasa del primer resultado al nuevo estado sin avisar de reposo', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const requests = [];
  const q = new SaverTransfers(async payload => {
    requests.push(payload);
    return { accepted: true };
  }, key => {
    const text = q.snapshot(key)?.text ?? 'reposo';
    if (events.at(-1) !== text) events.push(text);
  });
  q.start(post, 'direct', [first]);
  q.receive({ id, state: 'ok', token: requests[0].token, bytes: 300 });
  q.start(post, 'direct', [second]);
  assert.deepEqual(events, ['Downloading 01', 'Photo 01 saved', 'Downloading 02']);
  t.mock.timers.tick(3200);
  assert.equal(q.snapshot(id).text, 'Downloading 02');
  q.receive({ id, state: 'ok', token: requests[1].token, bytes: 400 });
  t.mock.timers.tick(3100);
  assert.deepEqual(events.slice(3), ['Photo 02 saved', 'reposo']);
});

test('el aviso usa medidas del archivo guardado y la fila visible, también para el Live de la foto 07', t => {
  const { queue, status, signal } = setup(t);
  const cases = [
    ['video', 'video_1', 3840, 2160, 'Video saved · 3840 × 2160'],
    ['image', 'img_01', 1080, 1440, 'Photo saved · 1080 × 1440'],
    ['live', 'live_07', 960, 720, 'Live clip 08 saved · 960 × 720 · alternate version'],
    ['image', 'img_03', 900, 0, 'Photo 03 saved']
  ];
  cases.forEach(([kind, key, width, height, text], i) => {
    const before = i === 2 ? items.slice(0, 7) : i === 3 ? items.slice(0, 2) : [];
    const item = { key, kind, available: true, mediaId: 'm' + i, width: 99, height: 99 };
    assert.ok(queue.start({ id, items: [...before, item] }, 'direct', [key]));
    signal(i, 'ok', { width, height, text: key, alternate: i === 2 });
    assert.equal(status().text, text);
    assert.equal(status().detail, key);
  });
});

test('tras el éxito bloquea la misma flecha 1,4 s, incluso si se pulsa otra y se vuelve a la primera', t => {
  const { queue, requests, signal, status } = setup(t);
  assert.ok(queue.start(post, 'direct', [first]));
  signal(0, 'ok');
  t.mock.timers.tick(100);
  assert.equal(queue.start(post, 'direct', [first]), false);
  assert.ok(queue.start(post, 'direct', [second]));
  assert.deepEqual([...status().rows], [[first, 'ok'], [second, 'busy']]);
  signal(1, 'ok');
  t.mock.timers.tick(1299);
  assert.equal(queue.start(post, 'direct', [first]), false);
  t.mock.timers.tick(1);
  assert.equal(status().rows.has(first), false);
  assert.equal(status().rows.get(second), 'ok');
  assert.ok(queue.start(post, 'direct', [first]));
  assert.equal(queue.start(post, 'direct', [second]), false);
  assert.equal(requests.length, 3);
});

test('una imagen sustituida y otra publicación pueden usar la misma flecha de inmediato', t => {
  const { queue, signal } = setup(t);
  queue.start(post, 'direct', [first]);
  const changed = { id, items: [{ ...items[0], mediaId: 'nueva' }] };
  const previous = queue.snapshot(id, changed);
  assert.equal(previous.changed, true);
  assert.equal(previous.rows.size, 0);
  signal(0, 'ok');
  assert.ok(queue.start({ ...post, id: '9000000000000000001' }, 'direct', [first]));
  assert.equal(queue.snapshot(id, changed), null);
  assert.ok(queue.start(changed, 'direct', [first]));
});

test('Individual distingue las filas en cola, activas, guardadas y fallidas de las que no se eligieron', t => {
  const { queue, status, signal } = setup(t);
  queue.start(post, 'individual', [second, keys[3]]);
  assert.deepEqual([...status().rows], [[second, 'queued'], [keys[3], 'queued']]);
  signal(0, 'busy', { itemKey: second, seq: 1, progress: { loaded: 4, total: 10, phase: 'downloading' } });
  assert.deepEqual([...status().rows], [[second, 'busy'], [keys[3], 'queued']]);
  signal(0, 'ok', { itemKey: second, bytes: 10 });
  signal(0, 'err', { itemKey: keys[3], text: 'Falló la red' });
  assert.deepEqual([...status().rows], [[second, 'ok'], [keys[3], 'err']]);
  assert.ok(queue.retry(id));
  assert.deepEqual([...status().rows], [[second, 'ok'], [keys[3], 'queued']]);
  signal(1, 'ok', { itemKey: keys[3], width: 720, height: 960 });
  assert.equal(status().text, 'Photo 04 saved · 720 × 960');
  assert.equal(queue.start(post, 'direct', [keys[3]]), false);
});

test('descartar un error parcial no habilita la flecha ya guardada durante el plazo de doble clic', t => {
  const { queue, status, signal } = setup(t);
  queue.start(post, 'individual', [first, second]);
  signal(0, 'err', { itemKey: second });
  signal(0, 'ok', { itemKey: first });
  queue.clear(id);
  assert.deepEqual([...status().rows], [[first, 'ok']]);
  assert.equal(queue.start(post, 'direct', [first]), false);
  assert.ok(queue.start(post, 'direct', [second]));
  t.mock.timers.tick(1400);
  assert.ok(queue.start(post, 'direct', [first]));
});

test('guardar de nuevo mediante Individual renueva el plazo de esa misma fila', t => {
  const { queue, signal, status } = setup(t);
  queue.start(post, 'direct', [first]);
  signal(0, 'ok');
  queue.clear(id);
  t.mock.timers.tick(900);
  queue.start(post, 'individual', [first]);
  signal(1, 'ok', { itemKey: first });
  t.mock.timers.tick(500);
  assert.equal(status().rows.get(first), 'ok');
  assert.equal(queue.start(post, 'direct', [first]), false);
  t.mock.timers.tick(900);
  assert.ok(queue.start(post, 'direct', [first]));
});

test('un ZIP rápido deja visible el bloqueo previo sin marcar sus entradas como descargas sueltas', t => {
  const { queue, signal, status } = setup(t);
  queue.start(post, 'direct', [first]);
  signal(0, 'ok');
  t.mock.timers.tick(300);
  assert.ok(queue.start(post, 'zip', keys));
  assert.equal(status().rows.size, 0);
  t.mock.timers.tick(400);
  signal(1, 'ok');
  assert.equal(status().text, 'ZIP saved · 30 files');
  assert.deepEqual([...status().rows], [[first, 'ok']]);
  assert.equal(queue.start(post, 'direct', [first]), false);
  t.mock.timers.tick(700);
  assert.equal(status().rows.size, 0);
  assert.ok(queue.start(post, 'direct', [first]));
});

test('si aparece un Live antes de una imagen, el aviso y su reintento siguen la nueva posición', t => {
  const { queue, signal, requests, status } = setup(t);
  const old = { id, items: items.slice(0, 2) };
  const live = { key: 'live_01', kind: 'live', available: true, mediaId: 'live1' };
  const current = { id, items: [items[0], live, items[1]] };
  queue.start(old, 'direct', [second]);
  assert.equal(queue.snapshot(id, current).text, 'Downloading 03');
  signal(0, 'err');
  assert.equal(queue.snapshot(id, current).text, 'File 03 failed');
  assert.ok(queue.retry(id, current));
  assert.deepEqual(requests[1].selection, requests[0].selection);
  assert.equal(requests[1].count, 3);
  assert.equal(status().text, 'Downloading 03');
  signal(1, 'ok', { width: 600, height: 800 });
  assert.equal(status().text, 'Photo 03 saved · 600 × 800');
});

test('al reabrir una lista ampliada se conserva el nuevo recuento al reintentar una directa', t => {
  const { queue, requests, signal } = setup(t);
  const old = { id, items: items.slice(0, 4) };
  const longer = { id, items: items.slice(0, 5) };
  queue.start(old, 'direct', [first]);
  queue.start(longer, 'direct', [keys[4]]);
  signal(0, 'ok', { bytes: 1024 });
  signal(1, 'err', { text: 'Interrumpida' });
  assert.ok(queue.retry(id));
  assert.deepEqual(requests.map(r => r.count), [4, 5, 5]);
  assert.deepEqual(requests[2].selection, requests[1].selection);
  signal(2, 'err', { text: 'Sin datos' });
  assert.ok(queue.retry(id, post));
  assert.equal(requests[3].count, post.items.length);
});

test('una nota alterada impide repetir un ZIP con otras fotos o elementos no disponibles', t => {
  const { queue, requests, signal } = setup(t);
  queue.start(post, 'zip', keys);
  signal(0, 'err', { text: 'Interrumpida' });
  for (const changed of [
    items.slice(1),
    [{ ...items[0], available: false }, ...items.slice(1)],
    [{ ...items[0], mediaId: 'reemplazo' }, ...items.slice(1)]
  ]) {
    const current = { id, items: changed };
    assert.equal(queue.snapshot(id, current).stale, true);
    assert.equal(queue.retry(id, current), false);
    assert.equal(requests.length, 1);
  }
  assert.ok(queue.retry(id, post));
  assert.deepEqual(requests[1].selection, requests[0].selection);
});

test('una selección obsoleta pide revisar la lista y no envía el mismo pedido a ciegas', async t => {
  const { queue, status, requests } = setup(t, () => ({ error: 'Desactualizada', stale: true }));
  queue.start(post, 'individual', [first]);
  await Promise.resolve();
  assert.equal(status().stale, true);
  assert.match(status().text, /Reopen the panel/);
  assert.equal(queue.retry(id), false);
  assert.equal(requests.length, 1);
});
