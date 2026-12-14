/*
 * Tienda: catálogo, carrito y checkout con Mercado Pago.
 * Los precios se muestran desde js/catalog.js y el servidor los vuelve a
 * calcular; si el pago online no está habilitado, el pedido sale por WhatsApp.
 */
import {
  DELIVERY, MAX_QTY_PER_LINE, NOTE_MAX, PRODUCTS,
  findProduct, formatARS, lineTitle, priceCart,
} from './catalog.js';

const CONFIG = window.WI_CONFIG;
const CART_KEY = 'wi-cart-v1';
const PENDING_KEY = 'wi-pending-order';
const CHECKOUT_ENDPOINT = 'api/checkout';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- Estado del carrito (persistido si el navegador lo permite) ---------- */

function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    // Se descarta lo que ya no exista en el catálogo.
    return Array.isArray(raw) ? raw.filter((l) => l && findProduct(l.productId)) : [];
  } catch {
    return [];
  }
}

let cart = loadCart();

function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* modo privado: queda en memoria */ }
}

const lineKey = (productId, size) => `${productId}|${size || ''}`;

function addToCart(productId, size, qty) {
  const key = lineKey(productId, size);
  const existing = cart.find((l) => l.key === key);
  cart = existing
    ? cart.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY_PER_LINE, l.qty + qty) } : l))
    : [...cart, { key, productId, size: size || null, qty, note: '' }];
  saveCart();
  renderCart();
}

function updateLine(key, changes) {
  cart = cart.map((l) => (l.key === key ? { ...l, ...changes } : l)).filter((l) => l.qty > 0);
  saveCart();
  renderCart();
}

/* ---------- Catálogo ---------- */

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

function qtyStepper(value, onChange, label) {
  const input = el('input', { type: 'number', min: '1', max: String(MAX_QTY_PER_LINE), step: '1', value: String(value), inputmode: 'numeric', 'aria-label': label });
  const clamp = (n) => Math.max(1, Math.min(MAX_QTY_PER_LINE, Number.isFinite(n) ? Math.round(n) : 1));
  const set = (n) => { input.value = String(clamp(n)); onChange(clamp(n)); };
  const minus = el('button', { type: 'button', class: 'step-btn', 'aria-label': 'Restar uno', text: '−' });
  const plus = el('button', { type: 'button', class: 'step-btn', 'aria-label': 'Sumar uno', text: '+' });
  minus.addEventListener('click', () => set(Number(input.value) - 1));
  plus.addEventListener('click', () => set(Number(input.value) + 1));
  input.addEventListener('change', () => set(Number(input.value)));
  return el('div', { class: 'stepper' }, [minus, input, plus]);
}

function productCard(product) {
  let qty = 1;
  const id = `p-${product.id}`;

  const priceBlock = el('p', { class: 'product-price' }, [
    el('b', { text: formatARS(product.price) }),
    el('span', { text: ` / ${product.unit}` }),
  ]);
  const tier = product.tiers[0];
  const tierNote = tier
    ? el('p', { class: 'product-tier', text: `Desde ${tier.minQty} ${product.unitPlural}: ${formatARS(tier.price)} c/u` })
    : null;

  let sizeSelect = null;
  if (product.sizes) {
    sizeSelect = el('select', { id: `${id}-size`, class: 'size-select' }, [
      el('option', { value: '', text: 'Talle' }),
      ...product.sizes.map((s) => el('option', { value: s, text: s })),
    ]);
  }

  const msg = el('p', { class: 'product-msg', role: 'status' });
  const addBtn = el('button', { type: 'button', class: 'btn btn-ink btn-add' }, [el('span', { text: 'Agregar' }), el('span', { 'aria-hidden': 'true', text: '+' })]);
  addBtn.addEventListener('click', () => {
    if (sizeSelect && !sizeSelect.value) {
      msg.textContent = 'Elegí un talle.';
      sizeSelect.focus();
      return;
    }
    addToCart(product.id, sizeSelect ? sizeSelect.value : null, qty);
    msg.textContent = 'Agregado al carrito ✓';
    addBtn.classList.add('is-added');
    setTimeout(() => { msg.textContent = ''; addBtn.classList.remove('is-added'); }, 1800);
    bumpCartButton();
  });

  return el('article', { class: `product product-${product.accent} reveal`, 'data-category': product.category, 'aria-labelledby': `${id}-name` }, [
    el('div', { class: 'product-img' }, [el('img', { src: product.image, alt: '', width: '400', height: '400', loading: 'lazy' })]),
    el('div', { class: 'product-info' }, [
      el('p', { class: 'price-cat', text: product.category }),
      el('h3', { id: `${id}-name`, text: product.name }),
      el('p', { class: 'product-desc', text: product.description }),
      priceBlock,
      tierNote,
      el('div', { class: 'product-actions' }, [
        sizeSelect ? el('label', { class: 'sr-only', for: `${id}-size`, text: `Talle de ${product.name}` }) : null,
        sizeSelect,
        qtyStepper(1, (n) => { qty = n; }, `Cantidad de ${product.name}`),
        addBtn,
      ]),
      msg,
    ]),
  ]);
}

