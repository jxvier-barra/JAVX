import test from 'node:test';
import assert from 'node:assert/strict';

function crearAlmacenFake() {
  const datos = new Map();
  return {
    datos,
    getItem(clave) {
      return datos.has(clave) ? datos.get(clave) : null;
    },
    setItem(clave, valor) {
      datos.set(clave, String(valor));
    },
    removeItem(clave) {
      datos.delete(clave);
    },
  };
}

class ElementoFake {
  constructor(tagName = 'div', id = '') {
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.value = '';
    this.textContent = '';
    this.hidden = false;
    this.dataset = {};
    this.atributos = new Map();
    this.listeners = new Map();
    this.children = [];
    this.parentNode = null;
    this.focused = false;
    this.isConnected = false;
    const clases = new Set();
    this.classList = {
      add: (...items) => items.forEach((item) => clases.add(item)),
      remove: (...items) => items.forEach((item) => clases.delete(item)),
      contains: (item) => clases.has(item),
    };
    this._clases = clases;
  }

  set className(valor) {
    this._clases.clear();
    for (const parte of String(valor ?? '').split(/\s+/).filter(Boolean)) {
      this._clases.add(parte);
    }
  }

  get className() {
    return [...this._clases].join(' ');
  }

  setAttribute(nombre, valor) {
    this.atributos.set(nombre, String(valor));
  }

  getAttribute(nombre) {
    return this.atributos.get(nombre) ?? null;
  }

  addEventListener(tipo, manejador) {
    const lista = this.listeners.get(tipo) || [];
    lista.push(manejador);
    this.listeners.set(tipo, lista);
  }

  dispatchEvent(evento) {
    const evt = evento || { type: '' };
    if (!evt.target) {
      Object.defineProperty(evt, 'target', { value: this, configurable: true });
    }
    const lista = this.listeners.get(evt.type) || [];
    for (const manejador of lista) manejador(evt);
    if (evt.bubbles && this.parentNode) {
      this.parentNode.dispatchEvent(evt);
    }
    return true;
  }

  append(...nodos) {
    for (const nodo of nodos) {
      if (nodo instanceof ElementoFake) {
        if (nodo.tagName === '#DOCUMENT-FRAGMENT') {
          this.append(...nodo.children);
          continue;
        }
        nodo.parentNode = this;
        nodo.isConnected = this.isConnected;
      }
      this.children.push(nodo);
    }
  }

  appendChild(nodo) {
    this.append(nodo);
    return nodo;
  }

  replaceChildren(...nodos) {
    this.children = [];
    this.append(...nodos);
  }

  closest(selector) {
    let actual = this;
    while (actual) {
      if (coincideSelector(actual, selector)) return actual;
      actual = actual.parentNode;
    }
    return null;
  }

  focus() {
    this.focused = true;
  }

  scrollIntoView() {}
}

function coincideSelector(elemento, selector) {
  for (const parte of selector.split(',').map((s) => s.trim())) {
    if (parte === 'button[data-valor]' && elemento.tagName === 'BUTTON' && elemento.dataset.valor !== undefined) {
      return true;
    }
    if (parte === 'button[data-accion]' && elemento.tagName === 'BUTTON' && elemento.dataset.accion !== undefined) {
      return true;
    }
    if (parte === 'li[data-id]' && elemento.tagName === 'LI' && elemento.dataset.id !== undefined) {
      return true;
    }
  }
  return false;
}

function instalarEntornoDom() {
  const almacen = crearAlmacenFake();
  globalThis.localStorage = almacen;
  globalThis.Element = ElementoFake;

  const elementos = new Map();
  const registrar = (id, tag = 'div', valorInicial = '') => {
    const el = new ElementoFake(tag, id);
    el.id = id;
    el.value = valorInicial;
    el.isConnected = true;
    elementos.set('#' + id, el);
    return el;
  };

  registrar('pantalla-expresion', 'input', '');
  registrar('vista-expresion-cientifica', 'div', '');
  registrar('pantalla-resultado', 'output', '—');
  registrar('error-cientifica', 'p', '');
  registrar('modo-angulo', 'select', 'DEG');
  registrar('teclado-cientifico', 'div', '');
  registrar('lista-historial', 'ol', '');
  registrar('historial-vacio', 'p', '');
  registrar('contador-historial', 'span', '0');
  registrar('estado-historial', 'p', '');
  registrar('borrar-historial', 'button', '');

  globalThis.document = {
    baseURI: 'http://127.0.0.1/',
    activeElement: null,
    body: new ElementoFake('body'),
    querySelector: (selector) => elementos.get(selector) ?? null,
    createElement: (tag) => new ElementoFake(tag),
    createDocumentFragment: () => new ElementoFake('#document-fragment'),
  };

  return { almacen, elementos };
}

