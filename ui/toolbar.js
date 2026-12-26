(() => {
  'use strict';

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hints = { queued: 'Queued', busy: 'Downloading', ok: 'Saved', err: 'Error' };
  const segment = '<svg viewBox="0 0 21 21"><circle cx="10.5" cy="10.5" r="10"/></svg>';

  // Comparte la unidad salvo cuando ocultaría el primer avance de la red.
  function sizes(bytes, total) {
    const n = total || bytes;
    const scale = n >= 1e9 ? 1e9 : n >= 1e6 ? 1e6 : n >= 1e3 ? 1e3 : 1;
    const unit = { 1: 'B', 1000: 'KB', 1000000: 'MB', 1000000000: 'GB' }[scale];
    const format = value => !value || scale === 1 ? String(value) : (value / scale).toFixed(1);
    const received = total && bytes > 0 && bytes < scale / 10 ? sizes(bytes) : format(bytes);
    return received + (total ? ' of ' + format(total) : '') + ' ' + unit;
  }

  function set(node, text) {
    if (node.textContent !== text) node.textContent = text;
  }

  // En fotos rápidas, deja que la flecha termine antes de dibujar la marca.
  // Solo espera el icono. El pie y los atributos accesibles cambian al guardar.
  function showIcon(row, state, restoring) {
    const { control } = row;
    if (state === 'ok' && control.dataset.transfer === 'busy' && !reduced.matches && !('resumed' in control.dataset)) {
      const arrow = control.getAnimations({ subtree: true }).find(a => a.animationName === 'saver-arrow');
      if (arrow) {
        const finish = () => {
          if (row.state === 'ok') control.dataset.transfer = 'ok';
        };
        arrow.finished.then(finish, finish);
        return;
      }
    }
    if (state) control.dataset.transfer = state;
    else delete control.dataset.transfer;
    // Al reabrir el panel, una descarga en curso recupera su color sin repetir el gesto.
    if (restoring && state === 'busy') control.dataset.resumed = '';
    else delete control.dataset.resumed;
  }

  function mount(container, rows, handlers, currentTransfer = null) {
    const find = sel => container.querySelector(sel);
    const footer = find('.toolbar');
    const bulk = find('.selection');
    const multi = rows.size > 1;
    const usable = [...rows].filter(([, row]) => row.item.available);
    const complete = usable.length === rows.size;
    const chosen = new Set();
    const cleanup = [];
    const events = new AbortController();
    const { signal } = events;
    let picking = false, expanded = false, last, signature;
    let closing;
    let notice = 'Best available quality';
    if (!complete) notice = multi ? usable.length + ' of ' + rows.size + ' available. ZIP disabled.'
      : 'This file is unavailable on Douyin.';

    // Todas estas plantillas son locales. Los datos de la publicación son texto.
    bulk.innerHTML =
      '<button type="button" class="select-all">Select all</button>' +
      '<button type="button" class="exit-selection">Cancel</button>';
    footer.innerHTML = [
      '<div class="status" role="status" aria-live="polite" aria-atomic="true"></div>',
      '<div class="meter" hidden>',
      '<span class="meter-ring" aria-hidden="true">', segment.repeat(3), '</span>',
      '<span class="meter-phase" role="status" aria-live="polite" aria-atomic="true"></span>',
      '<span class="meter-size" hidden></span>',
      '<span class="meter-percent" role="progressbar" aria-label="Download progress" hidden></span></div>',
      '<div class="actions">',
      '<button type="button" class="btn btn-primary"><span>Download</span>',
      '<svg class="caret" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 10 4.5-4.5 4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>',
      '<div class="download-menu" id="download-modes" role="group" aria-label="Download mode" hidden>',
      '<button type="button" class="choice zip"><span class="zip-surface" aria-hidden="true"></span>',
      '<span class="books" aria-hidden="true"></span><span class="choice-copy"><b>ZIP</b><small>All files in one archive</small></span></button>',
      '<button type="button" class="choice individual">',
      '<span class="card-stack" aria-hidden="true"><span><i></i><i></i><i></i></span></span>',
      '<span class="choice-copy"><b>Individual</b><small>Choose files to save separately</small></span></button>',
      '</div></div>'
    ].join('');

    const all = find('.select-all'), cancel = find('.exit-selection');
    const actions = find('.actions'), main = find('.btn-primary');
    const menu = find('.download-menu'), zip = find('.zip'), individual = find('.individual');
    const status = find('.status'), meter = find('.meter'), phase = find('.meter-phase');
    const bytes = find('.meter-size'), pct = find('.meter-percent');
    if (multi && usable.length) {
      zip.disabled = !complete;
      if (!complete) set(zip.querySelector('small'), 'Some files are unavailable');
      cleanup.push(SaverGestures.books(find('.books'), zip), SaverGestures.cards(find('.card-stack'), individual));
    }

    function dropdown(open, animate = true) {
      if (!open && menu.hidden) return;
      expanded = open;
      if (main.hasAttribute('aria-expanded')) main.setAttribute('aria-expanded', String(open));
      menu.inert = !open;
      closing?.cancel();
      closing = null;
      if (!open && animate && !reduced.matches) {
        const anim = menu.animate([
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(1.05556, 1.05)', offset: .5 },
          { opacity: 1, offset: .6 },
          { transform: 'scale(.5, 0)', opacity: 0 }
        ], { duration: 500, easing: 'ease-in-out', fill: 'forwards' });
        closing = anim;
        anim.finished.then(() => {
          if (closing !== anim) return;
          menu.hidden = true;
          anim.cancel();
          closing = null;
        }, () => {});
      } else menu.hidden = !open;
    }

    function note(text, state = '', detail = '') {
      set(status, text);
      status.title = detail || text;
      status.dataset.state = state;
    }

    function showMeter(value) {
      set(phase, value.text);
      const known = value.total > 0 && value.loaded <= value.total;
      const amount = value.loading && (value.loaded || known) ? sizes(value.loaded, known ? value.total : null) : '';
      set(bytes, amount);
      bytes.hidden = !amount;
      pct.hidden = !known || !value.loading;
      if (!pct.hidden) {
        const percent = Math.floor(value.loaded * 100 / value.total);
        pct.setAttribute('aria-valuenow', String(percent));
        set(pct, percent + '%');
      } else if (pct.hasAttribute('aria-valuenow')) {
        pct.removeAttribute('aria-valuenow');
        set(pct, '');
      }
    }

    function selectionCount() {
      const count = chosen.size;
      set(all, count === usable.length ? 'Deselect all' : 'Select all');
      main.disabled = !count;
      const summary = usable.length === 1 ? (count ? '1 selected' : 'None selected')
        : count + ' of ' + usable.length + ' selected';
      note(summary, 'selection');
    }

    function check(key, row, checked) {
      if (checked) chosen.add(key);
      else chosen.delete(key);
      row.card.classList.toggle('selected', checked);
      row.check.input.checked = checked;
    }

    function select(on, keyboard = false) {
      dropdown(false, false);
      picking = on;
      chosen.clear();
      for (const [key, row] of usable) {
        if (on && !row.check) {
          row.check = SaverGestures.checkbox('Select file ' + row.number, checked => {
            if (!picking) return;
            check(key, row, checked);
            selectionCount();
          });
          row.card.append(row.check.root);
        }
        if (row.check) {
          row.check.root.hidden = !on;
          check(key, row, false);
        }
      }
      for (const row of rows.values()) row.control.hidden = on;
      signature = null;
      transfer(last);
      if (keyboard) (on ? usable[0][1].check.input : main).focus();
    }

    // Actualizar los bytes no vuelve a construir la lista ni reinicia el círculo.
    function transfer(value, restoring = false) {
      last = value;
      const busy = value?.state === 'busy';
      const error = value?.state === 'err';
      if (busy) showMeter(value);
      const next = [value?.state, value?.mode, value?.stale, value?.changed, ...(value?.rows || []), picking].join(':');
      if (next === signature) return;
      signature = next;
      if (busy || error) dropdown(false, false);
      meter.hidden = !busy;
      status.hidden = busy;
      actions.hidden = busy || !!value?.stale || (!error && (!multi || !usable.length));
      bulk.hidden = !(picking || error);
      all.hidden = !picking;
      set(cancel, error ? 'Done' : 'Cancel');
      set(main.firstElementChild, error ? 'Retry' : 'Download');
      if (picking || error) {
        main.removeAttribute('aria-expanded');
        main.removeAttribute('aria-controls');
      } else {
        main.setAttribute('aria-expanded', String(expanded));
        main.setAttribute('aria-controls', menu.id);
      }
      main.disabled = busy;
      for (const [key, row] of usable) {
        const state = value?.rows.get(key);
        const disabled = error || !!state || (busy && (value.mode !== 'direct' || !!value.changed));
        if (row.state === state && row.locked === disabled) continue;
        row.state = state;
        row.locked = disabled;
        const control = row.control;
        const hint = hints[state];
        showIcon(row, state, restoring);
        control.setAttribute('aria-disabled', String(disabled));
        control.setAttribute('aria-busy', String(state === 'busy'));
        control.setAttribute('aria-label', hint ? hint + ' · ' + row.label : row.action);
        control.title = hint ? hint + ' · ' + row.label : row.title;
      }
      if (picking) selectionCount();
      else if (error || value?.state === 'ok') note(value.text, value.state, value.detail);
      else if (!busy) note(notice, complete ? '' : 'err');
    }

    for (const [key, row] of usable) {
      row.control.onclick = event => {
        if (!event.isTrusted || picking || row.control.getAttribute('aria-disabled') === 'true') return;
        handlers.save('direct', [key]);
      };
    }
    function parkFocus(event) {
      if (event.detail === 0) find('.sheet-handle').focus({ preventScroll: true });
    }

    main.onclick = event => {
      if (!event.isTrusted || main.disabled) return;
      if (last?.state === 'err') {
        parkFocus(event);
        return handlers.save('retry');
      }
      if (picking) {
        const keys = [...chosen];
        if (!keys.length) return;
        parkFocus(event);
        select(false);
        handlers.save('individual', keys);
        return;
      }
      dropdown(!expanded);
      if (expanded && !event.detail) (zip.disabled ? individual : zip).focus();
    };
    zip.onclick = event => {
      if (!event.isTrusted || !expanded || !complete) return;
      parkFocus(event);
      dropdown(false, false);
      handlers.save('zip', [...rows.keys()]);
    };
    individual.onclick = event => {
      if (!event.isTrusted || !expanded) return;
      handlers.clear();
      select(true, !event.detail);
    };
    all.onclick = event => {
      if (!event.isTrusted || !picking) return;
      const value = chosen.size !== usable.length;
      for (const [key, row] of usable) check(key, row, value);
      selectionCount();
    };
    cancel.onclick = event => {
      if (!event.isTrusted) return;
      if (picking) select(false, !event.detail);
      else {
        handlers.clear();
        if (event.detail === 0) {
          if (actions.hidden) parkFocus(event);
          else main.focus({ preventScroll: true });
        }
      }
    };
    container.addEventListener('pointerdown', event => {
      if (expanded && !actions.contains(event.target)) dropdown(false);
    }, { signal });
    actions.addEventListener('focusout', event => {
      if (expanded && event.relatedTarget && !actions.contains(event.relatedTarget)) dropdown(false);
    }, { signal });

    function keydown(event) {
      if (event.key === 'Escape') {
        if (expanded) {
          dropdown(false);
          main.focus({ preventScroll: true });
        } else if (picking) select(false, true);
        else return false;
        return true;
      }
      const focus = container.getRootNode().activeElement;
      if (!picking && actions.contains(focus) && main.hasAttribute('aria-expanded') &&
          (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        if (!expanded) dropdown(true);
        const second = zip.disabled || focus === zip || (focus === main && event.key === 'ArrowUp');
        (second ? individual : zip).focus();
        return true;
      }
      return false;
    }

    function dispose() {
      events.abort();
      closing?.cancel();
      for (const stop of cleanup) stop();
      footer.replaceChildren();
      bulk.replaceChildren();
      bulk.hidden = true;
    }
    transfer(currentTransfer, true);
    return { transfer, keydown, dispose };
  }

  globalThis.SaverToolbar = { mount };
})();
