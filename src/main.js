import './styles/main.css';
import {
  evaluar,
  etiquetaOperacion,
  operacionEfectiva,
  operacionesDisponibles,
  opcionesDesdeCampo,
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
  estado.textContent = 'JAVX: funciones esenciales disponibles sin conexión.';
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
  const valor = document.querySelector('#pantalla-expresion')?.value ?? '';
  const modo = document.querySelector('#modo-angulo')?.value ?? 'DEG';

  const espejo = document.querySelector('#teclado-expresion-espejo');
  if (espejo) espejo.textContent = valor.trim() || '—';

  if (!vistaExpresionCientifica) return;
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
    const espejoResultado = document.querySelector('#teclado-resultado-espejo');
    if (espejoResultado) espejoResultado.textContent = ok ? texto : '—';
  },
  alCalcular: ({ expresion, resultado, modoAngular }) => {
    historial.registrar({ expresion, resultado, tipo: 'Científica', modoAngular });
    vistaHistorial?.render();
  },
});

const vistaHistorial = configurarHistorial({
  historial,
  alRecuperar: (expresion, tipo, registro) => {
    if (tipo === 'Científica' && calculadora?.establecerExpresion) {
      if (typeof calculadora.establecerModo === 'function') {
        calculadora.establecerModo(registro?.modoAngular ?? 'DEG');
      }
      calculadora.establecerExpresion(expresion);
      return;
    }

    if (entradaExpresion) {
      entradaExpresion.value = expresion;
      entradaExpresion.dispatchEvent(new Event('input', { bubbles: true }));
      enfocarSinSalto(entradaExpresion, { centrar: true });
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

  const entrada = entradaExpresion?.value ?? '';
  const operacionSolicitada = selectorOperacion?.value ?? 'auto';
  const operacion = operacionEfectiva(entrada, operacionSolicitada);
  const opciones = opcionesDesdeCampo(operacion, entradaValores?.value);

  const respuesta = evaluar(entrada, operacionSolicitada, opciones);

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
      operacion: respuesta.operacion,
      valores:
        respuesta.operacion === 'samples' && Array.isArray(respuesta.resultado?.valores)
          ? respuesta.resultado.valores
          : undefined,
    });
    vistaHistorial?.render();
  }
});

