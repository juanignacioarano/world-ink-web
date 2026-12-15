# World Ink · sitio web

Sitio institucional de **World Ink** (impresión DTF textil, DTF UV y sublimación, Ezeiza, Buenos Aires).
Pensado para reemplazar la página actual de `wi.com.ar`.

Es un sitio estático (HTML, CSS y JavaScript, sin build ni dependencias) con **tienda online y cobro por Mercado Pago**: una función serverless (`api/checkout.js`) crea el pago. Se publica en **Vercel**; en GitHub Pages también funciona, pero sin cobro online (el carrito manda el pedido por WhatsApp).

## Qué tiene

| Sección | Qué hace |
|---|---|
| Hero | Propuesta ("Hacemos fácil el camino de emprender"), datos clave y un film DTF que se "imprime" al cargar |
| Servicios | DTF Textil, DTF UV y Sublimación con sus formatos reales (los mismos que el sistema de órdenes), más indumentaria, merchandising y cartelería |
| ¿Cuál me conviene? | Selector interactivo ("¿qué querés estampar?") que resalta la técnica recomendada en la tabla comparativa |
| Cómo trabajamos | Las 4 etapas del pedido, que son los estados reales del sistema (Pendiente → Diseño → Impresión → Listo) |
| Seguí tu pedido | Se ingresa el código `OT-0123-A9B2` y abre la página pública de estado del sistema de órdenes |
| Tienda | Catálogo con precio, talles y cantidad; carrito persistente; checkout con Mercado Pago (tarjeta, débito, dinero en cuenta, efectivo) y respaldo por WhatsApp |
| Tus archivos | Guía para preparar archivos, con los mismos criterios de calidad que revisa el diseñador de pliegos del sistema |
| Presupuesto | Formulario que arma el mensaje y abre WhatsApp listo para enviar (con vista previa) |
| Preguntas frecuentes, Contacto | FAQ, datos de contacto, redes y mapa |

Además incluye SEO local (`LocalBusiness` en JSON-LD, Open Graph, `sitemap.xml`, `robots.txt`), manifest, favicon, página 404, soporte de `prefers-reduced-motion` y navegación por teclado.

## Estructura

```
index.html          Página principal
404.html            Página de error
pedido.html         Vuelta de Mercado Pago: pago aprobado / pendiente / rechazado
api/checkout.js     Función serverless: crea la preferencia de Mercado Pago
api/payment-status.js  Verifica un pago en Mercado Pago para pedido.html
api/mp-webhook.js   Avisos de pago de Mercado Pago: carga la orden de trabajo en el sistema
api/_lib/order.js   Validación del pedido y armado de la preferencia (sin red)
api/_lib/webhook.js Firma del aviso y pago aprobado → pedido para el sistema (sin red)
js/catalog.js       Catálogo y precios (lo usan la página y el servidor)
js/store.js         Tienda, carrito y checkout
assets/products/    Ilustraciones de los productos
tests/              Tests del catálogo, la validación y la función (npm test)
vercel.json         Encabezados de seguridad
css/styles.css      Estilos (tokens al principio del archivo)
js/config.js        WhatsApp, URL del seguimiento y formatos del formulario
js/main.js          Menú, animaciones, comparador, seguimiento y presupuesto
assets/img/         Logo, íconos e imagen para compartir (og.png)
```

## Probarlo en local

```bash
python -m http.server 4321   # sitio (sin cobro online: el carrito ofrece WhatsApp)
npm test                     # tests del checkout (Node 20+)
```

## Tienda y cobro con Mercado Pago

Cómo funciona una compra:

1. El cliente arma el carrito (se guarda en su navegador) y completa nombre, mail, teléfono y entrega.
2. La página manda el carrito a `/api/checkout`. **El servidor ignora los precios del navegador**: recalcula todo con `js/catalog.js`, valida los datos y crea una preferencia de Mercado Pago con un número de pedido `WI-…`.
3. El cliente paga en Mercado Pago y vuelve a `pedido.html`. La página **consulta el pago a Mercado Pago** (`/api/payment-status`) y sólo muestra "Pago aprobado" si Mercado Pago lo confirma; si no puede verificarlo, muestra un estado neutro. Después ofrece mandar los archivos por WhatsApp con el número de pedido.
4. World Ink ve el pago en su cuenta de Mercado Pago con el número de pedido (referencia externa), el detalle de cada producto, la entrega y el teléfono (en los datos de la preferencia).
5. Si la integración con el sistema está configurada, Mercado Pago avisa el pago a `/api/mp-webhook`, que **consulta el pago en Mercado Pago** y, si está aprobado, **crea la orden de trabajo sola** en el sistema: queda pagada (Mercado Pago), con las cantidades en sus servicios, el detalle (talles, notas, entrega) en el historial, y el cliente recibe el mail de alta con su código `OT-…` para seguir el pedido. Mercado Pago repite avisos; el sistema no duplica la OT.

> **Importante para quien atiende:** un mensaje de WhatsApp que dice "pagué" no es prueba de pago (cualquiera puede escribirlo). Antes de producir, buscar el pago en Mercado Pago por el número de pedido `WI-…` (referencia externa) y controlar que esté **aprobado** y que el monto coincida.

Los links de pago vencen a las 48 hs, así que un link viejo no cobra precios desactualizados.

Si `/api/checkout` no responde (GitHub Pages, o falta el token), el carrito arma el pedido completo como mensaje de WhatsApp.

### Ponerlo en marcha (una sola vez)

