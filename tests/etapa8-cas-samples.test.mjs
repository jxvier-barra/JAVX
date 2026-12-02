import test from 'node:test';
import assert from 'node:assert/strict';

import { evaluar } from '../src/modules/cas/engine.js';

const TOLERANCIA = 1e-9;

function muestrear(expresion, valores) {
  return evaluar(expresion, 'samples', { valores: valores.join(',') });
}

function muestrasOk(expresion, valores) {
  const respuesta = muestrear(expresion, valores);
  assert.equal(
    respuesta.ok,
    true,
    `${expresion} debería muestrearse; error: ${respuesta.error}`,
  );
  assert.ok(respuesta.resultado && Array.isArray(respuesta.resultado.valores));
  return respuesta.resultado;
}

function comprobarAproximado(obtenido, esperado, etiqueta) {
  assert.ok(
    Number.isFinite(obtenido) &&
      Math.abs(obtenido - esperado) <= TOLERANCIA * Math.max(1, Math.abs(esperado)),
    `${etiqueta}: esperado ${esperado}, obtenido ${obtenido}`,
  );
}

test('detecta y usa la única variable libre sin asumir siempre x', () => {
  const cuadratica = muestrasOk('x^2', [-2, -1, 0, 1, 2]);
  assert.equal(cuadratica.variable, 'x');
  assert.deepEqual(cuadratica.valores, [4, 1, 0, 1, 4]);

  const conT = muestrasOk('t^2', [1, 2, 3]);
  assert.equal(conT.variable, 't');
  assert.deepEqual(conT.valores, [1, 4, 9]);

  const conY = muestrasOk('y', [-2, -1, 0, 1, 2]);
  assert.equal(conY.variable, 'y');
  assert.deepEqual(conY.valores, [-2, -1, 0, 1, 2]);

  const conNombreLargo = muestrasOk('ab^2', [2, 3]);
  assert.equal(conNombreLargo.variable, 'ab');
  assert.deepEqual(conNombreLargo.valores, [4, 9]);
});

test('rechaza expresiones con varias variables libres', () => {
  for (const expresion of ['x*y', 'a*x', 'x+y+1']) {
    const respuesta = muestrear(expresion, [1, 2, 3]);
    assert.equal(respuesta.ok, false, `${expresion} debería rechazarse.`);
    assert.match(respuesta.error, /varias variables/i, respuesta.error);
    assert.equal(respuesta.texto, '');
    assert.equal(respuesta.resultado, null);
  }
});

test('evalúa expresiones constantes y repite el resultado', () => {
  const constante = muestrasOk('2+3', [0, 1, 2]);
  assert.equal(constante.variable, null);
  assert.deepEqual(constante.valores, [5, 5, 5]);

  const pi = muestrasOk('pi', [0, 1]);
  assert.equal(pi.variable, null);
  comprobarAproximado(pi.valores[0], Math.PI, 'pi en la primera muestra');
  comprobarAproximado(pi.valores[1], Math.PI, 'pi en la segunda muestra');

  const raiz = muestrasOk('sqrt(2)', [-1, 0, 4]);
  assert.equal(raiz.variable, null);
  for (const valor of raiz.valores) {
    comprobarAproximado(valor, Math.SQRT2, 'sqrt(2) constante');
  }
});

test('rechaza resultados no finitos en lugar de devolver ok', () => {
  const division = muestrear('1/x', [-1, 0, 1]);
  assert.equal(division.ok, false);
  assert.match(division.error, /no está definida|número finito/i, division.error);

  const logaritmo = muestrear('log(x)', [0, 1]);
  assert.equal(logaritmo.ok, false);
  assert.match(logaritmo.error, /logaritmo|número finito/i, logaritmo.error);

  const raizNegativa = muestrear('sqrt(x)', [-1, 1]);
  assert.equal(raizNegativa.ok, false);
  assert.match(raizNegativa.error, /radicando|número finito/i, raizNegativa.error);
});

