(() => {
  'use strict';
  if (globalThis.saverInstalled) return;
  globalThis.saverInstalled = true;
  let pageId, tab, panel, sheet, refreshing, detachButton;
  let version = 0;

  function bounded(request, ms) {
    let timer;
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Request timed out')), ms);
    });
    return Promise.race([request, limit]).finally(() => clearTimeout(timer));
  }

  async function loadStyle() {
    const response = await fetch(chrome.runtime.getURL('ui/skin.css'));
    if (!response.ok) throw new Error('Styles unavailable');
    const css = await response.text();
    if (!css.trim()) throw new Error('Empty stylesheet');
    return new CSSStyleSheet().replace(css);
  }

  function styles() {
    sheet ??= bounded(loadStyle(), 4000).catch(error => {
      sheet = null;
      throw error;
    });
    return sheet;
  }
  function mount(id, style, css) {
    document.getElementById(id)?.remove();
    const host = document.createElement('div');
    host.id = id;
    host.lang = 'en';
    host.dir = 'ltr';
    host.style.cssText = 'all:initial!important;position:fixed!important;display:block!important;pointer-events:none!important;' + css;
    const root = host.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [style];
    document.documentElement.append(host);
    return root;
  }

  function restore(focus) {
    if (!tab?.host.isConnected) return;
    tab.host.inert = false;
    SaverMotion.entrance(tab, false);
    if (focus) tab.querySelector('button').focus({ preventScroll: true });
  }
  async function close(immediate = false) {
    const old = panel;
    if (!old) return;
    panel = null;
    await old.ui?.dismiss(immediate === true);
    if (immediate === true || panel || pageId !== old.id) return;
    const target = old.previous;
    const focusTab = !target?.isConnected || target === tab?.host || target === document.body;
    if (!focusTab) target.focus({ preventScroll: true });
    restore(focusTab);
  }
  function createTab(style) {
    const shadow = mount('saver-tab', style, 'visibility:hidden!important;');
    const button = document.createElement('button');
    button.className = 'fab';
    button.type = 'button';
    button.title = 'Open download panel';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', 'Open download panel');
    button.innerHTML = '<span class="fab-body">' + SaverIcons.download + '</span>';
    shadow.append(button);
    SaverMotion.entrance(shadow, true);
    // Un clic en la flecha no debe pausar el reproductor ni activar otro control.
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick']) {
      button.addEventListener(type, event => event.stopPropagation());
    }
    for (const type of ['keydown', 'keyup']) {
      button.addEventListener(type, event => {
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
      });
    }
    button.onclick = event => {
      event.stopPropagation();
      if (event.isTrusted && tab === shadow) open(style);
    };
    detachButton = SaverAnchor(shadow.host, pageId, () => {
      if (!panel) return;
      close(true);
      restore(false);
    });
    return shadow;
  }
  async function sync() {
    const id = saverRoute(location.href)?.id;
    if (panel?.host && !panel.host.isConnected) {
      close(true);
      restore(false);
    }
    if (id === pageId && (!id || tab)) return;
    const ticket = ++version;
    close(true);
    detachButton?.();
    detachButton = null;
    tab?.host.remove();
    if (id !== pageId) transfers.clear(pageId);
    pageId = id;
    tab = null;
    if (!id) return;
    // Una carga interrumpida al instalar la extensión se puede reintentar
    // sin crear una segunda pestaña flotante ni entrar en un bucle.
    for (let attempt = 0; attempt < 2 && ticket === version; attempt++) {
      try {
        const style = await styles();
        if (ticket === version) tab = createTab(style);
        return;
      } catch {
        if (!attempt) await delay(350);
        else console.warn('Douyin Saver: reload the page to restore the interface.');
      }
    }
  }

  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const send = payload => chrome.runtime.sendMessage(payload);
  const transfers = new SaverTransfers(send, id => {
    if (panel?.id === id && panel.post) panel.ui.transfer(transfers.snapshot(id, panel.post));
    else if (id !== pageId) transfers.clear(id);
  });

  async function scan(view) {
    const attempt = ++view.attempt;
    const valid = () => panel === view && view.attempt === attempt && saverRoute(location.href)?.id === view.id;
    view.post = null;
    view.ui.waiting();
    try {
      // Espera acotada únicamente mientras el panel está abierto y la página se monta.
      for (const pause of [0, 180, 320, 500, 800, 1200, 1800, 2500, 3000, 4000]) {
        if (pause) await delay(pause);
        if (!valid()) return;
        const result = await bounded(send({ type: 'scan', id: view.id }), 15000);
        if (!valid()) return;
        if (result.error) return view.ui.problem(result.error);
        if (result.waiting) continue;
        if (transfers.snapshot(view.id)?.stale) transfers.clear(view.id);
        view.post = result.post;
        view.ui.render(view.post, transfers.snapshot(view.id, view.post));
        return;
      }
      view.ui.problem('Wait for Douyin to load the post. If prompted, sign in on Douyin and try again.');
    } catch {
      if (valid()) view.ui.problem('Couldn’t load the post. Try again or reload the Douyin tab.');
    }
  }

  function open(style) {
    if (!pageId || !tab || panel) return;
    if (saverRoute(location.href)?.id !== pageId) return schedule();
    const view = { id: pageId, previous: document.activeElement, attempt: 0 };
    // El acceso sigue operativo hasta que existe el panel.
    try {
      const root = mount('saver-panel', style, 'inset:0!important;z-index:2147483646!important;');
      view.host = root.host;
      view.ui = SaverPanel.mount(root, {
        close: () => close(), retry: () => scan(view),
        save: (mode, keys) => {
          if (panel !== view || !view.post || view.id !== saverRoute(location.href)?.id) return false;
          return mode === 'retry' ? transfers.retry(view.id, view.post) : transfers.start(view.post, mode, keys);
        },
        clear: () => transfers.clear(view.id)
      });
    } catch {
      view.host?.remove();
      console.warn('Douyin Saver: couldn’t open the panel. Click the button again.');
      return;
    }
    panel = view;
    tab.host.inert = true;
    SaverMotion.exit(tab);
    void scan(view);
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message.type !== 'status') return;
    transfers.receive(message);
    if (message.state === 'ok' || message.state === 'err') reply({ ok: true });
  });

  // Navigation API cubre pushState y replaceState sin sondear la pestaña en bucle.
  function schedule() {
    if (refreshing) return;
    refreshing = true;
    queueMicrotask(() => {
      refreshing = false;
      if (chrome.runtime?.id) void sync();
    });
  }
  window.navigation?.addEventListener('currententrychange', schedule);
  window.addEventListener('focus', () => { if (pageId && !tab) schedule(); });
  for (const event of ['pageshow', 'popstate', 'hashchange']) window.addEventListener(event, schedule);
  new MutationObserver(() => {
    if (panel?.host && !panel.host.isConnected) schedule();
  }).observe(document.documentElement, { childList: true });
  void sync();
})();
