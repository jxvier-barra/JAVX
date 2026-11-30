import { registerSW } from 'virtual:pwa-register';

const estado = document.querySelector('#estado-pwa');
const aviso = document.querySelector('#aviso-actualizacion');
const botonActualizar = document.querySelector('#actualizar-pwa');
const botonCerrar = document.querySelector('#cerrar-aviso-pwa');

let hayActualizacionPendiente = false;

function mostrarEstado(texto) {
  if (estado) estado.textContent = texto;
}

function mostrarListo() {
  if (!hayActualizacionPendiente) mostrarEstado('Listo para usar sin conexión.');
}

function ocultarAviso() {
  if (aviso) aviso.hidden = true;
}

mostrarEstado('Preparando modo sin conexión…');

let actualizar = () => {};

actualizar = registerSW({
  immediate: true,
  onOfflineReady: mostrarListo,
  onNeedRefresh() {
    hayActualizacionPendiente = true;
    mostrarEstado('Hay una versión nueva disponible.');
    if (aviso) aviso.hidden = false;
  },
  onRegisterError(error) {
    mostrarEstado('No se pudo activar el modo sin conexión.');
    console.warn('No se pudo registrar el Service Worker:', error);
  },
});

// Si el Service Worker ya estaba activo y controlando la página, no se dispara
// onOfflineReady (por ejemplo, tras una actualización o en una recarga normal).
navigator.serviceWorker
  ?.getRegistration()
  .then((registro) => {
    if (registro?.active && !registro.waiting && navigator.serviceWorker.controller) {
      mostrarListo();
    }
  })
  .catch(() => {
    // El estado de error ya lo comunicó onRegisterError.
  });

botonActualizar?.addEventListener('click', () => {
  ocultarAviso();
  mostrarEstado('Actualizando aplicación…');
  actualizar();
});

botonCerrar?.addEventListener('click', ocultarAviso);
