import test from 'node:test';
import assert from 'node:assert/strict';
import nerdamer from 'nerdamer';

import {
  aNumero,
  evaluar,
  operacionEfectiva,
  opcionesDesdeCampo,
  textoSeguro,
} from '../src/modules/cas/engine.js';

const TOLERANCIA = 1e-9;

function respuestaOk(expresion, operacion = 'auto', opciones = {}) {
  const respuesta = evaluar(expresion, operacion, opciones);
  assert.equal(
    respuesta.ok,
    true,
    `${expresion} debería calcularse; error: ${respuesta.error}`,
  );
  return respuesta;
}

function equivalente(respuesta, esperado) {
  const obtenido = textoSeguro(respuesta.resultado);
  const diferencia = nerdamer.simplify('(' + obtenido + ')-(' + esperado + ')').text();
  assert.equal(diferencia, '0', `${obtenido} no equivale a ${esperado}`);
}

function soluciones(respuesta) {
  const elementos = Array.isArray(respuesta.resultado?.elements)
    ? respuesta.resultado.elements
    : [];
  return elementos.map(aNumero).sort((a, b) => a - b);
}

function comprobarError(expresion, operacion, fragmento, opciones = {}) {
  const respuesta = evaluar(expresion, operacion, opciones);
  assert.equal(respuesta.ok, false, `${expresion} debería dar error.`);
  assert.match(respuesta.error, fragmento, respuesta.error);
  assert.equal(respuesta.texto, '');
  return respuesta;
}

test('clasifica el campo auxiliar sin enviarlo como valores y variable a la vez', () => {
  assert.deepEqual(opcionesDesdeCampo('samples', '-2,-1,0,1,2'), {
    valores: '-2,-1,0,1,2',
  });
  assert.deepEqual(opcionesDesdeCampo('evaluate', 'x=3'), { valores: 'x=3' });
  assert.deepEqual(opcionesDesdeCampo('diff', 't'), { variables: 't' });
  assert.deepEqual(opcionesDesdeCampo('integrate', 't'), { variables: 't' });
  assert.deepEqual(opcionesDesdeCampo('solve', 't'), { variables: 't' });
  assert.deepEqual(opcionesDesdeCampo('limit', 'x'), { variables: 'x' });
  assert.deepEqual(opcionesDesdeCampo('defint', 'x'), { variables: 'x' });
  assert.deepEqual(opcionesDesdeCampo('solveeqs', 'x,y'), { variables: 'x,y' });
  assert.deepEqual(opcionesDesdeCampo('notation', 'x=3'), {});

  for (const operacion of [
    'samples',
    'evaluate',
    'diff',
    'integrate',
    'solve',
    'limit',
    'defint',
    'solveeqs',
    'notation',
  ]) {
    const opciones = opcionesDesdeCampo(operacion, 'x=3');
    assert.equal(
      'valores' in opciones && 'variables' in opciones,
      false,
      `${operacion} no debe recibir el mismo campo en ambos papeles.`,
    );
  }
});

test('determina la operación efectiva antes de clasificar el campo', () => {
  assert.equal(operacionEfectiva('diff(x^2,x)', 'auto'), 'diff');
  assert.equal(operacionEfectiva('integrate(x^2,x)', 'auto'), 'integrate');
  assert.equal(operacionEfectiva('solve(x^2=4,x)', 'auto'), 'solve');
  assert.equal(operacionEfectiva('samples(x^2,1,2)', 'auto'), 'samples');
  assert.equal(operacionEfectiva('x^2', 'auto'), 'notation');
  assert.equal(operacionEfectiva('x^2', 'samples'), 'samples');
  assert.equal(operacionEfectiva('diff(x^2,x)', 'notation'), 'notation');
});

test('deriva con variable explícita y con variable predeterminada x', () => {
  equivalente(respuestaOk('x^3+sin(x)', 'diff'), '3*x^2+cos(x)');
  equivalente(respuestaOk('diff(t^2,t)'), '2*t');
  equivalente(respuestaOk('t^2', 'diff', { variables: 't' }), '2*t');
  equivalente(respuestaOk('t^2', 'diff', { variables: ['t'] }), '2*t');

  const predeterminada = respuestaOk('x^2', 'diff');
  assert.equal(predeterminada.texto, '2*x');
});

test('integra con variable explícita y con variable predeterminada x', () => {
  equivalente(respuestaOk('2*x', 'integrate'), 'x^2');
  equivalente(respuestaOk('integrate(t^2,t)'), '(1/3)*t^3');
  equivalente(respuestaOk('t^2', 'integrate', { variables: 't' }), '(1/3)*t^3');

  const predeterminada = respuestaOk('x', 'integrate');
  equivalente(predeterminada, '(1/2)*x^2');
});

test('resuelve ecuaciones con variable explícita y predeterminada', () => {
  assert.deepEqual(soluciones(respuestaOk('2*x-4=0', 'solve')), [2]);
  assert.deepEqual(
    soluciones(respuestaOk('t^2-4=0', 'solve', { variables: 't' })),
    [-2, 2],
  );
  assert.deepEqual(soluciones(respuestaOk('solve(t^2-4=0,t)')), [-2, 2]);
});

