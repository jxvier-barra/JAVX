import test from 'node:test';
import assert from 'node:assert/strict';
import nerdamer from 'nerdamer';

import { aNumero, evaluar, textoSeguro } from '../src/modules/cas/engine.js';
import { normalizarExpresionCas } from '../src/modules/cas/normalizar.js';
import {
  convertirEntradaCas,
  convertirResultadoCas,
} from '../src/modules/math/latex.js';

const TOLERANCIA = 1e-6;

function evaluarOk(expresion, operacion = 'auto', opciones = {}) {
  const respuesta = evaluar(expresion, operacion, opciones);
  assert.equal(
    respuesta.ok,
    true,
    `${expresion} debería calcularse; error: ${respuesta.error}`,
  );
  return respuesta;
}

function valorNumerico(expresion, operacion = 'auto', opciones = {}) {
  const respuesta = evaluarOk(expresion, operacion, opciones);
  const numero = aNumero(respuesta.resultado.evaluate());
  assert.ok(Number.isFinite(numero), `${expresion} no produjo un valor numérico.`);
  return numero;
}

function comprobarAproximado(expresion, esperado) {
  const obtenido = valorNumerico(expresion);
  assert.ok(
    Math.abs(obtenido - esperado) <= TOLERANCIA,
    `${expresion}: esperado ${esperado}, obtenido ${obtenido}`,
  );
}

test('ln, log y log10 respetan la semántica aprobada', () => {
  assert.equal(valorNumerico('ln(e)'), 1);
  comprobarAproximado('ln(100)', Math.log(100));
  assert.equal(valorNumerico('log(100)'), 2);
  comprobarAproximado('log(e)', Math.LOG10E);
  assert.equal(valorNumerico('log10(100)'), 2);
  assert.equal(valorNumerico('log(100,10)'), 2);
  assert.equal(valorNumerico('log(8,2)'), 3);

  // El resultado simbólico de Nerdamer usa log() para el logaritmo natural.
  // Se presenta como ln() para que no se confunda con el logaritmo decimal.
  assert.equal(evaluarOk('ln(100)').texto, 'ln(100)');
});

test('la normalización es explícita y conserva log(x,base)', () => {
  assert.equal(normalizarExpresionCas('ln(e)'), 'log(e)');
  assert.equal(normalizarExpresionCas('log(100)'), 'log10(100)');
  assert.equal(normalizarExpresionCas('log10(100)'), 'log10(100)');
  assert.equal(normalizarExpresionCas('log(x,10)'), 'log(x,10)');
  assert.equal(normalizarExpresionCas('log(8,2)'), 'log(8,2)');
  assert.equal(normalizarExpresionCas('sin(ln(x))'), 'sin(log(x))');
});

test('diff, integrate y solve reciben la normalización', () => {
  const derivada = evaluarOk('diff(ln(x),x)');
  const textoDerivada = textoSeguro(derivada.resultado);
  assert.equal(
    nerdamer.simplify('(' + textoDerivada + ')-1/x').text(),
    '0',
    `diff(ln(x),x) dio ${textoDerivada}`,
  );

  const integral = evaluarOk('integrate(ln(x),x)');
  const comprobacionIntegral = nerdamer
    .simplify('diff(' + textoSeguro(integral.resultado) + ',x)-log(x)')
    .text();
  assert.equal(comprobacionIntegral, '0');

  assert.equal(textoSeguro(evaluarOk('solve(log(x)=2,x)').resultado), '{100}');
  assert.equal(textoSeguro(evaluarOk('solve(ln(x)=2,x)').resultado), '{e^2}');

  assert.equal(
    valorNumerico('log(x,10)', 'evaluate', { values: 'x=100' }),
    2,
  );
});

test('rechaza funciones desconocidas con mensajes claros', () => {
  const casos = [
    ['foo(x)', 'foo'],
    ['senn(30)', 'senn'],
    ['logg(100)', 'logg'],
    ['diff(foo(x),x)', 'foo'],
    ['solve(logg(x)=0,x)', 'logg'],
    ['sin(senn(x))', 'senn'],
  ];

  for (const [expresion, nombre] of casos) {
    const respuesta = evaluar(expresion);
    assert.equal(respuesta.ok, false, `${expresion} debería rechazarse.`);
    assert.match(respuesta.error, /Función no reconocida/i, respuesta.error);
    assert.match(respuesta.error, new RegExp(nombre), respuesta.error);
    assert.equal(respuesta.texto, '');
  }
});

test('mantiene variables y funciones válidas de Nerdamer', () => {
  for (const expresion of ['sin(x)', 'sqrt(x)', 'abs(x)', 'min(x,2)', 'gamma(x)']) {
    evaluarOk(expresion);
  }

  assert.equal(valorNumerico('sin(0)'), 0);
  assert.equal(valorNumerico('sqrt(4)'), 2);
  assert.equal(valorNumerico('abs(-3)'), 3);
  assert.equal(valorNumerico('min(3,2)'), 2);
  assert.equal(valorNumerico('gamma(5)'), 24);

  assert.equal(textoSeguro(evaluarOk('ab+1').resultado), '1+ab');
  assert.equal(
    valorNumerico('x(x+1)', 'evaluate', { values: 'x=2' }),
    6,
  );
});

test('LaTeX de ln, log y log10 respeta la semántica', () => {
  assert.equal(convertirEntradaCas('ln(x)'), '\\ln\\left(x\\right)');
  assert.equal(convertirEntradaCas('log(x)'), '\\log\\left(x\\right)');
  assert.equal(convertirEntradaCas('log10(x)'), '\\log_{10}\\left(x\\right)');
  assert.equal(convertirEntradaCas('log(x,10)'), '\\log_{10}\\left(x\\right)');

  const derivada = evaluarOk('diff(ln(x),x)');
  assert.equal(convertirResultadoCas(derivada.texto, derivada.resultado), '\\frac{1}{x}');

  const logaritmo = evaluarOk('ln(100)');
  assert.equal(
    convertirResultadoCas(logaritmo.texto, logaritmo.resultado),
    '\\ln\\left(100\\right)',
  );

  assert.match(
    convertirEntradaCas('diff(ln(x),x)') ?? '',
    /\\ln\\left\(x\\right\)/,
  );
  assert.match(
    convertirEntradaCas('sin(ln(x))') ?? '',
    /\\sin\\left\(\\ln\\left\(x\\right\)\\right\)/,
  );
  assert.equal(
    convertirEntradaCas('ln(x)+log(y)+log10(z)'),
    '\\ln\\left(x\\right)+\\log\\left(y\\right)+\\log_{10}\\left(z\\right)',
  );
  assert.equal(convertirEntradaCas('log(x,2)'), '\\log_{2}\\left(x\\right)');
});
