import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import handler, { simplifyStatus } from '../api/payment-status.js';

function mockRes() {
  const res = { statusCode: 0, headers: {}, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (s) => { res.statusCode = s; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}
const req = (paymentId, method = 'GET') => ({ method, headers: {}, query: { payment_id: paymentId } });
const REF = 'WI-MJ5K2ZQ1-0123456789AB';

const realFetch = globalThis.fetch;
const realEnv = { ...process.env };
let calls;
let mpPayment;
beforeEach(() => {
  calls = [];
  process.env.MP_ACCESS_TOKEN = 'TEST-token';
  mpPayment = { status: 'approved', external_reference: REF, transaction_amount: 38000, payer: { email: 'ana@mail.com' } };
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(mpPayment), { status: 200 });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...realEnv };
});
const quiet = async (fn) => { const e = console.error; console.error = () => {}; try { await fn(); } finally { console.error = e; } };

test('simplifyStatus agrupa los estados de Mercado Pago', () => {
  assert.equal(simplifyStatus('approved'), 'approved');
  assert.equal(simplifyStatus('in_process'), 'pending');
  assert.equal(simplifyStatus('pending'), 'pending');
  assert.equal(simplifyStatus('rejected'), 'rejected');
  assert.equal(simplifyStatus('refunded'), 'rejected');
});

test('confirma un pago aprobado sin exponer datos del comprador', async () => {
  const res = mockRes();
  await handler(req('123456789'), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { status: 'approved', orderRef: REF, amount: 38000 });
  assert.equal(calls[0].url, 'https://api.mercadopago.com/v1/payments/123456789');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TEST-token');
});

test('no confirma pagos que no salieron de la tienda', async () => {
  mpPayment.external_reference = 'otra-cosa';
  const res = mockRes();
  await handler(req('123'), res);
  assert.equal(res.statusCode, 404);
});

test('valida el id de pago y el método antes de llamar a Mercado Pago', async () => {
  for (const bad of ['', 'abc', '1/../2', '1'.repeat(21)]) {
    const res = mockRes();
    await handler(req(bad), res);
    assert.equal(res.statusCode, 400, bad);
  }
  const res = mockRes();
  await handler(req('1', 'POST'), res);
  assert.equal(res.statusCode, 405);
  assert.equal(calls.length, 0);
});

test('sin token responde 503', async () => {
  delete process.env.MP_ACCESS_TOKEN;
  const res = mockRes();
  await handler(req('1'), res);
  assert.equal(res.statusCode, 503);
});

test('errores de Mercado Pago o de red responden sin detalle', async () => {
  globalThis.fetch = async () => new Response('{}', { status: 404 });
  let res = mockRes();
  await handler(req('1'), res);
  assert.equal(res.statusCode, 404);

  globalThis.fetch = async () => new Response('{"message":"invalid token"}', { status: 401 });
  res = mockRes();
  await quiet(() => handler(req('1'), res));
  assert.equal(res.statusCode, 502);
  assert.doesNotMatch(JSON.stringify(res.body), /token/);

  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  res = mockRes();
  await quiet(() => handler(req('1'), res));
  assert.equal(res.statusCode, 502);
});
