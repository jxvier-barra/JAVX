import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function leer(ruta) {
  return readFileSync(new URL(ruta, import.meta.url), 'utf8');
}

function contenidoMeta(html, atributo, valor) {
  const etiqueta = html.match(new RegExp(`<meta\\s+${atributo}="${valor}"[^>]*>`, 'i'));
  if (!etiqueta) return null;
  const contenido = etiqueta[0].match(/content="([^"]*)"/i);
  return contenido ? contenido[1] : null;
}

const index = leer('../index.html');
const vite = leer('../vite.config.js');
const main = leer('../src/main.js');

test('el título y el encabezado visibles son JAVX', () => {
  assert.match(index, /<title>JAVX — Calculadora avanzada<\/title>/);
  assert.match(index, /<h1>JAVX<\/h1>/);
  assert.doesNotMatch(index, /Calculadora Pro/);
  assert.doesNotMatch(index, /CalculadoraPro/);
});

test('index.html declara metadatos de identidad para Windows, Android, iOS y enlaces', () => {
  assert.equal(
    contenidoMeta(index, 'name', 'description'),
    'JAVX: calculadora científica con CAS, graficadora, historial y funcionamiento sin conexión.',
  );
  assert.equal(contenidoMeta(index, 'name', 'application-name'), 'JAVX');
  assert.equal(contenidoMeta(index, 'name', 'apple-mobile-web-app-title'), 'JAVX');
  assert.equal(contenidoMeta(index, 'name', 'mobile-web-app-capable'), 'yes');
  assert.equal(contenidoMeta(index, 'name', 'apple-mobile-web-app-capable'), 'yes');
  assert.equal(contenidoMeta(index, 'property', 'og:site_name'), 'JAVX');
  assert.match(contenidoMeta(index, 'property', 'og:title') ?? '', /JAVX/);
  assert.match(contenidoMeta(index, 'name', 'twitter:title') ?? '', /JAVX/);
  assert.equal(index.match(/<html lang="es">/) !== null, true);
});

test('el manifest usa JAVX como nombre y nombre corto', () => {
  assert.match(vite, /name: 'JAVX',/);
  assert.match(vite, /short_name: 'JAVX',/);
  assert.match(
    vite,
    /description:\s*\n\s*'JAVX: calculadora científica con CAS, graficadora, historial y funcionamiento sin conexión\.'/,
  );
  assert.doesNotMatch(vite, /CalculadoraPro/);
});

test('el manifest conserva id, start_url y scope', () => {
  assert.match(vite, /id: '\.\/',/);
  assert.match(vite, /start_url: '\.\/',/);
  assert.match(vite, /scope: '\.\/',/);
});

test('el mensaje de estado ya no muestra la etapa de desarrollo', () => {
  assert.doesNotMatch(main, /Etapa 6/);
  assert.match(main, /estado\.textContent = 'JAVX:/);
});
