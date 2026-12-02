import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluarCientifico } from '../src/modules/scientific/engine.js';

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
  assert.equal(respuesta.ok, false, `${expresion} debería rechazarse.`);
  assert.match(respuesta.error, new RegExp(fragmento, 'i'), `${expresion}: ${respuesta.error}`);
  assert.equal(respuesta.texto, '—');
  return respuesta;
}

test('evalúa multiplicación implícita con paréntesis, constantes, funciones y potencias', () => {
  assert.equal(comprobar('4(4)', 16).texto, '16');
  assert.equal(comprobar('4(4+3)', 28).texto, '28');
  assert.equal(comprobar('(2)(3)', 6).texto, '6');
  comprobar('2pi', 6.283185307);
  assert.equal(comprobar('2sin(30)', 1, 'DEG').texto, '1');
  comprobar('1/2pi', 1.570796327);
  assert.equal(comprobar('2^3(4)', 32).texto, '32');
});

test('rechaza adyacencia entre números literales sin operador', () => {
  comprobarError('2 3', 'operador');
});
