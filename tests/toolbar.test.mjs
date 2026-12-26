import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const code = await readFile(new URL('../ui/toolbar.js', import.meta.url), 'utf8');

// Solo las propiedades que actualiza el pie. No hacen falta un DOM externo
// ni animaciones para comprobar los textos y los atributos de accesibilidad.
function setup(t, reduced = true, currentTransfer = null) {
  const view = { AbortController, matchMedia: () => ({ matches: reduced }) };
  runInNewContext(code, view);
  const elements = new Map();
  function find(selector) {
    if (!elements.has(selector)) {
      const attrs = new Map();
      elements.set(selector, {
        hidden: true, firstElementChild: {}, dataset: {},
        addEventListener() {}, replaceChildren() {},
        setAttribute: (name, value) => attrs.set(name, value),
        getAttribute: name => attrs.get(name),
        hasAttribute: name => attrs.has(name),
        removeAttribute: name => attrs.delete(name)
      });
    }
    return elements.get(selector);
  }
  const item = { available: true };
  const control = find('row');
  const rows = new Map([['a', { control, item, label: 'photo 01', action: 'Download photo 01' }]]);
  const bar = view.SaverToolbar.mount({ querySelector: find, addEventListener() {} }, rows, {}, currentTransfer);
  t.after(bar.dispose);
  function update(loaded, total, loading = true, state = 'busy') {
    bar.transfer({
      state: 'busy', text: 'Downloading 01', mode: 'individual', rows: new Map([['a', state]]),
      loaded, total, loading
    });
  }
  return { control, update, pct: find('.meter-percent'), bytes: find('.meter-size') };
}

test('el pie conserva el 29 % exacto y muestra los primeros bytes de un archivo grande', t => {
  const { update, pct, bytes } = setup(t);
  update(29_000_000, 100_000_000);
  assert.equal(pct.textContent, '29%');
  assert.equal(pct.getAttribute('aria-valuenow'), '29');
  assert.equal(bytes.textContent, '29.0 of 100.0 MB');
  update(16_384, 4_709_971);
  assert.equal(bytes.textContent, '16.4 KB of 4.7 MB');
  update(68, 4_709_971);
  assert.equal(bytes.textContent, '68 B of 4.7 MB');
  assert.equal(pct.textContent, '0%');
});

test('un total desconocido o superado retira el porcentaje anterior y la verificación oculta los bytes', t => {
  const { update, pct, bytes } = setup(t);
  for (const total of [null, 100]) {
    update(100, 100);
    assert.equal(pct.textContent, '100%');
    update(24_000, total);
    assert.equal(pct.hidden, true);
    assert.equal(pct.hasAttribute('aria-valuenow'), false);
    assert.equal(pct.textContent, '');
    assert.equal(bytes.textContent, '24.0 KB');
  }
  update(24_000, 24_000, false);
  assert.ok(bytes.hidden && pct.hidden);
});

test('la misma fila cambia de espera a actividad y éxito sin reactivar el botón', t => {
  const { control, update } = setup(t);
  for (const state of ['queued', 'busy', 'ok']) {
    update(0, null, true, state);
    assert.equal(control.dataset.transfer, state);
    assert.equal(control.getAttribute('aria-disabled'), 'true');
    assert.equal(control.getAttribute('aria-busy'), String(state === 'busy'));
  }
});

test('un archivo rápido se anuncia al guardar y la marca espera el final de la flecha', async t => {
  const { control, update } = setup(t, false);
  let finish;
  const finished = new Promise(resolve => { finish = resolve; });
  control.getAnimations = () => [{ animationName: 'saver-arrow', finished }];
  update(1, 2);
  update(2, 2, false, 'ok');
  assert.equal(control.getAttribute('aria-busy'), 'false');
  assert.equal(control.getAttribute('aria-label'), 'Saved · photo 01');
  assert.equal(control.dataset.transfer, 'busy');
  finish();
  await finished;
  assert.equal(control.dataset.transfer, 'ok');
});

test('una animación cancelada no repone una marca que ya dejó de corresponder a la fila', async t => {
  const { control, update } = setup(t, false);
  let cancel;
  const finished = new Promise((_, reject) => { cancel = reject; });
  control.getAnimations = () => [{ animationName: 'saver-arrow', finished }];
  update(1, 2);
  update(2, 2, false, 'ok');
  update(0, null, true, 'queued');
  cancel(new Error('cancelada'));
  await finished.catch(() => {});
  assert.equal(control.dataset.transfer, 'queued');
  assert.equal(control.getAttribute('aria-label'), 'Queued · photo 01');
});

test('sin una flecha pendiente, la marca aparece en cuanto se confirma el guardado', t => {
  const { control, update } = setup(t, false);
  control.getAnimations = () => [];
  update(1, 2);
  update(2, 2, false, 'ok');
  assert.equal(control.dataset.transfer, 'ok');
});

test('reabrir conserva la actividad sin repetir el gesto y una descarga nueva sí lo reproduce', t => {
  const { control, update } = setup(t, false, {
    state: 'busy', text: 'Downloading 01', mode: 'individual', rows: new Map([['a', 'busy']]),
    loaded: 1, total: 3, loading: true
  });
  assert.equal(control.dataset.transfer, 'busy');
  assert.equal(control.getAttribute('aria-busy'), 'true');
  update(2, 3);
  assert.equal(control.dataset.resumed, '');
  update(3, 3, false, 'ok');
  assert.equal(control.dataset.transfer, 'ok');
  update(1, 3);
  assert.equal(control.dataset.resumed, undefined);
  assert.equal(control.dataset.transfer, 'busy');
});
