import assert from 'node:assert/strict';
import {
  esPrivilegioNombreLegacy,
  fijarSesionPrivilegios,
  modulosParaSidebar,
  puedeGestionarUsuarios,
  puedeVerModulo,
  puedeVerSeccionContabilidad,
  tienePrivilegiosCompletos,
} from './roles.js';
import { permisosCorteContabilidad } from './corteContabilidad/permisos.js';

const GERENTE = {
  id: 'gerente-1',
  nombre: 'Gerente Tienda',
  rol: 'Gerente',
};

// Sin privilegios por coincidencia de nombre.
assert.equal(esPrivilegioNombreLegacy(GERENTE), false);
assert.equal(esPrivilegioNombreLegacy({ nombre: 'AMR', rol: 'Gerente' }), false);
assert.equal(esPrivilegioNombreLegacy({ nombre: 'Cualquier Nombre', rol: 'Gerente' }), false);

fijarSesionPrivilegios(null);
assert.equal(puedeVerSeccionContabilidad('Gerente'), false);
assert.equal(puedeVerModulo('Gerente', 'Nómina'), false);
assert.equal(puedeGestionarUsuarios('Gerente'), false);

fijarSesionPrivilegios(GERENTE);
assert.equal(puedeVerModulo('Gerente', 'Nómina', GERENTE.id), false);
assert.equal(puedeVerModulo('Gerente', 'Usuarios', GERENTE.id), false);
assert.equal(puedeVerSeccionContabilidad('Gerente', GERENTE.id), false);
assert.equal(puedeGestionarUsuarios('Gerente'), false);

const menu = modulosParaSidebar('Gerente', GERENTE.id);
assert.equal(menu.includes('Usuarios'), false);
assert.equal(menu.includes('Auditoría'), false);

const corte = permisosCorteContabilidad('Gerente', GERENTE.id);
assert.equal(corte.editarTodo, false);

assert.equal(tienePrivilegiosCompletos({ rol: 'Administrador' }), true);
assert.equal(tienePrivilegiosCompletos({ rol: 'Administrador', es_admin_principal: true }), true);
assert.equal(tienePrivilegiosCompletos(GERENTE), false);

fijarSesionPrivilegios(null);
console.log('roles.andresPrivilegios.test.mjs ok');
