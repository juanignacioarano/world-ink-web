import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ORDER_REF_RE, PREFERENCE_TTL_MS, buildPreference, newOrderRef, resolveNotificationUrl, resolveSiteUrl, validateCustomer, validateOrder } from '../api/_lib/order.js';
import handler from '../api/checkout.js';

const customer = { name: 'Ana Pérez', email: 'Ana@Mail.com', phone: '11 5555-1234', delivery: 'retiro' };
const items = [
  { productId: 'dtf-textil-metro', qty: 2, note: 'logo 25 cm' },
  { productId: 'buzo-personalizado', qty: 1, size: 'L' },
];

/* ---------- Validación ---------- */

test('validateCustomer normaliza y acepta un comprador válido', () => {
  const { customer: c, error } = validateCustomer({ ...customer, address: 'no se usa' });
  assert.equal(error, undefined);
  assert.equal(c.email, 'ana@mail.com');
  assert.equal(c.address, '', 'el retiro no guarda dirección');
  assert.equal(c.phone, '1155551234', 'el teléfono queda sólo con dígitos');
});

test('validateCustomer rechaza datos incompletos', () => {
  assert.match(validateCustomer({ ...customer, name: 'A' }).error, /nombre/);
  assert.match(validateCustomer({ ...customer, email: 'ana@' }).error, /mail/);
  assert.match(validateCustomer({ ...customer, phone: '123' }).error, /teléfono/);
  assert.match(validateCustomer({ ...customer, delivery: 'drone' }).error, /recibir/);
  assert.match(validateCustomer({ ...customer, delivery: 'toString' }).error, /recibir/);
  assert.match(validateCustomer({ ...customer, delivery: 'envio' }).error, /dirección/);
  assert.equal(validateCustomer({ ...customer, delivery: 'envio', address: 'Mitre 123, Córdoba 5000' }).error, undefined);
});

test('validateOrder combina carrito y comprador', () => {
  const { order } = validateOrder({ items, customer });
  assert.equal(order.total, 2 * 6500 + 25000);
  assert.match(validateOrder({ items: [], customer }).error, /vacío/);
  assert.match(validateOrder(null).error, /vacío/);
});

test('newOrderRef cumple ORDER_REF_RE (48 bits aleatorios) y no se repite', () => {
  const a = newOrderRef();
  assert.match(a, ORDER_REF_RE);
  assert.notEqual(a, newOrderRef());
});

test('buildPreference arma ítems, comprador y URLs de vuelta', () => {
  const { order } = validateOrder({ items, customer });
  const now = Date.UTC(2026, 11, 14, 12);
  const p = buildPreference(order, { orderRef: 'WI-TEST-0001', siteUrl: 'https://wi.com.ar', notificationUrl: null, now });
  assert.equal(p.expires, true);
  assert.equal(Date.parse(p.expiration_date_to) - Date.parse(p.expiration_date_from), PREFERENCE_TTL_MS);
  assert.deepEqual(p.items.map((i) => [i.title, i.quantity, i.unit_price, i.currency_id]), [
    ['DTF Textil · metro lineal', 2, 6500, 'ARS'],
    ['Buzo personalizado — Talle L', 1, 25000, 'ARS'],
  ]);
  assert.equal(p.payer.name, 'Ana');
  assert.equal(p.payer.surname, 'Pérez');
  assert.equal(p.external_reference, 'WI-TEST-0001');
  assert.equal(p.back_urls.success, 'https://wi.com.ar/pedido.html?r=ok');
  assert.equal(p.auto_return, 'approved');
  assert.equal(p.notification_url, undefined);
  assert.match(p.metadata.detalle, /2 x DTF Textil · metro lineal \(logo 25 cm\)/);
});

test('buildPreference guarda en la metadata lo que necesita el webhook para cargar la OT', () => {
  const { order } = validateOrder({ items, customer });
  const p = buildPreference(order, { orderRef: 'WI-TEST-0001', siteUrl: 'https://wi.com.ar', notificationUrl: 'https://wi.com.ar/api/mp-webhook' });
  assert.equal(p.notification_url, 'https://wi.com.ar/api/mp-webhook');
  assert.equal(p.metadata.cliente_nombre, order.customer.name);
  assert.equal(p.metadata.cliente_email, order.customer.email);
  assert.equal(p.metadata.entrega_tipo, order.customer.delivery);
  assert.deepEqual(p.metadata.lineas, order.lines.map((l) => ({ product_id: l.productId, qty: l.qty, size: l.size || null, note: l.note || null })));
});

