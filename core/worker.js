import './route.js';
import { readPost } from './read.js';
import { catalog, describe } from './catalog.js';

const offscreen = chrome.runtime.getURL('download/offscreen.html');
let creating;

async function createIfNeeded() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [offscreen] });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: offscreen, reasons: ['BLOBS'], justification: 'Validate media and create ZIP files without sending file contents through messages.'
  });
}

function ensureOffscreen() {
  // getContexts puede ver el documento antes de que sus módulos estén listos.
  creating ??= createIfNeeded().finally(() => { creating = null; });
  return creating;
}

async function sendStatus(job, state, text, details, attempts = 1) {
  const status = {
    type: 'status', id: job.id, token: job.token, itemKey: job.itemKey, state, text, ...details
  };
  // Los avances son prescindibles. Para los resultados, confirma la recepción
  // en el documento original. Si falló la preparación, reintenta offscreen.
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 120 * attempt));
    const ack = await chrome.tabs.sendMessage(job.tabId, status, { documentId: job.documentId }).catch(() => null);
    if (state === 'busy') return;
    if (ack?.ok) return { ok: true };
  }
  return { ok: false };
}

// Una foto o un Live sin URI puede cambiar de posición entre dos lecturas.
// Usar una huella de la ruta y los parámetros de contenido, sin enviar la URL
// del clip a la pestaña ni confundir la renovación de la firma con otra foto.
async function identifyUnkeyed(items) {
  await Promise.all(items.map(async item => {
    if (item.mediaId || !item.choices.length) return;
    const url = new URL(item.choices[0].urls[0]);
    for (const name of ['x-signature', 'x-expires']) url.searchParams.delete(name);
    url.searchParams.sort();
    const bytes = new TextEncoder().encode(url.origin + url.pathname + url.search);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    item.reference = '~' + btoa(String.fromCharCode(...new Uint8Array(hash)));
  }));
}

// Las posiciones 01, 02… son de presentación. Para descargar se cruzan las
// claves y los identificadores de la vista con una lectura nueva de Douyin.
function selectItems(post, request) {
  const bundle = request.key === 'zip';
  const individual = request.key === 'individual';
  const refs = request.selection;
  const invalid = () => {
    throw Object.assign(new Error('The list changed or is incomplete. Reopen the panel.'), { stale: true });
  };
  if (!Array.isArray(refs) || !refs.length || refs.length > post.items.length ||
      post.items.length !== request.count || (bundle && (refs.length < 2 || refs.length !== request.count)) ||
      (!individual && !bundle && (refs.length !== 1 || refs[0]?.key !== request.key))) invalid();
  const wanted = new Map(refs.map(ref => [ref?.key, ref?.mediaId]));
  const items = post.items.filter(item => wanted.has(item.key));
  if (items.length !== refs.length || items.some(item => !item.choices.length ||
      (item.mediaId || item.reference || '') !== wanted.get(item.key))) invalid();
  return { items, bundle, individual };
}

async function fromPage(request, sender) {
  const { documentId, tab } = sender;
  if (!tab || !documentId || sender.frameId !== 0 || !saverRoute(sender.url) ||
      typeof request.id !== 'string' || !/^[1-9]\d{5,21}$/.test(request.id)) {
    throw new Error('Open a Douyin post.');
  }
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id, documentIds: [documentId] }, world: 'MAIN', func: readPost, args: [request.id]
  });
  if (result?.excessive) throw new Error('This gallery has more than 200 photos.');
  if (!result) return { waiting: true };
  if (result.id !== request.id || saverRoute(result.href)?.id !== request.id) {
    throw new Error('The post changed. Reopen the panel.');
  }
  const post = catalog(result);
  // Douyin puede publicar la calidad de un MP4 antes de rellenar playAddr.
  // Solo el panel vuelve a consultar, y solo si aún no hay una opción utilizable.
  if (request.type === 'scan' && post.kind === 'video' && !post.items[0]?.choices.length &&
      result.video?.variants.some(v => v.same && v.urls.length === 0)) return { waiting: true };
  await identifyUnkeyed(post.items);
  if (request.type === 'scan') return { post: describe(post) };

  if (typeof request.token !== 'string' || !/^[\w-]{1,64}$/.test(request.token)) throw new Error('Invalid request.');
  const { items, bundle, individual } = selectItems(post, request);
  const job = { id: post.id, tabId: tab.id, documentId, token: request.token };
  await ensureOffscreen();
  const accepted = await chrome.runtime.sendMessage({ type: 'prepare', job, items, bundle, individual });
  if (!accepted?.ok) throw new Error(accepted?.error || 'Could not prepare the download.');
  return { accepted: true };
}

