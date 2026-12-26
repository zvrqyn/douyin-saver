import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readPost } from '../core/read.js';
import { catalog } from '../core/catalog.js';

const id = '7612345678901234567';
const photo = 'https://p3-pc-sign.douyinpic.com/tos/Foto01.jpeg';
const stream = 'https://v3-dy-o.zjcdn.com/example/video/tos/clip';
const rate = (uri, fields) => ({ uri, format: 'mp4', playAddr: [{ src: stream }], ...fields });
const note = (video, urlList = []) => ({ awemeId: id, images: [{ uri: 'tos/Foto01', urlList, video }] });
const movie = video => ({ awemeId: id, video });

// Igual que en la inyección, el lector solo dispone de su propio código y de la página.
function read(props, ...rows) {
  const element = { __reactFiber$test: { memoizedProps: props } };
  const payload = rows.map((detail, i) =>
    i + ':' + JSON.stringify([null, null, null, { aweme: { detail } }]) + '\n').join('');
  const document = {
    querySelectorAll: () => [element],
    scripts: [{ textContent: 'self.__pace_f.push(' + JSON.stringify([1, payload]) + ');' }]
  };
  const location = { href: 'https://www.douyin.com/?modal_id=' + id };
  return structuredClone(runInNewContext('(' + readPost.toString() + ')(id)', { document, location, id }));
}

test('Live con $undefined elige solo las calidades MP4 libres de la única URI elegible', () => {
  const uri = '00Live_A';
  const bitRateList = [
    rate('privado', { playerAccessKey: 'clave' }), rate('oferta', { gearName: 'PAY_4k' }),
    rate('premium', { gearName: 'vip_hd' }), rate('otraPista', { format: 'dash' }),
    rate('sinEnlace', { playAddr: [] }), rate(undefined), rate('$undefined'),
    rate(uri, { playerAccessKey: '$undefined' }),
    rate(uri, { format: undefined, videoFormat: 'mp4', playAddr: [stream + '?b=2'] })
  ];
  const item = note({ uri: '$undefined', bitRateList }, [photo]);
  for (const data of [read({ item }), read({}, item)]) {
    const [still, live] = catalog(data).items;
    assert.equal(still.mediaId, 'Foto01');
    assert.equal(live.mediaId, uri);
    assert.deepEqual(live.choices.map(choice => choice.urls), [[stream], [stream + '?b=2']]);
  }
});

test('dos URI distintas no identifican un Live, aunque termine igual la ruta', () => {
  for (const uri of ['$undefined', undefined]) {
    for (const pair of [['A', 'B'], ['uno/clip', 'dos/clip']]) {
      const item = note({ uri, bitRateList: pair.map(key => rate(key)) }, [photo]);
      const live = catalog(read({ item })).items[1];
      assert.equal(live.mediaId, '');
      assert.deepEqual(live.choices, []);
    }
  }
});

test('una URI explícita exige coincidencia exacta y las ofertas bloqueadas no habilitan playAddr', () => {
  for (const video of [
    { uri: 'uno/clip', bitRateList: [rate('dos/clip')] },
    { uri: '$undefined', playAddr: [stream], bitRateList: [
      rate('clip', { playerAccessKey: 'clave' }), rate('clip', { gearName: 'pay_hd' })
    ] },
    { uri: 'clip', gearName: 'VIP_hd', playAddr: [stream] },
    { uri: 'clip', playerAccessKey: 'clave', playAddr: [stream] },
    { uri: '$undefined', playerAccessKey: 'clave', bitRateList: [rate('clip')] }
  ]) {
    assert.deepEqual(catalog(read({ item: note(video, [photo]) })).items[1].choices, []);
  }
});

test('sin enlaces en React se toma una sola nota del HTML con el ID exacto', () => {
  const item = { ...note(null, ['', '$undefined']), desc: 'React', video: { playAddr: [stream] } };
  const other = { ...note(null, [photo]), awemeId: id + '0', desc: id };
  const detail = { awemeId: id, desc: 'HTML', images: [{ uri: 'tos/A' }, { uri: 'tos/B', urlList: [photo] }] };
  const data = read({ item }, other, note(), detail);
  assert.deepEqual(data, read({}, detail));
  assert.equal(data.title, 'HTML');
  assert.equal(data.video, null);
  assert.deepEqual(data.images.map(image => image.mediaId), ['A', 'B']);
});

