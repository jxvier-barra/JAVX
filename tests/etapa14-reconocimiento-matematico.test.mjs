import test from 'node:test';
import assert from 'node:assert/strict';
import nerdamer from 'nerdamer';

import { evaluar } from '../src/modules/cas/engine.js';
import { normalizarExpresionCas } from '../src/modules/cas/normalizar.js';
import {
  convertirCientifico,
  convertirEntradaCas,
} from '../src/modules/math/latex.js';

function equivalente(obtenido, esperado) {
  const diferencia = nerdamer
    .simplify('(' + obtenido + ')-(' + esperado + ')')
    .toString();
  return diferencia === '0';
}

function derivar(expresion, variable = 'x') {
  const respuesta = evaluar(expresion, 'diff', { variables: variable });
  assert.equal(
    respuesta.ok,
    true,
    `${expresion} respecto de ${variable} debería derivarse; error: ${respuesta.error}`,
  );
  return respuesta;
}

test('normaliza superíndices y multiplicación implícita de la tabla de aceptación', () => {
  const casos = [
    ['2x²', '2*x^2'],
    ['3x', '3*x'],
    ['xy', 'x*y'],
    ['2xy', '2*x*y'],
    ['2(x+3)', '2*(x+3)'],
    ['x(x+2)', 'x*(x+2)'],
    ['(x+1)(x-1)', '(x+1)*(x-1)'],
    ['2sin(x)', '2*sin(x)'],
    ['3x³+2x', '3*x^3+2*x'],
  ];

  for (const [entrada, esperado] of casos) {
    assert.equal(normalizarExpresionCas(entrada), esperado, entrada);
  }
});

test('deriva la tabla básica con la variable indicada', () => {
  const casos = [
    ['2x²', '4*x', 'x'],
    ['3x²', '6*x', 'x'],
    ['5x³', '15*x^2', 'x'],
    ['3x³+2x', '9*x^2+2', 'x'],
    ['xy+x²', 'y+2*x', 'x'],
    ['xy+x²', 'x', 'y'],
    ['sin(x)', 'cos(x)', 'x'],
    ['2sin(x)', '2*cos(x)', 'x'],
    ['(x+1)(x-1)', '2*x', 'x'],
    ['1/x', '-1/x^2', 'x'],
  ];

  for (const [expresion, esperado, variable] of casos) {
    const respuesta = derivar(expresion, variable);
    assert.ok(
      equivalente(respuesta.texto, esperado),
      `${expresion} respecto de ${variable}: esperado ${esperado}, obtenido ${respuesta.texto}`,
    );
  }
});

test('aplica regla de la cadena, producto, cociente y potencias compuestas', () => {
  const casos = [
    ['sin(x^2)', '2*x*cos(x^2)'],
    ['exp(2*x)', '2*exp(2*x)'],
    ['ln(x^2)', '2/x'],
    ['x*sin(x)', 'sin(x)+x*cos(x)'],
    ['(x^2+1)/(x-1)', '(x^2-2*x-1)/(x-1)^2'],
    ['(x^2+1)^3', '6*x*(x^2+1)^2'],
    ['tan(x)', 'sec(x)^2'],
  ];

  for (const [expresion, esperado] of casos) {
    const respuesta = derivar(expresion);
    assert.ok(
      equivalente(respuesta.texto, esperado),
      `${expresion}: esperado ${esperado}, obtenido ${respuesta.texto}`,
    );
  }
});

test('la notación d/dx acepta superíndices y multiplicación implícita', () => {
  const casos = [
    ['d/dx(x²)', '2*x'],
    ['d/dx(2x²)', '4*x'],
    ['d/dx 3x³+2x', '9*x^2+2'],
  ];

  for (const [expresion, esperado] of casos) {
    const respuesta = derivar(expresion);
    assert.ok(
      equivalente(respuesta.texto, esperado),
      `${expresion}: esperado ${esperado}, obtenido ${respuesta.texto}`,
    );
  }
});

test('conserva variables de varias letras en operaciones generales y las separa al derivar', () => {
  const simplificada = evaluar('ab+1', 'simplify');
  assert.equal(simplificada.ok, true, simplificada.error);
  assert.equal(simplificada.texto, '1+ab');

  const muestras = evaluar('ab^2', 'samples', { valores: '2,3' });
  assert.equal(muestras.ok, true, muestras.error);
  assert.equal(muestras.resultado.variable, 'ab');
  assert.deepEqual(muestras.resultado.valores, [4, 9]);

  const derivada = derivar('ab', 'a');
  assert.ok(
    equivalente(derivada.texto, 'b'),
    `ab respecto de a: esperado b, obtenido ${derivada.texto}`,
  );

  const desconocida = evaluar('foo(x)', 'diff', { variables: 'x' });
  assert.equal(desconocida.ok, false);
  assert.match(desconocida.error, /no reconocida/i);
});

test('la vista previa LaTeX acepta superíndices Unicode', () => {
  const cas = convertirEntradaCas('2x²') ?? '';
  const cientifica = convertirCientifico('2x²') ?? '';

  for (const latex of [cas, cientifica]) {
    assert.match(latex, /\^\{2\}/);
    assert.doesNotMatch(latex, /²/);
  }
});
