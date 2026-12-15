/*
 * POST /api/checkout
 * Recibe el carrito y los datos del comprador, recalcula precios con el
 * catálogo y crea una preferencia de Mercado Pago. Devuelve la URL de pago.
 *
 * Variables de entorno (Vercel → Settings → Environment Variables):
 *   MP_ACCESS_TOKEN      Access token de producción de la cuenta de World Ink (obligatoria)
 *   SITE_URL             URL pública del sitio, p. ej. https://wi.com.ar (recomendada)
 *   MP_NOTIFICATION_URL  Otra URL para los avisos de pago (default: SITE_URL/api/mp-webhook)
 *   MP_USE_SANDBOX       "true" para probar con credenciales de prueba
 */
import { buildPreference, newOrderRef, resolveNotificationUrl, resolveSiteUrl, validateOrder } from './_lib/order.js';

const MP_PREFERENCES_URL = 'https://api.mercadopago.com/checkout/preferences';
const MP_TIMEOUT_MS = 10000;
const MAX_BODY_BYTES = 20000;

function send(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(payload);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Método no permitido.' });
  }

  const token = process.env.MP_ACCESS_TOKEN;
  if (!token) {
    // La tienda funciona igual: el navegador ofrece mandar el pedido por WhatsApp.
    return send(res, 503, { error: 'El pago online todavía no está habilitado.', fallback: 'whatsapp' });
  }

  // Vercel ya parseó el cuerpo; el tope se mide sobre lo recibido (cada campo además tiene su límite).
  let body = req.body;
  const size = typeof body === 'string' ? body.length : JSON.stringify(body ?? null).length;
  if (size > MAX_BODY_BYTES) return send(res, 413, { error: 'El pedido es demasiado grande.' });
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return send(res, 400, { error: 'Pedido inválido.' }); }
  }

  const { order, error } = validateOrder(body);
  if (error) return send(res, 400, { error });

  const siteUrl = resolveSiteUrl(process.env);
  if (!siteUrl) {
    console.error('[checkout] SITE_URL falta o no es https');
    return send(res, 503, { error: 'El pago online no está disponible en este momento.', fallback: 'whatsapp' });
  }

  const orderRef = newOrderRef();
  const preference = buildPreference(order, {
    orderRef,
    siteUrl,
    notificationUrl: resolveNotificationUrl(process.env, siteUrl),
  });

  try {
    const mpRes = await fetch(MP_PREFERENCES_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': orderRef,
      },
      body: JSON.stringify(preference),
      signal: AbortSignal.timeout(MP_TIMEOUT_MS),
    });
    const data = await mpRes.json().catch(() => ({}));

    if (!mpRes.ok) {
      console.error('[checkout] Mercado Pago respondió', mpRes.status, data && (data.message || data.error));
      return send(res, 502, { error: 'No pudimos iniciar el pago. Probá de nuevo o mandanos el pedido por WhatsApp.', fallback: 'whatsapp' });
    }

    const useSandbox = process.env.MP_USE_SANDBOX === 'true';
    const url = useSandbox ? data.sandbox_init_point : data.init_point;
    if (!url) {
      console.error('[checkout] Respuesta sin init_point', Object.keys(data || {}));
      return send(res, 502, { error: 'No pudimos iniciar el pago.', fallback: 'whatsapp' });
    }

    return send(res, 200, { url, orderRef, total: order.total });
  } catch (err) {
    console.error('[checkout] Error llamando a Mercado Pago:', err && err.name, err && err.message);
    return send(res, 502, { error: 'No pudimos conectar con Mercado Pago. Probá de nuevo en un rato.', fallback: 'whatsapp' });
  }
}
