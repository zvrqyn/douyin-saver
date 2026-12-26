(() => {
  'use strict';

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let maskSequence = 0;

  function svg(parent, tag, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    parent.append(element);
    return element;
  }

  // Comimi. El label nativo mantiene la activación por clic, teclado y lector de pantalla.
  function checkbox(label, onChange) {
    const root = document.createElement('label');
    root.className = 'comimi-checkbox';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'comimi-checkbox-input';
    root.addEventListener('click', event => {
      event.stopPropagation();
      // Un click sintético podría provocar un change nativo.
      if (!event.isTrusted) event.preventDefault();
    });
    input.addEventListener('change', event => {
      if (event.isTrusted) onChange(input.checked, event);
    });

    function part(name) {
      const element = document.createElement('span');
      element.className = 'comimi-checkbox-' + name;
      return element;
    }
    const box = part('box');
    box.setAttribute('aria-hidden', 'true');
    box.append(part('stroke'), part('bg'));
    checkmark(box);
    const text = part('label');
    text.textContent = label;
    root.append(input, box, text);
    return { root, input };
  }

  // La selección y el guardado comparten el trazo de Comimi.
  // Cada copia necesita su propia máscara para poder animarse por separado.
  function checkmark(parent) {
    const check = svg(parent, 'svg', {
      viewBox: '0 0 11.04 8.31', class: 'comimi-checkbox-check', 'aria-hidden': 'true'
    });
    const id = 'dsp-checkbox-mask-' + ++maskSequence;
    const mask = svg(check, 'mask', { id });
    svg(mask, 'polyline', {
      class: 'comimi-checkbox-check-line',
      points: '1.5 4.09 4.26 6.81 9.53 1.5'
    });
    svg(check, 'path', {
      class: 'comimi-checkbox-check-path',
      mask: `url(#${id})`,
      d: 'm.52,3.08c.59-.59,1.54-.59,2.12,0l1.6,1.6L8.48.44c.59-.59,1.54-.59,2.12,0s.59,1.54,0,2.12l-5.3,5.3c-.28.28-.66.44-1.06.44s-.78-.16-1.06-.44L.52,5.2c-.59-.59-.59-1.54,0-2.12Z'
    });
  }

  // Puntero y teclado comparten una sola vuelta por opción.
  function preview(span, button, play, stop) {
    const events = new AbortController();
    const options = { signal: events.signal };
    const blocked = () => reduced.matches || document.hidden || span.hidden || button.hidden || button.disabled;

    button.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch' && !blocked()) play();
    }, options);
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible') && !blocked()) play();
    }, options);
    reduced.addEventListener('change', stop, options);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop();
    }, options);
    function dispose() {
      events.abort();
      stop();
    }
    return { options, blocked, dispose };
  }

  // 41/06 · la última tarjeta vuelve detrás de las otras dos.
  function cards(span, button) {
    const play = () => span.classList.add('playing');
    const stop = () => span.classList.remove('playing');
    const { options, dispose } = preview(span, button, play, stop);
    function finish(event) {
      if (event.animationName === 'saver-stack-return') stop();
    }
    span.addEventListener('animationend', finish, options);
    span.addEventListener('animationcancel', finish, options);
    return dispose;
  }

  const smooth = t => t * t * (3 - 2 * t);

  // Cada fila contiene el tiempo en ms, la pose y una curva opcional.
  function track(rows) {
    const points = rows.map(([ms, ...values]) => {
      const curve = typeof values.at(-1) === 'function' ? values.pop() : smooth;
      return { ms, values, curve };
    });
    return time => {
      const i = points.findIndex(p => p.ms > time);
      if (i === 0) return points[0].values;
      if (i === -1) return points.at(-1).values;
      const a = points[i - 1], b = points[i];
      const t = b.curve((time - a.ms) / (b.ms - a.ms));
      return a.values.map((v, j) => v + (b.values[j] - v) * t);
    };
  }

  // 02 · La correa. Paleta de contraste del menú oscuro.
  function books(span, button) {
    const background = span.previousElementSibling;
    const label = span.nextElementSibling;
    const backgroundTransform = background.style.transform;
    const labelTransform = label.style.transform;
    const width = 144;
    const icon = svg(span, 'svg', {
      viewBox: '-142 -105.5 284 211', width: '100%', height: '100%', 'aria-hidden': 'true'
    });
    const body = svg(icon, 'g', { 'data-p': 'cuerpo' });

    function pages(index) {
      const paper = svg(body, 'g', { 'data-p': 'p' + index });
      function fold(parent) {
        svg(parent, 'path', { fill: '#698fce', d: 'M-70.5 0H70.5L66 2.65H-66Z' });
        svg(parent, 'path', { fill: '#e8f0ff', d: 'M-66 2.5H66L70.5 5.1H-70.5Z' });
      }
      fold(paper);
      fold(svg(paper, 'g', { transform: 'translate(0 5)' }));
      return paper;
    }

    function book(index) {
      const volume = svg(body, 'g', { 'data-p': 'l' + index });
      const r = index === 0 ? 9 : 4.5, s = index === 2 ? 9 : 4.5, u = width / 2;
      svg(volume, 'path', {
        fill: '#99baff',
        d: `M${r-u} -14H${u-r}q${r} 0 ${r} ${r}V${14-s}q0 ${s} ${-s} ${s}H${s-u}q${-s} 0 ${-s} ${-s}V${r-14}q0 ${-r} ${r} ${-r}Z`
      });
      svg(volume, 'rect', { x: -57, y: -14, width: 9, height: 28, rx: 0, fill: '#e8f0ff' });
      return volume;
    }

    const paperA = pages(0), paperB = pages(1);
    const top = book(0), bottom = book(2), middle = book(1);
    const belt = svg(body, 'g', { 'data-p': 'faja' });
    const strap = svg(belt, 'path', { 'data-p': 'tope', fill: '#3d5789' });
    const tip = svg(belt, 'path', { 'data-p': 'punta', fill: '#3d5789' });
    function hole(name, r) {
      const group = svg(belt, 'g', { 'data-p': name });
      svg(group, 'circle', { r, fill: '#e8f0ff' });
      return group;
    }
    const small = hole('ojal2', 2.6), eyelet = hole('ojal', 5.2), rivet = hole('remache', 5.2);
    const buckle = svg(belt, 'g', { 'data-p': 'marco' });
    svg(buckle, 'rect', {
      x: -18.3, y: -13.3, width: 36.6, height: 26.6, rx: 5.8,
      fill: 'none', stroke: '#fff', 'stroke-width': 8.4
    });
    const hinge = svg(buckle, 'g', { transform: 'translate(0 -13.3)' });
    const pin = svg(hinge, 'path', {
      'data-p': 'pin', stroke: '#fff', 'stroke-linecap': 'round', 'stroke-width': 8.4
    });

    function move(node, x, y, angle = 0, sx = 1, sy = 1) {
      node.setAttribute('transform', `translate(${x} ${y}) rotate(${angle}) scale(${sx} ${sy})`);
    }

    // La hebilla compensa la deformación de la pila y gira como una pieza rígida.
    function rotateBuckle(y, angle, tilt, sx, sy) {
      const m = new DOMMatrix().translate(0, y).rotate(-tilt)
        .scale(1 / sx, 1 / sy).rotate(angle + tilt);
      buckle.setAttribute('transform', m.toString());
      return (x, y) => [x * m.a + y * m.c + m.e, x * m.b + y * m.d + m.f];
    }

    // Los pliegues siguen la parte común de los dos lomos que los sujetan.
    function stack(a, b, c, heightA, heightB, dx, tilt) {
      heightA *= .84;
      heightB *= .84;
      const y0 = 28 + heightA, y2 = 28 + heightB;
      const center = (y0 - y2) / 2;
      move(top, a, center - y0);
      move(middle, b, center);
      move(bottom, c, center + y2);
      function join(node, left, right, y, h) {
        const overlap = (width - Math.abs(left - right)) / width;
        move(node, (left + right) / 2, y - .15, 0, overlap, (h + .3) / 10);
      }
      join(paperA, a, b, center - y0 + 14, heightA);
      join(paperB, b, c, center + 14, heightB);
      move(belt, dx, 0, tilt);
      return 46.5 + (heightA + heightB) / 2;
    }

    const recta = t => t;
    const cae = t => t * t;
    const golpe = t => t * t * t;
    const soltar = t => 1 - (1 - t) ** 3;
    const arco = t => 1 - (1 - t) ** 2;
    const peso = track([
      [290, 0, 0, 0, 1, 1], [400, 0, 3, -1, 1.039, .955],
      [526, 1, -6, 3, .958, 1.069, soltar], [640, 0, 3, -2, 1.035, .95, cae],
      [759, 0, 0, 0, 1, 1], [802, 0, 0, 0, 1, 1],
      [895, -2, 1.35, 2.3, 1.012, .982],
      [968, -1, -4, 0, .978, 1.041], [1044, 0, 10.5, 0, 1.107, .855, golpe],
      [1161, 0, -3.5, 0, .964, 1.063, soltar], [1276, 0, 1.8, 0, 1.024, .974, cae],
      [1395, 0, -.75, 0, .992, 1.014], [1500, 0, 0, 0, 1, 1]
    ]);
    const libros = track([
      [315, 0, 0, 0, 10, 10, 3, 0], [412, -1, 1, -1, 7.7, 7.3, 3, 0, cae],
      [492, -3, 1, -2, 10, 10, 2, -2, arco],
      [640, -11, 31, -7, 10, 10, 1, 1, arco],
      [752, -8, 24, -4, 10, 10, 2, 0], [803, -8, 24, -4, 10, 10, 2, 0],
      [916, -9, 26, -6, 10, 10, 3, 1],
      [950, -9, 25, -5, 10, 10, 3, 1],
      [1060, 2, -4, 1, 7.45, 7.6, 3, 0, t => t * t * t * (4 - 3 * t)],
      [1140, -.8, 1.4, -.4, 10, 10, 3, 0], [1220, 0, 0, 0, 9, 9, 3, 0],
      [1320, 0, 0, 0, 10, 10, 3, 0]
    ]);
    // El extremo libre sigue doblándose después de que pase el último ojal.
    const tira = track([
      [316, 0], [410, -3], [554, 75, soltar], [664, 66],
      [754, 69], [817, 69], [888, 48, cae],
      [953, 20, recta], [1018, -17, recta], [1040, -20, arco],
      [1102, -13], [1185, 0]
    ]);
    const cola = track([
      [365, 0], [425, -2], [556, 16, arco], [658, -7], [759, 0],
      [820, 0], [889, -4, cae], [966, 0], [1021, 14, cae],
      [1100, 37, arco], [1235, -10], [1368, 4], [1490, 0]
    ]);
    // La hebilla bascula. Se ve el ojal completo antes del clic.
    const hebilla = track([
      [250, 0, 0, 16], [355, 3, -5, -11], [410, 3, -3, -10],
      [536, -28, -11, 0, soltar], [646, -20, 6, 0, cae],
      [753, -22, 0, 0], [824, -22, 0, 0], [929, -8, 4, -10, cae],
      [1007, 0, 0, -9, arco], [1065, 1, -3, -8],
      [1138, 0, 1, 0], [1196, 0, 0, 0],
      [1249, 0, 0, 17, cae], [1322, 0, 0, 14], [1405, 0, 0, 16]
    ]);
    const reaccion = track([
      [460, 0, 0, 0, 1, 1], [551, 1, 0, 0, 1, 1], [649, 6, 0, 3, 1.025, .977, soltar],
      [774, 3.8, 0, -1, 1, 1], [934, 4, 0, 0, 1, 1],
      [1043, -2, 2, -1.8, 1.041, .91, golpe], [1171, 1, -.7, .8, .983, 1.045, soltar],
      [1296, -.4, .4, 0, 1.007, .984], [1411, 0, 0, 0, 1, 1]
    ]);

    function bend(end, slide, angle) {
      const y = -end + slide, r = angle * Math.PI / 180;
      const cos = Math.cos(r), sin = Math.sin(r);
      const h = Math.min(45, end - y - 12), p = y + 7 + h;
      const side = h * Math.tan(r / 2);
      const pos = (x, v) => [side + x * cos - (v - 7) * sin, y + 7 + x * sin + (v - 7) * cos];
      const turn = v => (h - v * sin) / 3;
      tip.setAttribute('d', `M-11 ${end} Q-16 ${end} -16 ${end-5}
        V${p} C-16 ${p-turn(-16)} ${pos(-16,7+turn(-16))} ${pos(-16,7)}
        Q${pos(-16,0)} ${pos(-9,0)} L${pos(9,0)}
        Q${pos(16,0)} ${pos(16,7)} C${pos(16,7+turn(16))} 16 ${p-turn(16)} 16 ${p}
        V${end-5} Q16 ${end} 11 ${end}Z`);
      move(eyelet, ...pos(0, 14));
      function place(node, cy) {
        const scale = Math.min(1, Math.max(0, (end - 4 - cy) / 6));
        move(node, 0, cy, 0, scale, scale);
      }
      place(small, slide);
      place(rivet, end - 14 + slide);
    }

    function draw(time) {
      const [x, y, r, sx, sy] = peso(time);
      move(body, x, y, r, sx, sy);
      const pile = libros(time);
      const end = stack(...pile);
      const [cy, angle, length] = hebilla(time);
      const [slide] = tira(time), [curl] = cola(time);
      const turn = rotateBuckle(cy, angle, pile[6], sx, sy);
      const lift = smooth(Math.max(0, Math.min(1, (19 - slide) / 25)));
      const edge = -end + 13 * lift, radius = 16 - 6 * lift;
      strap.setAttribute('d', `M${-radius} ${edge+5} q0 -5 5 -5 h${radius*2-10} q5 0 5 5
        L${turn(14,-10)} Q${turn(14,-5)} ${turn(9,-5)}
        L${turn(-9,-5)} Q${turn(-14,-5)} ${turn(-14,-10)}Z`);
      bend(end, slide, curl);
      pin.setAttribute('d', `M0 0 L0 ${length * 15.3 / 16}`);

      const [dx, dy, rotation, w, h] = reaccion(time);
      label.style.transform = `translate(${dx}px,${dy}px) rotate(${rotation}deg)`;
      background.style.transform = `scale(${w},${h})`;
    }

    let frame = null;
    let start;
    function stop() {
      if (frame === null) return;
      cancelAnimationFrame(frame);
      frame = null;
      draw(0);
    }
    function tick(now) {
      const time = 245 + Math.max(0, now - start);
      if (time >= 1510 || blocked()) return stop();
      draw(time);
      frame = requestAnimationFrame(tick);
    }
    function play() {
      if (frame !== null) return;
      start = performance.now();
      frame = requestAnimationFrame(tick);
    }

    draw(0);
    const { blocked, dispose } = preview(span, button, play, stop);
    return () => {
      dispose();
      icon.remove();
      label.style.transform = labelTransform;
      background.style.transform = backgroundTransform;
    };
  }

  globalThis.SaverGestures = { checkbox, checkmark, books, cards };
})();
