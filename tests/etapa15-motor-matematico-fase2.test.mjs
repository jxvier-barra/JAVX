import test from 'node:test';
import assert from 'node:assert/strict';
import nerdamer from 'nerdamer';

import { aNumero, evaluar } from '../src/modules/cas/engine.js';

const TOLERANCIA = 1e-9;

function valorNumerico(respuesta) {
  return aNumero(nerdamer(respuesta.texto).evaluate());
}

function comprobarDefinida(expresion, variables, esperado) {
  const respuesta = evaluar(expresion, 'defint', { variables });
  assert.equal(
    respuesta.ok,
    true,
    `${expresion} (${variables}) debería integrarse; error: ${respuesta.error}`,
  );
  const obtenido = valorNumerico(respuesta);
  assert.ok(
    Math.abs(obtenido - esperado) <= TOLERANCIA,
    `${expresion} (${variables}): esperado ${esperado}, obtenido ${respuesta.texto}`,
  );
  return respuesta;
}

test('los límites aceptan inf, ∞ e Infinity y distinguen laterales', () => {
  for (const punto of ['inf', '∞', 'Infinity']) {
    const respuesta = evaluar('1/x', 'limit', { variables: 'x', punto });
    assert.equal(respuesta.ok, true, `${punto}: ${respuesta.error}`);
    assert.equal(respuesta.texto, '0', `1/x con punto ${punto}`);
  }

  const derecha = evaluar('1/x', 'limit', { variables: 'x', punto: '0+' });
  assert.equal(derecha.ok, true, derecha.error);
  assert.equal(derecha.texto, 'Inf');

  const izquierda = evaluar('1/x', 'limit', { variables: 'x', punto: '0-' });
  assert.equal(izquierda.ok, true, izquierda.error);
  assert.equal(izquierda.texto, '-Inf');

  const bilateral = evaluar('1/x', 'limit', { variables: 'x', punto: '0' });
  assert.equal(bilateral.ok, false);
  assert.match(bilateral.error, /no existe/i);
  assert.match(bilateral.error, /izquierda/i);
  assert.match(bilateral.error, /derecha/i);

  const explicito = evaluar('limit(1/x,x,0,right)', 'auto');
  assert.equal(explicito.ok, true, explicito.error);
  assert.equal(explicito.texto, 'Inf');

  const infinito = evaluar('limit(1/x,x,∞)', 'auto');
  assert.equal(infinito.ok, true, infinito.error);
  assert.equal(infinito.texto, '0');
});

test('los límites resolubles se calculan y los no resolubles no se devuelven como ok', () => {
  const cociente = evaluar('sin(x)/x', 'limit', { variables: 'x', punto: '0' });
  assert.equal(cociente.ok, true, cociente.error);
  assert.equal(cociente.texto, '1');

  const racional = evaluar('(3x^2+2x)/(x^2-1)', 'limit', {
    variables: 'x',
    punto: 'inf',
  });
  assert.equal(racional.ok, true, racional.error);
  assert.equal(racional.texto, '3');

  const noResuelto = evaluar('x*sin(1/x)', 'limit', {
    variables: 'x',
    punto: '0',
  });
  assert.equal(noResuelto.ok, false);
  assert.match(noResuelto.error, /No se pudo calcular el límite/i);
  assert.equal(noResuelto.texto, '');
});

test('las derivadas e integrales sin resultado cerrado se informan como error', () => {
  const derivada = evaluar('cbrt(x)', 'diff', { variables: 'x' });
  assert.equal(derivada.ok, false);
  assert.match(derivada.error, /derivada/i);

  const integral = evaluar('sin(x^2)', 'integrate', { variables: 'x' });
  assert.equal(integral.ok, false);
  assert.match(integral.error, /integral indefinida/i);

  const integralExponencial = evaluar('e^(x^2)', 'integrate', {
    variables: 'x',
  });
  assert.equal(integralExponencial.ok, false);
  assert.match(integralExponencial.error, /integral indefinida/i);

  const resuelta = evaluar('x^2', 'integrate', { variables: 'x' });
  assert.equal(resuelta.ok, true, resuelta.error);
  assert.equal(resuelta.texto, '(1/3)*x^3');
});

