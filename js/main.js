(() => {
  'use strict';

  const CONFIG = window.WI_CONFIG;
  document.documentElement.classList.add('js');

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const waLink = (text) => `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(text)}`;

  /* ---------- Header: fondo al scrollear ---------- */
  function initHeader() {
    const header = $('[data-header]');
    if (!header) return;
    const update = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  /* ---------- Menú mobile ---------- */
  function initMenu() {
    const burger = $('[data-burger]');
    const nav = $('#nav');
    if (!burger || !nav) return;

    const setOpen = (open) => {
      burger.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
      $('.sr-only', burger).textContent = open ? 'Cerrar menú' : 'Abrir menú';
    };
    burger.addEventListener('click', () => setOpen(burger.getAttribute('aria-expanded') !== 'true'));
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  }

  /* ---------- Sección activa en el menú ---------- */
  function initActiveNav() {
    const links = $$('.nav ul a');
    const sections = links.map((a) => $(a.getAttribute('href'))).filter(Boolean);
    if (!('IntersectionObserver' in window) || sections.length === 0) return;

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a) => {
          if (a.getAttribute('href') === `#${entry.target.id}`) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach((s) => io.observe(s));
  }

  /* ---------- Aparición al scrollear ---------- */
  function initReveal() {
    const items = $$('.reveal');
    if (!('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-in'));
      return;
    }
    // Escalonado dentro de cada grupo de hermanos.
    items.forEach((el) => {
      const siblings = Array.from(el.parentElement.children).filter((c) => c.classList.contains('reveal'));
      el.style.setProperty('--d', `${Math.min(siblings.indexOf(el), 6) * 70}ms`);
    });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach((el) => io.observe(el));
  }

  /* ---------- Comparador de técnicas ---------- */
  const PICK_TEXT = {
    dtf: '<b>DTF Textil.</b> Va sobre algodón, poliéster y telas oscuras, y se aplica con plancha.',
    uv: '<b>DTF UV.</b> Sticker transfer para superficies rígidas: se pega en frío, sin plancha.',
    sub: '<b>Sublimación.</b> Ideal para poliéster claro y objetos para sublimar: la tinta queda dentro del material.',
  };

  function initPicker() {
    const chips = $$('[data-pick]');
    const answer = $('[data-pick-answer]');
    const table = $('.cmp');
    if (!chips.length || !answer || !table) return;

    chips.forEach((chip) => {
      chip.setAttribute('aria-pressed', 'false');
      chip.addEventListener('click', () => {
        const isActive = chip.getAttribute('aria-pressed') === 'true';
        chips.forEach((c) => c.setAttribute('aria-pressed', 'false'));
        const pick = isActive ? null : chip.dataset.pick;
        if (pick) chip.setAttribute('aria-pressed', 'true');

        answer.innerHTML = pick ? PICK_TEXT[pick] : 'Tocá una opción y te decimos qué técnica va mejor.';
        table.classList.toggle('has-pick', Boolean(pick));
        $$('[data-col]', table).forEach((cell) => cell.classList.toggle('is-picked', cell.dataset.col === pick));
      });
    });
  }

  /* ---------- Seguimiento de pedidos ---------- */
  // Códigos del sistema: OT-<número>-<sufijo alfanumérico>, p. ej. OT-0123-A9B2.
  const TRACKING_RE = /^OT-\d{1,8}-[A-Z0-9]{2,12}$/;

  function normalizeTrackingId(raw) {
    const compact = String(raw).trim().toUpperCase().replace(/\s+/g, '').replace(/[–—_]/g, '-');
    return compact.startsWith('OT') && !compact.startsWith('OT-') ? `OT-${compact.slice(2)}` : compact;
  }

  function initTracking() {
    const form = $('[data-track-form]');
    if (!form) return;
    const input = $('input', form);
    const msg = $('[data-track-msg]', form);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = normalizeTrackingId(input.value);
      msg.classList.remove('is-error');

      if (!id) {
        msg.textContent = 'Ingresá el código que te llegó por mail.';
        msg.classList.add('is-error');
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      if (!TRACKING_RE.test(id)) {
        msg.textContent = 'Revisá el código: tiene la forma OT-0123-A9B2.';
        msg.classList.add('is-error');
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      input.removeAttribute('aria-invalid');
      input.value = id;
      msg.textContent = 'Abriendo el estado de tu pedido…';
      window.location.href = `${CONFIG.statusBaseUrl}/${encodeURIComponent(id)}`;
    });
  }

  /* ---------- Presupuesto por WhatsApp ---------- */
  function initQuote() {
    const form = $('[data-quote-form]');
    if (!form) return;
    const formato = $('[data-formato]', form);
    const unidad = $('[data-unidad]', form);
    const cantidad = $('#cantidad', form);
    const nombre = $('#nombre', form);
    const preview = $('[data-quote-preview]');
    const msg = $('[data-quote-msg]', form);

    const currentService = () => $('input[name="servicio"]:checked', form).value;
    const currentFormat = () => CONFIG.formatos[currentService()][formato.selectedIndex] || null;

    function fillFormats() {
      const list = CONFIG.formatos[currentService()] || [];
      formato.replaceChildren(...list.map((f) => new Option(f.label, f.label)));
      syncUnit();
    }

    function syncUnit() {
      const f = currentFormat();
      if (!f) return;
      unidad.textContent = `(${f.unidad})`;
      cantidad.step = String(f.step);
      cantidad.inputMode = f.step < 1 ? 'decimal' : 'numeric';
    }

    function buildMessage() {
      const data = new FormData(form);
      const qty = String(data.get('cantidad') || '').trim();
      const f = currentFormat();
      const lines = [
        `Hola World Ink! ${data.get('nombre') ? `Soy ${String(data.get('nombre')).trim()}. ` : ''}Quiero pedir un presupuesto:`,
        '',
        `• Técnica: ${data.get('servicio')}`,
        `• Formato: ${data.get('formato')}`,
      ];
      if (qty) lines.push(`• Cantidad: ${qty.replace('.', ',')} ${f ? f.unidad : ''}`.trim());
      const detalle = String(data.get('detalle') || '').trim();
      if (detalle) lines.push(`• Detalle: ${detalle}`);
      lines.push(`• Entrega: ${data.get('entrega')}`);
      if (data.get('urgente')) lines.push('• ⏱ Es URGENTE (express 24 hs)');
      lines.push('', 'Ahora te mando los archivos. ¡Gracias!');
      return lines.join('\n');
    }

    const refreshPreview = () => { preview.textContent = buildMessage(); };

    form.addEventListener('change', (e) => {
      if (e.target.name === 'servicio') fillFormats();
      if (e.target === formato) syncUnit();
      refreshPreview();
    });
    form.addEventListener('input', refreshPreview);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      msg.classList.remove('is-error');
      if (!nombre.value.trim()) {
        msg.textContent = 'Decinos tu nombre así sabemos con quién hablamos.';
        msg.classList.add('is-error');
        nombre.setAttribute('aria-invalid', 'true');
        nombre.focus();
        return;
      }
      const qty = cantidad.value.trim();
      if (qty && !(Number(qty) > 0)) {
        msg.textContent = 'La cantidad tiene que ser mayor a cero.';
        msg.classList.add('is-error');
        cantidad.setAttribute('aria-invalid', 'true');
        cantidad.focus();
        return;
      }
      nombre.removeAttribute('aria-invalid');
      cantidad.removeAttribute('aria-invalid');
      msg.textContent = 'Abrimos WhatsApp con tu mensaje listo para enviar.';
      window.open(waLink(buildMessage()), '_blank', 'noopener');
    });

    fillFormats();
    refreshPreview();
  }

  /* ---------- Año del pie ---------- */
  function initYear() {
    const el = $('[data-year]');
    if (el) el.textContent = String(new Date().getFullYear());
  }

  initHeader();
  initMenu();
  initActiveNav();
  initReveal();
  initPicker();
  initTracking();
  initQuote();
  initYear();
})();
