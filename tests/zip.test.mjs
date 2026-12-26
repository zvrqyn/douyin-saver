import test from 'node:test';
import assert from 'node:assert/strict';
import { zip } from '../download/zip.js';

const entry = (name, content = '') => ({ name, blob: new Blob([content]) });

test('ZIP STORE conserva orden, nombres, datos, hora DOS, CRC y offsets', async () => {
  const files = [entry('照相_01_日本語.jpg', '123456789'), entry('vídeo 🎞.mp4')];
  const start = Date.now();
  const archive = await zip(files);
  assert.equal(archive.type, 'application/zip');
  const bytes = Buffer.from(await archive.arrayBuffer());
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.equal(bytes.readUInt16LE(end + 8), files.length);
  assert.equal(bytes.readUInt16LE(end + 10), files.length);
  let central = bytes.readUInt32LE(end + 16);
  assert.equal(central + bytes.readUInt32LE(end + 12), end);

  let offset = 0;
  for (const { name, blob } of files) {
    assert.equal(bytes.readUInt32LE(central), 0x02014b50);
    assert.equal(bytes.readUInt32LE(central + 42), offset);
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50);
    assert.deepEqual(bytes.subarray(central + 6, central + 32), bytes.subarray(offset + 4, offset + 30));
    assert.equal(bytes.readUInt16LE(offset + 6), 0x0800);
    assert.equal(bytes.readUInt16LE(offset + 8), 0);
    const time = bytes.readUInt16LE(offset + 10);
    const date = bytes.readUInt16LE(offset + 12);
    const timestamp = new Date(1980 + (date >>> 9), ((date >>> 5) & 15) - 1, date & 31,
      time >>> 11, (time >>> 5) & 63, (time & 31) * 2).getTime();
    assert.ok(timestamp <= Date.now() && timestamp > start - 2000);
    assert.equal(bytes.readUInt32LE(offset + 14), blob.size ? 0xcbf43926 : 0);
    assert.equal(bytes.readUInt32LE(offset + 18), blob.size);
    assert.equal(bytes.readUInt32LE(offset + 22), blob.size);
    const len = bytes.readUInt16LE(offset + 26);
    assert.equal(len, Buffer.byteLength(name));
    assert.equal(bytes.toString('utf8', central + 46, central + 46 + len), name);
    assert.equal(bytes.toString('utf8', offset + 30, offset + 30 + len), name);
    offset += 30 + len;
    assert.deepEqual(bytes.subarray(offset, offset + blob.size), Buffer.from(await blob.arrayBuffer()));
    offset += blob.size;
    central += 46 + len;
  }
  assert.equal(offset, bytes.readUInt32LE(end + 16));
  assert.equal(central, end);
});

test('el cálculo incremental mantiene el CRC entre fragmentos', async () => {
  class Chunks extends Blob {
    arrayBuffer() { assert.fail('No se debe copiar el vídeo entero a la memoria de JS'); }
    stream() {
      return new ReadableStream({
        start(controller) {
          for (const chunk of ['12', '3456', '789']) controller.enqueue(Buffer.from(chunk));
          controller.close();
        },
      });
    }
  }
  const archive = await zip([{ name: 'clip.mp4', blob: new Chunks(['123456789']) }]);
  assert.equal(Buffer.from(await archive.arrayBuffer()).readUInt32LE(14), 0xcbf43926);
});

test('rechaza entradas incompletas y errores de lectura en lugar de emitir un ZIP parcial', async () => {
  await assert.rejects(zip([]), /No files/);
  await assert.rejects(zip([entry('1.jpg'), { name: '2.jpg' }]), /A file is missing/);
  class Short extends Blob { stream() { return new Blob([]).stream(); } }
  class Broken extends Blob {
    stream() { return new ReadableStream({ start(c) { c.error(new Error('error')); } }); }
  }
  await assert.rejects(zip([{ name: '1.jpg', blob: new Short(['x']) }]), /incomplete/);
  await assert.rejects(zip([{ name: '1.jpg', blob: new Broken(['x']) }]), /Could not read/);
});

test('rechaza rutas, nombres de dispositivo, caracteres no válidos y colisiones', async () => {
  for (const name of ['', '..', '../x', '/x', 'a\\b', 'C:x', 'a.', 'b ', 'x|y', 'a\0', 'a\nb',
    'x\u202ez', '\ud800', 'con.jpg', 'CoM1', 'Lpt¹.tar.gz', 'nul .png', '照'.repeat(86)]) {
    await assert.rejects(zip([entry(name)]), /filename/);
  }
  await assert.rejects(zip([entry('Á.JPG'), entry('a\u0301.jpg')]), /Duplicate/);
});

test('comprueba el número y el tamaño total de entradas antes de leer los datos', async () => {
  await assert.rejects(zip(new Array(0xffff)), /Too many/);
  class Huge extends Blob {
    get size() { return 0x7fffffff; }
    stream() { assert.fail('No se debe iniciar la lectura si el ZIP no cabe'); }
  }
  const blob = new Huge();
  await assert.rejects(zip([{ name: '1', blob }, { name: '2', blob }]), /4 GiB/);
});
