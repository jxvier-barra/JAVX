import test from 'node:test';
import assert from 'node:assert/strict';

import {
  convertirCientifico,
  convertirEntradaCas,
  convertirResultadoCientifico,
  convertirResultadoCas,
} from '../src/modules/math/latex.js';
import { evaluar } from '../src/modules/cas/engine.js';

test('convierte la calculadora científica a LaTeX seguro', () => {
  assert.match(convertirCientifico('2^10') ?? '', /\^\{10\}/);
  assert.equal(convertirCientifico('sqrt(144)'), '\\sqrt{144}');
  assert.equal(convertirCientifico('sin(30)'), '\\sin\\left(30^\\circ\\right)');
  assert.match(convertirCientifico('sin(pi/2)', 'RAD') ?? '', /\\sin\\left/);
  assert.doesNotMatch(convertirCientifico('sin(pi/2)', 'RAD') ?? '', /\\circ/);
  assert.equal(convertirCientifico('5!'), '5!');
  assert.equal(convertirCientifico('log(100)'), '\\log\\left(100\\right)');
  assert.equal(convertirCientifico('ln(e)'), '\\ln\\left(e\\right)');
  assert.equal(convertirCientifico('1/2'), '\\frac{1}{2}');
  assert.equal(convertirCientifico('root(3,8)'), '\\sqrt[3]{8}');
  assert.equal(convertirCientifico('pi'), '\\pi');
  assert.equal(convertirCientifico('2e-3'), '2\\times10^{-3}');
});

test('rechaza expresiones científicas malformadas o no permitidas', () => {
  assert.equal(convertirCientifico('sin(30'), null);
  assert.equal(convertirCientifico('alert(1)'), null);
  assert.equal(convertirCientifico('x=1'), null);
  assert.equal(convertirCientifico('\\def{x}{1}'), null);
  assert.equal(convertirCientifico(''), null);
  assert.equal(convertirCientifico('a'.repeat(600)), null);
});

test('usa la conversión LaTeX real de Nerdamer para el CAS', () => {
  assert.equal(convertirEntradaCas('x^3'), 'x^{3}');
  assert.match(convertirEntradaCas('sqrt(8)') ?? '', /\\sqrt\{2\}/);
  assert.match(convertirEntradaCas('sin(x)/x') ?? '', /\\frac/);
  assert.match(convertirEntradaCas('factor(x^2-1)') ?? '', /\\operatorname\{factorizar\}/);
  assert.match(convertirEntradaCas('diff(x^3,x)') ?? '', /\\frac\{d\}\{dx\}/);
  assert.match(convertirEntradaCas('integrate(2*x,x)') ?? '', /\\int/);
  assert.match(convertirEntradaCas('limit(sin(x)/x,x,0)') ?? '', /\\lim_/);
});

test('convierte resultados del CAS desde el objeto devuelto por Nerdamer', () => {
  const derivada = evaluar('x^3', 'diff');
  const integral = evaluar('2*x', 'integrate');
  const limite = evaluar('limit(sin(x)/x,x,0)', 'auto');
  const factorizacion = evaluar('x^2-1', 'factor');

  assert.equal(derivada.ok, true);
  assert.equal(integral.ok, true);
  assert.equal(limite.ok, true);
  assert.equal(factorizacion.ok, true);

  assert.equal(convertirResultadoCas(derivada.texto, derivada.resultado), '3 \\cdot x^{2}');
  assert.equal(convertirResultadoCas(integral.texto, integral.resultado), 'x^{2}');
  assert.equal(convertirResultadoCas(limite.texto, limite.resultado), '1');
  assert.match(convertirResultadoCas(factorizacion.texto, factorizacion.resultado) ?? '', /\\left\(x-1\\right\)/);
});

test('mantiene alternativas legibles cuando no hay LaTeX fiable', () => {
  assert.equal(convertirResultadoCientifico(''), null);
  assert.equal(convertirResultadoCientifico('—'), null);
  assert.equal(convertirResultadoCientifico('12'), '12');
  assert.equal(convertirEntradaCas('x+'), '\\text{x+}');
  assert.equal(convertirResultadoCas('—', null), null);
  assert.equal(convertirResultadoCas('x+', null), null);
});
