// Un solo botón. Se apoya en la ficha del autor sin desplazar los controles.
globalThis.SaverAnchor = function anchor(host, id, onExpand) {
  const digg = '[data-e2e="video-player-digg"]';
  const comment = '[data-e2e="feed-comment-icon"]';
  const arrow = '[data-e2e="video-switch-prev-arrow"]';
  const avatar = '[data-e2e="video-avatar"]';
  const details = '[data-e2e="detail-video-info"]';
  const share = '[data-e2e="video-share-icon-container"]';
  const card = '[data-e2e="user-info"]';
  const related = '[data-e2e="related-video"]';
  const heading = '[data-e2e="cover-age-title-container"]';
  const media = '[data-e2e="player-container"]';
  const tabs = '[data-e2e="feed-active-video"]';
  const pieces = [digg, comment, arrow, avatar, details, share, card, heading, media, tabs, 'h1'].join(',');
  const half = 22; // área pulsable de 44 × 44
  let frame, watched = [], lastStyle, allowance = 0, fallback = false;

  function queue() {
    if (!frame) frame = requestAnimationFrame(place);
  }
  const sizing = new ResizeObserver(queue);
  const mode = new MutationObserver(queue);
  function watch(elements, detail) {
    elements.push(detail);
    const next = elements.filter(Boolean);
    if (watched.length === next.length && watched.every((node, i) => node === next[i])) return;
    sizing.disconnect();
    mode.disconnect();
    watched = next;
    for (const node of watched) sizing.observe(node);
    if (detail) mode.observe(detail, { attributeFilter: ['class'] });
  }

  function insert(parent, before, dock, margin, offset = '') {
    const focused = host.shadowRoot.activeElement;
    const styles = dock === 'corner'
      ? 'position:fixed!important;right:16px!important;bottom:22px!important;z-index:2147483645!important;'
      : dock === 'sidebar' ? 'position:absolute!important;z-index:13!important;' + offset
      : 'position:relative!important;z-index:5!important;margin:' + margin + '!important;' + offset;
    const css = dock === 'hidden' ? 'display:none!important;' :
      'all:initial!important;display:block!important;pointer-events:none!important;' +
      'width:44px!important;height:44px!important;flex:none!important;align-self:center!important;' +
      styles;
    if (host.dataset.dock !== dock || lastStyle !== css) {
      host.dataset.dock = dock;
      host.style.cssText = css;
      lastStyle = css;
    }
    if (host.parentNode !== parent || (before && before !== host && host.nextElementSibling !== before)) {
      parent.insertBefore(host, before);
      focused?.focus({ preventScroll: true });
    }
  }

  // Un modal puede dejar la nota original montada y con dimensiones visibles.
  function current(nodes) {
    let modal, detail;
    for (const node of nodes) {
      if (!node.offsetHeight) continue;
      const owner = node.closest('[data-e2e-vid]');
      if (owner?.getAttribute('data-e2e-vid') === id) return node;
      if (owner) continue;
      if (node.closest('[data-e2e="modal-video-container"]')) modal = node;
      else detail ??= node;
    }
    return modal || detail;
  }

  // Las notas intercalan una descripción de altura variable antes de las pestañas.
  // Medir desde el autor hasta la cabecera evita cubrir esa descripción al expandirla.
  function sidebar(surface, owner, title, note) {
    if (!surface?.offsetWidth || !owner?.offsetHeight || !title?.offsetHeight) return false;
    const box = owner.getBoundingClientRect();
    const start = title.getBoundingClientRect();
    const style = getComputedStyle(owner);
    if (style.position === 'static' || style.overflow !== 'visible' || style.visibility !== 'visible' ||
        box.left < surface.getBoundingClientRect().right - 1 || box.width < 200 ||
        box.right > innerWidth || Math.abs(start.right - box.right) > 6) return false;
    const scale = box.height / owner.offsetHeight || 1;
    const top = Math.round((start.top - box.top) / scale) + (note ? 6 : -4) - half;
    if (top < owner.offsetHeight + 4) return false;
    const follow = owner.querySelector('button')?.getBoundingClientRect();
    const center = follow?.width && Math.abs(follow.right - box.right) < 6
      ? Math.round(follow.width / (2 * scale)) : 34;
    const right = Math.max(6, center - half);
    insert(owner, null, 'sidebar', '', 'right:' + right + 'px!important;top:' + top + 'px!important;');
    return true;
  }

  function place() {
    frame = 0;
    const hearts = document.querySelectorAll(digg);
    const descriptions = document.querySelectorAll(details);
    const like = current(hearts);
    const info = current(descriptions);
    // El reproductor sigue montado al ocultarse las reacciones en modo ampliado.
    const active = like || info || current(document.querySelectorAll(media));
    const detail = active?.closest('[data-e2e="modal-video-container"]') ? null :
      active?.closest('[data-e2e="video-detail"],[data-e2e="note-detail"]');
    const surface = active?.closest(media) || detail?.querySelector(media);
    const note = detail?.dataset.e2e === 'note-detail';
    // Douyin mantiene dos copias de la lista para distintos anchos de pantalla.
    const cards = detail?.querySelectorAll(note ? card : related + ' ' + card) ?? [];
    const owner = [...cards].find(node => node.offsetHeight);
    const title = note ? owner?.parentElement.querySelector(tabs) : owner?.closest(related).querySelector(heading);
    const line = info?.querySelector(':scope > div:has(h1)');
    const reactions = info?.querySelector(share)?.parentElement;
    const icon = reactions?.querySelector('svg');
    const row = like?.closest('[data-popupid]') || like;
    const column = row?.parentElement;
    const player = like?.closest('[data-xgplayerid], [data-e2e="player-container"], [data-e2e="feed-active-video"]');
    const bubble = column?.querySelector(comment);
    const previous = player?.querySelector(arrow);
    const author = column?.querySelector(avatar);
    const extra = column?.previousElementSibling;
    watch([...hearts, ...descriptions, line, reactions, icon, player, bubble, previous, author, extra,
      surface, ...cards, owner?.nextElementSibling, title, owner?.querySelector('button')], detail);

    // El modo ampliado de Douyin no dispara fullscreenchange.
    if (document.fullscreenElement || detail?.classList.contains('isCssFullScreen')) {
      allowance = 0;
      const entering = host.dataset.dock !== 'hidden';
      insert(document.documentElement, null, 'hidden');
      if (entering) onExpand();
      return;
    }

    if (sidebar(surface, owner, title, note)) {
      allowance = 0;
      return;
    }

    if (like && column && getComputedStyle(column).flexDirection === 'column') {
      const box = like.getBoundingClientRect();
      const scale = box.height / like.offsetHeight || 1;
      const center = (like.firstElementChild?.offsetHeight || like.offsetWidth) / 2;
      const step = bubble?.offsetHeight || like.offsetHeight;
      const ideal = step - center + half;
      const top = player?.getBoundingClientRect().top ?? 0;
      // El avatar y las flechas están antes de nuestra fila. Al volver a medir,
      // descontar el espacio que ya ocupa el botón para no oscilar entre tamaños.
      const used = host.parentElement === column ? allowance : 0;
      let room = (box.top - top) / scale;
      for (const control of [author, previous, extra]) {
        if (!control?.offsetHeight) continue;
        const bounds = control.getBoundingClientRect();
        if (Math.abs(bounds.left + bounds.width / 2 - box.left - box.width / 2) < half * scale) {
          room = Math.min(room, (bounds.top - top) / scale + used);
        }
      }
      const space = Math.min(ideal, Math.floor(room) - 4);
      const compact = step < 65 || space < ideal;
      if (space >= 44) {
        allowance = space;
        insert(column, row, compact ? 'compact' : 'column', '0 0 ' + (space - 44) + 'px');
      } else {
        // No expulsar las flechas de un reproductor muy bajo. En las vistas
        // con avatar, dejar también libre la franja de mensajes de arriba.
        allowance = 0;
        const safeTop = author ? 80 : 4;
        const y = Math.max(44 - ideal, Math.ceil((top - box.top) / scale) + 44 + safeTop);
        insert(column, row, 'side', '-44px 0 0', 'left:-50px!important;top:' + y + 'px!important;');
      }
      return;
    }

    allowance = 0;
    // En el video con reacciones horizontales hay una fila de título sobre el corazón.
    if (line && icon?.getClientRects().length && getComputedStyle(line).display === 'flex') {
      const heart = icon.getBoundingClientRect();
      const left = Math.round(heart.left + heart.width / 2 - line.getBoundingClientRect().left - half);
      insert(line, line.firstElementChild, 'caption', '-9px 6px -9px ' + left + 'px');
    } else if (fallback || lastStyle) {
      insert(document.documentElement, null, 'corner');
    }
  }

  const tree = new MutationObserver(changes => {
    if (frame) return;
    if (!host.isConnected || watched.some(node => !node.isConnected)) return queue();
    for (const change of changes) {
      if (change.type === 'attributes' || change.target === host.parentElement ||
          change.target === host.parentElement?.parentElement || watched.includes(change.target)) return queue();
      for (const node of change.addedNodes) {
        if (node.nodeType === 1 && (node.matches(pieces) ||
            (node.childElementCount && node.querySelector(pieces)))) return queue();
      }
    }
  });
  tree.observe(document.documentElement, { childList: true, subtree: true, attributeFilter: ['data-e2e-vid'] });
  window.addEventListener('resize', queue);
  document.addEventListener('fullscreenchange', queue);
  const timer = setTimeout(() => { fallback = true; queue(); }, 2200);
  place();
  return () => {
    tree.disconnect();
    sizing.disconnect();
    mode.disconnect();
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', queue);
    document.removeEventListener('fullscreenchange', queue);
  };
};
