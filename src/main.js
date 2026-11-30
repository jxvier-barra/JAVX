import './styles/main.css';
import {
  evaluar,
  etiquetaOperacion,
  operacionesDisponibles,
  verificarCasos,
} from './modules/cas/engine.js';
import {
  crearFuncion,
  evaluarEn,
  formatearCoordenadas,
} from './modules/graphing/funciones.js';
import {
  MINIMO_PUNTOS_VISIBLES,
  ajustarTamano,
  analizarVisibilidad,
  borrarElementos,
  centrarVista,
  crearBoard,
  crearCurva,
  marcarPunto,
} from './modules/graphing/grafica.js';
import { configurarCalculadora } from './modules/scientific/interfaz.js';
import { crearHistorial } from './modules/history/historial.js';
import { configurarHistorial } from './modules/history/interfaz.js';
import {
  convertirCientifico,
  convertirEntradaCas,
  convertirResultadoCientifico,
  convertirResultadoCas,
} from './modules/math/latex.js';
import { establecerFormula, limpiarFormulas } from './modules/math/formulas.js';

const estado = document.querySelector('#estado');
const formulario = document.querySelector('#formulario-cas');
const selectorOperacion = document.querySelector('#operacion');
const entradaExpresion = document.querySelector('#expresion');
const entradaValores = document.querySelector('#valores');
const resultado = document.querySelector('#resultado');
const mensajeError = document.querySelector('#error');
const avisos = document.querySelector('#avisos');
const detalle = document.querySelector('#detalle');
const botonVerificar = document.querySelector('#verificar');
const resumenVerificacion = document.querySelector('#resumen-verificacion');
const listaVerificacion = document.querySelector('#lista-verificacion');

const formularioGrafica = document.querySelector('#formulario-grafica');
const entradaFuncion = document.querySelector('#funcion');
const tableroContenedor = document.querySelector('#tablero-grafica');
const formularioPunto = document.querySelector('#formulario-punto');
const entradaX = document.querySelector('#x-punto');
const botonLimpiar = document.querySelector('#limpiar-grafica');
const botonCentrar = document.querySelector('#centrar-vista');
const estadoGrafica = document.querySelector('#estado-grafica');
const coordenadas = document.querySelector('#coordenadas');
const errorGrafica = document.querySelector('#error-grafica');

const tablero = tableroContenedor ? crearBoard('tablero-grafica') : null;
let curva = null;
let punto = null;
let funcionActual = null;

const historial = crearHistorial();

if (estado) {
  estado.textContent = 'Etapa 6: PWA, instalación y funcionamiento offline listos.';
}

if (import.meta.env.PROD) {
  import('./modules/pwa/registro.js').catch((error) => {
    const estadoPwa = document.querySelector('#estado-pwa');
    if (estadoPwa) estadoPwa.textContent = 'No se pudo activar el modo sin conexión.';
    console.warn('No se pudo cargar el registro de la PWA:', error);
  });
}

const vistaExpresionCas = document.querySelector('#vista-expresion-cas');
const vistaExpresionCientifica = document.querySelector('#vista-expresion-cientifica');

function actualizarVistaCas() {
  if (!vistaExpresionCas) return;
  const valor = entradaExpresion?.value ?? '';
  establecerFormula(vistaExpresionCas, convertirEntradaCas(valor), valor.trim() || '—');
}

function actualizarVistaCientifica() {
  if (!vistaExpresionCientifica) return;
  const valor = document.querySelector('#pantalla-expresion')?.value ?? '';
  const modo = document.querySelector('#modo-angulo')?.value ?? 'DEG';
  establecerFormula(vistaExpresionCientifica, convertirCientifico(valor, modo), valor.trim() || '—');
}

entradaExpresion?.addEventListener('input', actualizarVistaCas);
document.querySelector('#pantalla-expresion')?.addEventListener('input', actualizarVistaCientifica);
actualizarVistaCas();
actualizarVistaCientifica();

