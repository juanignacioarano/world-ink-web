/*
 * POST /api/mp-webhook — avisos de pago de Mercado Pago.
 *
 * Cuando un pago de la tienda queda aprobado, carga el pedido como orden de
 * trabajo en el sistema de World Ink (el cliente recibe el mail con su código
 * de seguimiento). Nunca le cree al aviso: consulta el pago en Mercado Pago con
 * el token del servidor y sólo sigue si está aprobado y salió de la tienda.
 *
 * Variables de entorno:
 *   MP_ACCESS_TOKEN        (ya usada por el checkout)
 *   MP_WEBHOOK_SECRET      Clave secreta de los webhooks (panel de MP). Obligatoria: sin ella no se procesa nada.
 *   WORK_ORDERS_API_URL    https://<sistema>/api/integrations/web-orders
 *   WORK_ORDERS_API_KEY    La misma clave que WEB_ORDERS_API_KEY en el sistema.
 * Si falta alguna, el aviso se acepta y no se hace nada (la OT se carga a mano).
 *
 * Respuestas: 200 cuando no hay nada más que hacer; 5xx si el sistema no pudo
 * cargarlo, para que Mercado Pago reintente (el sistema es idempotente por pedido).
 */
import { isValidSignature, paymentToWorkOrder, readNotification } from './_lib/webhook.js';

const MP_PAYMENTS_URL = 'https://api.mercadopago.com/v1/payments/';
const TIMEOUT_MS = 8000;

function send(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(payload);
}

async function fetchPayment(id, token) {
  const r = await fetch(MP_PAYMENTS_URL + id, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Mercado Pago respondió ${r.status}`);
  return r.json();
}

async function postWorkOrder(order, url, key) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(order),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, data };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Método no permitido.' });
  }

  const note = readNotification(req);
  if (!note.isPayment) return send(res, 200, { ignored: 'no es un aviso de pago' });

  const secret = process.env.MP_WEBHOOK_SECRET;
  const token = process.env.MP_ACCESS_TOKEN;
  const apiUrl = (process.env.WORK_ORDERS_API_URL || '').trim();
  const apiKey = process.env.WORK_ORDERS_API_KEY;
  if (!token || !apiKey || !/^https:\/\/[^/]+/.test(apiUrl)) {
    return send(res, 200, { ignored: 'integración con el sistema no configurada' });
  }
  if (!secret) {
    // Integración a medio configurar: sin la clave no se puede confirmar que el aviso sea de
    // Mercado Pago. 503 para que MP lo reintente y no se pierda el pedido mientras se corrige.
    console.error('[mp-webhook] falta MP_WEBHOOK_SECRET: no se procesan avisos');
    return send(res, 503, { error: 'Webhook no configurado.' });
  }

  const signed = isValidSignature({
    signature: req.headers['x-signature'],
    requestId: req.headers['x-request-id'],
    dataId: note.id,
    secret,
  });
  if (!signed) return send(res, 401, { error: 'Firma inválida.' });

  try {
    const payment = await fetchPayment(note.id, token);
    if (!payment) return send(res, 200, { ignored: 'pago inexistente' });

    const { order, skip, review } = paymentToWorkOrder(payment);
    if (review) console.error('[mp-webhook] pago aprobado para revisar a mano:', payment.external_reference, skip);
    if (skip) return send(res, 200, { ignored: skip });

    const result = await postWorkOrder(order, apiUrl, apiKey);
    if (result.ok) return send(res, 200, { trackingId: result.data.trackingId || null });

    console.error('[mp-webhook] el sistema respondió', result.status, order.orderRef, result.data && result.data.error);
    return send(res, 502, { error: 'No se pudo cargar la orden.' });
  } catch (err) {
    console.error('[mp-webhook] error:', err && err.name, err && err.message);
    return send(res, 502, { error: 'No se pudo procesar el aviso.' });
  }
}
