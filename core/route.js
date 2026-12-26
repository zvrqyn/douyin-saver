// Se comparte entre el popup, el mundo aislado de la pestaña y el worker.
globalThis.saverRoute = function saverRoute(href) {
  let url;
  try { url = new URL(href); } catch { return null; }
  if (url.origin !== 'https://www.douyin.com') return null;
  // Un modal puede estar encima de otra publicación. Los ID no caben en Number.
  for (const key of ['modal_id', 'aweme_id']) {
    const id = url.searchParams.get(key);
    if (id && /^[1-9]\d{5,21}$/.test(id)) return { kind: 'post', id };
  }
  const match = /^\/(video|note)\/([1-9]\d{5,21})\/?$/.exec(url.pathname);
  if (match) return { kind: match[1], id: match[2] };
  return { kind: url.pathname.startsWith('/user/') ? 'profile' : 'home' };
};
