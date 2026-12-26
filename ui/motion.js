(() => {
  'use strict';

  function entrance(shadow, first = false) {
    const button = shadow.querySelector('.fab');
    button.classList.toggle('initial', first);
    button.classList.remove('leaving');
  }

  function exit(shadow) {
    shadow.querySelector('.fab').classList.add('leaving');
  }

  globalThis.SaverMotion = { entrance, exit };
})();
