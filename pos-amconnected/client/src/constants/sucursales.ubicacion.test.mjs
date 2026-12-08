import assert from 'node:assert/strict';
import {
  etiquetaTienda,
  nombreUbicacionSucursal,
  normalizarCodigoTienda,
  urlGoogleMapsSucursal,
  ubicacionSucursal,
  UBICACION_SUCURSALES,
} from './sucursales.js';

// White-label: sin ubicaciones 3B predefinidas.
assert.deepEqual(UBICACION_SUCURSALES, {});
assert.equal(nombreUbicacionSucursal('TIENDA1'), '');
assert.equal(etiquetaTienda('TIENDA1'), 'TIENDA1');
assert.equal(etiquetaTienda('FUSION'), 'FUSION');
assert.equal(ubicacionSucursal('TIENDA1'), null);
assert.equal(urlGoogleMapsSucursal('TIENDA1'), null);
assert.equal(urlGoogleMapsSucursal('MAIN'), null);
assert.equal(etiquetaTienda('MAIN'), 'Central de administración (MAIN)');
assert.equal(etiquetaTienda('CEDIS'), 'CEDIS · centro de distribución');
assert.equal(etiquetaTienda('CE-demo'), 'Socio · DEMO');

// Códigos de cliente se normalizan sin forzar alias 3B.
assert.equal(normalizarCodigoTienda('tienda 1'), 'TIENDA_1');
assert.equal(normalizarCodigoTienda('Del Valle'), 'DEL_VALLE');

console.log('sucursales.ubicacion.test.mjs ok');
