import { evaluarCientifico } from './engine.js';
import { limpiarFormulas } from '../math/formulas.js';
import {
  guardarModoAngular,
  leerModoAngular,
  normalizarModoAngular,
} from '../history/storage.js';

export function configurarCalculadora({ alCalcular, alMostrarResultado } = {}) {
  const pantalla = document.querySelector('#pantalla-expresion');
  const resultado = document.querySelector('#pantalla-resultado');
  const mensajeError = document.querySelector('#error-cientifica');
  const selectorModo = document.querySelector('#modo-angulo');
  const teclados = [
    document.querySelector('#teclado-cientifico'),
    document.querySelector('#teclado-matematico-escritorio'),
  ].filter(Boolean);

  if (!pantalla || !resultado || teclados.length === 0) return;

  function esEscritorio() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(min-width: 1024px)').matches
    );
  }

  function enfocarPantalla({ centrar = false } = {}) {
    pantalla.focus?.({ preventScroll: true });
    if (centrar && !esEscritorio() && typeof pantalla.scrollIntoView === 'function') {
      pantalla.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  const modoGuardado = leerModoAngular();
  if (selectorModo && selectorModo.value !== modoGuardado) {
    selectorModo.value = modoGuardado;
    pantalla.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function notarCambio() {
    pantalla.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function limpiarResultado() {
    limpiarFormulas([resultado]);
    resultado.textContent = '—';
    resultado.classList.remove('ok', 'fail');
    if (mensajeError) {
      mensajeError.textContent = '';
    }
  }

  function rangoSeleccion() {
    const longitud = pantalla.value.length;
    const inicio = Number.isInteger(pantalla.selectionStart)
      ? Math.min(Math.max(pantalla.selectionStart, 0), longitud)
      : longitud;
    const fin = Number.isInteger(pantalla.selectionEnd)
      ? Math.min(Math.max(pantalla.selectionEnd, inicio), longitud)
      : inicio;
    return { inicio, fin };
  }

  function colocarCursor(posicion) {
    if (typeof pantalla.setSelectionRange === 'function') {
      pantalla.setSelectionRange(posicion, posicion);
    }
  }

  function escribir(valor, cursorDesdeFinal = 0) {
    const texto = String(valor ?? '');
    const { inicio, fin } = rangoSeleccion();
    pantalla.value = pantalla.value.slice(0, inicio) + texto + pantalla.value.slice(fin);
    limpiarResultado();
    notarCambio();

    const retroceso = Math.min(Math.max(Number(cursorDesdeFinal) || 0, 0), texto.length);
    enfocarPantalla();
    colocarCursor(inicio + texto.length - retroceso);
  }

  function borrarCaracter() {
    const { inicio, fin } = rangoSeleccion();

    if (fin > inicio) {
      pantalla.value = pantalla.value.slice(0, inicio) + pantalla.value.slice(fin);
      limpiarResultado();
      notarCambio();
      enfocarPantalla();
      colocarCursor(inicio);
      return;
    }

    if (inicio === 0) {
      enfocarPantalla();
      colocarCursor(0);
      return;
    }

    pantalla.value = pantalla.value.slice(0, inicio - 1) + pantalla.value.slice(inicio);
    limpiarResultado();
    notarCambio();
    enfocarPantalla();
    colocarCursor(inicio - 1);
  }

  function limpiarTodo() {
    pantalla.value = '';
    limpiarResultado();
    notarCambio();
    enfocarPantalla();
    colocarCursor(0);
  }

  function calcular() {
    const modo = normalizarModoAngular(selectorModo?.value);
    const respuesta = evaluarCientifico(pantalla.value, modo);

    limpiarFormulas([resultado]);
    resultado.classList.remove('ok', 'fail');
    resultado.classList.add(respuesta.ok ? 'ok' : 'fail');
    resultado.textContent = respuesta.ok ? respuesta.texto : '—';

    if (mensajeError) {
      mensajeError.textContent = respuesta.ok ? '' : respuesta.error;
    }

    if (typeof alMostrarResultado === 'function') {
      alMostrarResultado({ texto: resultado.textContent, ok: respuesta.ok });
    }

    if (respuesta.ok && typeof alCalcular === 'function') {
      alCalcular({
        expresion: pantalla.value.trim(),
        resultado: respuesta.texto,
        modoAngular: modo,
      });
    }
  }

  function manejarTeclado(evento) {
    const boton = evento.target.closest('button[data-valor], button[data-accion]');
    if (!boton) return;

    const { valor, accion, cursor } = boton.dataset;
    if (valor !== undefined) {
      escribir(valor, cursor);
      return;
    }

    if (accion === 'borrar') borrarCaracter();
    if (accion === 'limpiar') limpiarTodo();
    if (accion === 'calcular') calcular();
  }

  teclados.forEach((teclado) => teclado.addEventListener('click', manejarTeclado));

  pantalla.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      calcular();
    }
  });

  selectorModo?.addEventListener('change', () => {
    guardarModoAngular(selectorModo.value);
    limpiarResultado();
    notarCambio();
  });

  return {
    establecerModo(valor) {
      const modo = normalizarModoAngular(valor);
      if (selectorModo) selectorModo.value = modo;
      guardarModoAngular(modo);
      limpiarResultado();
      notarCambio();
    },
    obtenerModo() {
      return normalizarModoAngular(selectorModo?.value);
    },
    establecerExpresion(valor) {
      pantalla.value = String(valor ?? '');
      limpiarResultado();
      notarCambio();
      enfocarPantalla({ centrar: true });
    },
  };
}
