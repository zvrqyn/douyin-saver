const pictureHosts = /(?:^|\.)douyinpic\.com$/;
const movieHosts = /(?:^|\.)(?:zjcdn|douyinvod)\.com$/;

// No se reconstruyen firmas ni se transforma una miniatura en un supuesto original.
export function mediaURL(raw, photo) {
  if (typeof raw !== 'string' || raw.length > 8192) return false;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.port || u.username || u.password) return false;
    if (!(photo ? pictureHosts : movieHosts).test(u.hostname)) return false;
    if (/tplv-dy-water|watermark|\/playwm\//i.test(u.pathname)) return false;
    if (['watermark', 'wm', 'logo'].some(k => u.searchParams.getAll(k).some(v => v && v !== '0'))) return false;
    if (!photo && !u.pathname.includes('/video/') && u.searchParams.get('mime_type') !== 'video_mp4') return false;
    return true;
  } catch { return false; }
}

const unique = (list, photo) => [...new Set(list.filter(url => mediaURL(url, photo)))];
const positive = n => Number.isFinite(n) && n > 0 ? n : 0;

function pictureSources(urls) {
  return unique(urls, true).map(url => {
    const path = new URL(url).pathname;
    const format = path.match(/\.(png|jpe?g|webp|avif)$/i)?.[1].toLowerCase().replace('jpeg', 'jpg');
    const quality = Number(path.match(/:q(\d+)\./i)?.[1] ?? 0);
    return { url, format, quality };
  }).sort((a, b) => b.quality - a.quality || Number(b.format === 'jpg') - Number(a.format === 'jpg'));
}

function movieSources(movie) {
  const choices = [];
  for (const v of movie?.variants || []) {
    // Las pistas DASH observadas no incluyen el audio. Tampoco elegir ofertas de pago.
    if (!v.same || v.format !== 'mp4' || /^(pay|vip)_/i.test(v.name)) continue;
    const urls = unique(v.urls, false);
    if (!urls.length) continue;
    choices.push({
      urls, format: 'mp4', size: positive(v.size), width: positive(v.width), height: positive(v.height),
      fps: positive(v.fps), rate: positive(v.rate)
    });
  }
  choices.sort((a, b) => b.width * b.height - a.width * a.height ||
    b.fps - a.fps || b.rate - a.rate || b.size - a.size);
  return choices;
}

export function catalog(post) {
  const { id, images, video } = post;
  const items = [];
  function clip(source, key, preview) {
    const choices = movieSources(source);
    const kind = key.startsWith('live_') ? 'live' : 'video';
    items.push({ key, kind, mediaId: source.mediaId, preview, choices, label: kind === 'live' ? 'Live · MP4' : 'Video · MP4' });
  }
  images.forEach(({ mediaId, urls, motion }, index) => {
    const n = String(index + 1).padStart(2, '0');
    const photos = pictureSources(urls);
    const preview = photos.find(p => p.format === 'webp')?.url || photos[0]?.url;
    const choices = photos.map(({ url, format }) => ({ urls: [url], format }));
    // Si falta la URI, solo reconocer el patrón de imagen en la ruta de una URL validada.
    const key = mediaId || (preview && new URL(preview).pathname.match(/\/([A-Za-z0-9_-]{1,128})~tplv-dy-aweme-images(?:-v\d+)?[.:]/)?.[1]);
    items.push({ key: 'img_' + n, kind: 'image', mediaId: key && key !== id ? key : '',
      preview, choices, label: photos[0]?.format?.toUpperCase() || 'Image' });
    if (motion) clip(motion, 'live_' + n, preview);
  });
  if (!images.length && video) clip(video, 'video_' + id, unique(video.covers, true)[0]);
  return { id, title: post.title?.trim() || 'Douyin', kind: images.length ? 'note' : 'video', items };
}

// La pestaña muestra las miniaturas, los identificadores y las etiquetas. Los enlaces de descarga
// se vuelven a leer en el momento del clic, incluida la selección de calidad.
export function describe({ id, title, kind, items }) {
  return { id, title, kind, items: items.map(({ choices, ...item }) => {
    const best = choices[0];
    let info = best?.width && best.height ? best.width + ' × ' + best.height : '';
    if (info && best.fps) info += ' · ' + best.fps + ' fps';
    return { ...item, available: !!best, info };
  }) };
}
