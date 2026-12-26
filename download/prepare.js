import { mediaURL } from '../core/catalog.js';
import { verify } from './check.js';
import { zip } from './zip.js';

const IDLE_MS = 30_000;
const byteSize = n => Number.isSafeInteger(n) && n > 0 ? n : null;

function monitor(items, progress) {
  // También cuentan las entradas que aún esperan un carril.
  const entries = items.map(({ choices }) => ({
    loaded: 0, total: byteSize(choices[0]?.size), received: false
  }));
  let ready = 0, nextUpdate = 0, timer, last;

  function cancelPending() {
    clearTimeout(timer);
    timer = undefined;
  }

  // La fase representa el lote. Puede haber otra descarga mientras se valida una foto.
  function report(phase, force = false) {
    if (!progress) return;
    phase ??= entries.every(e => e.received) ? 'verifying' : 'downloading';
    let loaded = 0, total = 0;
    for (const entry of entries) {
      loaded += entry.loaded;
      if (total !== null) total = entry.total === null ? null : total + entry.total;
    }
    total = byteSize(total);
    const now = performance.now();
    if (last?.phase === phase && last.total === total) {
      if (last.loaded === loaded && last.ready === ready) return;
      // Un solo aviso pendiente para los tres carriles, incluso si la red se detiene.
      if (!force && last.loaded > 0 && now < nextUpdate) {
        timer ??= setTimeout(() => {
          timer = undefined;
          report(undefined, true);
        }, nextUpdate - now);
        return;
      }
    }
    cancelPending();
    nextUpdate = now + 120;
    last = { phase, loaded, total, ready, count: entries.length };
    progress(last);
  }

  function watch(index) {
    const entry = entries[index];
    return {
      reset(total) {
        if (!entry.loaded && entry.total === total && !entry.received) return;
        const retry = entry.loaded > 0;
        entry.loaded = 0;
        entry.total = total;
        entry.received = false;
        report('downloading', retry);
      },
      chunk(bytes) {
        if (entry.total !== null && entry.loaded + bytes > entry.total) throw new Error('Invalid file size.');
        entry.loaded += bytes;
        if (timer === undefined || performance.now() >= nextUpdate) report('downloading');
      },
      received(size) {
        if (!size || (entry.total !== null && size !== entry.total)) throw new Error('Incomplete file.');
        entry.loaded = entry.total = size;
        entry.received = true;
        report();
      },
      validated() {
        ready++;
        if (ready < entries.length) report(undefined, ready === 1);
      }
    };
  }
  return { report, watch, cancelPending };
}

async function transfer(url, choice, kind, stop, meter) {
  if (!mediaURL(url, kind === 'image')) throw new Error('Unsupported source.');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  // Cada bloque mueve el vencimiento sin crear un temporizador por bloque.
  let deadline = performance.now() + IDLE_MS;
  let timer = setTimeout(checkIdle, IDLE_MS);
  function checkIdle() {
    const remaining = deadline - performance.now();
    if (remaining <= 0) cancel();
    else timer = setTimeout(checkIdle, Math.ceil(remaining));
  }
  stop.addEventListener('abort', cancel, { once: true });
  try {
    stop.throwIfAborted();
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal
    });
    controller.signal.throwIfAborted();
    const { headers, body } = response;
    if (response.status !== 200 || !body || headers.has('content-range') ||
        /text|html|json|xml/i.test(headers.get('content-type'))) {
      throw new Error('Invalid server response.');
    }
    // Fetch entrega bytes decodificados. Una longitud comprimida no mide el Blob.
    const raw = headers.get('content-length');
    const length = !headers.has('content-encoding') && /^\d+$/.test(raw) ? byteSize(Number(raw)) : null;
    if (length !== null && choice.size !== null && length !== choice.size) {
      throw new Error('Invalid file size.');
    }
    if (length !== null) meter.reset(length);
    const stream = body.pipeThrough(new TransformStream({
      transform(chunk, output) {
        controller.signal.throwIfAborted();
        if (!chunk.byteLength) return;
        deadline = performance.now() + IDLE_MS;
        meter.chunk(chunk.byteLength);
        output.enqueue(chunk);
      },
      flush() { clearTimeout(timer); }
    }), { signal: controller.signal });
    const blob = await new Response(stream, { headers }).blob();
    controller.signal.throwIfAborted();
    meter.received(blob.size);
    const info = await verify(blob, choice, kind);
    controller.signal.throwIfAborted();
    return { blob, ...info };
  } finally {
    controller.abort();
    clearTimeout(timer);
    stop.removeEventListener('abort', cancel);
  }
}

async function obtain(item, signal, meter) {
  // Intentar primero los servidores del mismo archivo antes de bajar de calidad.
  const seen = new Set();
  for (const choice of item.choices) {
    const source = { ...choice, size: byteSize(choice.size) };
    for (const url of choice.urls) {
      if (seen.has(url) || seen.size >= 8) continue;
      seen.add(url);
      signal.throwIfAborted();
      meter.reset(source.size);
      try {
        const file = await transfer(url, source, item.kind, signal, meter);
        return { ...file, name: item.key + '.' + file.ext, alternate: choice !== item.choices[0] };
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }
  }
  throw new Error('Could not verify ' + item.key + '. Reload the post and try again.');
}

export async function prepare({ items, bundle, id }, progress) {
  const abort = new AbortController();
  const files = new Array(items.length);
  const status = monitor(items, progress);
  let index = 0;
  async function next() {
    while (index < items.length && !abort.signal.aborted) {
      const slot = index++;
      const meter = status.watch(slot);
      files[slot] = await obtain(items[slot], abort.signal, meter);
      abort.signal.throwIfAborted();
      meter.validated();
    }
  }
  try {
    status.report('downloading');
    await Promise.all(Array.from({ length: Math.min(items.length, 3) }, next));
    let file = files[0];
    if (bundle) {
      status.report('zipping');
      const blob = await zip(files);
      file = { blob, name: 'douyin_note_' + id + '.zip', alternate: files.some(f => f.alternate) };
    }
    status.report('saving');
    return file;
  } finally {
    status.cancelPending();
    abort.abort();
  }
}
