import React, { useEffect, useState } from 'react';
import BrandLogo from './BrandLogo.jsx';
import InputPin from './InputPin.jsx';
import SelectorTemaInterfaz from './SelectorTemaInterfaz.jsx';
import SelectorSucursal from './SelectorSucursal.jsx';
import Icon, { BtnLabel } from './Icon.jsx';
import BotonInstalarApp from './BotonInstalarApp.jsx';
import BotonLimpiarCache from './BotonLimpiarCache.jsx';
import { etiquetaTienda } from '../constants/sucursales.js';
import { detectarMobile } from '../lib/notificacionesDispositivo.js';

export default function PantallaLogin({
  brandTitle,
  tiendaFijadaParaAcceso,
  sucursal,
  listaSucursales,
  presenciaMap,
  avisoPresencia,
  onCambiarSucursal,
  onFijarTienda,
  sucursalFijaEnv,
  onDesbloquearTiendaConAdmin,
  desbloqueandoTienda = false,
  supabaseConfigured,
  pin,
  onPinChange,
  onLogin,
  onLoginBiometrico,
  biometriaDisponible = false,
  biometriaCargando = false,
  puedeIngresarPin,
  pinFieldKey = 0,
  pendienteCubreTurno,
  nombreCubre,
  telefonoCubre,
  onNombreCubreChange,
  onTelefonoCubreChange,
  onConfirmarCubreTurno,
  onCancelarCubreTurno,
  enviandoCubre,
  cubreDatosListos = false,
  cubreTurnoHabilitado,
  pendienteAutorizacionTurno,
  pendienteAutorizacionDispositivo,
  pinAdminAutorizacion,
  onPinAdminChange,
  onSolicitarMasTiempo,
  onAutorizarDispositivo,
  onCancelarAutorizacion,
  autorizandoTurno,
  solicitandoMasTiempo = false,
  esperandoAprobacionTiempo = false,
}) {
  const [pedirAdminDesbloqueo, setPedirAdminDesbloqueo] = useState(false);
  const [pinAdminDesbloqueo, setPinAdminDesbloqueo] = useState('');
  const [avisoSupabase, setAvisoSupabase] = useState('');

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const res = await fetch('/api/salud-supabase', { credentials: 'include', cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (cancel) return;
        if (data?.ok) {
          setAvisoSupabase('');
          return;
        }
        if (data?.sameKeyByMistake) {
          setAvisoSupabase(
            'SUPABASE_SERVICE_ROLE_KEY y SUPABASE_ANON_KEY son iguales. La service_role debe ser la otra clave del panel de Supabase (Settings → API).',
          );
          return;
        }
        if (data?.refMismatch) {
          setAvisoSupabase(
            data?.probe?.error ||
              'SUPABASE_URL y las keys no coinciden (proyectos distintos). Actualiza URL + anon + service_role del mismo proyecto.',
          );
          return;
        }
        if (data?.serviceRoleClaim && data.serviceRoleClaim !== 'service_role') {
          setAvisoSupabase(
            `SUPABASE_SERVICE_ROLE_KEY no es service_role (ahora es «${data.serviceRoleClaim}»). Copia la clave service_role en secretos.`,
          );
          return;
        }
        if (!data?.hasUrl || !data?.hasServiceRole) {
          const faltan = [
            !data?.hasUrl ? 'SUPABASE_URL' : null,
            !data?.hasServiceRole ? 'SUPABASE_SERVICE_ROLE_KEY' : null,
            !data?.hasAnon ? 'SUPABASE_ANON_KEY' : null,
          ].filter(Boolean);
          setAvisoSupabase(
            `Faltan secretos de la app: ${faltan.join(', ')}. En Cursor → Secrets pégalos desde Supabase → Settings → API (mismo proyecto).`,
          );
          return;
        }
        const err = data?.probe?.error || '';
        if (/invalid api key|jwt|service_role|SUPABASE_|proyecto/i.test(err)) {
          setAvisoSupabase(err);
        }
      } catch {
        if (!cancel) setAvisoSupabase('');
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  const cancelarDesbloqueo = () => {
    setPedirAdminDesbloqueo(false);
    setPinAdminDesbloqueo('');
  };

  const confirmarDesbloqueo = () => {
    if (typeof onDesbloquearTiendaConAdmin !== 'function') return;
    void onDesbloquearTiendaConAdmin(pinAdminDesbloqueo).then((ok) => {
      if (ok) cancelarDesbloqueo();
    });
  };

  return (
    <div className="login-shell">
      <div className="login-shell-deco" aria-hidden />
      <div className="login-card card">
        <div className="login-card-accent" aria-hidden />
        <div className="brand-logo-wrap login-logo-wrap">
          <BrandLogo alt={brandTitle} maxHeight={140} style={{ maxWidth: '100%' }} />
        </div>
        <h2 className="login-title">{brandTitle}</h2>
        <p className="brand-credit">By: A.Marrero</p>
        <p className="login-sub muted">
          {pendienteCubreTurno
            ? 'Identifícate para cubrir turno en esta tienda.'
            : tiendaFijadaParaAcceso
              ? 'Ingresa tu PIN'
              : 'Elige la tienda y escribe tu PIN. En la caja puedes fijarla con el botón de abajo.'}
        </p>

        {avisoSupabase ? (
          <p
            className="login-hint"
            style={{
              marginTop: '0.75rem',
              padding: '0.65rem 0.75rem',
              borderRadius: 8,
              background: '#fff3cd',
              color: '#664d03',
              fontSize: '0.85rem',
              lineHeight: 1.35,
            }}
          >
            {avisoSupabase}
          </p>
        ) : null}

        {!tiendaFijadaParaAcceso && !sucursalFijaEnv && (
          <>
            <label className="muted login-field">
              Tienda de este punto de venta
              <SelectorSucursal
                className="select"
                style={{ marginTop: '0.35rem' }}
                value={sucursal}
                onChange={onCambiarSucursal}
                lista={listaSucursales}
                presenciaMap={presenciaMap}
                title="Tienda de este punto de venta"
                mostrarLeyenda
                avisoPresencia={avisoPresencia}
              />
            </label>
            <button type="button" className="btn btn-gold login-btn-block" onClick={onFijarTienda}>
              Fijar tienda en este equipo
            </button>
            <p className="muted login-hint">
              En la PC de caja, al fijar una <strong>tienda de venta</strong> y entrar con PIN de cajero, repartidor, técnico o auditor, ese PIN
              quedará ligado a esta computadora. El <strong>cajero</strong> puede anclar hasta 2 equipos; repartidor, técnico y auditor solo 1
              (o un 2.º con autorización de administrador). <strong>MAIN</strong> (central admin) no se fija.
              <strong> CEDIS</strong> sí se puede fijar (PC de almacén). El administrador no se ancla a dispositivo.
            </p>
          </>
        )}

        {tiendaFijadaParaAcceso && (
          <div className="login-tienda-badge">
            <span className="badge">Tienda asignada: {etiquetaTienda(sucursal)}</span>
            {sucursalFijaEnv ? (
              <p className="muted login-hint-sm">Fijada por instalación</p>
            ) : (
              <>
                <p className="muted login-hint-sm">Fijada en este navegador</p>
                {typeof onDesbloquearTiendaConAdmin === 'function' && !pedirAdminDesbloqueo && (
                  <button
                    type="button"
                    className="btn btn-ghost login-btn-block"
                    style={{ marginTop: '0.65rem', fontSize: '0.82rem' }}
                    onClick={() => setPedirAdminDesbloqueo(true)}
                  >
                    Desbloquear tienda (solo admin)
                  </button>
                )}
                {pedirAdminDesbloqueo && (
                  <div
                    className="login-auth-turno"
                    style={{ marginTop: '0.75rem', borderColor: 'rgba(220,38,38,0.35)', background: 'rgba(220,38,38,0.06)' }}
                  >
                    <strong style={{ color: 'var(--brand-red)' }}>Autorización de administrador</strong>
                    <p className="muted login-hint-sm" style={{ margin: '0.35rem 0 0.65rem' }}>
                      Sin PIN de <strong>Administrador</strong> no se puede cambiar la tienda de esta caja.
                    </p>
                    <label className="muted login-field">
                      PIN del administrador
                      <InputPin
                        value={pinAdminDesbloqueo}
                        onChange={(e) => setPinAdminDesbloqueo(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && !desbloqueandoTienda && confirmarDesbloqueo()}
                        placeholder="PIN admin"
                        autoFocus
                        autoComplete="off"
                        name="desbloqueo-tienda-admin"
                      />
                    </label>
                    <div className="login-auth-actions">
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={confirmarDesbloqueo}
                        disabled={desbloqueandoTienda || !pinAdminDesbloqueo.trim()}
                      >
                        {desbloqueandoTienda ? 'Verificando…' : 'Desbloquear'}
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={cancelarDesbloqueo} disabled={desbloqueandoTienda}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {!supabaseConfigured && (
          <p className="login-error">
            Falta la anon key pública. Revisa los secretos <code>SUPABASE_URL</code> y{' '}
            <code>SUPABASE_ANON_KEY</code> de la app (mismo proyecto que service_role).
          </p>
        )}

        {!pendienteCubreTurno && !pedirAdminDesbloqueo && (
          <>
            {typeof onLoginBiometrico === 'function' && biometriaDisponible && (
              <div className="login-bio-row">
                <button
                  type="button"
                  className={`login-bio-icon-btn${biometriaCargando ? ' is-loading' : ''}`}
                  onClick={onLoginBiometrico}
                  disabled={!puedeIngresarPin || biometriaCargando || Boolean(pendienteAutorizacionTurno) || Boolean(pendienteAutorizacionDispositivo)}
                  aria-label={biometriaCargando ? 'Verificando biometría' : 'Entrar con huella o Face ID'}
                  title={biometriaCargando ? 'Verificando…' : 'Huella / Face ID'}
                >
                  <Icon name="fingerprint" size={28} />
                </button>
                <p className="muted login-bio-hint">
                  {biometriaCargando
                    ? 'Usa tu huella o Face ID…'
                    : 'Toca el icono y usa tu huella o cara'}
                </p>
              </div>
            )}
            <InputPin
              key={`login-pin-${pinFieldKey}`}
              value={pin}
              onChange={onPinChange}
              onKeyDown={(e) => e.key === 'Enter' && puedeIngresarPin && !pendienteAutorizacionTurno && !pendienteAutorizacionDispositivo && onLogin()}
              placeholder="PIN"
              autoFocus={false}
              disabled={!puedeIngresarPin}
              autoComplete="off"
              name={`login-pin-${pinFieldKey}`}
              className="login-pin"
            />
            <button
              type="button"
              className="btn btn-primary login-btn-block login-btn-enter"
              onClick={onLogin}
              disabled={!puedeIngresarPin || Boolean(pendienteAutorizacionTurno) || Boolean(pendienteAutorizacionDispositivo)}
            >
              <BtnLabel icon="logIn">Entrar con PIN</BtnLabel>
            </button>
            {cubreTurnoHabilitado && (
              <p className="muted login-hint-sm" style={{ marginTop: '0.5rem' }}>
                Si cubres turno, usa el <strong>PIN de cubre turno</strong> configurado por el administrador en {etiquetaTienda(sucursal)}.
              </p>
            )}
            {detectarMobile() && (
              <div style={{ marginTop: '0.85rem' }}>
                <p className="muted login-hint-sm" style={{ margin: '0 0 0.65rem' }}>
                  En el móvil de la sucursal pueden entrar <strong>ambos turnos</strong> con su PIN
                  (inventario y operaciones). Cobrar en Ventas sigue pidiendo horario de turno.
                </p>
                <BotonInstalarApp
                  titulo="Cubre turno: instala la app"
                  texto="Si eres CT, instala POS 3B en tu celular. Luego entra con tu PIN móvil para ver y aceptar coberturas."
                />
              </div>
            )}
          </>
        )}

        {pendienteCubreTurno && (
          <div className="login-auth-turno" style={{ borderColor: 'rgba(225,153,41,0.45)', background: 'rgba(225,153,41,0.08)' }}>
            <strong style={{ color: 'var(--brand-gold)' }}>Cubre turno · {etiquetaTienda(sucursal)}</strong>
            <p className="muted login-hint-sm" style={{ margin: '0.35rem 0 0.65rem' }}>
              Obligatorio: <strong>nombre y apellido</strong> + <strong>teléfono</strong> (10 dígitos). Sin esos datos no puedes entrar.
            </p>
            <label className="muted login-field">
              Nombre y apellido completos
              <input
                className="input"
                value={nombreCubre}
                onChange={onNombreCubreChange}
                placeholder="Ej. María López García"
                autoFocus
                maxLength={80}
                required
              />
            </label>
            <label className="muted login-field">
              Teléfono de contacto
              <input
                className="input"
                type="tel"
                inputMode="tel"
                value={telefonoCubre}
                onChange={onTelefonoCubreChange}
                onKeyDown={(e) => e.key === 'Enter' && cubreDatosListos && !enviandoCubre && onConfirmarCubreTurno()}
                placeholder="10 dígitos"
                maxLength={15}
                required
              />
            </label>
            {!cubreDatosListos && (
              <p className="muted login-hint-sm" style={{ margin: '0 0 0.5rem', color: 'var(--brand-gold)' }}>
                Completa nombre y apellido + teléfono para continuar.
              </p>
            )}
            <div className="login-auth-actions">
              <button
                type="button"
                className="btn btn-gold"
                onClick={onConfirmarCubreTurno}
                disabled={enviandoCubre || !cubreDatosListos}
              >
                {enviandoCubre ? 'Entrando…' : 'Entrar a cubrir turno'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={onCancelarCubreTurno} disabled={enviandoCubre}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        {!pendienteCubreTurno && pendienteAutorizacionTurno && (
          <div className="login-auth-turno">
            <strong>Fuera de horario de turno</strong>
            <p className="muted">{pendienteAutorizacionTurno.error}</p>
            <p>
              Empleado: <strong>{pendienteAutorizacionTurno.user.nombre}</strong>
            </p>
            {esperandoAprobacionTiempo ? (
              <>
                <p className="muted login-hint-sm">
                  Solicitud enviada a los administradores. Cuando aprueben (2–12 h) desde su celular,
                  entrarás automáticamente en {etiquetaTienda(sucursal)}.
                </p>
                <p style={{ margin: '0.5rem 0 0', fontWeight: 700, color: 'var(--brand-gold)' }}>
                  Esperando aprobación…
                </p>
                <div className="login-auth-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={onCancelarAutorizacion}
                    disabled={solicitandoMasTiempo}
                  >
                    Cancelar
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="muted login-hint-sm">
                  Pulsa <strong>Solicitar más tiempo</strong>. Un administrador o gerente recibirá
                  la alerta en su celular, autoriza con su PIN y elige 2, 4, 6, 8 o 12 horas.
                </p>
                <div className="login-auth-actions">
                  <button
                    type="button"
                    className="btn btn-gold"
                    onClick={onSolicitarMasTiempo}
                    disabled={solicitandoMasTiempo || autorizandoTurno}
                  >
                    {solicitandoMasTiempo ? 'Enviando…' : 'Solicitar más tiempo'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={onCancelarAutorizacion}
                    disabled={solicitandoMasTiempo || autorizandoTurno}
                  >
                    Cancelar
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {!pendienteCubreTurno && !pendienteAutorizacionTurno && pendienteAutorizacionDispositivo && (
          <div className="login-auth-turno">
            <strong>Segundo dispositivo</strong>
            <p className="muted">{pendienteAutorizacionDispositivo.error}</p>
            <p>
              Empleado: <strong>{pendienteAutorizacionDispositivo.user.nombre}</strong>
            </p>
            <p className="muted login-hint-sm">
              Un <strong>administrador</strong> puede autorizar anclar este equipo como segundo dispositivo en{' '}
              {etiquetaTienda(sucursal)}.
            </p>
            <label className="muted login-field">
              PIN del administrador
              <InputPin
                value={pinAdminAutorizacion}
                onChange={onPinAdminChange}
                onKeyDown={(e) => e.key === 'Enter' && !autorizandoTurno && onAutorizarDispositivo()}
                placeholder="PIN admin"
                autoFocus
                autoComplete="off"
                name="autorizacion-dispositivo-admin"
              />
            </label>
            <div className="login-auth-actions">
              <button type="button" className="btn btn-gold" onClick={onAutorizarDispositivo} disabled={autorizandoTurno}>
                {autorizandoTurno ? 'Verificando…' : 'Autorizar dispositivo'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={onCancelarAutorizacion} disabled={autorizandoTurno}>
                Cancelar
              </button>
            </div>
          </div>
        )}

        <div className="login-tema-picker">
          <SelectorTemaInterfaz compact />
        </div>

        <div style={{ marginTop: '0.75rem', textAlign: 'center' }}>
          <BotonLimpiarCache className="btn btn-ghost" style={{ fontSize: '0.8rem' }} />
          <p className="muted login-hint-sm" style={{ margin: '0.25rem 0 0' }}>
            ¿Pantalla lenta, vieja o con errores? Limpia el caché: no cambia la tienda ni el equipo.
          </p>
        </div>
      </div>
    </div>
  );
}