function renderCatalog() {
  const grid = $('[data-shop-grid]');
  if (!grid) return;
  // La tarjeta "a presupuesto" completa la grilla después de los productos.
  const quoteCard = $('.shop-quote');
  grid.replaceChildren(...PRODUCTS.map(productCard), ...(quoteCard ? [quoteCard] : []));
  // Las tarjetas se crean después de que main.js registró las animaciones.
  requestAnimationFrame(() => $$('.product', grid).forEach((c, i) => {
    c.style.setProperty('--d', `${Math.min(i, 6) * 70}ms`);
    c.classList.add('is-in');
  }));

  const filters = $$('[data-filter]');
  filters.forEach((btn) => btn.addEventListener('click', () => {
    filters.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    $$('.product', grid).forEach((card) => {
      card.hidden = Boolean(btn.dataset.filter) && card.dataset.category !== btn.dataset.filter;
    });
  }));
}

/* ---------- Drawer del carrito ---------- */

const drawer = $('#cart');
const backdrop = $('.cart-backdrop');
let lastFocus = null;

function openCart() {
  lastFocus = document.activeElement;
  drawer.hidden = false;
  backdrop.hidden = false;
  requestAnimationFrame(() => { drawer.classList.add('is-open'); backdrop.classList.add('is-open'); });
  document.body.classList.add('no-scroll');
  $('.cart-x', drawer).focus();
}

function closeCart() {
  drawer.classList.remove('is-open');
  backdrop.classList.remove('is-open');
  document.body.classList.remove('no-scroll');
  setTimeout(() => { drawer.hidden = true; backdrop.hidden = true; }, 300);
  if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
}

