import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readPost } from '../core/read.js';
import { catalog, describe } from '../core/catalog.js';

const id = '7612345678901234567';
const cdn = 'https://p3-pc-sign.douyinpic.com/tos-cn-i-test/';
const stream = 'https://v3-dy-o.zjcdn.com/example/video/tos/sample';
const rate = uri => ({ uri, format: 'mp4', playAddr: [{ src: stream }] });
const photo = uri => ({ uri: 'tos-cn-i-test/' + uri, urlList: [cdn + uri + '~tplv-dy-aweme-images:q75.jpeg?q=1'] });

// Ejecutar readPost sin el ámbito del módulo, igual que al inyectarla en la página.
function extract(fields, html = false) {
  const detail = { awemeId: id, desc: 'Una sola cabecera', ...fields };
  const element = { __reactFiber$test: { memoizedProps: { item: detail } } };
  const row = '9:' + JSON.stringify([null, null, null, { aweme: { detail } }]) + '\n';
  const document = {
    querySelectorAll: () => html ? [] : [element],
    scripts: html ? [{ textContent: 'self.__pace_f.push(' + JSON.stringify([1, row]) + ');' }] : []
  };
  const location = { href: 'https://www.douyin.com/' + (fields.images ? 'note/' : 'video/') + id };
  const post = runInNewContext('(' + readPost.toString() + ')(id)', { document, location, id });
  return catalog(structuredClone(post));
}

test('30 fotos conservan la clave exacta de cada URI al leer HTML y página montada', () => {
  const keys = Array.from({ length: 30 }, (_, i) => 'oXyZ8123456789012345678901234567890' + i);
  const images = keys.map(photo);
  for (const html of [true, false]) {
    const result = extract({ images }, html);
    const view = describe(result);
    assert.equal(view.id, id);
    assert.deepEqual(view.items.map(item => item.mediaId), keys);
    assert.equal(view.items[29].key, 'img_30');
    assert.ok(view.items.every(item => item.available && item.label === 'JPG' && !('choices' in item)));
    assert.equal(result.items[0].choices[0].urls[0], images[0].urlList[0]);
  }
});

test('foto y Live conservan su propio ID aunque compartan miniatura y posición', () => {
  const clip = 'v0liveTest67';
  const images = [{ ...photo('oKey_A-B'), video: { uri: clip, playAddr: [stream] } }];
  const [still, live] = describe(extract({ images, video: { uri: 'music' } })).items;
  assert.deepEqual([still.mediaId, live.mediaId], ['oKey_A-B', clip]);
  assert.deepEqual([still.key, live.key], ['img_01', 'live_01']);
  assert.equal(still.preview, live.preview);
  assert.equal(live.available, true);
});

test('el ID de video es independiente del ID de publicación, la calidad y el archivo', () => {
  const uri = 'v0Test09';
  const video = { uri, bitRateList: [rate('vOtraPista'), rate(uri), { ...rate(uri), width: 1920, height: 1080 }] };
  const [item] = extract({ video }).items;
  assert.equal(item.mediaId, uri);
  assert.equal(item.key, 'video_' + id);
  assert.equal(item.choices.length, 2);
  assert.equal(item.choices[0].width, 1920);
  assert.equal(item.choices[0].urls[0], stream);
});

test('sin URI de foto, la clave se reconoce en rutas de imagen válidas sin exponer la consulta', () => {
  const names = ['oImg01', 'oImg02', '000123456789012345678901234567890'];
  const images = names.map((name, i) => ({
    uri: '$undefined',
    urlList: [cdn + name + '~tplv-dy-aweme-images' + (i === 1 ? '-v2' : '') + ':q75.webp?secret=omit']
  }));
  assert.deepEqual(describe(extract({ images })).items.map(x => x.mediaId), names);
});

test('no se muestra un ID inventado, una URL firmada ni el ID del post', () => {
  const images = [undefined, id, '$undefined', 'x'.repeat(129), 'https://example.org/abc?signature=omit', '<img>', 123]
    .map(uri => ({ uri, urlList: [cdn + 'image.jpeg?token=omit'] }));
  images.push({ urlList: [cdn + id + '~tplv-dy-aweme-images:q75.jpeg'] });
  images.push({ urlList: ['https://example.org/token~tplv-dy-aweme-images:q75.jpeg'] });
  const view = describe(extract({ images }));
  assert.ok(view.items.every(x => x.mediaId === ''));
  assert.equal(view.items[0].available, true);
  assert.equal(view.items.at(-1).available, false);
});

test('sin URI de video, solo se usa una clave unívoca entre las variantes reproducibles', () => {
  const read = (...bitRateList) => describe(extract({ video: { bitRateList } })).items[0].mediaId;
  assert.equal(read(rate('vA'), rate('vA'), { ...rate('vB'), playerAccessKey: 'restricted' }), 'vA');
  assert.equal(read(rate('vA'), rate('vB')), '');
  assert.equal(read(rate('$undefined'), rate(id)), '');
});
