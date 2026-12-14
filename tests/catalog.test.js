import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS, cleanText, findProduct, formatARS, lineTitle, priceCart, unitPriceFor } from '../js/catalog.js';

test('cada producto tiene id único, precio entero positivo e imagen', () => {
  const ids = new Set(PRODUCTS.map((p) => p.id));
  assert.equal(ids.size, PRODUCTS.length);
  for (const p of PRODUCTS) {
    assert.ok(Number.isInteger(p.price) && p.price > 0, p.id);
    assert.match(p.image, /^assets\/products\/.+\.svg$/);
  }
});

test('DTF textil baja a $6.500 el metro desde 2 metros', () => {
  const dtf = findProduct('dtf-textil-metro');
  assert.equal(unitPriceFor(dtf, 1), 8000);
  assert.equal(unitPriceFor(dtf, 2), 6500);
  assert.equal(unitPriceFor(dtf, 10), 6500);
});

test('los escalones se aplican aunque estén desordenados', () => {
  const p = { price: 100, tiers: [{ minQty: 10, price: 50 }, { minQty: 2, price: 80 }] };
  assert.equal(unitPriceFor(p, 1), 100);
  assert.equal(unitPriceFor(p, 5), 80);
  assert.equal(unitPriceFor(p, 12), 50);
});

test('priceCart calcula subtotales y total', () => {
  const r = priceCart([
    { productId: 'dtf-textil-metro', qty: 3 },
    { productId: 'remera-dtf', qty: 2, size: 'M', note: 'negra' },
  ]);
  assert.equal(r.error, undefined);
  assert.equal(r.lines[0].subtotal, 19500);
  assert.equal(r.lines[1].subtotal, 30000);
  assert.equal(r.total, 49500);
});

test('el escalón por volumen suma la cantidad del mismo producto en varias líneas', () => {
  const r = priceCart([
    { productId: 'dtf-textil-metro', qty: 1, note: 'logo A' },
    { productId: 'dtf-textil-metro', qty: 1, note: 'logo B' },
  ]);
  assert.deepEqual(r.lines.map((l) => l.unitPrice), [6500, 6500]);
});

test('ignora cualquier precio que mande el navegador', () => {
  const r = priceCart([{ productId: 'taza-sublimada', qty: 1, unitPrice: 1, price: 1 }]);
  assert.equal(r.total, 6500);
});

test('rechaza carritos inválidos', () => {
  assert.match(priceCart([]).error, /vacío/);
  assert.match(priceCart(null).error, /vacío/);
  assert.match(priceCart([{ productId: 'no-existe', qty: 1 }]).error, /disponible/);
  assert.match(priceCart([{ productId: 'taza-sublimada', qty: 0 }]).error, /cantidad/);
  assert.match(priceCart([{ productId: 'taza-sublimada', qty: 1.5 }]).error, /cantidad/);
  assert.match(priceCart([{ productId: 'taza-sublimada', qty: 101 }]).error, /cantidad/);
  assert.match(priceCart([{ productId: 'remera-dtf', qty: 1 }]).error, /talle/);
  assert.match(priceCart([{ productId: 'remera-dtf', qty: 1, size: 'XXXL' }]).error, /talle/);
  assert.match(priceCart(Array(21).fill({ productId: 'taza-sublimada', qty: 1 })).error, /Máximo/);
});

test('cleanText saca caracteres de control y recorta', () => {
  assert.equal(cleanText('  hola\n\tmundo\u0000 ', 50), 'hola mundo');
  assert.equal(cleanText('abcdef', 3), 'abc');
  assert.equal(cleanText(42, 10), '');
});

test('formatARS y lineTitle', () => {
  assert.equal(formatARS(25000), '$25.000');
  assert.equal(lineTitle({ name: 'Buzo personalizado', size: 'L' }), 'Buzo personalizado — Talle L');
  assert.equal(lineTitle({ name: 'Taza sublimada', size: null }), 'Taza sublimada');
});
