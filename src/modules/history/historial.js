import {
  LIMITE_REGISTROS,
  TIPOS_HISTORIAL,
  crearId,
  escribirHistorial,
  leerHistorial,
  normalizarRegistro,
} from './storage.js';

const VENTANA_DUPLICADOS_MS = 700;

export function crearHistorial() {
  let registros = leerHistorial();
  let ultimo = null;

  function copiar(registro) {
    return { ...registro };
  }

  function registrar({ expresion, resultado, tipo, operacion, valores, modoAngular }) {
    const textoExpresion = String(expresion ?? '').trim();
    const textoResultado = String(resultado ?? '').trim();
    const textoTipo = String(tipo ?? '').trim();

    if (
      !textoExpresion ||
      !textoResultado ||
      textoResultado === '—' ||
      !TIPOS_HISTORIAL.has(textoTipo)
    ) {
      return null;
    }

    const ahora = Date.now();
    const registro = normalizarRegistro({
      id: crearId(),
      expresion: textoExpresion,
      resultado: textoResultado,
      tipo: textoTipo,
      fecha: new Date(ahora).toISOString(),
      operacion,
      valores,
      modoAngular,
    });

    if (!registro) return null;

    const firma =
      textoTipo +
      '\u0000' +
      textoExpresion +
      '\u0000' +
      textoResultado +
      '\u0000' +
      (registro.modoAngular ?? '') +
      '\u0000' +
      (registro.operacion ?? '');

    if (ultimo && ultimo.firma === firma && ahora - ultimo.tiempo < VENTANA_DUPLICADOS_MS) {
      return copiar(ultimo.registro);
    }

    registros = [registro, ...registros].slice(0, LIMITE_REGISTROS);
    ultimo = { firma, tiempo: ahora, registro };
    escribirHistorial(registros);

    return copiar(registro);
  }

  function listar() {
    return registros.map(copiar);
  }

  function eliminar(id) {
    const anterior = registros.length;
    registros = registros.filter((registro) => registro.id !== id);

    if (registros.length !== anterior) {
      ultimo = null;
      escribirHistorial(registros);
      return true;
    }

    return false;
  }

  function borrar() {
    registros = [];
    ultimo = null;
    escribirHistorial(registros);
  }

  function recargar() {
    registros = leerHistorial();
    ultimo = null;
    return listar();
  }

  return { registrar, listar, eliminar, borrar, recargar };
}
