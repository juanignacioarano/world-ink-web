/*
 * Lógica del checkout, sin dependencias de red: valida el pedido que manda
 * el navegador y arma la preferencia de Mercado Pago (Checkout Pro).
 * Los archivos de api/ que empiezan con "_" no son endpoints en Vercel.
 */
import { randomBytes } from 'node:crypto';
import { CURRENCY, DELIVERY, cleanText, lineTitle, priceCart } from '../../js/catalog.js';

// Sin `,;<>"`: el mailer del sistema podría leer varios destinatarios (mismo criterio que el sistema).
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;

/** Cuánto vale un link de pago: después hay que volver a armar el carrito (con los precios vigentes). */
export const PREFERENCE_TTL_MS = 48 * 60 * 60 * 1000;

/** Formato de los números de pedido que genera newOrderRef. */
export const ORDER_REF_RE = /^WI-[0-9A-Z]{6,12}-[0-9A-F]{12}$/;

export function newOrderRef(now = Date.now()) {
  return `WI-${now.toString(36).toUpperCase()}-${randomBytes(6).toString('hex').toUpperCase()}`;
}

/** Valida los datos del comprador. Devuelve { customer } o { error }. */
export function validateCustomer(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const name = cleanText(c.name, 80);
  const email = cleanText(c.email, 120).toLowerCase();
  const phone = cleanText(c.phone, 30);
  const phoneDigits = phone.replace(/\D/g, '');
  const delivery = typeof c.delivery === 'string' && Object.hasOwn(DELIVERY, c.delivery) ? c.delivery : null;
  const address = cleanText(c.address, 200);
  const notes = cleanText(c.notes, 300);

  if (name.length < 2) return { error: 'Ingresá tu nombre.' };
  if (!EMAIL_RE.test(email)) return { error: 'Revisá el mail: ahí te llega la confirmación del pago.' };
  if (phoneDigits.length < 8 || phoneDigits.length > 15) return { error: 'Ingresá un teléfono válido (con código de área).' };
  if (!delivery) return { error: 'Elegí cómo querés recibir tu pedido.' };
  if (DELIVERY[delivery].needsAddress && address.length < 6) return { error: 'Ingresá la dirección de envío (calle, número, localidad y CP).' };

  return { customer: { name, email, phone: phoneDigits, delivery, address: DELIVERY[delivery].needsAddress ? address : '', notes } };
}

/** Valida el cuerpo completo del POST. Devuelve { order } o { error }. */
export function validateOrder(body) {
  const b = body && typeof body === 'object' ? body : {};
  const cart = priceCart(b.items);
  if (cart.error) return { error: cart.error };
  const who = validateCustomer(b.customer);
  if (who.error) return { error: who.error };
  return { order: { ...cart, customer: who.customer } };
}

/** Arma el cuerpo de POST /checkout/preferences. */
export function buildPreference(order, { orderRef, siteUrl, notificationUrl, now = Date.now() }) {
  const { customer } = order;
  const back = (r) => `${siteUrl}/pedido.html?r=${r}`;
  const [firstName, ...rest] = customer.name.split(' ');

  const preference = {
    items: order.lines.map((line) => ({
      id: line.productId,
      title: lineTitle(line).slice(0, 250),
      description: (line.note || lineTitle(line)).slice(0, 250),
      category_id: 'others',
      quantity: line.qty,
      unit_price: line.unitPrice,
      currency_id: CURRENCY,
    })),
    payer: {
      name: firstName,
      surname: rest.join(' ') || undefined,
      email: customer.email,
      phone: { number: customer.phone },
    },
    external_reference: orderRef,
    statement_descriptor: 'WORLD INK',
    back_urls: { success: back('ok'), pending: back('pendiente'), failure: back('error') },
    auto_return: 'approved',
    expires: true,
    expiration_date_from: new Date(now).toISOString(),
    expiration_date_to: new Date(now + PREFERENCE_TTL_MS).toISOString(),
    // Mercado Pago copia la metadata al pago: el webhook (api/mp-webhook.js) la usa para
    // cargar la orden de trabajo. Claves en snake_case porque MP las convierte así.
    metadata: {
      order_ref: orderRef,
      cliente_nombre: customer.name,
      cliente_email: customer.email,
      entrega_tipo: customer.delivery,
      total: order.total,
      lineas: order.lines.map((l) => ({ product_id: l.productId, qty: l.qty, size: l.size || null, note: l.note || null })),
      entrega: DELIVERY[customer.delivery].label,
      direccion: customer.address || null,
      telefono: customer.phone,
      comentarios: customer.notes || null,
      detalle: order.lines.map((l) => `${l.qty} x ${lineTitle(l)}${l.note ? ` (${l.note})` : ''}`).join(' | '),
    },
  };
  if (notificationUrl) preference.notification_url = notificationUrl;
  return preference;
}

/** URL pública del sitio para las back_urls (sin barra final). */
export function resolveSiteUrl(env) {
  const explicit = (env.SITE_URL || '').trim().replace(/\/+$/, '');
  // Mercado Pago sólo vuelve solo al sitio (auto_return) si la URL es https.
  if (explicit) return /^https:\/\/[^/]+/.test(explicit) ? explicit : null;
  const host = env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL;
  return host ? `https://${host}` : null;
}

/**
 * URL de avisos de pago para la preferencia: sólo si MP_NOTIFICATION_URL lo pide (https).
 * El webhook de la tienda se da de alta en el panel de Mercado Pago (Webhooks, evento Pagos),
 * que es el que firma los avisos con la clave secreta; mandar además una notification_url
 * duplicaría los avisos.
 */
export function resolveNotificationUrl(env) {
  const explicit = (env.MP_NOTIFICATION_URL || '').trim();
  return /^https:\/\/[^/]+/.test(explicit) ? explicit : null;
}
