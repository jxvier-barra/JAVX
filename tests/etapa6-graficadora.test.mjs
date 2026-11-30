import test from 'node:test';
import assert from 'node:assert/strict';
import nerdamer from 'nerdamer';
import { crearFuncion, evaluarEn } from '../src/modules/graphing/funciones.js';

const TOLERANCIA = 1e-9;

function valor(expresion, x) {
  return crearFuncion(expresion).evaluar(x).y;
}

function cerca(obtenido, esperado, etiqueta) {
  assert.ok(
    Number.isFinite(obtenido) &&
      Math.abs(obtenido - esperado) <=
        TOLERANCIA * Math.max(1, Math.abs(esperado)),
    `${etiqueta}: esperado ${esperado}, obtenido ${obtenido}`,
  );
}

test('evalúa funciones con el camino compilado', () => {
  cerca(valor('x^2+3', 2), 7, 'x^2+3 en 2');
  cerca(valor('x^3-2*x+1', 2), 5, 'x^3-2*x+1 en 2');
  cerca(valor('sin(pi/2)', 1), 1, 'sin(pi/2)');
  cerca(valor('sin(x)', Math.PI / 2), 1, 'sin(x) en pi/2');
  cerca(valor('log(e)', 1), 1, 'log(e)');
  cerca(valor('sqrt(9)', 1), 3, 'sqrt(9)');
  cerca(valor('abs(-4)', 1), 4, 'abs(-4)');
  cerca(valor('factorial(5)', 1), 120, 'factorial(5)');
  cerca(valor('2*x-x', 3), 3, '2*x-x en 3');
  cerca(valor('5', 7), 5, 'constante 5');
  cerca(valor('pi*x', 2), 2 * Math.PI, 'pi*x en 2');
  cerca(valor('e^x', 1), Math.E, 'e^x en 1');
  cerca(valor('min(x,2)', 3), 2, 'min(x,2) en 3');
});

test('rechaza variables distintas de x', () => {
  const invalidas = ['x+y', 'x*y', 'sin(y)', 'xy', 'x_1', 'X^2', 'ln(x)'];

  for (const expresion of invalidas) {
    assert.throws(
      () => crearFuncion(expresion),
      /solo puede usar la variable x/i,
      `${expresion} debería rechazarse`,
    );
  }
});

test('acepta constantes y funciones reconocidas por Nerdamer', () => {
  cerca(valor('sin(x)', 0), 0, 'sin(x) en 0');
  cerca(valor('log10(x)', 100), 2, 'log10(x) en 100');
  cerca(valor('nthroot(3,x)', 2), Math.sqrt(3), 'nthroot(3,x) en 2');
  cerca(valor('gamma(x)', 5), 24, 'gamma(x) en 5');
});

test('usa el respaldo cuando buildFunction no puede compilar', () => {
  cerca(valor('delta(x)', 2), 0, 'delta(x) en 2 mediante CAS');

  const imaginaria = crearFuncion('i+x');
  assert.equal(Number.isNaN(imaginaria(2)), true);
  assert.throws(
    () => imaginaria.evaluar(2),
    /no está definida/i,
    'i+x debe quedar fuera del dominio real',
  );
});

test('trata los valores no finitos como no definidos', () => {
  const inversa = crearFuncion('1/x');
  assert.throws(() => inversa.evaluar(0), /no está definida/i);
  assert.equal(Number.isNaN(inversa(0)), true);
  cerca(inversa.evaluar(2).y, 0.5, '1/x en 2');

  const logaritmo = crearFuncion('log(x)');
  assert.throws(() => logaritmo.evaluar(-1), /no está definida/i);
  assert.throws(() => logaritmo.evaluar(0), /no está definida/i);
  assert.equal(Number.isNaN(logaritmo(-1)), true);
});

test('mantiene el contrato público de crearFuncion y evaluarEn', () => {
  const funcion = crearFuncion('  x^2+3  ');

  assert.equal(funcion.expresion, 'x^2+3');
  assert.equal(typeof funcion.evaluar, 'function');
  assert.deepEqual(evaluarEn(funcion, '2'), { x: 2, y: 7 });
  assert.deepEqual(funcion.evaluar('2'), { x: 2, y: 7 });

  assert.throws(() => evaluarEn(null, 2), /Primero grafica/i);
  assert.throws(() => funcion.evaluar('abc'), /número finito/i);
});

test('conserva la validación de entrada existente', () => {
  assert.throws(() => crearFuncion(''), /Escribe una función/i);
  assert.throws(() => crearFuncion('x+'), /Falta un número/i);
  assert.throws(() => crearFuncion('eval(x)'), /no permitida/i);
});

test('equivalencia numérica con el camino CAS de P0-A', () => {
  const expresiones = [
    'x^2+3',
    'x^3-2*x+1',
    'sin(x)',
    'cos(2*x)',
    'tan(x)',
    'sqrt(x)',
    'abs(x)',
    'exp(x)',
    'log(x)',
    'log10(x)',
    'sinh(x)',
    'cosh(x)',
    'tanh(x)',
    'atan(x)',
    '1/(x^2+1)',
    'x!',
    'factorial(x)',
    'min(x,2)',
    'max(x,-1)',
    'pi*x',
    'e^x',
    '2*x-x',
    '(x+1)/(x-2)',
  ];
  const valores = Array.from({ length: 50 }, (_, i) => 0.15 + i * 0.1);

  for (const expresion of expresiones) {
    const funcion = crearFuncion(expresion);

    for (const x of valores) {
      let esperado = null;
      let errorCAS = null;

      try {
        esperado = Number(nerdamer(expresion).evaluate({ x }).valueOf());
      } catch (error) {
        errorCAS = error;
      }

      if (errorCAS) {
        assert.throws(
          () => funcion.evaluar(x),
          /no está definida|no se pudo/i,
          `${expresion} en x=${x} debía fallar como el CAS`,
        );
        continue;
      }

      if (!Number.isFinite(esperado)) {
        assert.equal(
          Number.isNaN(funcion(x)),
          true,
          `${expresion} en x=${x}: se esperaba un hueco`,
        );
        continue;
      }

      cerca(funcion.evaluar(x).y, esperado, `${expresion} en x=${x}`);
    }
  }
});
