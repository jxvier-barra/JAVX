import test from 'node:test';
import assert from 'node:assert/strict';

import {
  convertirCientifico,
  convertirEntradaCas,
  convertirResultadoCas,
} from '../src/modules/math/latex.js';
import { evaluar } from '../src/modules/cas/engine.js';

test('la multiplicación implícita se muestra por yuxtaposición', () => {
  assert.equal(convertirCientifico('4(4+3)'), '4\\left(4+3\\right)');
  assert.equal(convertirCientifico('2(x+3)'), '2\\left(x+3\\right)');
  assert.equal(
    convertirCientifico('(x+1)(x-1)'),
    '\\left(x+1\\right)\\left(x-1\\right)',
  );
  assert.equal(convertirCientifico('2pi'), '2\\pi');
  assert.equal(
    convertirCientifico('2sin(30)'),
    '2\\sin\\left(30^\\circ\\right)',
  );
  assert.equal(
    convertirCientifico('sin(30)cos(60)'),
    '\\sin\\left(30^\\circ\\right)\\cos\\left(60^\\circ\\right)',
  );
  assert.equal(convertirCientifico('(2)(3)'), '\\left(2\\right)\\left(3\\right)');
  assert.equal(convertirCientifico('2^3(4)'), '{2}^{3}\\left(4\\right)');

  assert.equal(convertirEntradaCas('4(4+3)'), '4\\left(4+3\\right)');
  assert.equal(convertirEntradaCas('2(x+3)'), '2\\left(x+3\\right)');
  assert.equal(
    convertirEntradaCas('(x+1)(x-1)'),
    '\\left(x+1\\right)\\left(x-1\\right)',
  );
  assert.equal(convertirEntradaCas('2pi'), '2\\pi');
  assert.equal(convertirEntradaCas('2sin(30)'), '2\\sin\\left(30\\right)');
  assert.equal(
    convertirEntradaCas('sin(30)cos(60)'),
    '\\sin\\left(30\\right)\\cos\\left(60\\right)',
  );
  assert.equal(
    convertirEntradaCas('(2)(3)'),
    '\\left(2\\right)\\left(3\\right)',
  );
  assert.equal(convertirEntradaCas('2^3(4)'), '2^{3}\\left(4\\right)');

  for (const expresion of ['4(4+3)', '2(x+3)', '2pi', '2sin(30)']) {
    assert.doesNotMatch(convertirCientifico(expresion) ?? '', /\\times/);
    assert.doesNotMatch(convertirEntradaCas(expresion) ?? '', /\\times/);
  }
});

test('no se separa una variable de varias letras ni se multiplica una función con su argumento', () => {
  const cientifico = convertirCientifico('3ab') ?? '';
  const cas = convertirEntradaCas('3ab') ?? '';

  assert.match(cientifico, /^3(?:\\mathrm\{ab\}|ab)$/);
  assert.match(cas, /^3(?:\\mathrm\{ab\}|ab)$/);
  assert.doesNotMatch(cientifico, /3\\cdot a/);
  assert.doesNotMatch(cas, /3\\cdot a/);

  assert.doesNotMatch(convertirCientifico('2sin(30)') ?? '', /\\sin\\cdot/);
  assert.doesNotMatch(
    convertirCientifico('sin(30)cos(60)') ?? '',
    /\\cos\\cdot|\\sin\\cdot/,
  );
});

