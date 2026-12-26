(() => {
  'use strict';
  const icons = SaverIcons;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // Solo las plantillas y los gráficos locales entran como HTML.
  function node(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function button(type, label) {
    const control = node('button', 'btn btn-' + type);
    control.type = 'button';
    if (type === 'download') {
      control.innerHTML = icons.download;
      SaverGestures.checkmark(control);
    } else {
      control.append(node('span', 'btn-label', label));
    }
    return control;
  }

  function thumbnail(item) {
    const box = node('div', 'media-preview');
    box.setAttribute('aria-hidden', 'true');
    const frame = node('div', 'image-wrapper');
    box.append(frame);
    function fallback() {
      box.classList.add('missing');
      frame.innerHTML = item.kind === 'image' ? icons.image : icons.play;
    }
    if (item.preview) {
      const img = new Image();
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = fallback;
      frame.append(img);
      img.src = item.preview;
    } else fallback();
    if (item.kind !== 'image') {
      const badge = node('span', 'media-kind');
      badge.innerHTML = icons.play;
      badge.append(item.kind === 'live' ? 'Live' : 'Video');
      box.append(badge);
    }
    return box;
  }

  function mount(root, handlers) {
    const container = node('div', 'overlay');
    container.setAttribute('role', 'dialog');
    container.setAttribute('aria-label', 'Douyin downloads');
    container.setAttribute('aria-modal', 'true');
    container.innerHTML = [
      '<section class="result-container"><div class="sheet">',
      '<div class="sheet-surface">',
      '<button type="button" class="sheet-handle" title="Close panel" aria-label="Close panel"><span class="sheet-grip"></span></button>',
      '</div>',
      '<div class="sheet-content">',
      '<header class="panel-head"><div class="heading"><h3 class="result-title" dir="auto"></h3><span class="head-meta"></span></div>',
      '<div class="selection" hidden></div></header>',
      '<div class="media-shell"><div class="media-scroll" role="region" aria-label="Files"><div class="media-list"></div></div></div>',
      '<footer class="toolbar"></footer>',
      '</div></div></section>'
    ].join('');
    root.append(container);
    const find = selector => container.querySelector(selector);
    const stage = find('.result-container');
    const content = find('.sheet-content');
    const list = find('.media-list');
    const scroller = find('.media-scroll');
    const shell = find('.media-shell');
    const footer = find('.toolbar');
    const close = find('.sheet-handle');
    let toolbar;
    const title = find('.result-title');
    const meta = find('.head-meta');
    const rows = new Map();
    const opened = performance.now();
    let resize;

    // Una respuesta tardía puede sustituir una sola fila por toda una galería.
    // Solo interpolamos el cambio si la lámina ya ha empezado a aparecer.
    function present(draw) {
      return (...args) => {
        const animate = !reduced.matches && stage.dataset.mode && performance.now() - opened > 200;
        const from = animate && stage.getBoundingClientRect();
        resize?.cancel();
        draw(...args);
        if (!from) return;
        const to = stage.getBoundingClientRect();
        if (from.height === to.height && from.width === to.width) return;
        resize = stage.animate([from, to].map(box => ({
          width: box.width + 'px', height: box.height + 'px'
        })), { duration: 290, easing: 'ease-in-out' });
      };
    }

    function fade() {
      const overflow = scroller.scrollHeight - scroller.clientHeight;
      scroller.tabIndex = overflow > 1 ? 0 : -1;
      const status = find('.status');
      if (status) status.tabIndex = status.scrollHeight > status.clientHeight + 1 ? 0 : -1;
      shell.classList.toggle('above', scroller.scrollTop > 1);
      shell.classList.toggle('below', scroller.scrollTop < overflow - 1);
    }

    function clear(mode, heading, detail = '') {
      if (content.contains(root.activeElement)) close.focus({ preventScroll: true });
      toolbar?.dispose();
      toolbar = null;
      rows.clear();
      stage.dataset.mode = mode;
      title.textContent = heading;
      title.title = heading;
      meta.textContent = detail;
      scroller.scrollTop = 0;
      list.replaceChildren();
    }

    function waiting() {
      clear('loading', 'Checking Douyin…');
      const card = node('div', 'skeleton-card');
      card.setAttribute('aria-hidden', 'true');
      card.innerHTML = '<span></span><span></span><span></span>';
      list.append(card);
    }

    function problem(reason, empty = false) {
      clear('error', empty ? 'No files available' : 'Couldn’t open this post');
      const box = node('div', 'empty');
      const retry = button('retry', 'Retry');
      retry.onclick = handlers.retry;
      const detail = node('p', 'reason', reason);
      detail.setAttribute('role', 'alert');
      box.append(detail, retry);
      list.append(box);
    }

    function row(item, i) {
      const card = node('div', 'media-item');
      if (i < 6) card.style.setProperty('--delay', i * 28 + 'ms');
      const number = String(i + 1).padStart(2, '0');
      const format = item.label.split(' · ').at(-1);
      const kind = { image: 'photo', video: 'video', live: 'Live clip' }[item.kind];
      const info = node('div', 'media-info');
      const line = node('div', 'media-actions');
      const specifications = node('div', 'media-detail');
      const label = kind + ' ' + number + ', ' + format;
      const type = node('span', 'media-format', format);
      if (item.info) type.title = item.info;
      specifications.append(type);
      if (!item.available) specifications.append(node('span', 'unavailable', 'Unavailable'));
      const control = button('download');
      control.dataset.file = item.key;
      control.disabled = !item.available;
      const action = (item.available ? 'Download ' : 'Unavailable · ') + label;
      control.setAttribute('aria-label', action);
      control.title = [action, item.info].filter(Boolean).join(' · ');
      line.append(specifications, control);
      rows.set(item.key, { card, control, item, number, label, action, title: control.title });
      info.append(node('div', 'media-number', number), line);
      card.append(thumbnail(item), info);
      return card;
    }

    function render(post, currentTransfer) {
      const total = post.items.length;
      if (!total) return problem('Douyin returned no videos or photos for this post.', true);
      const count = total + (total === 1 ? ' file' : ' files');
      clear(total === 1 ? 'single' : 'list', post.title, count);
      const fragment = document.createDocumentFragment();
      // Si la red tarda, los archivos entran al llegar sin esperar otra apertura.
      list.style.setProperty('--unfold', Math.max(0, 490 - (performance.now() - opened)) + 'ms');
      post.items.forEach((item, i) => fragment.append(row(item, i)));
      list.append(fragment);
      toolbar = SaverToolbar.mount(container, rows, handlers, currentTransfer);
    }

    // Ni el segundo clic en la esquina ni Tab + Intro deben actuar a ciegas.
    container.tabIndex = -1;
    content.inert = true;
    container.focus({ preventScroll: true });
    close.onclick = handlers.close;
    container.onclick = event => {
      if (event.target === container && !content.inert) handlers.close();
    };
    scroller.addEventListener('scroll', fade, { passive: true });
    const observer = new ResizeObserver(fade);
    observer.observe(scroller);
    observer.observe(list);
    observer.observe(footer);

    function keys(event) {
      if (!content.inert && toolbar?.keydown(event)) {
        event.preventDefault();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        handlers.close();
      } else if (content.inert && root.activeElement !== close) {
        event.preventDefault();
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const focusable = [...container.querySelectorAll('button:enabled, input:enabled, [tabindex="0"]')]
          .filter(el => !el.closest('[hidden], [inert]'));
        const index = focusable.indexOf(root.activeElement);
        const next = index < 0 ? (event.shiftKey ? focusable.length - 1 : 0)
          : (index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
        focusable[next]?.focus();
      }
      event.stopPropagation();
    }
    window.addEventListener('keydown', keys, true);
    requestAnimationFrame(async () => {
      if (!container.isConnected || container.classList.contains('closing')) return;
      container.classList.add('open');
      const intro = content.getAnimations().find(a => a.animationName === 'saver-content');
      if (intro) await intro.finished.catch(() => {});
      if (!container.isConnected || container.classList.contains('closing')) return;
      content.inert = false;
    });

    async function dismiss(immediate) {
      window.removeEventListener('keydown', keys, true);
      observer.disconnect();
      container.classList.add('closing');
      close.disabled = true;
      content.inert = true;
      if (!immediate && !reduced.matches) {
        const exit = find('.sheet').getAnimations().find(a => a.animationName === 'saver-away');
        if (exit) await exit.finished.catch(() => {});
      }
      toolbar?.dispose();
      root.host.remove();
    }
    return {
      waiting: present(waiting), render: present(render), problem: present(problem),
      transfer: value => toolbar?.transfer(value), dismiss
    };
  }

  globalThis.SaverPanel = { mount };
})();
