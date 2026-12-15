import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import handler from '../api/mp-webhook.js';
import { isValidSignature, paymentToWorkOrder, readNotification } from '../api/_lib/webhook.js';

const REF = 'WI-MJ5K2ZQ1-0123456789AB';
const SYSTEM_URL = 'https://ot.example.com/api/integrations/web-orders';

function mockRes() {
  const res = { statusCode: 0, headers: {}, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (s) => { res.statusCode = s; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

function approvedPayment(overrides = {}) {
  return {
    id: 1234567,
    status: 'approved',
    external_reference: REF,
    transaction_amount: 28000,
    currency_id: 'ARS',
    payer: { email: 'otro@mail.com' },
    metadata: {
      order_ref: REF,
      cliente_nombre: 'Ana Pérez',
      cliente_email: 'ana@mail.com',
      telefono: '1112345678',
      entrega_tipo: 'retiro',
      total: 28000,
      direccion: null,
      comentarios: 'Retiro el viernes',
      lineas: [
        { product_id: 'remera-dtf', qty: 1, size: 'M', note: 'Negra' },
        { product_id: 'dtf-textil-metro', qty: 2, size: null, note: null },
      ],
    },
    ...overrides,
  };
}

function signedHeaders(id, secret = 'secreto', requestId = 'r1', ts = '1700000000') {
  const v1 = createHmac('sha256', secret).update(`id:${id};request-id:${requestId};ts:${ts};`).digest('hex');
  return { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': requestId };
}

const notification = (id = '1234567', headers = signedHeaders(id)) => ({
  method: 'POST',
  headers,
  query: { type: 'payment', 'data.id': id },
  body: { type: 'payment', action: 'payment.updated', data: { id } },
});

const realFetch = globalThis.fetch;
const realEnv = { ...process.env };
let calls;
let mpPayment;
let systemResponse;
beforeEach(() => {
  calls = [];
  process.env.MP_ACCESS_TOKEN = 'TEST-token';
  process.env.WORK_ORDERS_API_URL = SYSTEM_URL;
  process.env.WORK_ORDERS_API_KEY = 'clave-sistema';
  process.env.MP_WEBHOOK_SECRET = 'secreto';
  mpPayment = approvedPayment();
  systemResponse = { status: 201, body: { trackingId: 'OT-0042-AB12', duplicate: false } };
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (String(url).startsWith('https://api.mercadopago.com/')) {
      return new Response(JSON.stringify(mpPayment), { status: 200 });
    }
    return new Response(JSON.stringify(systemResponse.body), { status: systemResponse.status });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...realEnv };
});
const quiet = async (fn) => {
  const e = console.error; const w = console.warn;
  console.error = () => {}; console.warn = () => {};
  try { await fn(); } finally { console.error = e; console.warn = w; }
};

test('readNotification reconoce avisos de pago por query o body', () => {
  assert.deepEqual(readNotification(notification('99')), { type: 'payment', id: '99', isPayment: true });
  assert.equal(readNotification({ query: {}, body: { type: 'payment', data: { id: '5' } } }).isPayment, true);
  assert.equal(readNotification({ query: { topic: 'merchant_order', id: '5' } }).isPayment, false);
  assert.equal(readNotification({ query: { type: 'payment', 'data.id': '5; drop' } }).isPayment, false);
});

test('isValidSignature sigue el manifiesto de Mercado Pago', () => {
  const secret = 'secreto';
  const v1 = createHmac('sha256', secret).update('id:123;request-id:req-1;ts:1700000000;').digest('hex');
  const signature = `ts=1700000000,v1=${v1}`;
  assert.equal(isValidSignature({ signature, requestId: 'req-1', dataId: '123', secret }), true);
  assert.equal(isValidSignature({ signature, requestId: 'req-2', dataId: '123', secret }), false);
  assert.equal(isValidSignature({ signature, requestId: 'req-1', dataId: '124', secret }), false);
  assert.equal(isValidSignature({ signature, requestId: 'req-1', dataId: '123', secret: 'otro' }), false);
  assert.equal(isValidSignature({ signature: 'basura', requestId: 'req-1', dataId: '123', secret }), false);
  assert.equal(isValidSignature({ signature: undefined, requestId: 'req-1', dataId: '123', secret }), false);
});

test('paymentToWorkOrder arma el pedido desde la metadata y revalida con el catálogo', () => {
  const { order, skip } = paymentToWorkOrder(mpPayment);
  assert.equal(skip, undefined);
  assert.deepEqual(order, {
    orderRef: REF,
    paymentId: '1234567',
    amount: 28000,
    customer: {
      name: 'Ana Pérez',
      email: 'ana@mail.com',
      phone: '1112345678',
      delivery: 'retiro',
      address: '',
      notes: 'Retiro el viernes',
    },
    lines: [
      { productId: 'remera-dtf', qty: 1, size: 'M', note: 'Negra' },
      { productId: 'dtf-textil-metro', qty: 2, size: null, note: null },
    ],
  });
});

test('paymentToWorkOrder descarta lo que no es un pedido aprobado de la tienda', () => {
  assert.match(paymentToWorkOrder(approvedPayment({ status: 'pending' })).skip, /pending/);
  assert.ok(paymentToWorkOrder(approvedPayment({ external_reference: 'otra-cosa' })).skip);
  assert.ok(paymentToWorkOrder(approvedPayment({ metadata: {} })).skip);
  assert.ok(paymentToWorkOrder(approvedPayment({ metadata: { ...approvedPayment().metadata, order_ref: 'WI-OTRO00-0123456789AB' } })).skip);
  const bad = approvedPayment();
  bad.metadata.lineas = [{ product_id: 'no-existe', qty: 1 }];
  assert.match(paymentToWorkOrder(bad).skip, /detalle inválido/);
});

test('paymentToWorkOrder no carga sola una OT si lo cobrado no es lo cotizado', () => {
  const partial = paymentToWorkOrder(approvedPayment({ transaction_amount: 1000 }));
  assert.equal(partial.review, true);
  assert.match(partial.skip, /1000/);
  assert.equal(paymentToWorkOrder(approvedPayment({ currency_id: 'USD' })).review, true);
  const noTotal = approvedPayment();
  delete noTotal.metadata.total;
  assert.equal(paymentToWorkOrder(noTotal).review, true);
});

test('un cambio de precios entre el link y el pago no frena la OT', () => {
  const p = approvedPayment({ transaction_amount: 20000 });
  p.metadata.total = 20000; // se cotizó con precios viejos
  const { order } = paymentToWorkOrder(p);
  assert.equal(order.amount, 20000);
});

test('un pago aprobado se carga en el sistema con la clave', async () => {
  const res = mockRes();
  await handler(notification(), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { trackingId: 'OT-0042-AB12' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.mercadopago.com/v1/payments/1234567');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TEST-token');
  assert.equal(calls[1].url, SYSTEM_URL);
  assert.equal(calls[1].init.headers.Authorization, 'Bearer clave-sistema');
  assert.equal(JSON.parse(calls[1].init.body).orderRef, REF);
});

test('si el sistema falla responde 502 para que Mercado Pago reintente', async () => {
  systemResponse = { status: 500, body: { error: 'x' } };
  const res = mockRes();
  await quiet(() => handler(notification(), res));
  assert.equal(res.statusCode, 502);
});

test('pagos no aprobados o avisos que no son de pago no llaman al sistema', async () => {
  mpPayment = approvedPayment({ status: 'rejected' });
  const res = mockRes();
  await handler(notification(), res);
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);

  const other = mockRes();
  await handler({ method: 'POST', headers: {}, query: { topic: 'merchant_order', id: '1' }, body: {} }, other);
  assert.equal(other.statusCode, 200);
  assert.equal(calls.length, 1);
});

test('sin integración configurada acepta el aviso sin hacer nada', async () => {
  delete process.env.WORK_ORDERS_API_KEY;
  const res = mockRes();
  await handler(notification(), res);
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 0);

  process.env.WORK_ORDERS_API_KEY = 'clave-sistema';
  process.env.WORK_ORDERS_API_URL = 'http://inseguro.example.com/api';
  await handler(notification(), mockRes());
  assert.equal(calls.length, 0);
});

test('exige la firma de Mercado Pago', async () => {
  const unsigned = mockRes();
  await handler(notification('1234567', {}), unsigned);
  assert.equal(unsigned.statusCode, 401);

  const forged = mockRes();
  await handler(notification('1234567', signedHeaders('1234567', 'otra-clave')), forged);
  assert.equal(forged.statusCode, 401);

  const otherPayment = mockRes();
  await handler(notification('1234567', signedHeaders('999')), otherPayment);
  assert.equal(otherPayment.statusCode, 401);
  assert.equal(calls.length, 0);
});

test('sin MP_WEBHOOK_SECRET no procesa avisos y pide reintento', async () => {
  delete process.env.MP_WEBHOOK_SECRET;
  const res = mockRes();
  await quiet(() => handler(notification(), res));
  assert.equal(res.statusCode, 503);
  assert.equal(calls.length, 0);
});

test('rechaza métodos que no sean POST', async () => {
  const res = mockRes();
  await handler({ method: 'GET', headers: {}, query: {} }, res);
  assert.equal(res.statusCode, 405);
});