test('las integrales definidas finitas devuelven resultados exactos cuando es posible', () => {
  const cuadratica = comprobarDefinida('x^2', 'x,0,1', 1 / 3);
  assert.equal(cuadratica.texto, '1/3');
  assert.equal(cuadratica.avisos.length, 0);

  const seno = comprobarDefinida('sin(x)', 'x,0,pi', 2);
  assert.equal(seno.texto, '2');

  const arcotangente = comprobarDefinida('1/(1+x^2)', 'x,0,1', Math.PI / 4);
  assert.equal(arcotangente.texto, '(1/4)*pi');

  const raiz = comprobarDefinida('sqrt(x)', 'x,0,1', 2 / 3);
  assert.equal(raiz.texto, '2/3');

  const impropiaRaiz = comprobarDefinida('1/sqrt(x)', 'x,0,1', 2);
  assert.equal(impropiaRaiz.texto, '2');

  const logaritmo = comprobarDefinida('1/x', 'x,1,e^2', 2);
  assert.equal(logaritmo.texto, '2');
});

test('las integrales impropias convergentes se evalúan mediante límites', () => {
  comprobarDefinida('x*exp(-x)', 'x,0,inf', 1);
  comprobarDefinida('1/x^2', 'x,1,inf', 1);
  comprobarDefinida('1/(1+x^2)', 'x,0,inf', Math.PI / 2);
  comprobarDefinida('1/sqrt(1-x^2)', 'x,-1,1', Math.PI);

  const conInfinito = evaluar('defint(1/x^2,x,1,∞)', 'auto');
  assert.equal(conInfinito.ok, true, conInfinito.error);
  assert.equal(conInfinito.texto, '1');
});

test('las integrales divergentes o con polos interiores se rechazan', () => {
  const divergente = evaluar('1/x', 'defint', { variables: 'x,0,1' });
  assert.equal(divergente.ok, false);
  assert.match(divergente.error, /divergente/i);

  const polo = evaluar('1/x^2', 'defint', { variables: 'x,-1,1' });
  assert.equal(polo.ok, false);
  assert.match(polo.error, /denominador|no está definida/i);

  const poloRacional = evaluar('1/(x^2-1)', 'defint', {
    variables: 'x,0,2',
  });
  assert.equal(poloRacional.ok, false);
  assert.match(poloRacional.error, /denominador|no está definida/i);

  const tangente = evaluar('tan(x)', 'defint', { variables: 'x,0,2' });
  assert.equal(tangente.ok, false);
  assert.match(tangente.error, /complejo|singularidad|no está definida/i);
});

test('las integrales aproximadas se etiquetan como tales', () => {
  const gaussiana = evaluar('exp(-x^2)', 'defint', {
    variables: 'x,-inf,inf',
  });
  assert.equal(gaussiana.ok, true, gaussiana.error);
  assert.ok(
    Math.abs(valorNumerico(gaussiana) - Math.sqrt(Math.PI)) <= 1e-6,
    `gaussiana: ${gaussiana.texto}`,
  );
  assert.ok(
    gaussiana.avisos.some((aviso) => /aproximado/i.test(aviso)),
    `avisos: ${gaussiana.avisos.join('; ')}`,
  );

  const racional = evaluar('1/(x^2-1)', 'defint', {
    variables: 'x,2,3',
  });
  assert.equal(racional.ok, true, racional.error);
  assert.ok(
    Math.abs(valorNumerico(racional) - 0.2027325540540822) <= 1e-9,
    `racional: ${racional.texto}`,
  );
  assert.ok(
    racional.avisos.some((aviso) => /aproximado/i.test(aviso)),
    `avisos: ${racional.avisos.join('; ')}`,
  );
});
