const ascii = (bytes, at, count) => String.fromCharCode(...bytes.subarray(at, at + count));
const invalid = () => { throw new Error('The file does not match the expected media.'); };

async function imageFormat(blob) {
  const bytes = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  let ext;
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    const tail = new Uint8Array(await blob.slice(-2).arrayBuffer());
    if (tail[0] !== 255 || tail[1] !== 217) invalid();
    ext = 'jpg';
  } else if (ascii(bytes, 1, 3) === 'PNG') ext = 'png';
  else if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') ext = 'webp';
  else if (ascii(bytes, 4, 8) === 'ftypavif') ext = 'avif';
  else invalid();

  const image = await createImageBitmap(blob);
  const { width, height } = image;
  image.close();
  if (width < 2 || height < 2) invalid();
  return { ext, width, height };
}

// ISO BMFF. Saltar mdat completo, incluso si moov se encuentra al final.
// El orden de las pistas es variable. Solo el tkhd de vide describe la imagen.
async function boxes(blob) {
  const parts = [];
  for (let at = 0; at < blob.size;) {
    if (parts.length > 256 || at + 8 > blob.size) invalid();
    const h = new DataView(await blob.slice(at, at + 16).arrayBuffer());
    const type = ascii(new Uint8Array(h.buffer), 4, 4);
    const word = h.getUint32(0);
    const size = word === 1 ? Number(h.getBigUint64(8)) : word || blob.size - at;
    const head = word === 1 ? 16 : 8;
    if (size < head || at + size > blob.size) invalid();
    parts.push({ type, body: blob.slice(at + head, at + size) });
    at += size;
  }
  return parts;
}

export async function checkMP4(blob, requireSound) {
  const parts = await boxes(blob);
  const movie = parts.find(p => p.type === 'moov');
  if (parts[0]?.type !== 'ftyp' || parts[0].body.size < 8 || !movie ||
      !parts.some(p => p.type === 'mdat' && p.body.size)) invalid();
  let width, height, sound = false;
  for (const part of await boxes(movie.body)) {
    if (part.type !== 'trak') continue;
    const track = await boxes(part.body);
    const media = track.find(p => p.type === 'mdia');
    if (!media) continue;
    const fields = await boxes(media.body);
    const handler = fields.find(p => p.type === 'hdlr');
    if (!handler) continue;
    const type = ascii(new Uint8Array(await handler.body.slice(8, 12).arrayBuffer()), 0, 4);
    if (type !== 'soun' && type !== 'vide') continue;
    const info = fields.find(p => p.type === 'minf');
    const table = info && (await boxes(info.body)).find(p => p.type === 'stbl');
    const samples = table && (await boxes(table.body)).find(p => p.type === 'stsd');
    if (!samples || samples.body.size < 16) invalid();
    const sampleCount = new DataView(await samples.body.slice(4, 8).arrayBuffer()).getUint32(0);
    const entries = await boxes(samples.body.slice(8));
    if (!sampleCount || entries.length !== sampleCount || entries.some(e => ['encv', 'enca'].includes(e.type))) invalid();
    if (type === 'soun') sound = true;
    if (type === 'vide') {
      const header = track.find(p => p.type === 'tkhd');
      if (!header || header.body.size < 84) invalid();
      const dimensions = new DataView(await header.body.slice(-8).arrayBuffer());
      width = dimensions.getUint32(0) / 65536;
      height = dimensions.getUint32(4) / 65536;
    }
  }
  if (!width || !height || (requireSound && !sound)) invalid();
  return { ext: 'mp4', width, height, sound };
}

export async function verify(blob, source, kind) {
  if (!blob.size || (source.size && blob.size !== source.size)) invalid();
  if (kind === 'image') return imageFormat(blob);
  const result = await checkMP4(blob, kind === 'video');
  if ((source.width && result.width !== source.width) || (source.height && result.height !== source.height)) invalid();
  return result;
}
