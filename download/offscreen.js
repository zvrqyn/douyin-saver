import { prepare } from './prepare.js';

const worker = chrome.runtime.getURL('core/worker.js');
const jobs = new Map();
const LIMIT = 6;
let active = 0;

// Tras F5 sigue activa la cola del documento anterior. Dentro del mismo documento
// se conservan las solicitudes independientes con tokens distintos.
function overlaps(job, keys) {
  const matches = task => task.job.tabId === job.tabId && task.job.id === job.id &&
    task.job.documentId !== job.documentId && task.items.some(item => keys.has(item.key));
  for (const { running, pending } of jobs.values()) {
    if ([...running.values()].some(matches) || pending.some(matches)) return true;
  }
  return false;
}

// Un lote ocupa una sola solicitud. Se conserva hasta que el navegador haya
// terminado de guardar su último archivo, aunque ya no exista la pestaña.
function pump() {
  for (const batch of jobs.values()) {
    while (active < LIMIT && batch.running.size < 3 && batch.pending.length) {
      const task = batch.pending.shift();
      batch.running.set(task.job.itemKey, task);
      active++;
      void run(task);
    }
  }
}

function release(token, itemKey) {
  const batch = jobs.get(token);
  const task = batch?.running.get(itemKey);
  if (!task) return;
  if (task.url) URL.revokeObjectURL(task.url);
  batch.running.delete(itemKey);
  active--;
  if (!batch.pending.length && !batch.running.size) jobs.delete(token);
  pump();
}

// Repetir únicamente el aviso. Un segundo save podría duplicar el archivo.
async function reportFailure(job, text) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 120 * attempt));
    const ack = await chrome.runtime.sendMessage({ type: 'failed', job, text }).catch(() => null);
    if (ack?.ok) return;
  }
}

async function run(task) {
  const { job, items, bundle } = task;
  // Los mensajes breves pueden llegar en distinto orden en un arranque de MV3.
  let seq = 0;
  function progress(value) {
    chrome.runtime.sendMessage({ type: 'progress', job, seq: ++seq, progress: value }).catch(() => {});
  }
  try {
    const { blob, name, width, height, alternate } = await prepare({ id: job.id, items, bundle }, progress);
    task.url = URL.createObjectURL(blob);
    const dimensions = width ? ' · ' + width + ' × ' + height : '';
    const text = (bundle ? 'ZIP saved' : name + dimensions) + (alternate ? ' · alternate version' : '');
    const result = await chrome.runtime.sendMessage({
      type: 'save', job, url: task.url, name, text, bytes: blob.size, alternate, ...(!bundle && { width, height })
    });
    if (!result?.ok) throw new Error(result?.error || 'Your browser could not save the file.');
  } catch (error) {
    // Un fallo de validación no bloquea el resto de una selección individual.
    if (jobs.get(job.token)?.running.get(job.itemKey) !== task) return;
    release(job.token, job.itemKey);
    return reportFailure(job, error.message);
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.url !== worker) return;
  if (message.type === 'release') {
    release(message.token, message.itemKey);
    reply({ ok: true });
    return;
  }
  if (message.type !== 'prepare') return;
  const { job, bundle, individual, items } = message;
  if (jobs.size >= LIMIT || jobs.has(job.token)) {
    reply({ error: 'Several downloads are in progress. Wait for one to finish.' });
    return;
  }
  const keys = new Set(Array.isArray(items) ? items.map(item => item.key) : []);
  if (!keys.size || (individual && (bundle || keys.size !== items.length))) {
    reply({ error: 'Invalid file selection.' });
    return;
  }
  if (overlaps(job, keys)) {
    reply({ error: 'At least one selected file is already downloading.' });
    return;
  }
  const pending = individual
    ? items.map(item => ({ job: { ...job, itemKey: item.key }, items: [item], bundle: false }))
    : [{ job, items, bundle }];
  jobs.set(job.token, { running: new Map(), pending });
  reply({ ok: true });
  pump();
});