1. **Credenciales:** con la cuenta de Mercado Pago de World Ink, entrar a <https://www.mercadopago.com.ar/developers/panel/app>, crear una aplicación (tipo "Pagos online", producto **Checkout Pro**) y copiar el **Access Token de producción**.
2. **Vercel:** en <https://vercel.com/new> importar el repo `world-ink-web` (Framework: *Other*, sin build).
3. **Variables de entorno** (Settings → Environment Variables):

   | Variable | Valor |
   |---|---|
   | `MP_ACCESS_TOKEN` | Access Token de producción (`APP_USR-…`). **Nunca va en el código.** |
   | `SITE_URL` | `https://wi.com.ar` (o la URL de Vercel mientras tanto) |
   | `MP_USE_SANDBOX` | Opcional: `true` para probar con credenciales de prueba |
   | `WORK_ORDERS_API_URL` | `https://next-work-orders.vercel.app/api/integrations/web-orders` (alta automática de OTs) |
   | `WORK_ORDERS_API_KEY` | Clave larga al azar (`openssl rand -hex 32`); **la misma** va en el sistema como `WEB_ORDERS_API_KEY` |
   | `MP_WEBHOOK_SECRET` | La "clave secreta" de Webhooks del panel de Mercado Pago (Tus integraciones → Webhooks). **Obligatoria para el alta automática**: sin ella el webhook no procesa avisos (responde 503 para que Mercado Pago reintente mientras se corrige), y con ella se rechaza todo aviso sin firma válida |

4. **Alta automática de OTs** (opcional, recomendada): en el sistema de órdenes cargar `WEB_ORDERS_API_KEY` y aplicar la migración `add_web_order_import` (agrega el medio de pago *Mercado Pago* y el servicio *Personalizados* con remeras, buzos y tazas). Sin estas variables la tienda cobra igual y la OT se carga a mano. En el panel de Mercado Pago (Tus integraciones → tu aplicación → **Webhooks → Configurar notificaciones**), en modo productivo cargar la URL `https://wi.com.ar/api/mp-webhook`, marcar el evento **Pagos**, guardar y copiar la clave secreta que genera a `MP_WEBHOOK_SECRET`. El webhook rechaza todo aviso sin esa firma.
5. Redeploy. Para probar sin cobrar de verdad: usar el Access Token **de prueba** con `MP_USE_SANDBOX=true` y las tarjetas de prueba de Mercado Pago; después cambiar al token de producción y sacar `MP_USE_SANDBOX`.

### Abuso del endpoint

`/api/checkout` no tiene límite de pedidos por IP. Para una tienda chica el riesgo es bajo (a lo sumo se crean links de pago que nadie usa). Si aparece spam, activar una regla de *rate limit* sobre `/api/*` en **Vercel → Firewall**.

### Cambiar productos o precios

Todo está en `js/catalog.js` (`PRODUCTS`): nombre, descripción, precio, escalones por cantidad (`tiers`), talles e imagen. Los productos sin precio fijo van en `QUOTE_ONLY` y se piden por presupuesto. Después de cambiar algo: `npm test` y push.

## Para confirmar con World Ink antes de publicar en el dominio

- **Precios de la tienda:** son los que figuran hoy en wi.com.ar (publicados en 2025) y **ahora se cobran online**, así que hay que confirmarlos antes de activar Mercado Pago. Están en `js/catalog.js`.
- **DTF UV:** la web vieja decía "$22.000" sin unidad; en la tienda figura como **metro lineal**. Confirmar.
- **Remeras y buzos:** se venden con talle S a XXL y el color se aclara en el detalle. Confirmar talles y si el precio incluye la prenda.
- **Envíos:** el costo no se cobra online ("se coordina aparte"). Si quieren cobrarlo, se puede sumar un costo fijo o Mercado Envíos.
- **WhatsApp:** hay dos números. El sitio usa **11 7063-8147** como WhatsApp principal (el del Linktree de Instagram) y muestra el **11 4185-8539** (el de la web vieja) como teléfono. Si es al revés, cambiarlo en `js/config.js` y en los enlaces `wa.me` de `index.html`.
- **Horarios de atención:** no están publicados en ningún lado, así que no se muestran.
- **Fotos de trabajos:** no hay fotos propias en el sitio (la web vieja tenía placeholders y las imágenes de Instagram no se pueden embeber de forma estable). La sección para emprendedores lleva a Instagram. Si nos pasan fotos, se puede sumar una galería.
- **Aplicación del DTF:** la FAQ da parámetros generales de planchado (150–160 °C, 10–15 s). Conviene validarlos con el film que usan.
- **Curso de Canva:** el enlace es el mismo del Linktree.

## Publicación

- **Vercel (recomendado, con cobro online):** ver "Ponerlo en marcha" arriba.
- **GitHub Pages:** sirve la rama `main` desde la raíz; la tienda funciona en modo WhatsApp.

### Apuntar el dominio wi.com.ar

1. Crear un archivo `CNAME` en la raíz con el contenido `wi.com.ar`.
2. En el DNS del dominio (NIC Argentina / proveedor de hosting):
   - Registros `A` para `wi.com.ar` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - Registro `CNAME` para `www` → `<usuario>.github.io`
3. En *Settings → Pages* del repo, activar **Enforce HTTPS** cuando aparezca el certificado.

Con Vercel es más simple: *Settings → Domains → Add* `wi.com.ar` y seguir los registros DNS que indica (no hace falta el archivo `CNAME`).

Las URLs canónicas, el sitemap y las meta de Open Graph ya apuntan a `https://wi.com.ar/`.

## Relación con el sistema de órdenes

El formulario "Seguí tu pedido" redirige a `https://next-work-orders.vercel.app/status/<código>` (configurable en `js/config.js`). Si el código no existe, el propio sistema muestra el aviso en su página `/track`.
Conviene cargar `SOCIAL_WEBSITE_URL=https://wi.com.ar` en el sistema para que el sitio aparezca en los mails de las órdenes.