test('mantiene la semántica de ln, log y log10 de A1', () => {
  const natural = muestrasOk('ln(x)', [1, 2]);
  assert.equal(natural.variable, 'x');
  assert.equal(natural.valores[0], 0);
  comprobarAproximado(natural.valores[1], Math.log(2), 'ln(2)');

  const decimal = muestrasOk('log(x)', [1, 10]);
  assert.equal(decimal.variable, 'x');
  assert.equal(decimal.valores[0], 0);
  assert.equal(decimal.valores[1], 1);

  const alias = muestrasOk('log10(x)', [1, 100]);
  assert.deepEqual(alias.valores, [0, 2]);

  const constante = muestrasOk('ln(e)', [0, 1, 2]);
  assert.deepEqual(constante.valores, [1, 1, 1]);
});

test('también admite la sintaxis samples(expresión,valores)', () => {
  const respuesta = evaluar('samples(x^2,-2,-1,0,1,2)', 'auto');
  assert.equal(respuesta.ok, true, respuesta.error);
  assert.equal(respuesta.operacion, 'samples');
  assert.deepEqual(respuesta.resultado.valores, [4, 1, 0, 1, 4]);
  assert.equal(respuesta.texto, '4, 1, 0, 1, 4');
});

test('error claro cuando faltan los valores de muestra', () => {
  const respuesta = evaluar('x^2', 'samples');
  assert.equal(respuesta.ok, false);
  assert.match(respuesta.error, /valores de muestra/i, respuesta.error);
});

test('no oculta el dominio original aunque Nerdamer simplifique', () => {
  for (const expresion of ['x/x', '0/x']) {
    const respuesta = muestrear(expresion, [0, 1]);
    assert.equal(
      respuesta.ok,
      false,
      `${expresion} no debe aceptarse en un punto donde no está definida.`,
    );
    assert.match(respuesta.error, /no está definida|dominio/i, respuesta.error);
    assert.equal(respuesta.texto, '');
    assert.equal(respuesta.resultado, null);
  }

  const agujero = muestrear('(x^2-1)/(x-1)', [1, 2]);
  assert.equal(agujero.ok, false);
  assert.match(agujero.error, /no está definida/i, agujero.error);
});

test('mantiene el valor y la variable cuando el dominio sí es válido', () => {
  const xSobreX = muestrasOk('x/x', [1, 2]);
  assert.equal(xSobreX.variable, 'x');
  assert.deepEqual(xSobreX.valores, [1, 1]);

  const ceroSobreX = muestrasOk('0/x', [1, 2]);
  assert.equal(ceroSobreX.variable, 'x');
  assert.deepEqual(ceroSobreX.valores, [0, 0]);
});

test('rechaza NaN, Infinity e inf como expresión o variable libre', () => {
  for (const expresion of [
    'NaN',
    'Infinity',
    'inf',
    'x+NaN',
    'x+Infinity',
    'x+inf',
  ]) {
    const respuesta = muestrear(expresion, [1, 2]);
    assert.equal(respuesta.ok, false, `${expresion} debería rechazarse.`);
    assert.match(
      respuesta.error,
      /símbolo .* no es una expresión válida/i,
      respuesta.error,
    );
    assert.equal(respuesta.texto, '');
    assert.equal(respuesta.resultado, null);
  }
});

test('no confunde notación científica ni funciones con variables libres', () => {
  const cientifica = muestrasOk('2e3', [0, 1]);
  assert.equal(cientifica.variable, null);
  assert.deepEqual(cientifica.valores, [2000, 2000]);

  const exponencial = muestrasOk('exp(x)', [0, 1]);
  assert.equal(exponencial.variable, 'x');
  comprobarAproximado(exponencial.valores[0], 1, 'exp(0)');
  comprobarAproximado(exponencial.valores[1], Math.E, 'exp(1)');
});