// Enter ejecuta el CAS aunque el botón Calcular esté oculto en escritorio.
formulario?.addEventListener('keydown', (evento) => {
  if (evento.key !== 'Enter' || evento.isComposing) return;
  if (evento.target !== entradaExpresion && evento.target !== entradaValores) return;
  evento.preventDefault();
  if (typeof formulario.requestSubmit === 'function') {
    formulario.requestSubmit();
  } else {
    formulario.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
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
    registrarFuncionReciente(funcion.expresion);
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

botonCentrar?.addEventListener('click', ajustarGraficaAPantalla);

function ajustarTablero() {
  ajustarTamano(tablero, tableroContenedor);
}

window.addEventListener('resize', ajustarTablero);

if (typeof ResizeObserver !== 'undefined' && tableroContenedor) {
  new ResizeObserver(ajustarTablero).observe(tableroContenedor);
}

ajustarTablero();

/* ================================================================
   Interfaz: menú, configuración, vistas, teclados y panel contextual
   Todo es capa de presentación: no altera los motores matemáticos.
   ================================================================ */

const botonMenu = document.querySelector('#boton-menu');
const menuLateral = document.querySelector('#menu-lateral');
const fondoMenu = document.querySelector('#fondo-menu');
const botonesCerrarMenu = [
  document.querySelector('#cerrar-menu'),
  document.querySelector('#cerrar-menu-pie'),
].filter(Boolean);

const botonConfiguracion = document.querySelector('#boton-configuracion');
const panelConfiguracion = document.querySelector('#panel-configuracion');
const botonCerrarConfiguracion = document.querySelector('#cerrar-configuracion');

const subtituloVista = document.querySelector('#subtitulo-vista');
const contenedorVistas = document.querySelector('#contenedor-vistas');

const pantallaCientifica = document.querySelector('#pantalla-expresion');
const tecladoNumerico = document.querySelector('#teclado-numerico');
const vistaExpresionGrafica = document.querySelector('#vista-expresion-grafica');
const listaRecientes = document.querySelector('#funciones-recientes');

const ETIQUETAS_VISTA = {
  calculadora: 'Calculadora',
  teclado: 'Teclado',
  historial: 'Historial',
};

function esEscritorio() {
  return window.matchMedia?.('(min-width: 1024px)').matches ?? false;
}

function enfocarSinSalto(elemento, { centrar = false } = {}) {
  if (!elemento) return;
  elemento.focus?.({ preventScroll: true });
  if (centrar && !esEscritorio()) {
    elemento.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }
}

const botonesModoTeclado = document.querySelectorAll('[data-teclado-modo]');
const panelTecladoNumerico = document.querySelector('#teclado-numerico');
const panelTecladoMatematico = document.querySelector('#teclado-matematico-escritorio');

function mostrarTecladoEscritorio(modo) {
  const matematico = modo === 'matematico';

  if (panelTecladoNumerico) panelTecladoNumerico.hidden = matematico;
  if (panelTecladoMatematico) panelTecladoMatematico.hidden = !matematico;

  botonesModoTeclado.forEach((boton) => {
    const activo = boton.dataset.tecladoModo === modo;
    boton.classList.toggle('activo', activo);
    boton.setAttribute('aria-pressed', activo ? 'true' : 'false');
  });
}

botonesModoTeclado.forEach((boton) => {
  boton.addEventListener('click', () => {
    const modo = boton.dataset.tecladoModo === 'matematico' ? 'matematico' : 'numerico';
    mostrarTecladoEscritorio(modo);
    if (subtituloVista) {
      subtituloVista.textContent = modo === 'matematico' ? 'Teclado' : 'Calculadora';
    }
    pantallaCientifica?.focus?.({ preventScroll: true });
  });
});

window.addEventListener('resize', () => {
  if (!esEscritorio()) mostrarTecladoEscritorio('numerico');
});

let focoAntesDelMenu = null;

/* ---------------------------------------------------------------- Menú lateral */

function abrirMenu() {
  if (!menuLateral) return;
  focoAntesDelMenu = document.activeElement;
  menuLateral.hidden = false;
  if (fondoMenu) fondoMenu.hidden = false;
  document.body.classList.add('menu-abierto');
  if (botonMenu) botonMenu.setAttribute('aria-expanded', 'true');
  document.querySelector('#cerrar-menu')?.focus();
}

function cerrarMenu({ devolverFoco = true } = {}) {
  if (!menuLateral) return;
  menuLateral.hidden = true;
  if (fondoMenu) fondoMenu.hidden = true;
  document.body.classList.remove('menu-abierto');
  if (botonMenu) botonMenu.setAttribute('aria-expanded', 'false');
  if (devolverFoco) {
    const previo = focoAntesDelMenu;
    const valido =
      previo instanceof HTMLElement &&
      previo !== document.body &&
      previo !== document.documentElement;
    const destino = valido ? previo : botonMenu;
    destino?.focus?.();
  }
  focoAntesDelMenu = null;
}

botonMenu?.addEventListener('click', () => {
  if (menuLateral?.hidden) abrirMenu();
  else cerrarMenu();
});

fondoMenu?.addEventListener('click', () => cerrarMenu());
botonesCerrarMenu.forEach((boton) => boton.addEventListener('click', () => cerrarMenu()));

/* ---------------------------------------------------------------- Configuración */

function abrirConfiguracion() {
  if (!panelConfiguracion) return;
  panelConfiguracion.hidden = false;
  botonConfiguracion?.setAttribute('aria-expanded', 'true');
  botonCerrarConfiguracion?.focus();
}

function cerrarConfiguracion({ devolverFoco = false } = {}) {
  if (!panelConfiguracion) return;
  panelConfiguracion.hidden = true;
  botonConfiguracion?.setAttribute('aria-expanded', 'false');
  if (devolverFoco) botonConfiguracion?.focus();
}

botonConfiguracion?.addEventListener('click', () => {
  if (panelConfiguracion?.hidden) abrirConfiguracion();
  else cerrarConfiguracion({ devolverFoco: true });
});

botonCerrarConfiguracion?.addEventListener('click', () => cerrarConfiguracion({ devolverFoco: true }));

document.addEventListener('pointerdown', (evento) => {
  if (!panelConfiguracion || panelConfiguracion.hidden) return;
  if (panelConfiguracion.contains(evento.target)) return;
  if (botonConfiguracion?.contains(evento.target)) return;
  cerrarConfiguracion();
});

/* ---------------------------------------------------------------- Cambio de vista */

function mostrarVista(nombre) {
  // En escritorio, «Teclado» no oculta la calculadora ni la gráfica: solo cambia el teclado.
  const tecladoEnEscritorio = nombre === 'teclado' && esEscritorio();
  const vistaObjetivo = tecladoEnEscritorio ? 'calculadora' : nombre;
  const vistas = document.querySelectorAll('.vista-seccion');
  let encontrada = false;

  vistas.forEach((vista) => {
    const activa = vista.dataset.seccion === vistaObjetivo;
    vista.hidden = !activa;
    if (activa) encontrada = true;
  });

  if (!encontrada) return;

  if (tecladoEnEscritorio) {
    mostrarTecladoEscritorio('matematico');
  } else if (esEscritorio()) {
    mostrarTecladoEscritorio('numerico');
  }

  document.querySelectorAll('#nav-inferior [data-vista]').forEach((boton) => {
    const activo = boton.dataset.vista === nombre;
    boton.classList.toggle('activo', activo);
    if (activo) boton.setAttribute('aria-current', 'page');
    else boton.removeAttribute('aria-current');
  });

  if (subtituloVista) subtituloVista.textContent = ETIQUETAS_VISTA[nombre] ?? 'JAVX';

  if (contenedorVistas) contenedorVistas.scrollTop = 0;
  if (!esEscritorio()) window.scrollTo({ top: 0 });

  if (vistaObjetivo === 'calculadora') {
    requestAnimationFrame(() => ajustarTablero());
  }
}

document.querySelectorAll('#nav-inferior [data-vista]').forEach((boton) => {
  boton.addEventListener('click', () => mostrarVista(boton.dataset.vista));
});

document.querySelectorAll('[data-menu-vista]').forEach((boton) => {
  boton.addEventListener('click', () => {
    mostrarVista(boton.dataset.menuVista);
    if (boton.dataset.menuEnfocar) {
      const destino = document.querySelector(boton.dataset.menuEnfocar);
      enfocarSinSalto(destino, { centrar: true });
    }
    cerrarMenu({ devolverFoco: false });
  });
});

/* ---------------------------------------------------------------- Operaciones del menú */

function irAOperacion(operacion) {
  if (operacion && selectorOperacion) {
    selectorOperacion.value = operacion;
    selectorOperacion.dispatchEvent(new Event('change', { bubbles: true }));
  }
  mostrarVista('calculadora');
  enfocarSinSalto(entradaExpresion, { centrar: true });
}

document.querySelectorAll('[data-menu-operacion]').forEach((boton) => {
  boton.addEventListener('click', () => {
    irAOperacion(boton.dataset.menuOperacion);
    cerrarMenu({ devolverFoco: false });
  });
});

const botonMasHerramientas = document.querySelector('#menu-mas-herramientas');
const menuHerramientasExtra = document.querySelector('#menu-herramientas-extra');

botonMasHerramientas?.addEventListener('click', () => {
  const expandido = botonMasHerramientas.getAttribute('aria-expanded') === 'true';
  botonMasHerramientas.setAttribute('aria-expanded', String(!expandido));
  if (menuHerramientasExtra) menuHerramientasExtra.hidden = expandido;
});

/* ---------------------------------------------------------------- Modos de cálculo */

function activarCategoria(nombre) {
  document.querySelectorAll('[data-categoria]').forEach((boton) => {
    const activo = boton.dataset.categoria === nombre;
    boton.classList.toggle('activa', activo);
    boton.setAttribute('aria-pressed', activo ? 'true' : 'false');
  });
  document.querySelectorAll('[data-grupo-teclado]').forEach((grupo) => {
    grupo.hidden = grupo.dataset.grupoTeclado !== nombre;
  });
}

const ACCIONES_MODO = {
  basico() {
    mostrarVista('calculadora');
    enfocarSinSalto(pantallaCientifica);
  },
  cientifico() {
    mostrarVista('teclado');
    activarCategoria('cientifico');
  },
  trigonometria() {
    mostrarVista('teclado');
    activarCategoria('trigonometria');
  },
  variables() {
    mostrarVista('calculadora');
    enfocarSinSalto(entradaExpresion, { centrar: true });
  },
};

document.querySelectorAll('[data-modo]').forEach((boton) => {
  boton.addEventListener('click', () => {
    const modo = boton.dataset.modo;
    document.querySelectorAll('[data-modo]').forEach((otro) => {
      const activo = otro === boton;
      otro.classList.toggle('activo', activo);
      otro.setAttribute('aria-pressed', activo ? 'true' : 'false');
    });
    ACCIONES_MODO[modo]?.();
    cerrarMenu({ devolverFoco: false });
  });
});

document.querySelectorAll('[data-categoria]').forEach((boton) => {
  boton.addEventListener('click', () => activarCategoria(boton.dataset.categoria));
});

// Une la vista de teclado con la calculadora científica existente.
document.querySelector('#ir-a-calculadora')?.addEventListener('click', () => {
  mostrarVista('calculadora');
  enfocarSinSalto(pantallaCientifica);
});

document.querySelectorAll('[data-ir-historial]').forEach((boton) => {
  boton.addEventListener('click', () => mostrarVista('historial'));
});

/* ---------------------------------------------------------------- Teclado numérico */

function limpiarResultadoCientifico() {
  const salida = document.querySelector('#pantalla-resultado');
  const error = document.querySelector('#error-cientifica');

  if (salida) {
    limpiarFormulas([salida]);
    salida.textContent = '—';
    salida.classList.remove('ok', 'fail');
  }
  if (error) error.textContent = '';
}

function escribirEnCientifica(texto) {
  if (!pantallaCientifica) return;
  pantallaCientifica.value += texto;
  limpiarResultadoCientifico();
  pantallaCientifica.dispatchEvent(new Event('input', { bubbles: true }));
  enfocarSinSalto(pantallaCientifica);
}

tecladoNumerico?.addEventListener('click', (evento) => {
  const boton = evento.target.closest('button');
  if (!boton) return;

  if (boton.dataset.numero !== undefined) {
    escribirEnCientifica(boton.dataset.numero);
    return;
  }

  if (boton.dataset.operador !== undefined) {
    escribirEnCientifica(boton.dataset.operador);
    return;
  }

  const accion = boton.dataset.accion;
  if (!accion || !pantallaCientifica) return;

  if (accion === 'limpiar') {
    pantallaCientifica.value = '';
    limpiarResultadoCientifico();
    pantallaCientifica.dispatchEvent(new Event('input', { bubbles: true }));
    enfocarSinSalto(pantallaCientifica);
  }

  if (accion === 'borrar') {
    pantallaCientifica.value = pantallaCientifica.value.slice(0, -1);
    limpiarResultadoCientifico();
    pantallaCientifica.dispatchEvent(new Event('input', { bubbles: true }));
    enfocarSinSalto(pantallaCientifica);
  }

  if (accion === 'calcular') {
    // La tecla = reutiliza el manejador de Enter de la calculadora científica.
    pantallaCientifica.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
  }
});

/* ---------------------------------------------------------------- Ajuste de la gráfica */

function ajustarGraficaAPantalla() {
  if (!tablero) {
    mensajeGrafica('No se pudo iniciar el tablero de graficación.', true);
    return;
  }

  let caja = null;
  try {
    caja = typeof tablero.getBoundingBox === 'function' ? tablero.getBoundingBox() : null;
  } catch {
    caja = null;
  }

  const xMin = Number(caja?.[0]);
  const xMax = Number(caja?.[2]);

  if (funcionActual && Number.isFinite(xMin) && Number.isFinite(xMax) && xMax > xMin) {
    const muestras = [];
    const pasos = 240;

    for (let i = 0; i <= pasos; i += 1) {
      const x = xMin + ((xMax - xMin) * i) / pasos;
      const y = funcionActual(x);
      if (Number.isFinite(y)) muestras.push(y);
    }

    if (muestras.length >= 4) {
      muestras.sort((a, b) => a - b);
      const cuantil = (proporcion) => {
        const indice = Math.round((muestras.length - 1) * proporcion);
        return muestras[Math.min(muestras.length - 1, Math.max(0, indice))];
      };

      let yMin = cuantil(0.02);
      let yMax = cuantil(0.98);

      if (!(yMax > yMin)) {
        const centro = Number.isFinite(yMax) ? yMax : 0;
        yMin = centro - 1;
        yMax = centro + 1;
      }

      const margen = Math.max((yMax - yMin) * 0.12, 0.5);
      yMin -= margen;
      yMax += margen;

      if (yMax - yMin < 2) {
        const centro = (yMin + yMax) / 2;
        yMin = centro - 1;
        yMax = centro + 1;
      }

      try {
        tablero.setBoundingBox([xMin, yMax, xMax, yMin]);
        tablero.update?.();
        ajustarTablero();
        mensajeGrafica('Vista ajustada a la función graficada.');
        return;
      } catch {
        // Si JSXGraph rechaza la caja, se recurre al centrado inicial.
      }
    }
  }

  if (!centrarVista(tablero)) {
    mensajeGrafica('No se pudo ajustar la vista.', true);
    return;
  }
  mensajeGrafica('Vista centrada en el plano inicial.');
}

/* ---------------------------------------------------------------- Funciones recientes */

const funcionesRecientes = [];
const MAXIMO_RECIENTES = 8;

function renderRecientes() {
  if (!listaRecientes) return;
  listaRecientes.replaceChildren();

  for (const expresion of funcionesRecientes) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.textContent = expresion;
    boton.title = 'Volver a graficar ' + expresion;
    boton.addEventListener('click', () => {
      if (entradaFuncion) {
        entradaFuncion.value = expresion;
        entradaFuncion.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (typeof formularioGrafica?.requestSubmit === 'function') {
        formularioGrafica.requestSubmit();
      } else {
        formularioGrafica?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    });
    listaRecientes.appendChild(boton);
  }
}

function registrarFuncionReciente(expresion) {
  const texto = String(expresion ?? '').trim();
  if (!texto) return;

  const indice = funcionesRecientes.indexOf(texto);
  if (indice >= 0) funcionesRecientes.splice(indice, 1);
  funcionesRecientes.unshift(texto);
  if (funcionesRecientes.length > MAXIMO_RECIENTES) funcionesRecientes.pop();
  renderRecientes();
}

/* ---------------------------------------------------------------- Vista previa de la función */

function actualizarVistaGrafica() {
  if (!vistaExpresionGrafica) return;
  const valor = entradaFuncion?.value ?? '';
  const modo = document.querySelector('#modo-angulo')?.value ?? 'DEG';
  establecerFormula(vistaExpresionGrafica, convertirCientifico(valor, modo), valor.trim() || '—');
}

entradaFuncion?.addEventListener('input', actualizarVistaGrafica);
actualizarVistaGrafica();

/* ---------------------------------------------------------------- Atajos globales */

document.addEventListener('keydown', (evento) => {
  if (evento.key === 'Escape') {
    if (menuLateral && !menuLateral.hidden) {
      cerrarMenu();
      return;
    }
    if (panelConfiguracion && !panelConfiguracion.hidden) {
      cerrarConfiguracion({ devolverFoco: true });
    }
  }
});

// Sincroniza el estado inicial de las vistas y del menú.
mostrarVista('calculadora');
renderRecientes();