function trapFocus(e) {
  if (e.key === 'Escape') { closeCart(); return; }
  if (e.key !== 'Tab') return;
  const focusables = $$('a[href], button:not([disabled]), input:not([type=hidden]), select, textarea', drawer)
    .filter((n) => n.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function bumpCartButton() {
  const btn = $('[data-cart-open]');
  btn.classList.remove('is-bump');
  void btn.offsetWidth; // reinicia la animación
  btn.classList.add('is-bump');
}

function cartLineItem(line, priced) {
  const product = findProduct(line.productId);
  const note = el('input', {
    type: 'text', maxlength: String(NOTE_MAX), value: line.note, placeholder: product.notePlaceholder,
    'aria-label': `Detalle para ${lineTitle(priced)}`, class: 'line-note',
  });
  note.addEventListener('change', () => updateLine(line.key, { note: note.value }));
  const remove = el('button', { type: 'button', class: 'line-remove', text: 'Quitar', 'aria-label': `Quitar ${lineTitle(priced)}` });
  remove.addEventListener('click', () => updateLine(line.key, { qty: 0 }));

  return el('li', { class: 'cart-line' }, [
    el('img', { src: product.image, alt: '', width: '64', height: '64' }),
    el('div', { class: 'line-main' }, [
      el('p', { class: 'line-name', text: lineTitle(priced) }),
      el('p', { class: 'line-unit', text: `${formatARS(priced.unitPrice)} / ${product.unit}` }),
      el('div', { class: 'line-row' }, [
        qtyStepper(line.qty, (n) => updateLine(line.key, { qty: n }), `Cantidad de ${lineTitle(priced)}`),
        el('b', { class: 'line-subtotal', text: formatARS(priced.subtotal) }),
      ]),
      note,
      remove,
    ]),
  ]);
}

/** Sugerencia de escalón: "Sumá 1 metro más y pagás $6.500 c/u". */
function tierHint() {
  for (const product of PRODUCTS) {
    const tier = product.tiers[0];
    if (!tier) continue;
    const qty = cart.filter((l) => l.productId === product.id).reduce((s, l) => s + l.qty, 0);
    if (qty > 0 && qty < tier.minQty) {
      const missing = tier.minQty - qty;
      return `Sumá ${missing} ${missing === 1 ? product.unit : product.unitPlural} más de ${product.name} y pagás ${formatARS(tier.price)} c/u.`;
    }
  }
  return '';
}

function renderCart() {
  const count = cart.reduce((s, l) => s + l.qty, 0);
  const badge = $('[data-cart-count]');
  badge.textContent = String(count);
  badge.setAttribute('aria-label', `${count} ${count === 1 ? 'producto' : 'productos'}`);
  badge.classList.toggle('has-items', count > 0);

  const isEmpty = cart.length === 0;
  $('[data-cart-empty]').hidden = !isEmpty;
  $('[data-checkout-form]').hidden = isEmpty;
  $('[data-cart-foot]').hidden = isEmpty;

  const priced = isEmpty ? { lines: [], total: 0 } : priceCart(cart);
  if (priced.error) {
    // Un carrito viejo con datos que ya no valen: se descarta.
    cart = [];
    saveCart();
    return renderCart();
  }
  $('[data-cart-lines]').replaceChildren(...cart.map((line, i) => cartLineItem(line, priced.lines[i])));
  $('[data-cart-total]').textContent = formatARS(priced.total);

  const hint = tierHint();
  const hintEl = $('[data-cart-hint]');
  hintEl.hidden = !hint;
  hintEl.textContent = hint;

  $('[data-checkout-wa]').href = `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(whatsappOrderText(priced))}`;
}

/* ---------- Checkout ---------- */

function readCustomer() {
  const form = $('[data-checkout-form]');
  const data = new FormData(form);
  return {
    name: String(data.get('name') || '').trim(),
    email: String(data.get('email') || '').trim(),
    phone: String(data.get('phone') || '').trim(),
    delivery: String(data.get('delivery') || 'retiro'),
    address: String(data.get('address') || '').trim(),
    notes: String(data.get('notes') || '').trim(),
  };
}

function whatsappOrderText(priced, orderRef) {
  const c = readCustomer();
  const lines = [
    `Hola World Ink! Quiero hacer este pedido${orderRef ? ` (${orderRef})` : ''}:`,
    '',
    ...priced.lines.map((l) => `• ${l.qty} x ${lineTitle(l)} — ${formatARS(l.subtotal)}${l.note ? `\n   ${l.note}` : ''}`),
    '',
    `Total: ${formatARS(priced.total)}`,
    `Entrega: ${DELIVERY[c.delivery] ? DELIVERY[c.delivery].label : DELIVERY.retiro.label}${c.address ? ` — ${c.address}` : ''}`,
  ];
  if (c.name) lines.push(`Nombre: ${c.name}`);
  if (c.notes) lines.push(`Comentarios: ${c.notes}`);
  lines.push('', 'Ahora te mando los archivos.');
  return lines.join('\n');
}

/** Validación en el navegador (el servidor valida igual). */
function clientValidate(c) {
  if (c.name.length < 2) return ['co-name', 'Ingresá tu nombre.'];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email)) return ['co-email', 'Revisá el mail: ahí te llega la confirmación del pago.'];
  const digits = c.phone.replace(/\D/g, '').length;
  if (digits < 8 || digits > 15) return ['co-phone', 'Ingresá un teléfono válido (con código de área).'];
  if (c.delivery === 'envio' && c.address.length < 6) return ['co-address', 'Ingresá la dirección de envío.'];
  return null;
}

