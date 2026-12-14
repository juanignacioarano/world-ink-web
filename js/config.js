/*
 * Datos de World Ink que usan los formularios del sitio.
 * Si cambia el WhatsApp o la URL del sistema de órdenes, se cambia acá
 * (y en los enlaces de index.html, que tienen el mismo número).
 */
window.WI_CONFIG = Object.freeze({
  // WhatsApp de atención (el del Linktree), sin "+" ni espacios.
  whatsapp: '5491170638147',

  // Página pública de estado del sistema de órdenes de trabajo.
  // El código se agrega al final: <statusBaseUrl>/OT-0123-A9B2
  statusBaseUrl: 'https://next-work-orders.vercel.app/status',

  // Formatos por técnica: los mismos que maneja el sistema de órdenes.
  formatos: {
    'DTF Textil': [
      { label: 'Rollo 60 cm (metro lineal)', unidad: 'metros', step: 0.1 },
      { label: 'Rollo 30 cm (metro lineal)', unidad: 'metros', step: 0.1 },
      { label: 'Hoja A3', unidad: 'hojas', step: 1 },
      { label: 'Hoja A4', unidad: 'hojas', step: 1 },
    ],
    'DTF UV': [
      { label: 'Rollo 60 cm (metro lineal)', unidad: 'metros', step: 0.1 },
      { label: 'Rollo 30 cm (metro lineal)', unidad: 'metros', step: 0.1 },
      { label: 'Hoja A3', unidad: 'hojas', step: 1 },
      { label: 'Hoja A4', unidad: 'hojas', step: 1 },
    ],
    'Sublimación': [
      { label: 'Rollo 1,60 m (metro lineal)', unidad: 'metros', step: 0.1 },
      { label: 'Rollo 30 cm (metro lineal)', unidad: 'metros', step: 0.1 },
      { label: 'Hoja A3', unidad: 'hojas', step: 1 },
      { label: 'Hoja A4', unidad: 'hojas', step: 1 },
    ],
    'Otro (prendas, tazas, cartelería)': [
      { label: 'Remeras', unidad: 'unidades', step: 1 },
      { label: 'Buzos', unidad: 'unidades', step: 1 },
      { label: 'Tazas', unidad: 'unidades', step: 1 },
      { label: 'Llaveros', unidad: 'unidades', step: 1 },
      { label: 'Cartel de polifán', unidad: 'unidades', step: 1 },
      { label: 'Banner', unidad: 'unidades', step: 1 },
    ],
  },
});
