import { evaluarCientifico } from './engine.js';
import { limpiarFormulas } from '../math/formulas.js';

export function configurarCalculadora({ alCalcular, alMostrarResultado } = {}) {
  const pantalla = document.querySelector('#pantalla-expresion');
  const resultado = document.querySelector('#pantalla-resultado');
  const mensajeError = document.querySelector('#error-cientifica');
  const selectorModo = document.querySelector('#modo-angulo');
  const teclado = document.querySelector('#teclado-cientifico');

  if (!pantalla || !resultado || !teclado) return;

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

  function escribir(valor) {
    pantalla.value += valor;
    limpiarResultado();
    notarCambio();
    pantalla.focus();
  }

  function borrarCaracter() {
    pantalla.value = pantalla.value.slice(0, -1);
    limpiarResultado();
    notarCambio();
    pantalla.focus();
  }

  function limpiarTodo() {
    pantalla.value = '';
    limpiarResultado();
    notarCambio();
    pantalla.focus();
  }

  function calcular() {
    const respuesta = evaluarCientifico(pantalla.value, selectorModo?.value ?? 'DEG');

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
      alCalcular({ expresion: pantalla.value.trim(), resultado: respuesta.texto });
    }
  }

  teclado.addEventListener('click', (evento) => {
    const boton = evento.target.closest('button[data-valor], button[data-accion]');
    if (!boton) return;

    const { valor, accion } = boton.dataset;
    if (valor !== undefined) {
      escribir(valor);
      return;
    }

    if (accion === 'borrar') borrarCaracter();
    if (accion === 'limpiar') limpiarTodo();
    if (accion === 'calcular') calcular();
  });

  pantalla.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      calcular();
    }
  });

  selectorModo?.addEventListener('change', () => {
    limpiarResultado();
    notarCambio();
  });

  return {
    establecerExpresion(valor) {
      pantalla.value = String(valor ?? '');
      limpiarResultado();
      notarCambio();
      pantalla.focus();
      if (typeof pantalla.scrollIntoView === 'function') {
        pantalla.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
  };
}