test('una portada sin reproducción permite otra prop de React o el vídeo del HTML', () => {
  const awemeInfo = movie({ cover: photo, bitRateList: [rate('clip', { playAddr: [] })] });
  const item = movie({ uri: 'clip', playAddr: [stream] });
  const html = movie({ uri: 'clip', playAddr: [stream + '?html'] });
  assert.deepEqual(read({ awemeInfo, item }, html), read({ item }));
  assert.deepEqual(read({ awemeInfo }, html), read({}, html));
});

test('el video sin listas pobladas queda en espera hasta que llega su dirección', () => {
  for (const fields of [{}, { playAddr: [] }, { bitRateList: [] }, { bitRateList: [], playAddr: [] }]) {
    const item = movie({ uri: 'clip', cover: photo, ...fields });
    assert.equal(read({ item }), null);
    assert.equal(read({}, item), null);
    item.video.playAddr = [stream];
    assert.deepEqual(catalog(read({ item })).items[0].choices[0].urls, [stream]);
  }
});

test('las listas vacías permiten otra lectura completa sin mezclar la portada ni habilitar ofertas bloqueadas', () => {
  const awemeInfo = movie({ uri: 'clip', cover: photo, bitRateList: [], playAddr: [] });
  const item = movie({ uri: 'clip', bitRateList: [rate('clip')] });
  const other = { ...item, awemeId: id + '0' };
  assert.equal(read({ awemeInfo }, other), null);
  assert.deepEqual(read({ awemeInfo, item }), read({ item }));
  assert.deepEqual(read({ awemeInfo }, item), read({}, item));
  const blocked = movie({ uri: 'clip', playerAccessKey: 'clave', playAddr: [stream] });
  assert.deepEqual(catalog(read({ awemeInfo }, blocked)).items[0].choices, []);
});

test('una nota pendiente no activa la pista del pase al encontrarla en otra prop', () => {
  const item = note();
  const videoInfo = movie({ uri: 'musica', playAddr: [stream] });
  const detail = note(null, [photo]);
  assert.deepEqual(read({ item, videoInfo }, detail), read({}, detail));
  assert.deepEqual(read({ awemeInfo: movie({ playAddr: [] }), item, videoInfo }, detail), read({}, detail));
  assert.deepEqual(read({ item, videoInfo }), read({ item }));
});

test('las referencias repetidas de React se leen una vez y permiten buscar otra lectura', () => {
  let reads = 0;
  const item = { awemeId: id, images: [{ get urlList() { reads++; return []; } }] };
  const data = read({ awemeInfo: item, item, aweme: { detail: item } }, note(null, [photo]));
  assert.equal(reads, 1);
  assert.deepEqual(data.images[0].urls, [photo]);
});

test('un solo enlace de foto, Live o vídeo conserva toda la lectura de React', () => {
  for (const item of [
    { awemeId: id, images: [{}, { urlList: [photo] }] },
    note({ uri: '$undefined', bitRateList: [rate('clip')] }),
    movie({ playAddr: [stream] })
  ]) {
    const html = { ...item, desc: 'Otra lectura', images: [{ urlList: [photo + '?html'] }] };
    assert.deepEqual(read({ item }, html), read({ item }));
  }
});

test('sin alternativas válidas devuelve la primera lectura incompleta del mismo ID', () => {
  const other = { ...note(null, [photo]), awemeId: id + '0' };
  const item = { ...note(), desc: 'Pendiente' };
  assert.equal(read({ item }, other, note()).title, 'Pendiente');
  assert.equal(read({ item: other }, other), null);
  const pending = movie({ uri: 'clip', bitRateList: [rate('clip', { width: 960, playAddr: [] })] });
  assert.equal(read({ item: pending }).video.variants[0].width, 960);
});

test('el límite de la galería se mantiene aunque el HTML incluya una lectura más corta', () => {
  const item = { awemeId: id, images: Array(201).fill({}) };
  assert.deepEqual(read({ item }, note(null, [photo])), { excessive: true });
});
