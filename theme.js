/* Preferencias locales. Se carga en <head> para evitar un destello al abrir la app. */
(() => {
  'use strict';
  const root = document.documentElement;
  if (root.hasAttribute('data-theme-mode')) return;
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const storageKey = 'dripssha:apariencia:' + new URL('./', document.baseURI).pathname;
  const modes = [
    ['auto', 'Automático', 'Sigue la apariencia del dispositivo.', '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" stroke="none"/>'],
    ['light', 'Día', 'Fondo claro y texto oscuro.', '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>'],
    ['dark', 'Oscuro', 'Fondo oscuro y texto claro.', '<path d="M21.2 13.7A9.3 9.3 0 0 1 10.3 2.8a9.3 9.3 0 1 0 10.9 10.9Z"/>']
  ];
  const sizes = [['normal','Normal'],['large','Grande'],['larger','Mayor']];
  const tint = document.querySelector('meta[name="theme-color"]');
  const regularTint = tint?.content;
  const svg = path => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
  let mode, size, toggle, dialog, saved = true;
  function restore() {
    let data;
    try { data = JSON.parse(localStorage.getItem(storageKey)); }
    catch { saved = false; }
    mode = modes.some(([key]) => key === data?.mode) ? data.mode : 'auto';
    size = sizes.some(([key]) => key === data?.size) ? data.size : 'normal';
    apply();
  }
  function apply() {
    const isDark = mode === 'auto' ? system.matches : mode === 'dark';
    root.dataset.theme = isDark ? 'dark' : 'light';
    root.dataset.themeMode = mode;
    root.dataset.reading = size;
    if (tint) tint.content = isDark ? '#0e2030' : regularTint;
    if (!toggle || !dialog) return;
    const [,title,,icon] = modes.find(([key]) => key === mode);
    toggle.innerHTML = svg(icon) + '<span>Apariencia</span>';
    const sizeLabel = sizes.find(([key]) => key === size)[1];
    toggle.title = 'Apariencia · ' + title + ' · Letra ' + sizeLabel.toLowerCase();
    toggle.setAttribute('aria-description', 'Tamaño de letra ' + sizeLabel.toLowerCase());
    toggle.setAttribute('aria-label', 'Apariencia, modo ' + title.toLowerCase());
    for (const input of dialog.querySelectorAll('input')) {
      input.checked = input.value === (input.name === 'theme-mode' ? mode : size);
      input.parentElement.classList.toggle('is-active', input.checked);
    }
    dialog.querySelector('.appearance-hint').textContent = saved
      ? 'Se guarda en este navegador.'
      : 'El navegador solo permite aplicar los cambios en esta sesión.';
  }
  restore();
  const refresh = () => { if (mode === 'auto') apply(); };
  if (system.addEventListener) system.addEventListener('change', refresh);
  else system.addListener?.(refresh);
  window.addEventListener('storage', e => { if (!e.key || e.key === storageKey) restore(); });
  window.addEventListener('pageshow', e => { if (e.persisted && saved) restore(); else apply(); });

  function mount() {
    const container = document.querySelector('.topbar-actions, .app-header .header-inner');
    if (!container || document.querySelector('.appearance-toggle')) return;
    toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'appearance-toggle no-print';
    toggle.setAttribute('aria-haspopup','dialog');
    toggle.setAttribute('aria-controls','appearance');
    if (container.classList.contains('header-inner')) container.insertBefore(toggle, container.querySelector('nav'));
    else container.append(toggle);

    dialog = document.createElement('dialog');
    dialog.id = 'appearance';
    dialog.className = 'appearance-dialog no-print';
    dialog.setAttribute('aria-labelledby','appearance-heading');
    dialog.setAttribute('aria-modal','true');
    dialog.innerHTML = '<div class="appearance-body">'+
      '<h2 id="appearance-heading">Apariencia</h2><p class="appearance-hint" role="status"></p>'+
      '<fieldset><legend>Modo de pantalla</legend>'+
      modes.map(([key,label,desc,icon]) =>
        '<label class="appearance-mode">'+svg(icon)+'<span><b>'+label+'</b><small>'+desc+'</small></span>'+
        '<input type="radio" name="theme-mode" value="'+key+'" aria-label="'+label+'"></label>'
      ).join('')+'</fieldset>'+
      '<fieldset class="appearance-sizes"><legend>Tamaño de letra</legend><div>'+
      sizes.map(([key,label]) => '<label><input type="radio" name="theme-size" value="'+key+'"><span>'+label+'</span></label>').join('')+
      '</div><p class="appearance-sample" aria-hidden="true">Así se ve la letra</p></fieldset>'+
      '<button class="appearance-close" type="button">Listo</button></div>';
    document.body.append(dialog);
    const close = () => {
      if (dialog.close) dialog.close(); else dialog.removeAttribute('open');
      document.body.classList.remove('appearance-open');
      toggle.focus({preventScroll:true});
    };
    toggle.addEventListener('click', () => {
      if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open','');
      document.body.classList.add('appearance-open');
      dialog.scrollTop = 0;
      dialog.querySelector('input:checked')?.focus();
    });
    dialog.addEventListener('change', event => {
      const input = event.target;
      if (input.name === 'theme-mode') mode = input.value;
      else if (input.name === 'theme-size') size = input.value;
      else return;
      try { localStorage.setItem(storageKey, JSON.stringify({mode, size})); saved = true; }
      catch { saved = false; }
      apply();
    });
    dialog.addEventListener('click', e => {
      if (e.target === dialog || e.target.closest('.appearance-close')) close();
    });
    dialog.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') {
        const first = dialog.querySelector('input:checked'), last = dialog.querySelector('.appearance-close');
        if (e.target === first && e.shiftKey) { e.preventDefault(); last.focus(); }
        if (e.target === last && !e.shiftKey) { e.preventDefault(); first.focus(); }
      }
    });
    dialog.addEventListener('close', () => document.body.classList.remove('appearance-open'));
    apply();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
})();
