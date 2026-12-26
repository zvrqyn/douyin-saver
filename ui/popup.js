(() => {
  'use strict';
  const pocket = document.querySelector('.pocket');
  const button = document.querySelector('.brand');
  const details = document.getElementById('details');
  const firstFold = details.querySelector('.fold');

  // Al abrir la extensión se despliega una vez. Después manda el usuario.
  button.addEventListener('click', () => {
    const style = getComputedStyle(firstFold);
    const height = style.height;
    const shape = style.clipPath;
    const intro = pocket.dataset.fold === 'intro';
    const expand = pocket.dataset.fold === 'closed' || (intro && parseFloat(height) < 16);
    // Invertir un gesto a mitad del recorrido conserva la figura actual.
    details.style.setProperty('--h', height);
    details.style.setProperty('--shape', shape);
    pocket.dataset.fold = expand ? 'open' : 'closed';
    button.setAttribute('aria-expanded', String(expand));
    details.setAttribute('aria-hidden', String(!expand));
  });

  const labels = {
    video: ['Video detected', 'Save this video at the best available quality.'],
    note: ['Photo post detected', 'Save photos and Live clips separately or in a ZIP file.'],
    post: ['Post detected', 'Use the blue button to see available files.'],
    profile: ['Douyin profile', 'Open a post to see its files.'],
    home: ['On Douyin', 'Open a video or photo post to get started.'],
    outside: ['Not on Douyin', 'Open a video or photo post on www.douyin.com.'],
    error: ['Tab unavailable', 'Reload the page and try again.']
  };

  function show(kind, active = false) {
    const [heading, detail] = labels[kind];
    document.body.dataset.kind = kind;
    document.body.dataset.active = String(active);
    document.getElementById('statusLabel').textContent = heading;
    document.getElementById('statusDetail').textContent = detail;
  }
  chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    const route = saverRoute(tab?.url);
    show(route?.kind ?? 'outside', !!route?.id);
  }).catch(() => show('error'));
})();
