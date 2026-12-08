import assert from 'node:assert/strict';
import {
  normalizarMapaStockCedisUnico,
  stockAlmacenCentral,
  asegurarMapaStock,
} from '../lib/inventarioMultitienda.js';

// Node no tiene localStorage; las extras de tienda lo usan.
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(String(k), String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const {
  ALMACEN_CENTRAL,
  CENTRAL_ADMIN,
  SUCURSALES_BASE,
  esAlmacenCentral,
  esCentralAdmin,
  esSucursalNoVenta,
  etiquetaTienda,
  normalizarCodigoTienda,
  mismaTienda,
  equivalentesCodigoTienda,
  codigoTiendaValido,
  listarSucursales,
  listarSucursalesOperativas,
  agregarSucursalExtra,
  quitarSucursalExtra,
  tokenFolioSucursal,
} = await import('./sucursales.js');

assert.equal(CENTRAL_ADMIN, 'MAIN');
assert.equal(ALMACEN_CENTRAL, 'CEDIS');
assert.deepEqual(SUCURSALES_BASE, ['MAIN', 'CEDIS']);
assert.equal(normalizarCodigoTienda('CEDIS'), 'CEDIS');
assert.equal(normalizarCodigoTienda('MAIN'), 'MAIN');
assert.equal(normalizarCodigoTienda('ALMACEN'), 'CEDIS');
assert.equal(normalizarCodigoTienda('CENTRAL'), 'MAIN');
assert.equal(mismaTienda('MAIN', 'main'), true);
assert.equal(mismaTienda('CEDIS', 'ALMACEN'), true);
assert.equal(mismaTienda('MAIN', 'CEDIS'), false);
assert.ok(equivalentesCodigoTienda('ALMACEN').includes('CEDIS'));
assert.equal(esCentralAdmin('MAIN'), true);
assert.equal(esCentralAdmin('CEDIS'), false);
assert.equal(esAlmacenCentral('CEDIS'), true);
assert.equal(esAlmacenCentral('MAIN'), false);
assert.equal(esSucursalNoVenta('MAIN'), true);
assert.equal(esSucursalNoVenta('CEDIS'), true);
assert.equal(esSucursalNoVenta('TIENDA1'), false);
assert.equal(etiquetaTienda('MAIN'), 'Central de administración (MAIN)');
assert.equal(etiquetaTienda('CEDIS'), 'CEDIS · centro de distribución');
assert.ok(listarSucursales().includes('CEDIS'));
assert.ok(listarSucursales().includes('MAIN'));
assert.ok(!listarSucursales().includes('3B3'));
assert.ok(!listarSucursales().includes('FUSION'));
assert.ok(!listarSucursalesOperativas().includes('MAIN'));
assert.ok(!listarSucursalesOperativas().includes('CEDIS'));
assert.equal(codigoTiendaValido('CEDIS'), true);
assert.equal(codigoTiendaValido('MAIN'), true);
assert.equal(codigoTiendaValido('3B3'), false);

const dup = agregarSucursalExtra('CEDIS');
assert.equal(dup.ok, false);

const alta = agregarSucursalExtra('TIENDA1');
assert.equal(alta.ok, true);
assert.ok(listarSucursales().includes('TIENDA1'));
assert.ok(listarSucursalesOperativas().includes('TIENDA1'));
assert.equal(codigoTiendaValido('TIENDA1'), true);
assert.equal(etiquetaTienda('TIENDA1'), 'TIENDA1');
const baja = quitarSucursalExtra('TIENDA1');
assert.equal(baja.ok, true);
assert.ok(!listarSucursales().includes('TIENDA1'));

// Migración lazy MAIN.cedis → CEDIS.cedis (códigos de cliente en stock JSON).
{
  const map = normalizarMapaStockCedisUnico({
    MAIN: { cedis: 40, piso: 2 },
    TIENDA1: { cedis: 5, piso: 10 },
  });
  assert.equal(map.CEDIS.cedis, 45);
  assert.equal(map.MAIN.cedis, 0);
  assert.equal(map.MAIN.piso, 2);
  assert.equal(map.TIENDA1.cedis, 0);
  assert.equal(map.TIENDA1.piso, 10);
}

{
  const p = {
    stock_sucursales: { MAIN: { cedis: 12, piso: 0 } },
    stock_cedis: 12,
    stock: 0,
  };
  assert.equal(stockAlmacenCentral(p), 12);
  const map = asegurarMapaStock(p, 'CEDIS');
  assert.equal(map.CEDIS.cedis, 12);
  assert.equal(map.MAIN.cedis, 0);
}

assert.equal(tokenFolioSucursal('TIENDA1'), 'TIENDA1');
assert.equal(tokenFolioSucursal('CEDIS'), 'CED');
assert.equal(tokenFolioSucursal('MAIN'), 'M');
assert.equal(tokenFolioSucursal('3B5'), '3B5');

console.log('sucursales.cedis.test.mjs ok');