const { almacen, elementos } = instalarEntornoDom();

const { evaluar, verificarCasos } = await import('../src/modules/cas/engine.js');
const {
  convertirCientifico,
  convertirEntradaCas,
  convertirResultadoCas,
  convertirResultadoCientifico,
} = await import('../src/modules/math/latex.js');
const { establecerFormula } = await import('../src/modules/math/formulas.js');
const { crearHistorial } = await import('../src/modules/history/historial.js');
const { CLAVE_HISTORIAL, CLAVE_MODO_ANGULAR, guardarModoAngular } = await import(
  '../src/modules/history/storage.js'
);
const { configurarCalculadora } = await import('../src/modules/scientific/interfaz.js');
const { configurarHistorial } = await import('../src/modules/history/interfaz.js');

test('los 17 casos oficiales de Nerdamer pasan tras la integración A1-A5', () => {
  const resultados = verificarCasos();
  assert.equal(resultados.length, 17);
  const fallos = resultados.filter((item) => !item.ok);
  assert.deepEqual(fallos, []);
});

test('CAS A1-A3 y LaTeX A5 mantienen coherencia en vivo y al reconstruir desde historial', () => {
  const flujos = [
    {
      expr: '1/x',
      op: 'integrate',
      opt: {},
      esperadoTexto: 'ln(x)',
      esperadoIn: '\\frac{1}{x}',
      esperadoOut: '\\ln\\left(x\\right)',
    },
    {
      expr: 'defint(1/x,x,1,e^2)',
      op: 'auto',
      opt: {},
      esperadoTexto: '2',
      esperadoIn: '\\int_{1}^{e^{2}}\\frac{1}{x}\\,dx',
      esperadoOut: '2',
    },
    {
      expr: 'limit(ln(x)/(x-1),x,1)',
      op: 'auto',
      opt: {},
      esperadoTexto: '1',
      esperadoIn: '\\lim_{x\\to1}\\left(\\frac{\\ln\\left(x\\right)}{x-1}\\right)',
      esperadoOut: '1',
    },
    {
      expr: 'log(x,2)',
      op: 'samples',
      opt: { valores: '1,2,4' },
      esperadoTexto: '0, 1, 2',
      esperadoIn: '\\log_{2}\\left(x\\right)',
      esperadoOut: '\\left(0,\\ 1,\\ 2\\right)',
    },
    {
      expr: '4(x+1)',
      op: 'samples',
      opt: { valores: '-1,0,1' },
      esperadoTexto: '0, 4, 8',
      esperadoIn: '4\\left(x+1\\right)',
      esperadoOut: '\\left(0,\\ 4,\\ 8\\right)',
    },
  ];

  for (const caso of flujos) {
    const r = evaluar(caso.expr, caso.op, caso.opt);
    assert.equal(r.ok, true, `${caso.expr} falló: ${r.error}`);
    assert.equal(r.texto, caso.esperadoTexto);

    assert.equal(convertirEntradaCas(r.entrada), caso.esperadoIn);
    assert.equal(convertirResultadoCas(r.texto, r.resultado, r.operacion), caso.esperadoOut);

    const valoresHistorial =
      r.operacion === 'samples' ? r.resultado.valores : undefined;
    assert.equal(
      convertirResultadoCas(r.texto, valoresHistorial, r.operacion),
      caso.esperadoOut,
    );
  }
});

test('solve y solveeqs formatean sus ecuaciones en LaTeX natural sin degradar a \\text', () => {
  const solveLog = evaluar('solve(ln(x)=1,x)', 'auto');
  assert.equal(solveLog.ok, true);
  assert.equal(solveLog.texto, '{e}');
  assert.equal(
    convertirEntradaCas('solve(ln(x)=1,x)'),
    '\\operatorname{resolver}\\left(\\ln\\left(x\\right)=1,\\ x\\right)',
  );

  const sistema = evaluar('x+y=3;x-y=1', 'solveeqs', { variables: 'x,y' });
  assert.equal(sistema.ok, true);
  assert.equal(
    convertirEntradaCas('solveeqs(x+y=3;x-y=1,x,y)'),
    '\\begin{cases}x+y=3\\\\x-y=1\\end{cases}',
  );
});