// Registrar el ID de Chrome permite recuperar el final de la descarga si MV3
// suspende este worker mientras el usuario elige dónde guardar.
const finishing = new Map();
const fallback = new Map();
function finish(downloadId, hint, attempt = 0) {
  // No descartar eventos mientras search devuelve una instantánea anterior.
  const previous = finishing.get(downloadId) || Promise.resolve();
  const current = previous.then(() => inspect(downloadId, hint)).catch(() => {
    // Chrome ya aceptó el Blob. Un fallo de consulta no permite revocarlo.
    if (attempt < 4) setTimeout(() => finish(downloadId, hint, attempt + 1), 250 * 2 ** attempt);
  }).finally(() => {
    if (finishing.get(downloadId) === current) finishing.delete(downloadId);
  });
  finishing.set(downloadId, current);
  return current;
}

async function inspect(downloadId, hint) {
  const key = 'save.' + downloadId;
  const record = fallback.get(key) || (await chrome.storage.session.get(key))[key];
  if (!record) return;
  const [download] = await chrome.downloads.search({ id: downloadId }).catch(error => {
    if (hint) return [{ state: hint }];
    throw error;
  });
  const state = hint || download?.state;
  if (state === 'in_progress') return;
  const ok = state === 'complete';
  // release es idempotente. Si el mensaje se pierde, finish puede volver a
  // liberar el turno sin repetir la descarga ni perder el registro de guardado.
  const ack = await chrome.runtime.sendMessage({
    type: 'release', token: record.job.token, itemKey: record.job.itemKey
  }).catch(() => null);
  if (!ack?.ok) {
    const pages = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [offscreen] });
    if (pages.length) throw new Error('Could not release the download slot.');
  }
  const { job, success, bytes, alternate, width, height } = record;
  const details = { bytes, alternate };
  if (ok && width && height) Object.assign(details, { width, height });
  await sendStatus(job, ok ? 'ok' : 'err', ok ? success : 'Download canceled or interrupted.', details, 3);
  if (!fallback.delete(key)) await chrome.storage.session.remove(key);
}

async function fromOffscreen(message) {
  const { job, type, name, url, text, width, height } = message;
  if (type === 'progress') return sendStatus(job, 'busy', '', { progress: message.progress, seq: message.seq });
  if (type === 'failed') return sendStatus(job, 'err', text);
  if (typeof job.id !== 'string' || !/^[1-9]\d{5,21}$/.test(job.id) ||
      typeof url !== 'string' || !url.startsWith('blob:' + chrome.runtime.getURL('')) || typeof name !== 'string' ||
      (job.itemKey !== undefined && (job.itemKey !== name.split('.')[0] || name.endsWith('.zip'))) ||
      !/^(?:(?:img_\d{2,3})\.(?:jpg|webp|png|avif)|(?:video|live)_\d{2,22}\.mp4|douyin_note_\d{6,22}\.zip)$/.test(name)) {
    throw new Error('Unsupported file.');
  }
  const directory = job.itemKey ? 'douyin/' + job.id + '/' : 'douyin/';
  const downloadId = await chrome.downloads.download({
    url, filename: directory + name, conflictAction: 'uniquify', saveAs: false
  });
  const key = 'save.' + downloadId;
  const record = { job, success: text, bytes: message.bytes, alternate: !!message.alternate };
  if (!name.endsWith('.zip') && Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
    Object.assign(record, { width, height });
  }
  await chrome.storage.session.set({ [key]: record }).catch(() => fallback.set(key, record));
  // El evento puede haber llegado antes del registro si el archivo era pequeño.
  await finish(downloadId);
  return { ok: true };
}

chrome.downloads.onChanged.addListener(change => {
  if (change.state && change.state.current !== 'in_progress') finish(change.id, change.state.current);
});
chrome.downloads.onErased.addListener(id => finish(id, 'erased'));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  let task;
  if (sender.url === offscreen && ['save', 'progress', 'failed'].includes(msg.type)) {
    task = fromOffscreen(msg);
  } else if (sender.tab && ['scan', 'start'].includes(msg.type)) {
    task = fromPage(msg, sender);
  } else return;
  task.then(reply, e => reply(e.stale ? { error: e.message, stale: true } : { error: e.message }));
  return true;
});
