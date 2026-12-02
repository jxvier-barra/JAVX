import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

function ruta(relativa) {
  return new URL(relativa, import.meta.url);
}

function leer(relativa) {
  return readFileSync(ruta(relativa));
}

function hash(relativa) {
  return createHash('sha256').update(leer(relativa)).digest('hex');
}

function leerTexto(relativa) {
  return leer(relativa).toString('utf8');
}

function inspeccionarPng(relativa) {
  const buffer = leer(relativa);
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${relativa}: firma PNG`);
  const ancho = buffer.readUInt32BE(16);
  const alto = buffer.readUInt32BE(20);
  const profundidad = buffer[24];
  const tipoColor = buffer[25];
  const interlace = buffer[28];

  const textos = [];
  let offset = 8;
  while (offset < buffer.length) {
    const longitud = buffer.readUInt32BE(offset);
    const tipo = buffer.toString('ascii', offset + 4, offset + 8);
    if (tipo === 'tEXt' || tipo === 'iTXt' || tipo === 'zTXt') {
      textos.push(tipo);
    }
    if (tipo === 'IEND') break;
    offset += 12 + longitud;
  }

  return { ancho, alto, profundidad, tipoColor, interlace, textos };
}

const copias = [
  { origen: '../javx_icon_assets/javx-icon-192.png', destino: '../public/icons/javx-192.png', ancho: 192, alto: 192 },
  { origen: '../javx_icon_assets/javx-icon-512.png', destino: '../public/icons/javx-512.png', ancho: 512, alto: 512 },
  { origen: '../javx_icon_assets/javx-icon-1024.png', destino: '../public/icons/javx-1024.png', ancho: 1024, alto: 1024 },
  { origen: '../javx_icon_assets/javx-icon-192.png', destino: '../public/icons/javx-maskable-192.png', ancho: 192, alto: 192 },
  { origen: '../javx_icon_assets/javx-icon-512.png', destino: '../public/icons/javx-maskable-512.png', ancho: 512, alto: 512 },
  { origen: '../javx_icon_assets/apple-touch-icon.png', destino: '../public/apple-touch-icon.png', ancho: 180, alto: 180 },
  { origen: '../javx_icon_assets/favicon-32.png', destino: '../public/favicon-32.png', ancho: 32, alto: 32 },
];

test('los iconos publicados son copias byte a byte de los originales', () => {
  for (const { origen, destino } of copias) {
    assert.equal(hash(destino), hash(origen), `${destino} debe coincidir con ${origen}`);
  }
});

test('las versiones maskable son idénticas a los PNG oficiales de 192 y 512', () => {
  assert.equal(hash('../public/icons/javx-maskable-192.png'), hash('../public/icons/javx-192.png'));
  assert.equal(hash('../public/icons/javx-maskable-512.png'), hash('../public/icons/javx-512.png'));
});

test('cada PNG tiene las dimensiones y el formato esperados', () => {
  for (const { destino, ancho, alto } of copias) {
    const info = inspeccionarPng(destino);
    assert.equal(info.ancho, ancho, `${destino}: ancho`);
    assert.equal(info.alto, alto, `${destino}: alto`);
    assert.equal(info.profundidad, 8, `${destino}: profundidad`);
    assert.equal(info.tipoColor, 2, `${destino}: RGB sin canal alfa`);
    assert.equal(info.interlace, 0, `${destino}: sin entrelazado`);
    assert.deepEqual(info.textos, [], `${destino}: sin metadatos de texto`);
  }
});

test('los iconos antiguos fueron eliminados y no quedan referencias activas', () => {
  const antiguos = [
    '../public/favicon.svg',
    '../public/icons/icon.svg',
    '../public/icons/icon-192.png',
    '../public/icons/icon-512.png',
    '../public/icons/icon-192-maskable.png',
    '../public/icons/icon-512-maskable.png',
  ];
  for (const archivo of antiguos) {
    assert.equal(existsSync(ruta(archivo)), false, `${archivo} no debe existir`);
  }

  const index = leerTexto('../index.html');
  const vite = leerTexto('../vite.config.js');
  assert.doesNotMatch(index, /favicon\.svg|icons\/icon\.svg|icons\/icon-192|icons\/icon-512/);
  assert.doesNotMatch(vite, /favicon\.svg|icons\/icon\.svg|icons\/icon-192|icons\/icon-512/);
});

test('index.html referencia los iconos oficiales por plataforma', () => {
  const index = leerTexto('../index.html');
  assert.match(index, /<link rel="icon" type="image\/png" sizes="32x32" href="\.\/favicon-32\.png" \/>/);
  assert.match(index, /<link rel="icon" type="image\/png" sizes="192x192" href="\.\/icons\/javx-192\.png" \/>/);
  assert.match(index, /<link rel="apple-touch-icon" sizes="180x180" href="\.\/apple-touch-icon\.png" \/>/);
});

test('el manifest declara los iconos oficiales y conserva la identidad de instalación', () => {
  const vite = leerTexto('../vite.config.js');
  for (const src of [
    'icons/javx-192.png',
    'icons/javx-512.png',
    'icons/javx-1024.png',
    'icons/javx-maskable-192.png',
    'icons/javx-maskable-512.png',
  ]) {
    assert.match(vite, new RegExp(`src: '${src.replace(/[.]/g, '\\.')}'`));
    assert.match(vite, new RegExp(`'${src.replace(/[.]/g, '\\.')}'`));
  }
  assert.match(vite, /id: '\.\/',/);
  assert.match(vite, /start_url: '\.\/',/);
  assert.match(vite, /scope: '\.\/',/);
  assert.match(vite, /name: 'JAVX',/);
  assert.match(vite, /short_name: 'JAVX',/);
  assert.match(vite, /display: 'standalone',/);
  assert.match(vite, /orientation: 'any',/);
  assert.match(vite, /lang: 'es',/);
  assert.match(vite, /base: '\.\/',/);
  assert.match(vite, /theme_color: '#2563EB',/);
  assert.match(vite, /background_color: '#090B12',/);
});