test('samples con multiplicación implícita y logaritmos respeta el dominio original', () => {
  const valido = evaluar('ln(2x)', 'samples', { valores: '1,2' });
  assert.equal(valido.ok, true);
  assert.equal(valido.resultado.variable, 'x');

  const invalidoLog = evaluar('ln(2x)', 'samples', { valores: '-1,1' });
  assert.equal(invalidoLog.ok, false);
  assert.match(invalidoLog.error, /logaritmo/i);
  assert.equal(invalidoLog.texto, '');

  const invalidoDiv = evaluar('1/(x(x-1))', 'samples', { valores: '0,2' });
  assert.equal(invalidoDiv.ok, false);
  assert.match(invalidoDiv.error, /denominador/i);
  assert.equal(invalidoDiv.texto, '');
});

test('flujo integrado científica + modo angular + LaTeX + historial + recuperación en DOM', () => {
  almacen.removeItem(CLAVE_HISTORIAL);
  almacen.removeItem(CLAVE_MODO_ANGULAR);
  guardarModoAngular('RAD');

  const pantalla = elementos.get('#pantalla-expresion');
  const vistaCientifica = elementos.get('#vista-expresion-cientifica');
  const selectorModo = elementos.get('#modo-angulo');
  const teclado = elementos.get('#teclado-cientifico');
  const listaHistorial = elementos.get('#lista-historial');

  const actualizarVistaCientifica = () => {
    const modo = selectorModo.value || 'DEG';
    establecerFormula(
      vistaCientifica,
      convertirCientifico(pantalla.value, modo),
      pantalla.value.trim() || '—',
    );
  };
  pantalla.addEventListener('input', actualizarVistaCientifica);

  const historial = crearHistorial();
  let vistaHistorial;

  const calculadora = configurarCalculadora({
    alMostrarResultado: ({ texto, ok }) => {
      establecerFormula(
        elementos.get('#pantalla-resultado'),
        ok ? convertirResultadoCientifico(texto) : null,
        texto,
      );
    },
    alCalcular: ({ expresion, resultado, modoAngular }) => {
      historial.registrar({ expresion, resultado, tipo: 'Científica', modoAngular });
      vistaHistorial?.render();
    },
  });

  vistaHistorial = configurarHistorial({
    historial,
    alRecuperar: (expresion, tipo, registro) => {
      if (tipo === 'Científica') {
        calculadora.establecerModo(registro?.modoAngular ?? 'DEG');
        calculadora.establecerExpresion(expresion);
      }
    },
  });

  // Al iniciar, toma el modo guardado en localStorage (RAD).
  assert.equal(selectorModo.value, 'RAD');
  assert.equal(calculadora.obtenerModo(), 'RAD');

  // Cálculo con multiplicación implícita en RAD: 2sin(pi/6) = 1.
  const botonCalcular = new ElementoFake('button');
  botonCalcular.dataset.accion = 'calcular';
  teclado.appendChild(botonCalcular);

  pantalla.value = '2sin(pi/6)';
  pantalla.dispatchEvent(new Event('input'));
  assert.equal(vistaCientifica.dataset.formula, 'latex');
  assert.equal(vistaCientifica.textContent, '\\(2\\sin\\left(\\frac{\\pi}{6}\\right)\\)');

  botonCalcular.dispatchEvent({ type: 'click', target: botonCalcular, bubbles: true });
  assert.equal(elementos.get('#pantalla-resultado').dataset.textoPlano, '1');

  // Cambio a DEG y cálculo con multiplicación implícita: 2sin(30) = 1.
  selectorModo.value = 'DEG';
  selectorModo.dispatchEvent(new Event('change'));
  assert.equal(almacen.getItem(CLAVE_MODO_ANGULAR), 'DEG');

  pantalla.value = '2sin(30)';
  pantalla.dispatchEvent(new Event('input'));
  assert.equal(vistaCientifica.textContent, '\\(2\\sin\\left(30^\\circ\\right)\\)');
  botonCalcular.dispatchEvent({ type: 'click', target: botonCalcular, bubbles: true });

  // Registro CAS de samples en el mismo historial y renderizado completo.
  const muestras = evaluar('ln(x)', 'samples', { valores: '1,e' });
  assert.equal(muestras.ok, true);
  historial.registrar({
    expresion: muestras.entrada,
    resultado: muestras.texto,
    tipo: 'CAS',
    operacion: muestras.operacion,
    valores: muestras.resultado.valores,
  });
  vistaHistorial.render();

  assert.equal(elementos.get('#contador-historial').textContent, '3');
  assert.equal(listaHistorial.children.length, 3);

  // El ítem 0 es CAS (samples), el 1 es Científica · DEG, el 2 es Científica · RAD.
  const itemCas = listaHistorial.children[0];
  const itemDeg = listaHistorial.children[1];
  const itemRad = listaHistorial.children[2];
  assert.equal(itemCas.children[0].children[0].textContent, 'CAS');
  assert.equal(itemCas.children[2].textContent, '\\(\\left(0,\\ 1\\right)\\)');
  assert.equal(itemDeg.children[0].children[0].textContent, 'Científica · DEG');
  assert.equal(itemRad.children[0].children[0].textContent, 'Científica · RAD');
  assert.equal(
    itemRad.children[1].textContent,
    '\\(2\\sin\\left(\\frac{\\pi}{6}\\right)\\)',
  );

  // Recuperar la entrada RAD restaura expresión, modo RAD y localStorage.
  const botonRecuperarRad = itemRad.children[3].children[0];
  botonRecuperarRad.dispatchEvent({ type: 'click', target: botonRecuperarRad, bubbles: true });

  assert.equal(selectorModo.value, 'RAD');
  assert.equal(almacen.getItem(CLAVE_MODO_ANGULAR), 'RAD');
  assert.equal(pantalla.value, '2sin(pi/6)');
  assert.equal(vistaCientifica.textContent, '\\(2\\sin\\left(\\frac{\\pi}{6}\\right)\\)');

  // Persistencia tras recargar una nueva instancia de historial.
  const recargado = crearHistorial().listar();
  assert.equal(recargado.length, 3);
  assert.deepEqual(recargado[0].valores, [0, 1]);
  assert.equal(recargado[1].modoAngular, 'DEG');
  assert.equal(recargado[2].modoAngular, 'RAD');
});

