// ZIP32 STORE. Las fotos y los vídeos ya vienen comprimidos.
// Estructuras locales, directorio y cierre según PKWARE APPNOTE 4.3.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) {
    value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  return value;
});

async function crc32(blob) {
  const reader = blob.stream().getReader();
  let crc = 0xffffffff;
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      for (let i = 0; i < value.length; i++) {
        crc = (crc >>> 8) ^ crcTable[(crc ^ value[i]) & 255];
      }
    }
  } catch (cause) {
    throw new Error('Could not read a file for the ZIP.', { cause });
  } finally {
    reader.releaseLock();
  }
  if (bytes !== blob.size) throw new Error('A file in the ZIP is incomplete.');
  return (crc ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();
const forbidden = /[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u;
const device = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i;

function prepare(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('No files to add to the ZIP.');
  if (entries.length >= 0xffff) throw new Error('Too many files for ZIP32.');

  const files = [];
  const names = new Set();
  let size = 22; // registro final del directorio
  for (const entry of entries) {
    const { name, blob } = entry ?? {};
    if (!(blob instanceof Blob)) throw new Error('A file is missing from the ZIP.');
    if (typeof name !== 'string' || !name || name.length > 255 || name !== name.trim()
      || name.endsWith('.') || forbidden.test(name) || device.test(name)) {
      throw new Error('Invalid filename for the ZIP.');
    }
    const key = name.normalize('NFC').toUpperCase();
    if (names.has(key)) throw new Error('Duplicate filenames in the ZIP.');
    names.add(key);
    const encoded = encoder.encode(name);
    if (encoded.length > 255) throw new Error('The filename is too long for the ZIP.');

    // Se comprueba el tamaño final antes de leer el primer Blob. No se usa ZIP64.
    size += 30 + 46 + 2 * encoded.length + blob.size;
    if (size >= 0xffffffff) throw new Error('The ZIP exceeds the 4 GiB limit. Download the files separately.');
    files.push({ encoded, blob });
  }
  return files;
}

function dosTimestamp(now) {
  const year = Math.max(1980, Math.min(2107, now.getFullYear()));
  const date = ((year - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  return { date, time };
}

/** @param {{name: string, blob: Blob}[]} entries */
export async function zip(entries) {
  const files = prepare(entries);
  const { date, time } = dosTimestamp(new Date());
  const parts = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;

  for (const { encoded, blob } of files) {
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nombres UTF-8
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, await crc32(blob), true);
    local.setUint32(18, blob.size, true);
    local.setUint32(22, blob.size, true);
    local.setUint16(26, encoded.length, true);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    // Desde la versión necesaria hasta el tamaño del campo extra, ambas cabeceras coinciden.
    new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    central.setUint32(42, offset, true);

    parts.push(local, encoded, blob);
    directory.push(central, encoded);
    offset += local.byteLength + encoded.length + blob.size;
    directorySize += central.byteLength + encoded.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob(parts.concat(directory, end), { type: 'application/zip' });
}
