import test from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../download/check.js';

// Cajas ISO BMFF sintéticas. Prueban el lector de la estructura, no el decodificador.
function box(type, ...fields) {
  const header = Buffer.alloc(8);
  const bytes = Buffer.concat([header, ...fields]);
  bytes.writeUInt32BE(bytes.length);
  bytes.write(type, 4, 'ascii');
  return bytes;
}

function track(type, width = 0, height = 0) {
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(width * 65536, 76);
  tkhd.writeUInt32BE(height * 65536, 80);
  const handler = box('hdlr', Buffer.alloc(8), Buffer.from(type), Buffer.alloc(12));
  const entry = type === 'vide' ? box('avc1', Buffer.alloc(78)) : box('mp4a', Buffer.alloc(28));
  const stsd = box('stsd', Buffer.from([0, 0, 0, 0, 0, 0, 0, 1]), entry);
  const media = box('mdia', handler, box('minf', box('stbl', stsd)));
  return box('trak', box('tkhd', tkhd), media);
}

const ftyp = box('ftyp', Buffer.from('isom'), Buffer.alloc(4), Buffer.from('mp42'));
const mdat = box('mdat', Buffer.alloc(128));
const audio = track('soun');
const video = track('vide', 2160, 3840);
const movie = box('moov', audio, video);
const film = new Blob([ftyp, mdat, movie]);

test('descarta muestras cifradas y tablas sin descripciones de códec', async () => {
  for (const [fourcc, protectedType] of [['mp4a', 'enca'], ['avc1', 'encv']]) {
    const encrypted = Buffer.from(movie);
    encrypted.write(protectedType, encrypted.indexOf(fourcc));
    await assert.rejects(verify(new Blob([ftyp, mdat, encrypted]), {}, 'video'));
  }
  const incomplete = Buffer.from(movie);
  incomplete.writeUInt32BE(0, incomplete.indexOf('stsd') + 8);
  await assert.rejects(verify(new Blob([ftyp, mdat, incomplete]), {}, 'video'));
});

test('MP4 con moov al final y audio primero conserva las dimensiones del video', async () => {
  const spec = { width: 2160, height: 3840, size: film.size };
  assert.deepEqual(await verify(film, spec, 'video'), {
    width: 2160, height: 3840, sound: true, ext: 'mp4'
  });
});

test('lee cajas de 64 bits y mdat que ocupa el resto del archivo', async () => {
  const large = Buffer.alloc(16);
  large.writeUInt32BE(1);
  large.write('mdat', 4);
  large.writeBigUInt64BE(144n, 8);
  const extended = new Blob([ftyp, large, Buffer.alloc(128), movie]);
  assert.equal((await verify(extended, {}, 'video')).width, 2160);
  const rest = Buffer.from(mdat);
  rest.writeUInt32BE(0);
  assert.equal((await verify(new Blob([ftyp, movie, rest]), {}, 'video')).height, 3840);
});

test('el clip de una Live Photo puede carecer de audio, el video normal no', async () => {
  const silent = new Blob([ftyp, box('moov', video), mdat]);
  assert.equal((await verify(silent, {}, 'live')).sound, false);
  await assert.rejects(verify(silent, {}, 'video'));
  await assert.rejects(verify(new Blob([ftyp, box('moov', audio), mdat]), {}, 'live'));
});

test('la variante debe coincidir con el tamaño y la resolución anunciados', async () => {
  await assert.rejects(verify(film, { size: film.size + 1 }, 'video'));
  await assert.rejects(verify(film, { width: 1080, height: 1920 }, 'video'));
  await assert.rejects(verify(film, { width: 3840, height: 2160 }, 'video'));
  await assert.rejects(verify(film, { height: 2160 }, 'video'));
});

test('exige formato de archivo y descripción de muestras en ambas pistas', async () => {
  await assert.rejects(verify(new Blob([box('ftyp'), movie, mdat]), {}, 'video'));
  for (const stream of [audio, video]) {
    const trackWithoutDescription = Buffer.from(stream);
    trackWithoutDescription.write('free', stream.indexOf('stsd'));
    const other = stream === video ? audio : video;
    const bad = new Blob([ftyp, box('moov', other, trackWithoutDescription), mdat]);
    await assert.rejects(verify(bad, {}, 'video'));
  }
});

test('rechaza cabeceras truncadas, datos vacíos y cajas incompletas', async () => {
  for (const bad of [
    film.slice(0, 7), film.slice(0, -1), new Blob([ftyp, movie, box('mdat')]),
    new Blob([ftyp, mdat, box('moov', audio, video.subarray(0, -1))]),
    new Blob([ftyp, movie, mdat, Buffer.alloc(3)])
  ]) await assert.rejects(verify(bad, {}, 'video'));
});

test('el tipo MIME no basta ante HTML o un JPEG truncado', async () => {
  const html = new Blob(['<html>login</html>'], { type: 'video/mp4' });
  await assert.rejects(verify(html, {}, 'video'));
  await assert.rejects(verify(html, {}, 'image'), /does not match/);
  const broken = new Blob([Buffer.from([0xff, 0xd8, 0xff, 0x00])], { type: 'image/jpeg' });
  await assert.rejects(verify(broken, {}, 'image'), /does not match/);
});