test('las fracciones se muestran verticalmente, incluidas las anidadas', () => {
  const simple = convertirCientifico('(1+3)/5') ?? '';
  assert.match(simple, /^\\frac\{/);
  assert.match(simple, /1\+3/);
  assert.doesNotMatch(simple, /^4/);

  const anidada = convertirCientifico('1/(2/3)') ?? '';
  assert.equal((anidada.match(/\\frac/g) || []).length, 2);

  const compleja = convertirCientifico('((x^2+1)/(x-1))/(x+2)') ?? '';
  assert.match(compleja, /\\frac/);
  assert.match(compleja, /\{?x\}?\^\{2\}/);

  const cas = convertirEntradaCas('(1+3)/5') ?? '';
  assert.match(cas, /^\\frac\{/);
  assert.match(cas, /1\+3/);
  assert.doesNotMatch(cas, /^4/);

  const casCompleja = convertirEntradaCas('(x^2+1)/(x-1)') ?? '';
  assert.match(casCompleja, /^\\frac\{/);
  assert.match(casCompleja, /x\^\{2\}/);
});

test('los exponentes usan llaves y conservan potencias anidadas', () => {
  assert.match(convertirCientifico('2^10') ?? '', /^\{2\}\^\{10\}$/);
  assert.match(convertirEntradaCas('2^10') ?? '', /^2\^\{10\}$/);
  assert.match(convertirEntradaCas('x^(a+b)') ?? '', /^x\^\{/);
  assert.match(convertirEntradaCas('x^(a+b)') ?? '', /a\+b/);

  const anidadaCientifica = convertirCientifico('2^(3^2)') ?? '';
  assert.equal((anidadaCientifica.match(/\^\{/g) || []).length, 2);
  assert.match(anidadaCientifica, /\{?3\}?\^\{2\}/);

  const anidadaCas = convertirEntradaCas('2^(3^2)') ?? '';
  assert.equal((anidadaCas.match(/\^\{/g) || []).length, 2);
  assert.match(anidadaCas, /3\^\{2\}/);

  assert.doesNotMatch(convertirCientifico('2^10') ?? '', /\^\s*10(?!\})/);
});

test('las raíces conservan índice y contenido completo', () => {
  assert.equal(convertirCientifico('sqrt(144)'), '\\sqrt{144}');
  assert.equal(convertirCientifico('root(3,x+1)'), '\\sqrt[3]{x+1}');
  assert.equal(convertirEntradaCas('root(3,x+1)'), '\\sqrt[3]{x+1}');

  const compuesta = convertirCientifico('sqrt((x^2+1)/(x-1))') ?? '';
  assert.match(compuesta, /^\\sqrt\{\\frac\{/);
  assert.match(compuesta, /\{?x\}?\^\{2\}/);
  assert.match(compuesta, /x-1/);

  const compuestaCas = convertirEntradaCas('sqrt((x^2+1)/(x-1))') ?? '';
  assert.match(compuestaCas, /^\\sqrt\{\\frac\{/);
  assert.match(compuestaCas, /x\^\{2\}/);
});

test('funciones, logaritmos y operaciones combinadas mantienen una representación legible', () => {
  assert.equal(
    convertirEntradaCas('sin(ln(x))'),
    '\\sin\\left(\\ln\\left(x\\right)\\right)',
  );
  assert.equal(
    convertirEntradaCas('ln(x)+log(y)+log10(z)'),
    '\\ln\\left(x\\right)+\\log\\left(y\\right)+\\log_{10}\\left(z\\right)',
  );
  assert.equal(convertirEntradaCas('log(x,2)'), '\\log_{2}\\left(x\\right)');

  const combinada = convertirCientifico('(sin(30)+cos(60))/sqrt(2)') ?? '';
  assert.match(combinada, /^\\frac\{/);
  assert.match(combinada, /\\sin/);
  assert.match(combinada, /\\cos/);
  assert.match(combinada, /\\sqrt\{2\}/);
});

test('se conservan respaldos legibles y no se altera la expresión original', () => {
  assert.equal(convertirCientifico('alert(1)'), null);
  assert.equal(convertirCientifico('sin(30'), null);
  assert.equal(convertirEntradaCas('x+'), '\\text{x+}');
  assert.equal(convertirResultadoCas('—', null), null);

  const respuesta = evaluar('4(4+3)', 'notation');
  assert.equal(respuesta.ok, true);
  assert.equal(respuesta.entrada, '4(4+3)');
});

test('los resultados de samples se representan como lista estructurada y sin NaN', () => {
  assert.equal(
    convertirResultadoCas('1, 4, 9', [1, 4, 9], 'samples'),
    '\\left(1,\\ 4,\\ 9\\right)',
  );
  assert.equal(
    convertirResultadoCas('1, 4, 9', null, 'samples'),
    '\\left(1,\\ 4,\\ 9\\right)',
  );
  assert.equal(
    convertirResultadoCas('1, 4, 9', null),
    '\\left(1,\\ 4,\\ 9\\right)',
  );
  assert.equal(
    convertirResultadoCas('1, 4, 9', [1, Number.NaN, 9], 'samples'),
    '\\left(1,\\ 4,\\ 9\\right)',
  );

  const factorizacion = evaluar('x^2-1', 'factor');
  assert.equal(factorizacion.ok, true);
  assert.equal(
    convertirResultadoCas(factorizacion.texto, factorizacion.resultado),
    '\\left(x-1\\right)\\left(x+1\\right)',
  );
});