test('resuelve sistemas usando las variables indicadas', () => {
  const respuesta = respuestaOk('x+y=3;x-y=1', 'solveeqs', { variables: 'x,y' });
  assert.equal(textoSeguro(respuesta.resultado).includes('x => 2'), true);
  assert.equal(textoSeguro(respuesta.resultado).includes('y => 1'), true);
});

test('rechaza x=3 y otras expresiones como nombre de variable', () => {
  for (const operacion of ['diff', 'integrate', 'solve']) {
    comprobarError('x^2', operacion, /Variable no válida/i, {
      variables: 'x=3',
    });
  }

  comprobarError('diff(x^2,x=3)', 'auto', /Variable no válida/i);
  comprobarError('integrate(x^2,x=3)', 'auto', /Variable no válida/i);
  comprobarError('solve(x^2=4,x=3)', 'auto', /Variable no válida/i);

  comprobarError('x^2', 'diff', /Variable no válida/i, { variables: 'x^2' });
  comprobarError('x^2', 'diff', /Variable no válida/i, { variables: 'sin(x)' });
});

test('mantiene la sintaxis completa de límites e integrales definidas', () => {
  assert.equal(aNumero(respuestaOk('limit(sin(x)/x,x,0)').resultado), 1);
  assert.equal(aNumero(respuestaOk('limit(sin(t)/t,t,0)').resultado), 1);

  const definida = respuestaOk('defint(x^2,x,0,1)').resultado;
  assert.ok(
    Math.abs(aNumero(definida) - 1 / 3) <= TOLERANCIA,
    `defint(x^2,x,0,1) dio ${textoSeguro(definida)}`,
  );

  const definidaT = respuestaOk('defint(t^2,t,0,1)').resultado;
  assert.ok(Math.abs(aNumero(definidaT) - 1 / 3) <= TOLERANCIA);
});

test('muestra errores claros ante límites e integrales incompletos', () => {
  comprobarError(
    'limit(sin(x)/x,x)',
    'limit',
    /límite necesita un punto/i,
  );
  comprobarError(
    'defint(x^2,x,0)',
    'defint',
    /integral definida necesita límites/i,
  );
  comprobarError('limit(sin(x)/x)', 'limit', /límite necesita un punto/i);
  comprobarError('defint(x^2)', 'defint', /integral definida necesita límites/i);
  comprobarError(
    'limit(sin(x)/x,x=3,0)',
    'limit',
    /Variable no válida/i,
  );
  comprobarError(
    'defint(x^2,x=3,0,1)',
    'defint',
    /Variable no válida/i,
  );
});

test('rechaza el argumento principal vacío en todas las operaciones', () => {
  const casos = [
    ['notation()', /expresión antes de calcular/i],
    ['simplify()', /Simplificar necesita una expresión/i],
    ['expand()', /Expandir necesita una expresión/i],
    ['factor()', /Factorizar necesita una expresión/i],
    ['diff(,x)', /Derivar necesita una expresión/i],
    ['integrate(,x)', /Integrar necesita una expresión/i],
    ['defint(,x,0,1)', /integral definida necesita una expresión/i],
    ['limit(,x,0)', /límite necesita una expresión/i],
    ['solve(,x)', /Resolver necesita una ecuación/i],
    ['solveeqs(,x)', /al menos una ecuación/i],
    ['evaluate(,x=3)', /Evaluar necesita una expresión/i],
    ['samples(,1,2)', /Muestrear necesita una expresión/i],
  ];

  for (const [expresion, fragmento] of casos) {
    const respuesta = comprobarError(expresion, 'auto', fragmento);
    assert.equal(respuesta.texto, '', `${expresion} no debe devolver texto.`);
    assert.equal(
      respuesta.resultado,
      null,
      `${expresion} no debe devolver resultado.`,
    );
  }

  // La misma validación debe aplicarse cuando la operación se solicita de
  // forma explícita, no solo mediante la detección automática.
  comprobarError('diff(,x)', 'diff', /Derivar necesita una expresión/i);
  comprobarError('integrate(,x)', 'integrate', /Integrar necesita una expresión/i);
  comprobarError('limit(,x,0)', 'limit', /límite necesita una expresión/i);
  comprobarError('solve(,x)', 'solve', /Resolver necesita una ecuación/i);
});

test('rechaza límites inferiores o superiores vacíos en defint', () => {
  for (const expresion of [
    'defint(x^2,x,,1)',
    'defint(x^2,x, ,1)',
    'defint(x^2,x,0,)',
    'defint(x^2,x,0, )',
  ]) {
    const respuesta = comprobarError(
      expresion,
      'auto',
      /defint\(expresión,x,0,1\)/i,
    );
    assert.equal(respuesta.texto, '');
    assert.equal(respuesta.resultado, null);
  }
});

test('x sigue siendo la variable predeterminada de diff, integrate y solve', () => {
  // Comportamiento documentado en engine.js: sin variable explícita se usa x.
  assert.equal(respuestaOk('x^2', 'diff').texto, '2*x');
  equivalente(respuestaOk('x', 'integrate'), '(1/2)*x^2');
  assert.deepEqual(soluciones(respuestaOk('x^2-4=0', 'solve')), [-2, 2]);
});