test('valida el dominio original de los logaritmos', () => {
  const negativo = muestrear('ln(x)-ln(x)', [-1]);
  assert.equal(negativo.ok, false);
  assert.match(negativo.error, /logaritmo|no está definida/i, negativo.error);
  assert.equal(negativo.texto, '');
  assert.equal(negativo.resultado, null);

  const positivo = muestrasOk('ln(x)-ln(x)', [1]);
  assert.deepEqual(positivo.valores, [0]);

  const cero = muestrear('log(x)', [0]);
  assert.equal(cero.ok, false);
  assert.match(cero.error, /logaritmo|no está definida/i, cero.error);

  const decimal = muestrasOk('log(x)', [10]);
  assert.deepEqual(decimal.valores, [1]);
});

test('valida el dominio original de las raíces pares', () => {
  const negativo = muestrear('sqrt(x)', [-1]);
  assert.equal(negativo.ok, false);
  assert.match(negativo.error, /radicando|raíz par|no está definida/i, negativo.error);

  const cero = muestrasOk('sqrt(x)', [0]);
  assert.deepEqual(cero.valores, [0]);

  const positivo = muestrasOk('sqrt(x)', [4]);
  assert.deepEqual(positivo.valores, [2]);

  const potencia = muestrear('x^(1/2)', [-1]);
  assert.equal(potencia.ok, false);
  assert.match(potencia.error, /radicando|raíz par|no está definida/i, potencia.error);

  const indicePar = muestrear('nthroot(x,2)', [-1]);
  assert.equal(indicePar.ok, false);
  assert.match(indicePar.error, /radicando|raíz par|no está definida/i, indicePar.error);

  // No debe rechazar por texto: sqrt(x^2) está definida para x negativo.
  const cuadrado = muestrasOk('sqrt(x^2)', [-1]);
  assert.deepEqual(cuadrado.valores, [1]);
});

test('valida el dominio original de las divisiones', () => {
  const cero = muestrear('1/x', [0]);
  assert.equal(cero.ok, false);
  assert.match(cero.error, /denominador|no está definida/i, cero.error);

  const valido = muestrasOk('1/x', [2]);
  assert.deepEqual(valido.valores, [0.5]);

  const anula = muestrear('1/(x-1)', [1]);
  assert.equal(anula.ok, false);
  assert.match(anula.error, /denominador|no está definida/i, anula.error);
});

test('valida los polos de la tangente', () => {
  const polo = muestrear('tan(x)', [Math.PI / 2]);
  assert.equal(polo.ok, false);
  assert.match(polo.error, /tangente|polo|no está definida/i, polo.error);

  const valido = muestrasOk('tan(x)', [0]);
  assert.deepEqual(valido.valores, [0]);

  const otroValido = muestrasOk('tan(x)', [Math.PI / 4]);
  comprobarAproximado(otroValido.valores[0], 1, 'tan(pi/4)');

  const poloEscalado = muestrear('tan(pi*x)', [0.5]);
  assert.equal(poloEscalado.ok, false);
  assert.match(poloEscalado.error, /tangente|polo|no está definida/i, poloEscalado.error);
});

test('mantiene las expresiones válidas de A2 y A3', () => {
  const cuadratica = muestrasOk('x^2', [-2, -1, 0, 1, 2]);
  assert.equal(cuadratica.variable, 'x');
  assert.deepEqual(cuadratica.valores, [4, 1, 0, 1, 4]);

  const conT = muestrasOk('t^2', [1, 2, 3]);
  assert.equal(conT.variable, 't');
  assert.deepEqual(conT.valores, [1, 4, 9]);

  const constante = muestrasOk('2+3', [0, 1]);
  assert.equal(constante.variable, null);
  assert.deepEqual(constante.valores, [5, 5]);

  const natural = muestrasOk('ln(x)', [1, 2]);
  comprobarAproximado(natural.valores[1], Math.log(2), 'ln(2)');

  const xSobreX = muestrasOk('x/x', [1, 2]);
  assert.deepEqual(xSobreX.valores, [1, 1]);

  const ceroSobreX = muestrasOk('0/x', [1, 2]);
  assert.deepEqual(ceroSobreX.valores, [0, 0]);
});
