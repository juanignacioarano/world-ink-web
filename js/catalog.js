/*
 * Catálogo de la tienda: única fuente de verdad para precios.
 * Lo usan la página (js/store.js) y el servidor (api/checkout.js), que
 * recalcula todo con estos datos: el precio que manda el navegador se ignora.
 *
 * Precios en pesos argentinos, enteros.
 */

export const CURRENCY = 'ARS';
export const MAX_QTY_PER_LINE = 100;
export const MAX_LINES = 20;
export const NOTE_MAX = 200;

export const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

export const PRODUCTS = [
  {
    id: 'dtf-textil-metro',
    name: 'DTF Textil · metro lineal',
    category: 'Impresión',
    description: 'Rollo de 30 cm (28 cm imprimibles) por 1 metro. Armamos el pliego con tus diseños.',
    unit: 'metro',
    unitPlural: 'metros',
    price: 8000,
    tiers: [{ minQty: 2, price: 6500 }],
    accent: 'c',
    image: 'assets/products/dtf-textil.svg',
    notePlaceholder: 'Medidas y cantidad de cada diseño',
  },
  {
    id: 'dtf-uv-metro',
    name: 'DTF UV · metro lineal',
    category: 'Impresión',
    description: 'Stickers transfer para superficies rígidas: se pegan en frío, sin plancha.',
    unit: 'metro',
    unitPlural: 'metros',
    price: 22000,
    tiers: [],
    accent: 'm',
    image: 'assets/products/dtf-uv.svg',
    notePlaceholder: 'Medidas y cantidad de cada diseño',
  },
  {
    id: 'remera-dtf',
    name: 'Remera personalizada DTF',
    category: 'Indumentaria',
    description: 'Remera con tu diseño estampado en DTF, lista para usar o vender.',
    unit: 'unidad',
    unitPlural: 'unidades',
    price: 15000,
    tiers: [],
    sizes: SIZES,
    accent: 'k',
    image: 'assets/products/remera.svg',
    notePlaceholder: 'Color de la remera y ubicación del diseño',
  },
  {
    id: 'buzo-personalizado',
    name: 'Buzo personalizado',
    category: 'Indumentaria',
    description: 'Buzo con tu diseño estampado. Ideal para marcas, egresados y equipos.',
    unit: 'unidad',
    unitPlural: 'unidades',
    price: 25000,
    tiers: [],
    sizes: SIZES,
    accent: 'k',
    image: 'assets/products/buzo.svg',
    notePlaceholder: 'Color del buzo y ubicación del diseño',
  },
  {
    id: 'taza-sublimada',
    name: 'Taza sublimada',
    category: 'Merchandising',
    description: 'Taza de cerámica blanca sublimada con tu diseño, foto o logo.',
    unit: 'unidad',
    unitPlural: 'unidades',
    price: 6500,
    tiers: [],
    accent: 'y',
    image: 'assets/products/taza.svg',
    notePlaceholder: 'Texto o idea para el diseño (opcional)',
  },
];

/** Productos que se venden a presupuesto (sin precio fijo): van a WhatsApp. */
export const QUOTE_ONLY = [
  { id: 'llavero', name: 'Llaveros personalizados', category: 'Merchandising' },
  { id: 'cartel-polifan', name: 'Carteles de polifán', category: 'Cartelería' },
  { id: 'banner', name: 'Banners publicitarios', category: 'Señalética' },
];

export const DELIVERY = {
  retiro: { label: 'Retiro en Ezeiza (Avellaneda 854)', needsAddress: false },
  envio: { label: 'Envío a domicilio (costo a coordinar)', needsAddress: true },
};

export function findProduct(id) {
  return PRODUCTS.find((p) => p.id === id) || null;
}

/** Precio unitario según la cantidad (escalones por volumen). */
export function unitPriceFor(product, qty) {
  return [...product.tiers]
    .sort((a, b) => a.minQty - b.minQty)
    .reduce((price, tier) => (qty >= tier.minQty ? tier.price : price), product.price);
}

export function formatARS(amount) {
  return `$${Math.round(amount).toLocaleString('es-AR')}`;
}

/** Quita caracteres de control y recorta. Devuelve '' para lo que no sea texto. */
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Valida un carrito ({ productId, qty, size?, note? }[]) contra el catálogo.
 * Devuelve { lines, total } o { error } con un mensaje para mostrar.
 */
export function priceCart(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return { error: 'El carrito está vacío.' };
  if (rawLines.length > MAX_LINES) return { error: `Máximo ${MAX_LINES} productos distintos por pedido.` };

  // El escalón por volumen se calcula con la cantidad total de cada producto,
  // aunque esté repartida en varias líneas (p. ej. dos talles distintos).
  const qtyByProduct = new Map();
  for (const raw of rawLines) {
    const qty = Number(raw && raw.qty);
    const id = raw && raw.productId;
    if (Number.isInteger(qty) && qty > 0) qtyByProduct.set(id, (qtyByProduct.get(id) || 0) + qty);
  }

  const lines = [];
  for (const raw of rawLines) {
    const product = findProduct(raw && raw.productId);
    if (!product) return { error: 'Hay un producto que ya no está disponible. Actualizá la página.' };

    const qty = Number(raw.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_LINE) {
      return { error: `La cantidad de "${product.name}" tiene que ser entre 1 y ${MAX_QTY_PER_LINE}.` };
    }

    let size = null;
    if (product.sizes) {
      if (!product.sizes.includes(raw.size)) return { error: `Elegí el talle de "${product.name}".` };
      size = raw.size;
    }

    const unitPrice = unitPriceFor(product, qtyByProduct.get(product.id));
    lines.push({
      productId: product.id,
      name: product.name,
      qty,
      size,
      note: cleanText(raw.note, NOTE_MAX),
      unitPrice,
      subtotal: unitPrice * qty,
    });
  }
  return { lines, total: lines.reduce((sum, l) => sum + l.subtotal, 0) };
}

/** Título de la línea tal como lo ve el cliente y World Ink en Mercado Pago. */
export function lineTitle(line) {
  return line.size ? `${line.name} — Talle ${line.size}` : line.name;
}
