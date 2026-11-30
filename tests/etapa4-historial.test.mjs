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
  LIMITE_REGISTROS,
  normalizarRegistro,
} = await import('../src/modules/history/storage.js');

const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

function nuevoHistorial() {
  const historial = crearHistorial();
  historial.borrar();
  return historial;
}

test('registra cálculos correctos y rechaza resultados inválidos', () => {
  const historial = nuevoHistorial();

  const cientifico = historial.registrar({
    expresion: '25+15',
    resultado: '40',
    tipo: 'Científica',
  });
  const cas = historial.registrar({
    expresion: 'sqrt(8)',
    resultado: '2*2^(1/2)',
    tipo: 'CAS',
  });

  assert.equal(cientifico.tipo, 'Científica');
  assert.equal(cas.tipo, 'CAS');
  assert.equal(historial.listar().length, 2);
  assert.equal(historial.listar()[0].resultado, '2*2^(1/2)');
  assert.equal(historial.listar()[1].expresion, '25+15');

  assert.equal(
    historial.registrar({ expresion: '1/0', resultado: '—', tipo: 'Científica' }),
    null,
  );
  assert.equal(
    historial.registrar({ expresion: 'log(0)', resultado: '', tipo: 'Científica' }),
    null,
  );
  assert.equal(
    historial.registrar({ expresion: 'x^2', resultado: 'x^2', tipo: 'Desconocido' }),
    null,
  );
  assert.equal(historial.listar().length, 2);
});

test('persiste en localStorage y se recupera en otra instancia', () => {
  const historial = nuevoHistorial();
  historial.registrar({
    expresion: 'sin(30)',
    resultado: '0.5',
    tipo: 'Científica',
  });

  const guardado = JSON.parse(almacen.getItem(CLAVE_HISTORIAL));
  assert.equal(guardado.length, 1);
  assert.equal(guardado[0].expresion, 'sin(30)');
  assert.ok(!Number.isNaN(Date.parse(guardado[0].fecha)));

  const otraInstancia = crearHistorial();
  assert.equal(otraInstancia.listar().length, 1);
  assert.equal(otraInstancia.listar()[0].resultado, '0.5');
});

test('elimina un registro y borra todo el historial', () => {
  const historial = nuevoHistorial();
  const primero = historial.registrar({
    expresion: '2+3',
    resultado: '5',
    tipo: 'Científica',
  });
  const segundo = historial.registrar({
    expresion: 'x^3',
    resultado: '3*x^2',
    tipo: 'CAS',
  });

  assert.equal(historial.eliminar(primero.id), true);
  assert.equal(historial.listar().length, 1);
  assert.equal(historial.listar()[0].id, segundo.id);

  historial.borrar();
  assert.equal(historial.listar().length, 0);
  assert.equal(JSON.parse(almacen.getItem(CLAVE_HISTORIAL)).length, 0);
});

test('respeta el límite máximo de registros', () => {
  const historial = nuevoHistorial();

  for (let indice = 1; indice <= LIMITE_REGISTROS + 5; indice += 1) {
    historial.registrar({
      expresion: String(indice) + '+1',
      resultado: String(indice + 1),
      tipo: 'Científica',
    });
  }

  assert.equal(historial.listar().length, LIMITE_REGISTROS);
  assert.equal(historial.listar()[0].expresion, String(LIMITE_REGISTROS + 5) + '+1');
  assert.equal(JSON.parse(almacen.getItem(CLAVE_HISTORIAL)).length, LIMITE_REGISTROS);
});

test('evita duplicar el mismo evento y permite repetirlo después', async () => {
  const historial = nuevoHistorial();
  const datos = {
    expresion: '9*8',
    resultado: '72',
    tipo: 'Científica',
  };

  const primero = historial.registrar(datos);
  const duplicado = historial.registrar({ ...datos });
  assert.equal(historial.listar().length, 1);
  assert.equal(duplicado.id, primero.id);

  await dormir(760);
  historial.registrar({ ...datos });
  assert.equal(historial.listar().length, 2);
});

test('datos corruptos o inválidos no bloquean la recuperación', () => {
  almacen.setItem(CLAVE_HISTORIAL, '{');
  assert.equal(crearHistorial().listar().length, 0);

  almacen.setItem(
    CLAVE_HISTORIAL,
    JSON.stringify([
      { id: 'valido', expresion: 'ln(e)', resultado: '1', tipo: 'Científica', fecha: new Date().toISOString() },
      { id: 'mal-tipo', expresion: 'x', resultado: 'x', tipo: 'Otro', fecha: new Date().toISOString() },
      { id: 'mal-fecha', expresion: 'x', resultado: 'x', tipo: 'CAS', fecha: 'no-fecha' },
      { id: 'sin-resultado', expresion: 'x', resultado: '—', tipo: 'CAS', fecha: new Date().toISOString() },
      'no-es-objeto',
    ]),
  );

  const historial = crearHistorial();
  assert.equal(historial.listar().length, 1);
  assert.equal(historial.listar()[0].id, 'valido');
});

test('normalización rechaza datos peligrosos o incompletos', () => {
  assert.equal(normalizarRegistro(null), null);
  assert.equal(normalizarRegistro([]), null);
  assert.equal(
    normalizarRegistro({ expresion: 'x', resultado: '1', tipo: 'CAS', fecha: new Date().toISOString() }),
    null,
  );
});

test('un error de escritura no bloquea el cálculo ni el historial en memoria', () => {
  const historial = nuevoHistorial();
  const original = almacen.setItem;
  almacen.setItem = () => {
    throw new Error('Cuota excedida');
  };

  const registro = historial.registrar({
    expresion: '100/4',
    resultado: '25',
    tipo: 'Científica',
  });

  almacen.setItem = original;

  assert.ok(registro?.id);
  assert.equal(historial.listar().length, 1);
});