const calculadora = configurarCalculadora({
  alMostrarResultado: ({ texto, ok }) => {
    establecerFormula(
      document.querySelector('#pantalla-resultado'),
      ok ? convertirResultadoCientifico(texto) : null,
      texto,
    );
  },
  alCalcular: ({ expresion, resultado }) => {
    historial.registrar({ expresion, resultado, tipo: 'Científica' });
    vistaHistorial?.render();
  },
});

const vistaHistorial = configurarHistorial({
  historial,
  alRecuperar: (expresion, tipo) => {
    if (tipo === 'Científica' && calculadora?.establecerExpresion) {
      calculadora.establecerExpresion(expresion);
      return;
    }

    if (entradaExpresion) {
      entradaExpresion.value = expresion;
      entradaExpresion.dispatchEvent(new Event('input', { bubbles: true }));
      entradaExpresion.focus();
      if (typeof entradaExpresion.scrollIntoView === 'function') {
        entradaExpresion.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  },
});

if (selectorOperacion) {
  for (const opcion of operacionesDisponibles) {
    const elemento = document.createElement('option');
    elemento.value = opcion.valor;
    elemento.textContent = opcion.etiqueta;
    selectorOperacion.appendChild(elemento);
  }
}

formulario?.addEventListener('submit', (evento) => {
  evento.preventDefault();

  const valores = entradaValores?.value.trim() || undefined;
  const respuesta = evaluar(entradaExpresion?.value ?? '', selectorOperacion?.value ?? 'auto', {
    valores,
    variables: valores,
  });

  limpiarFormulas([resultado]);
  resultado?.classList.remove('ok', 'fail');
  resultado?.classList.add(respuesta.ok ? 'ok' : 'fail');
  if (resultado) {
    resultado.textContent = respuesta.ok ? respuesta.texto : '—';
  }

  if (detalle) {
    detalle.textContent = respuesta.ok
      ? etiquetaOperacion(respuesta.operacion) + ' · ' + respuesta.entrada
      : etiquetaOperacion(respuesta.operacion);
  }

  if (mensajeError) {
    mensajeError.textContent = respuesta.ok ? '' : respuesta.error;
  }

  if (avisos) {
    avisos.textContent = respuesta.avisos.length
      ? 'Avisos: ' + respuesta.avisos.join('; ')
      : 'Sin avisos.';
  }

  establecerFormula(
    resultado,
    respuesta.ok
      ? convertirResultadoCas(respuesta.texto, respuesta.resultado, respuesta.operacion)
      : null,
    respuesta.ok ? respuesta.texto : '—',
  );

  if (respuesta.ok) {
    historial.registrar({
      expresion: respuesta.entrada,
      resultado: respuesta.texto,
      tipo: 'CAS',
    });
    vistaHistorial?.render();
  }
});

botonVerificar?.addEventListener('click', () => {
  const resultados = verificarCasos();
  const correctos = resultados.filter((item) => item.ok).length;
  const fallidos = resultados.length - correctos;
  const conAvisos = resultados.filter((item) => item.avisos !== '—').length;

  if (resumenVerificacion) {
    resumenVerificacion.textContent =
      'OK: ' + correctos + ' | FAIL: ' + fallidos + ' | con avisos: ' + conAvisos;
  }

  if (!listaVerificacion) return;

  listaVerificacion.replaceChildren();
  for (const item of resultados) {
    const fila = document.createElement('li');
    const estadoItem = document.createElement('strong');
    estadoItem.className = item.ok ? 'ok-texto' : 'fail-texto';
    estadoItem.textContent = item.ok ? 'OK' : 'FAIL';
    fila.appendChild(estadoItem);
    fila.appendChild(
      document.createTextNode(
        ' ' + item.id + ': ' + item.obtenido + ' — avisos: ' + item.avisos,
      ),
    );
    if (item.nota) {
      fila.appendChild(document.createTextNode(' — ' + item.nota));
    }
    listaVerificacion.appendChild(fila);
  }
});

function mensajeGrafica(texto, esError = false) {
  if (estadoGrafica) {
    estadoGrafica.textContent = texto;
  }
  if (errorGrafica) {
    errorGrafica.textContent = esError ? texto : '';
  }
}

function curvaVisible(visibilidad) {
  return (
    visibilidad.disponible &&
    visibilidad.visibles >= MINIMO_PUNTOS_VISIBLES &&
    visibilidad.segmentosVisibles >= 1
  );
}

formularioGrafica?.addEventListener('submit', (evento) => {
  evento.preventDefault();

  if (!tablero) {
    mensajeGrafica('No se pudo iniciar el tablero de graficación.', true);
    return;
  }

  try {
    const funcion = crearFuncion(entradaFuncion?.value ?? '');
    borrarElementos(tablero, { curva, punto });
    curva = crearCurva(tablero, funcion);
    punto = null;
    funcionActual = funcion;

    if (coordenadas) {
      coordenadas.textContent = '—';
    }

    let visibilidad = analizarVisibilidad(tablero, curva);
    let recentrada = false;

    if (!visibilidad.disponible) {
      mensajeGrafica(
        'No se pudo comprobar si la función «' +
          funcion.expresion +
          '» es visible. Intenta graficarla de nuevo.',
        true,
      );
      return;
    }

    if (visibilidad.disponible && visibilidad.finitos < MINIMO_PUNTOS_VISIBLES) {
      mensajeGrafica(
        'No se pudo graficar «' +
          funcion.expresion +
          '»: la función no produce valores reales suficientes en la vista actual.',
        true,
      );
      return;
    }

    if (visibilidad.disponible && visibilidad.visibles < MINIMO_PUNTOS_VISIBLES) {
      recentrada = centrarVista(tablero);
      visibilidad = analizarVisibilidad(tablero, curva);

      if (!visibilidad.disponible) {
        mensajeGrafica(
          'No se pudo comprobar si la función «' +
            funcion.expresion +
            '» es visible tras centrar la vista. Intenta graficarla de nuevo.',
          true,
        );
        return;
      }
    }

    if (visibilidad.disponible && !curvaVisible(visibilidad)) {
      mensajeGrafica(
        'La función «' +
          funcion.expresion +
          '» no es visible en la vista inicial. Ajusta el zoom o desplaza el plano para verla.',
        true,
      );
      return;
    }

    mensajeGrafica(
      recentrada
        ? 'Función graficada (vista recentrada): ' + funcion.expresion + '.'
        : 'Función graficada: ' + funcion.expresion + '.',
    );
  } catch (error) {
    mensajeGrafica(error?.message || String(error), true);
  }
});

formularioPunto?.addEventListener('submit', (evento) => {
  evento.preventDefault();

  if (!tablero) {
    mensajeGrafica('No se pudo iniciar el tablero de graficación.', true);
    return;
  }
  if (!funcionActual) {
    mensajeGrafica('Primero grafica una función válida.', true);
    return;
  }

  try {
    const calculado = evaluarEn(funcionActual, entradaX?.value ?? '');
    borrarElementos(tablero, { punto });
    punto = marcarPunto(tablero, calculado.x, calculado.y);

    if (coordenadas) {
      coordenadas.textContent = formatearCoordenadas(calculado);
    }
    mensajeGrafica('Punto marcado en la gráfica.');
  } catch (error) {
    if (coordenadas) {
      coordenadas.textContent = '—';
    }
    mensajeGrafica(error?.message || String(error), true);
  }
});

botonLimpiar?.addEventListener('click', () => {
  if (!tablero) return;

  borrarElementos(tablero, { curva, punto });
  curva = null;
  punto = null;
  funcionActual = null;

  if (coordenadas) {
    coordenadas.textContent = '—';
  }
  mensajeGrafica('Gráfica borrada. Puedes representar otra función.');
});

botonCentrar?.addEventListener('click', () => {
  if (!tablero) return;

  if (!centrarVista(tablero)) {
    mensajeGrafica('No se pudo centrar la vista.', true);
    return;
  }
  mensajeGrafica('Vista centrada en el plano inicial.');
});

function ajustarTablero() {
  ajustarTamano(tablero, tableroContenedor);
}

window.addEventListener('resize', ajustarTablero);

if (typeof ResizeObserver !== 'undefined' && tableroContenedor) {
  new ResizeObserver(ajustarTablero).observe(tableroContenedor);
}

ajustarTablero();