test('solveeqs mantiene la misma representación en vivo y desde el historial', () => {
  const sistemas = [
    ['x+y=3;x-y=1', 'x,y', '2,\\ 1'],
    ['x+y=a;x-y=b', 'x,y', '\\frac{a}{2}+\\frac{b}{2},\\ -\\frac{-a+b}{2}'],
    ['x+y+z=6;x-y=0;z=3', 'x,y,z', '\\frac{3}{2},\\ \\frac{3}{2},\\ 3'],
    ['x^2+y=3;x-y=1', 'x,y', null],
  ];

  for (const [expr, variables, esperadoExacto] of sistemas) {
    const r = evaluar(expr, 'solveeqs', { variables });
    assert.equal(r.ok, true, `${expr} falló: ${r.error}`);

    const enVivo = convertirResultadoCas(r.texto, r.resultado, r.operacion);
    const desdeHistorial = convertirResultadoCas(r.texto, undefined, r.operacion);
    const desdeHistorialAntiguo = convertirResultadoCas(r.texto, undefined);

    assert.ok(enVivo);
    if (esperadoExacto) assert.equal(enVivo, esperadoExacto);
    assert.equal(desdeHistorial, enVivo);
    assert.equal(desdeHistorialAntiguo, enVivo);
  }

  // Verifica el renderizado completo en el panel de historial preservando el dato guardado.
  almacen.removeItem(CLAVE_HISTORIAL);
  const sistema = evaluar('x+y=3;x-y=1', 'solveeqs', { variables: 'x,y' });
  const historial = crearHistorial();
  historial.registrar({
    expresion: sistema.entrada,
    resultado: sistema.texto,
    tipo: 'CAS',
    operacion: sistema.operacion,
  });

  // También preserva un registro histórico previo sin campo operacion.
  const almacenado = JSON.parse(almacen.getItem(CLAVE_HISTORIAL));
  almacenado.push({
    id: 'legacy-solveeqs',
    expresion: 'x+y=3;x-y=1',
    resultado: '[{x => 2, y => 1}]',
    tipo: 'CAS',
    fecha: new Date('2026-01-01T00:00:00.000Z').toISOString(),
  });
  almacen.setItem(CLAVE_HISTORIAL, JSON.stringify(almacenado));

  const listaHistorial = elementos.get('#lista-historial');
  const historialRecargado = crearHistorial();
  configurarHistorial({ historial: historialRecargado });

  assert.equal(listaHistorial.children.length, 2);
  for (const item of listaHistorial.children) {
    assert.equal(item.children[2].dataset.formula, 'latex');
    assert.equal(item.children[2].textContent, '\\(2,\\ 1\\)');
    assert.equal(item.children[2].dataset.textoPlano, '[{x => 2, y => 1}]');
  }
});
