import test from 'node:test';
import assert from 'node:assert/strict';

function crearAlmacenFake() {
  const datos = new Map();
  return {
    datos,
    getItem(clave) {
      return datos.has(clave) ? datos.get(clave) : null;
    },
    setItem(clave, valor) {
      datos.set(clave, String(valor));
    },
    removeItem(clave) {
      datos.delete(clave);
    },
  };
}

const almacen = crearAlmacenFake();
globalThis.localStorage = almacen;

const { crearHistorial } = await import('../src/modules/history/historial.js');
const {
  CLAVE_HISTORIAL,
  CLAVE_MODO_ANGULAR,
  MODO_ANGULAR_PREDETERMINADO,
  guardarModoAngular,
  leerModoAngular,
  normalizarModoAngular,
  normalizarRegistro,
} = await import('../src/modules/history/storage.js');

function limpiarAlmacen() {
  almacen.removeItem(CLAVE_HISTORIAL);
  almacen.removeItem(CLAVE_MODO_ANGULAR);
}

function nuevoHistorial() {
  const historial = crearHistorial();
  historial.borrar();
  return historial;
}

test('el modo angular se guarda en javx.modoAngular.v1 y DEG es el valor predeterminado', () => {
  limpiarAlmacen();

  assert.equal(MODO_ANGULAR_PREDETERMINADO, 'DEG');
  assert.equal(leerModoAngular(), 'DEG');
  assert.equal(guardarModoAngular('RAD'), true);
  assert.equal(almacen.getItem(CLAVE_MODO_ANGULAR), 'RAD');
  assert.equal(leerModoAngular(), 'RAD');

  almacen.setItem(CLAVE_MODO_ANGULAR, 'rAd');
  assert.equal(leerModoAngular(), 'RAD');

  almacen.setItem(CLAVE_MODO_ANGULAR, 'grados');
  assert.equal(leerModoAngular(), 'DEG');

  assert.equal(normalizarModoAngular('rad'), 'RAD');
  assert.equal(normalizarModoAngular('desconocido'), 'DEG');
});

test('el historial científico conserva el modo usado en cada operación', () => {
  const historial = nuevoHistorial();

  const rad = historial.registrar({
    expresion: 'sin(pi/2)',
    resultado: '1',
    tipo: 'Científica',
    modoAngular: 'RAD',
  });
  const deg = historial.registrar({
    expresion: 'sin(90)',
    resultado: '1',
    tipo: 'Científica',
    modoAngular: 'DEG',
  });

  assert.equal(rad.modoAngular, 'RAD');
  assert.equal(deg.modoAngular, 'DEG');

  const guardado = JSON.parse(almacen.getItem(CLAVE_HISTORIAL));
  assert.equal(guardado[0].modoAngular, 'DEG');
  assert.equal(guardado[1].modoAngular, 'RAD');

  const otraInstancia = crearHistorial();
  const registros = otraInstancia.listar();
  assert.equal(registros[0].modoAngular, 'DEG');
  assert.equal(registros[1].modoAngular, 'RAD');
});

test('los registros antiguos sin modo se interpretan como DEG y el CAS no recibe modo', () => {
  limpiarAlmacen();
  const fecha = new Date('2026-01-02T03:04:05.000Z').toISOString();
  const antiguoCientifico = {
    id: 'antiguo-cientifico',
    expresion: 'sin(30)',
    resultado: '0.5',
    tipo: 'Científica',
    fecha,
  };
  const antiguoCas = {
    id: 'antiguo-cas',
    expresion: 'x^2',
    resultado: 'x^2',
    tipo: 'CAS',
    fecha,
  };

  almacen.setItem(
    CLAVE_HISTORIAL,
    JSON.stringify([antiguoCientifico, antiguoCas]),
  );

  const historial = crearHistorial();
  const registros = historial.listar();
  assert.equal(registros.length, 2);
  assert.equal(registros[0].modoAngular, 'DEG');
  assert.equal('modoAngular' in registros[1], false);

  // Añadir un registro nuevo no elimina ni reemplaza los antiguos.
  historial.registrar({
    expresion: '2+2',
    resultado: '4',
    tipo: 'Científica',
    modoAngular: 'RAD',
  });

  const guardado = JSON.parse(almacen.getItem(CLAVE_HISTORIAL));
  assert.equal(guardado.length, 3);
  assert.ok(guardado.some((registro) => registro.id === 'antiguo-cientifico'));
  assert.ok(guardado.some((registro) => registro.id === 'antiguo-cas'));
});

test('el historial CAS conserva operación y valores estructurados de samples', () => {
  const historial = nuevoHistorial();

  const registro = historial.registrar({
    expresion: 'samples(x^2,-1,0,1)',
    resultado: '1, 0, 1',
    tipo: 'CAS',
    operacion: 'samples',
    valores: [1, 0, 1],
  });

  assert.equal(registro.operacion, 'samples');
  assert.deepEqual(registro.valores, [1, 0, 1]);

  const guardado = JSON.parse(almacen.getItem(CLAVE_HISTORIAL));
  assert.equal(guardado[0].operacion, 'samples');
  assert.deepEqual(guardado[0].valores, [1, 0, 1]);

  const otraInstancia = crearHistorial();
  assert.equal(otraInstancia.listar()[0].operacion, 'samples');
  assert.deepEqual(otraInstancia.listar()[0].valores, [1, 0, 1]);
});

test('no se guardan valores de muestra no finitos ni operaciones inválidas', () => {
  const fecha = new Date().toISOString();
  const conNan = normalizarRegistro({
    id: 'nan',
    expresion: 'samples(x,-1,0,1)',
    resultado: '1, NaN, 1',
    tipo: 'CAS',
    fecha,
    operacion: 'samples',
    valores: [1, Number.NaN, 1],
  });
  const conInfinito = normalizarRegistro({
    id: 'infinito',
    expresion: 'samples(x,-1,0,1)',
    resultado: '1, Infinity, 1',
    tipo: 'CAS',
    fecha,
    operacion: 'samples()',
    valores: [1, Number.POSITIVE_INFINITY, 1],
  });

  assert.ok(conNan);
  assert.equal('valores' in conNan, false);
  assert.equal('operacion' in conNan, true);

  assert.ok(conInfinito);
  assert.equal('valores' in conInfinito, false);
  assert.equal('operacion' in conInfinito, false);
});

test('el modo forma parte de la firma de duplicados y no se mezcla con CAS', () => {
  const historial = nuevoHistorial();

  const primero = historial.registrar({
    expresion: 'sin(0)',
    resultado: '0',
    tipo: 'Científica',
    modoAngular: 'DEG',
  });
  const segundo = historial.registrar({
    expresion: 'sin(0)',
    resultado: '0',
    tipo: 'Científica',
    modoAngular: 'RAD',
  });

  assert.notEqual(primero.id, segundo.id);
  assert.equal(historial.listar().length, 2);

  const cas = historial.registrar({
    expresion: 'x^2',
    resultado: 'x^2',
    tipo: 'CAS',
    modoAngular: 'RAD',
  });
  assert.equal('modoAngular' in cas, false);
});
