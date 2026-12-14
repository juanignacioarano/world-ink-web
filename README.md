# World Ink · sitio web

Sitio institucional de **World Ink** (impresión DTF textil, DTF UV y sublimación, Ezeiza, Buenos Aires).
Pensado para reemplazar la página actual de `wi.com.ar`.

Es un sitio **estático**: HTML, CSS y JavaScript, sin build ni dependencias. Se publica tal cual con GitHub Pages.

## Qué tiene

| Sección | Qué hace |
|---|---|
| Hero | Propuesta ("Hacemos fácil el camino de emprender"), datos clave y un film DTF que se "imprime" al cargar |
| Servicios | DTF Textil, DTF UV y Sublimación con sus formatos reales (los mismos que el sistema de órdenes), más indumentaria, merchandising y cartelería |
| ¿Cuál me conviene? | Selector interactivo ("¿qué querés estampar?") que resalta la técnica recomendada en la tabla comparativa |
| Cómo trabajamos | Las 4 etapas del pedido, que son los estados reales del sistema (Pendiente → Diseño → Impresión → Listo) |
| Seguí tu pedido | Se ingresa el código `OT-0123-A9B2` y abre la página pública de estado del sistema de órdenes |
| Precios | Precios de referencia y medios de pago |
| Tus archivos | Guía para preparar archivos, con los mismos criterios de calidad que revisa el diseñador de pliegos del sistema |
| Presupuesto | Formulario que arma el mensaje y abre WhatsApp listo para enviar (con vista previa) |
| Preguntas frecuentes, Contacto | FAQ, datos de contacto, redes y mapa |

Además incluye SEO local (`LocalBusiness` en JSON-LD, Open Graph, `sitemap.xml`, `robots.txt`), manifest, favicon, página 404, soporte de `prefers-reduced-motion` y navegación por teclado.

## Estructura

```
index.html          Página principal
404.html            Página de error
css/styles.css      Estilos (tokens al principio del archivo)
js/config.js        WhatsApp, URL del seguimiento y formatos del formulario
js/main.js          Menú, animaciones, comparador, seguimiento y presupuesto
assets/img/         Logo, íconos e imagen para compartir (og.png)
```

## Probarlo en local

```bash
python -m http.server 4321
# abrir http://localhost:4321
```

## Para confirmar con World Ink antes de publicar en el dominio

- **Precios:** son los que figuran hoy en wi.com.ar (publicados en 2025). Se muestran como "valores de referencia", pero conviene actualizarlos. Están en la sección `PRECIOS` de `index.html`.
- **WhatsApp:** hay dos números. El sitio usa **11 7063-8147** como WhatsApp principal (el del Linktree de Instagram) y muestra el **11 4185-8539** (el de la web vieja) como teléfono. Si es al revés, cambiarlo en `js/config.js` y en los enlaces `wa.me` de `index.html`.
- **Horarios de atención:** no están publicados en ningún lado, así que no se muestran.
- **Fotos de trabajos:** no hay fotos propias en el sitio (la web vieja tenía placeholders y las imágenes de Instagram no se pueden embeber de forma estable). La sección para emprendedores lleva a Instagram. Si nos pasan fotos, se puede sumar una galería.
- **Aplicación del DTF:** la FAQ da parámetros generales de planchado (150–160 °C, 10–15 s). Conviene validarlos con el film que usan.
- **Curso de Canva:** el enlace es el mismo del Linktree.

## Publicación

GitHub Pages sirve la rama `main` desde la raíz.

### Apuntar el dominio wi.com.ar

1. Crear un archivo `CNAME` en la raíz con el contenido `wi.com.ar`.
2. En el DNS del dominio (NIC Argentina / proveedor de hosting):
   - Registros `A` para `wi.com.ar` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - Registro `CNAME` para `www` → `<usuario>.github.io`
3. En *Settings → Pages* del repo, activar **Enforce HTTPS** cuando aparezca el certificado.

Las URLs canónicas, el sitemap y las meta de Open Graph ya apuntan a `https://wi.com.ar/`.

## Relación con el sistema de órdenes

El formulario "Seguí tu pedido" redirige a `https://next-work-orders.vercel.app/status/<código>` (configurable en `js/config.js`). Si el código no existe, el propio sistema muestra el aviso en su página `/track`.
Conviene cargar `SOCIAL_WEBSITE_URL=https://wi.com.ar` en el sistema para que el sitio aparezca en los mails de las órdenes.
