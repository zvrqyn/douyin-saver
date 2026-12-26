import test from 'node:test';
import assert from 'node:assert/strict';
import '../core/route.js';
import { catalog, describe, mediaURL } from '../core/catalog.js';
import { readPost } from '../core/read.js';

const id = '9000000000000000009';
const site = 'https://www.douyin.com';
const photo = 'https://p3-pc-sign.douyinpic.com/tos-cn-i-0/photo~tplv-dy-aweme-images:q75.';
const video = 'https://v3-dy-o.zjcdn.com/example/video/tos/sample';
const base = { width: 1920, height: 1080, fps: 30, rate: 4000000, same: true, format: 'mp4', urls: [video] };

test('el enrutado preserva los 19 dígitos y da prioridad al modal', () => {
  for (const kind of ['video', 'note']) {
    assert.deepEqual(saverRoute(site + '/' + kind + '/' + id + '/?ref=1'), { kind, id });
  }
  for (const field of ['modal_id', 'aweme_id']) {
    assert.deepEqual(saverRoute(site + '/video/9000000000000000001?' + field + '=' + id), { kind: 'post', id });
  }
  assert.equal(saverRoute(site + '/user/abc?showSubTab=video').kind, 'profile');
  assert.equal(saverRoute(site + '/note/' + id + 'abc').id, undefined);
  assert.equal(saverRoute(site + '/?modal_id=5e+20').id, undefined);
  assert.equal(saverRoute('https://www.douyin.com.ejemplo.com/note/' + id), null);
  assert.equal(saverRoute(undefined), null);
});

test('los orígenes y las URL de reproducción se validan sin reescribir la consulta', () => {
  assert.equal(mediaURL(video, false), true);
  assert.equal(mediaURL(photo + 'jpeg', true), true);
  for (const link of [video.replace('https:', 'http:'), video.replace('com/', 'com.test/'),
    video.replace('com/', 'com:8443/'), video.replace('//', '//persona@'), video + '?watermark=1',
    video + '?wm=0&wm=1', video.replace('/video/', '/audio/'), 'data:image/png,abc']) {
    assert.equal(mediaURL(link, false), false);
  }
  assert.equal(mediaURL(photo.replace('aweme-images', 'water-v2') + 'jpeg', true), false);
  assert.equal(mediaURL(video, true), false);
});

test('MP4 con más píxeles y fps precede al de mayor tasa, a DASH y a las vistas no disponibles', () => {
  const big = { ...base, width: 3840, height: 2160, rate: 2000000 };
  const best = { ...big, fps: 60, rate: 1500000, urls: [video + '?a=%2F&z=1', video] };
  const variants = [base, { ...best, format: 'dash' }, { ...best, name: 'pay_test' },
    { ...best, same: false }, big, { ...best, rate: 1000000 }, best];
  const result = catalog({ id, images: [], video: { variants, covers: [] } });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].choices.length, 4);
  assert.equal(result.items[0].choices[0].urls[0], best.urls[0]);
  const item = describe(result).items[0];
  assert.equal(item.info, '3840 × 2160 · 60 fps');
  assert.equal(item.choices, undefined);
});

test('la galería mantiene índices, clip y URL firmada, y descarta la pista de fondo', () => {
  const urls = ['webp', 'jpeg'].map(ext => photo + ext + '?a=%2F&b=2');
  const clip = { variants: [base] };
  const post = catalog({ id, images: [{ urls }, { urls, motion: clip }], video: clip });
  assert.deepEqual(post.items.map(m => m.key), ['img_01', 'img_02', 'live_02']);
  assert.equal(post.items[0].choices[0].urls[0], urls[1]);
  assert.equal(post.items[1].preview, urls[0]);
  assert.equal(post.items[2].kind, 'live');
  const unavailable = describe(catalog({ id, images: [{ urls: [] }] }));
  assert.equal(unavailable.items[0].available, false);
});

test('el lector elige el ID exacto y descarta variantes que requieren claves', t => {
  const page = { awemeId: id, desc: '<img>', video: { uri: 'x', bitRateList: [
    { uri: 'x', playAddr: [{ src: video }], format: 'mp4', playerAccessKey: '' },
    { uri: 'x', playAddr: [{ src: video }], format: 'mp4', playerAccessKey: 'restringido' }
  ] } };
  const el = { __reactFiber$demo: { memoizedProps: { item: { ...page, awemeId: '1234567' } },
    return: { memoizedProps: { awemeInfo: page } } } };
  globalThis.location = { href: site + '/note/' + id };
  globalThis.document = { querySelectorAll: () => [el], scripts: [] };
  t.after(() => { delete globalThis.document; delete globalThis.location; });
  const data = readPost(id);
  assert.equal(data.video.variants.length, 1);
  assert.equal(data.title, '<img>');
  assert.equal(readPost('55555555'), null);
  assert.equal(JSON.stringify(data).includes('playerAccessKey'), false);
});

test('la nota del HTML se lee como datos, sin ejecutar código en línea', t => {
  const detail = { awemeId: id, images: [{ urlList: [photo + 'jpeg'], video: '$undefined' }] };
  const row = '7:' + JSON.stringify([null, null, null, { aweme: { detail } }]) + '\n';
  const valid = 'self.__pace_f.push(' + JSON.stringify([1, row]) + ');';
  globalThis.location = { href: site + '/note/' + id };
  globalThis.document = { querySelectorAll: () => [], scripts: [
    { textContent: valid + 'throw Error()' }, { textContent: valid }
  ] };
  t.after(() => { delete globalThis.document; delete globalThis.location; });
  const post = readPost(id);
  assert.equal(post.images.length, 1);
  assert.equal(post.images[0].motion, null);
  assert.equal(post.video, null);
});