function setMsg(text, isError) {
  const msg = $('[data-checkout-msg]');
  msg.textContent = text;
  msg.classList.toggle('is-error', Boolean(isError));
}

/** Sólo se navega a un checkout de Mercado Pago (defensa en profundidad). */
function isMercadoPagoUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && /(^|\.)mercadopago\.com(\.ar)?$/.test(u.hostname);
  } catch {
    return false;
  }
}

function promoteWhatsapp() {
  const wa = $('[data-checkout-wa]');
  wa.classList.add('is-primary');
  wa.textContent = 'Mandar el pedido por WhatsApp';
}

async function pay() {
  const btn = $('[data-checkout-pay]');
  const customer = readCustomer();
  $$('.cart-form [aria-invalid]').forEach((n) => n.removeAttribute('aria-invalid'));

  const invalid = clientValidate(customer);
  if (invalid) {
    const [fieldId, text] = invalid;
    setMsg(text, true);
    const field = document.getElementById(fieldId);
    field.setAttribute('aria-invalid', 'true');
    field.focus();
    return;
  }

  const items = cart.map(({ productId, size, qty, note }) => ({ productId, size, qty, note }));
  btn.disabled = true;
  btn.classList.add('is-loading');
  setMsg('Preparando el pago…', false);

  try {
    const res = await fetch(CHECKOUT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, customer }),
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await res.json() : {};

    if (res.ok && isMercadoPagoUrl(data.url)) {
      try {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify({ orderRef: data.orderRef, text: whatsappOrderText(priceCart(cart), data.orderRef) }));
      } catch { /* sin storage igual se puede pagar */ }
      setMsg('Te llevamos a Mercado Pago…', false);
      window.location.href = data.url;
      return;
    }
    if (res.status === 400 && data.error) {
      setMsg(data.error, true);
    } else {
      // Sin servidor de pagos (o sin credenciales): el pedido sale por WhatsApp.
      setMsg(`${data.error || 'El pago online no está disponible en este momento.'} Mandanos el pedido por WhatsApp y te pasamos los datos para pagar.`, true);
      promoteWhatsapp();
    }
  } catch {
    setMsg('No pudimos conectarnos. Revisá tu conexión o mandanos el pedido por WhatsApp.', true);
    promoteWhatsapp();
  } finally {
    btn.disabled = false;
    btn.classList.remove('is-loading');
  }
}

/* ---------- Inicio ---------- */

function init() {
  if (!drawer || !CONFIG) return;
  renderCatalog();
  renderCart();

  $$('[data-cart-open]').forEach((b) => b.addEventListener('click', openCart));
  $$('[data-cart-close]').forEach((b) => b.addEventListener('click', closeCart));
  drawer.addEventListener('keydown', trapFocus);
  $('[data-checkout-pay]').addEventListener('click', pay);

  const form = $('[data-checkout-form]');
  form.addEventListener('change', (e) => {
    if (e.target.name === 'delivery') $('[data-address]').hidden = e.target.value !== 'envio';
    renderWhatsappLink();
  });
  form.addEventListener('input', renderWhatsappLink);
  form.addEventListener('submit', (e) => { e.preventDefault(); pay(); });

  // Abrir el carrito desde un link (#carrito).
  if (location.hash === '#carrito') openCart();
}

function renderWhatsappLink() {
  if (!cart.length) return;
  $('[data-checkout-wa]').href = `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(whatsappOrderText(priceCart(cart)))}`;
}

init();
