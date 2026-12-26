// chrome.scripting serializa esta función para ejecutarla en el mundo de la página.
// Solo se leen los campos de presentación de una publicación con el ID solicitado.
export function readPost(id) {
  const values = list => Array.isArray(list) ? list : [];
  const links = list => values(list).slice(0, 12).map(v => v?.src ?? v)
    .filter(url => typeof url === 'string' && url.length <= 8192 && /^https:\/\/\S+/i.test(url));
  const playable = entry => entry && (!entry.playerAccessKey || entry.playerAccessKey === '$undefined') &&
    !/^(pay|vip)_/i.test(entry.gearName);

  // La clave de la foto va detrás del contenedor. En el video suele venir sola.
  // Mantenerla como texto evita perder mayúsculas, ceros o dígitos.
  function mediaId(uri) {
    if (typeof uri !== 'string' || uri.length > 512 || /[?:#]/.test(uri)) return '';
    const key = uri.slice(uri.lastIndexOf('/') + 1);
    return /^[A-Za-z0-9_-]{1,128}$/.test(key) && key !== id && key !== 'undefined' && key !== 'null' ? key : '';
  }

  function movie(v) {
    if (!v || typeof v !== 'object') return null;
    const rates = values(v.bitRateList);
    const offered = playable(v) ? rates.slice(0, 80) : [];
    const missingUri = !v.uri || v.uri === '$undefined';
    const supported = [];
    const uris = new Set();
    for (const b of offered) {
      if (!playable(b) || (b.format || b.videoFormat) !== 'mp4') continue;
      const urls = links(b.playAddr);
      supported.push({ b, urls });
      // Comparar las URI completas antes de extraer la clave que verá el panel.
      if (missingUri && urls.length && mediaId(b.uri)) uris.add(b.uri);
    }
    const inferred = uris.size === 1 ? [...uris][0] : '';
    const variants = uris.size > 1 ? [] : supported.map(({ b, urls }) => ({
      width: b.width, height: b.height, fps: b.fps, rate: b.bitRate,
      size: b.dataSize, format: 'mp4', name: b.gearName,
      same: inferred ? b.uri === inferred : !b.uri || b.uri === v.uri, urls
    }));
    // Un clip sencillo puede carecer de lista de calidades.
    if (!rates.length && values(v.playAddr).length && playable(v)) {
      variants.push({ width: v.width, height: v.height, size: v.playAddrSize,
        format: 'mp4', same: true, urls: links(v.playAddr) });
    }
    return {
      mediaId: mediaId(inferred || v.uri),
      covers: links([v.cover, ...values(v.coverUrlList), ...values(v.originCoverUrlList)]), variants
    };
  }

  let incomplete = null;
  let isNote = false;
  const seen = new WeakSet();
  const hasVideo = video => video?.variants.some(v => v.same && v.urls.length);

  function project(post) {
    if (post?.awemeId !== id || seen.has(post)) return null;
    seen.add(post);
    const title = [post.desc, post.itemTitle].find(s => typeof s === 'string' && s && s !== '$undefined');
    const photos = values(post.images);
    if (photos.length > 200) return { excessive: true };
    // Una vez identificada la nota, una lectura solo de vídeo puede ser la música del pase.
    if (photos.length) isNote = true;
    // Con ambas listas vacías seguimos buscando. Si tampoco hay datos en el HTML,
    // el panel volverá a consultar mientras se monta el reproductor.
    else if (isNote || (!values(post.video?.bitRateList).length && !values(post.video?.playAddr).length)) return null;
    const data = {
      href: location.href, id, title: title?.slice(0, 1000),
      images: photos.map(photo => ({
        mediaId: mediaId(photo?.uri), urls: links(photo?.urlList), motion: movie(photo?.video)
      })),
      video: photos.length ? null : movie(post.video)
    };
    if (hasVideo(data.video) || data.images.some(photo => photo.urls.length || hasVideo(photo.motion))) return data;
    // Durante el montaje puede haber metadatos sin enlaces. Guardar la lectura entera, sin combinar filas.
    incomplete ??= data;
    return null;
  }

  // El reproductor de escritorio conserva los datos ya normalizados en sus props.
  const active = '[data-e2e="feed-active-video"],[data-e2e="video-detail"],[data-e2e="note-swiper"]';
  const targets = new Set([...document.querySelectorAll(active), ...document.querySelectorAll('video,h1')]);
  for (const element of [...targets].slice(0, 24)) {
    const key = Object.keys(element).find(k => k.startsWith('__reactFiber$'));
    if (!key) continue;
    let node = element[key];
    for (let n = 0; node && n < 40; n++, node = node.return) {
      const p = node.memoizedProps;
      const data = project(p?.awemeInfo) || project(p?.item) || project(p?.aweme?.detail) || project(p?.videoInfo);
      if (data) return data;
    }
  }

  // Antes de montar la galería también hay datos serializados. Nunca ejecutar el script.
  const prefix = 'self.__pace_f.push(';
  for (const script of document.scripts) {
    if (script.src) continue;
    const source = script.textContent.trim();
    if (!source.startsWith(prefix) || !source.includes(id) || !source.includes('awemeId')) continue;
    let payload;
    try { payload = JSON.parse(source.slice(prefix.length, source.lastIndexOf(')')))[1]; }
    catch { continue; }
    if (typeof payload !== 'string') continue;
    for (const line of payload.split('\n')) {
      if (!line.includes(id)) continue;
      try {
        const props = JSON.parse(line.slice(line.indexOf(':') + 1))[3];
        const data = project(props?.aweme?.detail);
        if (data) return data;
      } catch { /* También hay referencias entre filas que no son JSON. */ }
    }
  }
  return incomplete;
}
