/*
 * GET /api/payment-status?payment_id=123
 * Consulta el pago en Mercado Pago con el token del servidor. pedido.html lo
 * usa para no creerle a los parámetros de la URL: sólo muestra "pago aprobado"
 * si Mercado Pago lo confirma.
 *
 * Devuelve lo mínimo para la página (estado, referencia y monto), nunca datos
 * del comprador.
 */
import { ORDER_REF_RE } from './_lib/order.js';

const MP_PAYMENTS_URL = 'https://api.mercadopago.com/v1/payments/';
const MP_TIMEOUT_MS = 8000;
const PAYMENT_ID_RE = /^\d{1,20}$/;

function send(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(payload);
}

/** Traduce el estado de Mercado Pago a los tres que maneja la página. */
export function simplifyStatus(mpStatus) {
  if (mpStatus === 'approved') return 'approved';
  if (mpStatus === 'pending' || mpStatus === 'in_process' || mpStatus === 'authorized') return 'pending';
  return 'rejected';
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'Método no permitido.' });
  }

  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) return send(res, 503, { error: 'Verificación no disponible.' });

  const paymentId = String((req.query && req.query.payment_id) || '');
  if (!PAYMENT_ID_RE.test(paymentId)) return send(res, 400, { error: 'Pago inválido.' });

  try {
    const mpRes = await fetch(MP_PAYMENTS_URL + paymentId, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(MP_TIMEOUT_MS),
    });
    if (mpRes.status === 404) return send(res, 404, { error: 'No encontramos ese pago.' });
    if (!mpRes.ok) {
      console.error('[payment-status] Mercado Pago respondió', mpRes.status);
      return send(res, 502, { error: 'No pudimos verificar el pago.' });
    }
    const p = await mpRes.json();
    const ref = typeof p.external_reference === 'string' && ORDER_REF_RE.test(p.external_reference) ? p.external_reference : null;
    // Un pago de la cuenta que no salió de la tienda no se confirma acá.
    if (!ref) return send(res, 404, { error: 'No encontramos ese pago.' });

    return send(res, 200, {
      status: simplifyStatus(p.status),
      orderRef: ref,
      amount: typeof p.transaction_amount === 'number' ? p.transaction_amount : null,
    });
  } catch (err) {
    console.error('[payment-status] Error llamando a Mercado Pago:', err && err.name, err && err.message);
    return send(res, 502, { error: 'No pudimos verificar el pago.' });
  }
}