test('resolveNotificationUrl usa el webhook propio salvo que se configure otra URL https', () => {
  assert.equal(resolveNotificationUrl({}, 'https://wi.com.ar'), 'https://wi.com.ar/api/mp-webhook?source_news=webhooks');
  assert.equal(resolveNotificationUrl({ MP_NOTIFICATION_URL: 'https://otro.example.com/hook' }, 'https://wi.com.ar'), 'https://otro.example.com/hook');
  assert.equal(resolveNotificationUrl({ MP_NOTIFICATION_URL: 'http://otro.example.com/hook' }, 'https://wi.com.ar'), null);
});

test('resolveSiteUrl prioriza SITE_URL y si no usa el dominio de Vercel', () => {
  assert.equal(resolveSiteUrl({ SITE_URL: 'https://wi.com.ar/' }), 'https://wi.com.ar');
  assert.equal(resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'wi.vercel.app' }), 'https://wi.vercel.app');
  assert.equal(resolveSiteUrl({}), null);
  assert.equal(resolveSiteUrl({ SITE_URL: 'http://wi.com.ar' }), null, 'sin https no hay auto_return');
});

/* ---------- Handler HTTP (fetch simulado) ---------- */

function mockRes() {
  const res = { statusCode: 0, headers: {}, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (s) => { res.statusCode = s; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}
const req = (body, method = 'POST') => ({ method, headers: {}, body });

const realFetch = globalThis.fetch;
const realEnv = { ...process.env };
let calls;
beforeEach(() => {
  calls = [];
  process.env.MP_ACCESS_TOKEN = 'TEST-token';
  process.env.SITE_URL = 'https://wi.com.ar';
  delete process.env.MP_USE_SANDBOX;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ init_point: 'https://mp/pay', sandbox_init_point: 'https://mp/sandbox' }), { status: 201 });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...realEnv };
});

test('handler: crea la preferencia y devuelve la URL de pago', async () => {
  const res = mockRes();
  await handler(req({ items, customer }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.url, 'https://mp/pay');
  assert.equal(res.body.total, 38000);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TEST-token');
  assert.equal(calls[0].init.headers['X-Idempotency-Key'], res.body.orderRef);
  assert.equal(JSON.parse(calls[0].init.body).items[0].unit_price, 6500);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('handler: con MP_USE_SANDBOX usa el link de prueba', async () => {
  process.env.MP_USE_SANDBOX = 'true';
  const res = mockRes();
  await handler(req(JSON.stringify({ items, customer })), res);
  assert.equal(res.body.url, 'https://mp/sandbox');
});

test('handler: sin token responde 503 con fallback a WhatsApp y no llama a MP', async () => {
  delete process.env.MP_ACCESS_TOKEN;
  const res = mockRes();
  await handler(req({ items, customer }), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.fallback, 'whatsapp');
  assert.equal(calls.length, 0);
});

test('handler: rechaza métodos que no son POST, JSON roto y pedidos inválidos', async () => {
  let res = mockRes();
  await handler(req(null, 'GET'), res);
  assert.equal(res.statusCode, 405);
  res = mockRes();
  await handler(req('{roto'), res);
  assert.equal(res.statusCode, 400);
  res = mockRes();
  await handler(req({ items, customer: { ...customer, email: 'x' } }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('handler: si Mercado Pago falla, responde 502 sin filtrar el detalle', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ message: 'invalid access token' }), { status: 401 });
  const res = mockRes();
  const origError = console.error; console.error = () => {};
  await handler(req({ items, customer }), res);
  console.error = origError;
  assert.equal(res.statusCode, 502);
  assert.doesNotMatch(res.body.error, /token/);
  assert.equal(res.body.fallback, 'whatsapp');
});

test('handler: un cuerpo demasiado grande se rechaza con 413', async () => {
  const res = mockRes();
  await handler(req({ items, customer: { ...customer, notes: 'x'.repeat(30000) } }), res);
  assert.equal(res.statusCode, 413);
  assert.equal(calls.length, 0);
});

test('handler: si la red falla, responde 502', async () => {
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  const res = mockRes();
  const origError = console.error; console.error = () => {};
  await handler(req({ items, customer }), res);
  console.error = origError;
  assert.equal(res.statusCode, 502);
});
