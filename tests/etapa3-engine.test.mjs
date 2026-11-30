import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluarCientifico, formatearValor } from '../src/modules/scientific/engine.js';

const TOLERANCIA = 1e-9;

function comprobar(expresion, esperado, modo = 'DEG') {
  const respuesta = evaluarCientifico(expresion, modo);
  assert.equal(
    respuesta.ok,
    true,
    `${expresion} en ${modo} debería calcularse; error: ${respuesta.error}`,
  );
  assert.ok(
    Math.abs(respuesta.valor - esperado) <= TOLERANCIA,
    `${expresion} en ${modo}: esperado ${esperado}, obtenido ${respuesta.valor}`,
  );
  return respuesta;
}

function comprobarError(expresion, fragmento, modo = 'DEG') {
  const respuesta = evaluarCientifico(expresion, modo);
  assert.equal(respuesta.ok, false, `${expresion} debería dar error.`);
  assert.match(respuesta.error, new RegExp(fragmento, 'i'), `${expresion}: ${respuesta.error}`);
  assert.equal(respuesta.texto, '—');
}

test('operaciones básicas', () => {
  assert.equal(comprobar('25+15', 40).texto, '40');
  assert.equal(comprobar('9*8', 72).texto, '72');
  assert.equal(comprobar('100/4', 25).texto, '25');
  assert.equal(comprobar('2^10', 1024).texto, '1024');
  assert.equal(comprobar('sqrt(144)', 12).texto, '12');
});

test('trigonometría en DEG', () => {
  assert.equal(comprobar('sin(30)', 0.5).texto, '0.5');
  assert.equal(comprobar('cos(60)', 0.5).texto, '0.5');
  assert.equal(comprobar('tan(45)', 1).texto, '1');
  assert.equal(comprobar('asin(0.5)', 30).texto, '30');
  comprobar('acos(1)', 0);
  comprobar('atan(1)', 45);
});

test('trigonometría en RAD', () => {
  comprobar('sin(pi/2)', 1, 'RAD');
  comprobar('cos(pi)', -1, 'RAD');
  comprobar('atan(1)', Math.PI / 4, 'RAD');
  comprobar('sin(π/2)', 1, 'RAD');
  comprobar('asin(0.5)', Math.PI / 6, 'RAD');
});

test('logaritmos, exponenciales y funciones adicionales', () => {
  assert.equal(comprobar('log(100)', 2).texto, '2');
  assert.equal(comprobar('ln(e)', 1).texto, '1');
  assert.equal(comprobar('abs(-15)', 15).texto, '15');
  assert.equal(comprobar('5!', 120).texto, '120');
  assert.equal(comprobar('2^3', 8).texto, '8');
  comprobar('exp(0)', 1);
  comprobar('10^3', 1000);
});

test('raíces, porcentajes, paréntesis y jerarquía', () => {
  comprobar('root(3,8)', 2);
  comprobar('root(2,9)', 3);
  comprobar('50%', 0.5);
  comprobar('200*10%', 20);
  comprobar('(2+3)*4', 20);
  comprobar('2+3*4', 14);
  comprobar('2^3^2', 512);
  comprobar('-2^2', -4);
});

test('errores controlados', () => {
  comprobarError('1/0', 'división por cero');
  comprobarError('log(0)', 'logaritmo decimal');
  comprobarError('ln(-1)', 'logaritmo natural');
  comprobarError('sqrt(-1)', 'raíz cuadrada');
  comprobarError('(-1)!', 'factorial');
  comprobarError('2.5!', 'factorial');
  comprobarError('25+', 'incompleta');
  comprobarError('', 'escribe una expresión');
  comprobarError('sin(2', 'cerrar un paréntesis');
  comprobarError('asin(2)', 'arcoseno');
  comprobarError('tan(90)', 'tangente', 'DEG');
  comprobarError('root(0,8)', 'índice de la raíz');
  comprobarError('root(2,-4)', 'índice par');
  comprobarError('foo(2)', 'no reconocida');
  comprobarError('2+3', 'modo angular', 'GRADOS');
});

test('formato de resultados', () => {
  assert.equal(formatearValor(0.49999999999999994), '0.5');
  assert.equal(formatearValor(-0), '0');
  assert.equal(formatearValor(Number.NaN), '—');
});
