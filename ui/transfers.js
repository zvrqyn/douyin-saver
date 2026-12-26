// Vive en la pestaña, fuera del panel. Al cerrar y volver a abrir no se
// pierden ni las transferencias activas ni las claves pendientes de reintento.
(() => {
  'use strict';

  const identity = item => item.mediaId || item.reference || '';
  const positions = new WeakMap();

  // Cada lectura del panel es una lista nueva. Un Live tardío puede mover
  // una imagen de fila sin que cambien ni su clave ni su identidad.
  function references(post) {
    if (positions.has(post)) return positions.get(post);
    const map = new Map();
    post.items.forEach((item, i) => {
      if (item.available) map.set(item.key, {
        key: item.key, mediaId: identity(item), kind: item.kind,
        count: post.items.length, number: String(i + 1).padStart(2, '0')
      });
    });
    positions.set(post, map);
    return map;
  }

  function savedFile({ ref, width, height }) {
    const image = ref.kind === 'image';
    const kind = image ? 'Photo' : ref.kind === 'live' ? 'Live clip' : 'Video';
    const number = ref.count > 1 ? ' ' + ref.number : '';
    const verified = n => Number.isSafeInteger(n) && n > 0;
    const size = verified(width) && verified(height) ? ' · ' + width + ' × ' + height : '';
    return kind + number + ' saved' + size;
  }

  function progressOf(batch, entries, active) {
    const zip = batch.mode === 'zip';
    const count = entries.length;
    const saved = entries.filter(e => e.state === 'ok').length;
    const failed = count - active.length - saved;
    const loading = active.some(e => !e.phase || e.phase === 'downloading');
    const single = count === 1 && !zip;
    const first = entries[0];
    let text;
    if (first.phase === 'zipping' && zip) text = 'Creating ZIP';
    else if (!loading) {
      const verifying = active.some(e => e.phase === 'verifying');
      text = (verifying ? 'Verifying' : 'Saving') +
        (zip ? (verifying ? ' files' : ' ZIP') : single ? ' ' + first.ref.number : ' files');
    } else if (zip) text = 'Collecting ' + first.ready + ' of ' + batch.count;
    else if (single) text = 'Downloading ' + first.ref.number;
    else if (saved || failed) text = saved + ' of ' + count + ' saved';
    else text = 'Downloading ' + count + ' files';

    // Una lámina en cola sin tamaño conocido impide calcular el porcentaje.
    // Se suman bytes de la misma selección, nunca porcentajes o intentos previos.
    const loaded = entries.reduce((n, e) => n + e.loaded, 0);
    const total = !failed && entries.every(e => e.total > 0)
      ? entries.reduce((n, e) => n + e.total, 0) : null;
    return { text, loaded, total, loading };
  }

  function resultOf(batch, entries, post) {
    const failed = entries.filter(e => e.state === 'err');
    const zip = batch.mode === 'zip';
    if (failed.length) {
      const saved = entries.length - failed.length;
      const lead = saved ? saved + ' saved · ' : '';
      const reason = failed[0].text;
      // Si volvieron a abrir una nota editada, un reintento debe conservar
      // las mismas láminas. El botón Listo permite descartar este aviso.
      if (post) {
        const available = references(post);
        const refs = zip ? batch.zipRefs : failed.map(e => e.ref);
        if ((zip && refs.length !== post.items.length) || refs.some(ref => available.get(ref.key)?.mediaId !== ref.mediaId)) {
          return { state: 'err', stale: true, text: lead + 'The file list changed. Select your files again.' };
        }
      }
      if (failed.some(e => e.stale)) {
        return { state: 'err', stale: true, text: lead + 'The file list changed. Reopen the panel.' };
      }
      const text = zip ? 'ZIP download failed' : failed.length === 1 ? 'File ' + failed[0].ref.number + ' failed'
        : failed.length + ' failed';
      return { state: 'err', text: lead + text, detail: reason };
    }
    const text = zip ? 'ZIP saved · ' + batch.count + (batch.count === 1 ? ' file' : ' files')
      : entries.length === 1 ? savedFile(entries[0]) : entries.length + ' files saved';
    const suffix = entries.some(e => e.alternate) ? ' · alternate version' : '';
    return { state: 'ok', text: text + suffix, detail: entries.length === 1 ? entries[0].text : '' };
  }

  class Transfers {
    constructor(send, notify) {
      this.send = send;
      this.notify = notify;
      this.batches = new Map();
      this.recent = new Map();
    }

    // Un clic en otra flecha puede sustituir el aviso, pero no el breve
    // bloqueo de la primera. Una foto nueva en la misma fila sí es válida.
    remember(id, refs) {
      const recent = this.recent.get(id) || new Map();
      this.recent.set(id, recent);
      // Un lote explícito puede volver a guardar la misma referencia.
      // Su plazo debe sobrevivir al temporizador del primer clic.
      const saved = refs.map(({ key, mediaId }) => ({ key, mediaId }));
      for (const ref of saved) recent.set(ref.key, ref);
      setTimeout(() => {
        for (const ref of saved) if (recent.get(ref.key) === ref) recent.delete(ref.key);
        if (!recent.size) this.recent.delete(id);
        this.notify(id);
      }, 1400);
    }

    snapshot(id, post) {
      const batch = this.batches.get(id);
      const recent = this.recent.get(id);
      if (!batch && !recent) return null;
      const view = post && references(post);
      const matches = ref => !view || view.get(ref.key)?.mediaId === ref.mediaId;
      const rows = new Map();
      if (recent && batch?.entries.get('zip')?.state !== 'busy') {
        for (const ref of recent.values()) if (matches(ref)) rows.set(ref.key, 'ok');
      }
      const idle = () => rows.size ? { state: 'idle', rows } : null;
      if (!batch) return idle();
      const entries = [...batch.entries.values()].map(e => {
        const current = view?.get(e.ref.key);
        return current && current.mediaId === e.ref.mediaId && current !== e.ref ? { ...e, ref: current } : e;
      });
      const active = entries.filter(e => e.state === 'busy');
      const status = active.length
        ? { state: 'busy', ...progressOf(batch, entries, active) }
        : resultOf(batch, entries, post);
      const changed = view && (batch.zipRefs
        ? batch.count !== post.items.length || batch.zipRefs.some(ref => !matches(ref))
        : entries.some(e => !matches(e.ref)));
      if (changed && status.state === 'ok') return idle();
      if (changed && active.length) {
        status.text = 'Processing previous selection';
        status.changed = true;
      }
      if (batch.mode !== 'zip' && !status.stale && status.state !== 'ok') {
        for (const e of entries) {
          if (!matches(e.ref)) continue;
          const queued = batch.mode === 'individual' && e.state === 'busy' && !e.seq;
          rows.set(e.ref.key, queued ? 'queued' : e.state);
        }
      }
      return { ...status, mode: batch.mode, rows };
    }

    start(post, mode, keys) {
      const wanted = new Set(keys);
      const selected = [...references(post).values()].filter(ref => wanted.has(ref.key));
      if (!selected.length || selected.length !== keys.length ||
          (mode === 'zip' && selected.length !== post.items.length)) return false;
      const recent = this.recent.get(post.id);
      if (mode === 'direct' && selected.some(ref => recent?.get(ref.key)?.mediaId === ref.mediaId)) return false;
      return this.begin(post.id, mode, selected);
    }

    retry(id, post) {
      const batch = this.batches.get(id);
      const status = this.snapshot(id, post);
      if (status?.state !== 'err' || status.stale) return false;
      const refs = batch.mode === 'zip' ? batch.zipRefs : [...batch.entries.values()]
        .filter(e => e.state === 'err').map(e => e.ref);
      return this.begin(id, batch.mode, post ? refs.map(r => references(post).get(r.key)) : refs);
    }

    begin(id, mode, refs) {
      let batch = this.batches.get(id);
      if (batch && this.snapshot(id).state === 'busy') {
        if (batch.mode !== 'direct' || mode !== 'direct' || refs.some(ref => batch.entries.has(ref.key))) return false;
      } else {
        // Sustituir el aviso anterior directamente, sin volver al texto de reposo entre clics.
        clearTimeout(batch?.timer);
        batch = { id, count: refs[0].count, mode, entries: new Map() };
        this.batches.set(id, batch);
      }
      const bundle = mode === 'zip';
      if (bundle) batch.zipRefs = refs;
      const groups = mode === 'direct' ? refs.map(ref => [ref]) : [refs];
      for (const group of groups) {
        const token = crypto.randomUUID();
        const key = mode === 'direct' ? group[0].key : mode;
        const targets = mode === 'individual' ? group : [group[0]];
        for (const ref of targets) {
          batch.entries.set(bundle ? 'zip' : ref.key, {
            ref, token, state: 'busy', loaded: 0, total: null, ready: 0, seq: 0
          });
        }
        const selection = group.map(({ key, mediaId }) => ({ key, mediaId }));
        void this.submit({ type: 'start', id, count: group[0].count, token, key, selection });
      }
      this.notify(id);
      return true;
    }

    async submit(request) {
      let reason, stale = false;
      try {
        const reply = await this.send(request);
        if (reply?.accepted) return;
        stale = !!reply?.stale;
        reason = reply?.error || 'Reload the post and try again.';
      } catch {
        reason = 'Couldn’t start the download. Reload the tab and try again.';
      }
      this.receive({ id: request.id, token: request.token, state: 'err', text: reason, stale });
    }

    receive({ id, token, itemKey, state, text, seq, progress, bytes, alternate, width, height, stale }) {
      const batch = this.batches.get(id);
      if (!batch || !['busy', 'ok', 'err'].includes(state)) return;
      // Un rechazo al iniciar afecta al grupo entero. Después de aceptarlo,
      // cada archivo individual se identifica con el par token + itemKey.
      if (batch.mode === 'individual' && !itemKey && state !== 'err') return;
      const affected = itemKey ? [batch.entries.get(itemKey)] : batch.entries.values();
      let changed = false;
      for (const e of affected) {
        if (!e || e.token !== token || e.state !== 'busy') continue;
        if (state === 'busy') {
          if (!progress || !Number.isSafeInteger(seq) || seq <= e.seq) continue;
          e.seq = seq;
          e.phase = progress.phase;
          e.loaded = progress.loaded;
          e.total = progress.total;
          e.ready = progress.ready;
        } else {
          e.state = state;
          e.stale = stale;
          e.text = text;
          e.alternate = alternate;
          if (state === 'ok') {
            if (bytes > 0) e.loaded = e.total = bytes;
            e.width = width;
            e.height = height;
            if (batch.mode === 'direct') this.remember(id, [e.ref]);
          }
        }
        changed = true;
      }
      if (!changed) return;
      if (state !== 'busy') {
        const entries = [...batch.entries.values()];
        if (entries.every(e => e.state !== 'busy')) {
          const saved = entries.filter(e => e.state === 'ok');
          if (batch.mode === 'individual' && saved.length) this.remember(id, saved.map(e => e.ref));
          if (saved.length === entries.length) batch.timer = setTimeout(() => this.clear(id), 3100);
        }
      }
      this.notify(id);
    }

    clear(id) {
      const batch = this.batches.get(id);
      if (!batch || this.snapshot(id).state === 'busy') return;
      clearTimeout(batch.timer);
      this.batches.delete(id);
      this.notify(id);
    }
  }

  globalThis.SaverTransfers = Transfers;
})();
