/*
 * Lógica del webhook de Mercado Pago, sin red: leer el aviso, validar la firma
 * y convertir un pago aprobado en el pedido que recibe el sistema de órdenes
 * de trabajo (POST /api/integrations/web-orders del sistema).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { CURRENCY, priceCart } from '../../js/catalog.js';
import { ORDER_REF_RE } from './order.js';

const PAYMENT_ID_RE = /^\d{1,20}$/;

/** Saca del aviso el tipo y el id del pago (MP manda ambos en la query y en el body). */
export function readNotification(req) {
  const q = req.query || {};
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const type = String(q.type || q.topic || body.type || '');
  const id = String(q['data.id'] || (body.data && body.data.id) || q.id || '');
  return { type, id, isPayment: type === 'payment' && PAYMENT_ID_RE.test(id) };
}

/**
 * Valida el header x-signature (ts=...,v1=...) como indica Mercado Pago:
 * HMAC-SHA256 con la clave secreta sobre "id:<data.id>;request-id:<x-request-id>;ts:<ts>;".
 */
export function isValidSignature({ signature, requestId, dataId, secret }) {
  if (!secret || typeof signature !== 'string') return false;
  const parts = Object.fromEntries(
    signature.split(',').map((kv) => kv.split('=').map((s) => s.trim())).filter((kv) => kv.length === 2),
  );
  if (!parts.ts || !parts.v1 || !/^[0-9a-f]{64}$/i.test(parts.v1)) return false;

  let manifest = '';
  if (dataId) manifest += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${parts.ts};`;

  const expected = createHmac('sha256', secret).update(manifest).digest();
  const given = Buffer.from(parts.v1, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Pago de Mercado Pago (GET /v1/payments/:id) → pedido para el sistema de OTs.
 * Devuelve { order } o { skip: motivo, review? } si no corresponde cargarlo; con review,
 * es un pago aprobado que alguien tiene que mirar (se loguea como error).
 */
export function paymentToWorkOrder(payment) {
  if (!payment || typeof payment !== 'object') return { skip: 'pago vacío' };
  if (payment.status !== 'approved') return { skip: `estado ${payment.status}` };
  const ref = payment.external_reference;
  if (typeof ref !== 'string' || !ORDER_REF_RE.test(ref)) return { skip: 'no es un pedido de la tienda' };
  const md = payment.metadata && typeof payment.metadata === 'object' ? payment.metadata : {};
  if (md.order_ref && md.order_ref !== ref) return { skip: 'metadata de otro pedido' };
  if (!Array.isArray(md.lineas)) return { skip: 'pago sin detalle del pedido' };

  // Sólo se carga sola una OT si se cobró exactamente lo que se cotizó al armar el link.
  // Cualquier diferencia (moneda, pago parcial) queda para revisar a mano.
  if (payment.currency_id && payment.currency_id !== CURRENCY) return { skip: `moneda ${payment.currency_id}`, review: true };
  const amount = payment.transaction_amount;
  if (typeof amount !== 'number' || typeof md.total !== 'number' || Math.abs(amount - md.total) > 0.01) {
    return { skip: `cobrado ${amount} ≠ cotizado ${md.total}`, review: true };
  }

  // Las líneas se revalidan con el catálogo (productos y talles que existen); el precio no,
  // porque pudo cambiar entre que se armó el link y se pagó.
  const cart = priceCart(md.lineas.map((l) => ({
    productId: l && l.product_id,
    qty: l && l.qty,
    size: l && l.size,
    note: l && l.note,
  })));
  if (cart.error) return { skip: `detalle inválido: ${cart.error}`, review: true };

  const order = {
    orderRef: ref,
    paymentId: String(payment.id),
    amount,
    customer: {
      name: md.cliente_nombre || '',
      email: md.cliente_email || (payment.payer && payment.payer.email) || '',
      phone: md.telefono || '',
      delivery: md.entrega_tipo || '',
      address: md.direccion || '',
      notes: md.comentarios || '',
    },
    lines: cart.lines.map((l) => ({ productId: l.productId, qty: l.qty, size: l.size, note: l.note || null })),
  };
  return { order };
}
