export const CLAVE_HISTORIAL = 'calculadorapro.historial.v1';
export const CLAVE_MODO_ANGULAR = 'javx.modoAngular.v1';
export const LIMITE_REGISTROS = 100;
export const TIPOS_HISTORIAL = new Set(['Científica', 'CAS']);
export const MODOS_ANGULARES = new Set(['DEG', 'RAD']);
export const MODO_ANGULAR_PREDETERMINADO = 'DEG';

const LONGITUD_MAXIMA_EXPRESION = 2000;
const LONGITUD_MAXIMA_RESULTADO = 1000;
const LONGITUD_MAXIMA_ID = 100;
const LONGITUD_MAXIMA_OPERACION = 50;
const LIMITE_VALORES_MUESTRA = 1000;

const memoria = new Map();
let almacenCache;

function almacenMemoria() {
  return {
    getItem: (clave) => (memoria.has(clave) ? memoria.get(clave) : null),
    setItem: (clave, valor) => memoria.set(clave, String(valor)),
    removeItem: (clave) => memoria.delete(clave),
  };
}

export function obtenerAlmacen() {
  if (almacenCache !== undefined) return almacenCache;

  try {
    if (typeof globalThis.localStorage !== 'undefined' && globalThis.localStorage) {
      almacenCache = globalThis.localStorage;
      return almacenCache;
    }
  } catch {
    // Algunos navegadores bloquean localStorage; se usa memoria temporal.
  }

  almacenCache = almacenMemoria();
  return almacenCache;
}

export function crearId() {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return 'h-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function normalizarModoAngular(valor) {
  const modo = String(valor ?? '').trim().toUpperCase();
  return MODOS_ANGULARES.has(modo) ? modo : MODO_ANGULAR_PREDETERMINADO;
}

export function leerModoAngular() {
  const almacen = obtenerAlmacen();

  try {
    return normalizarModoAngular(almacen.getItem(CLAVE_MODO_ANGULAR));
  } catch {
    return MODO_ANGULAR_PREDETERMINADO;
  }
}

export function guardarModoAngular(valor) {
  const modo = normalizarModoAngular(valor);
  const almacen = obtenerAlmacen();

  try {
    almacen.setItem(CLAVE_MODO_ANGULAR, modo);
    return true;
  } catch {
    return false;
  }
}

function normalizarOperacion(valor) {
  if (typeof valor !== 'string') return null;
  const operacion = valor.trim();
  if (!operacion || operacion.length > LONGITUD_MAXIMA_OPERACION) return null;
  if (!/^[A-Za-z]+$/.test(operacion)) return null;
  return operacion;
}

function normalizarValoresMuestra(valor) {
  if (!Array.isArray(valor) || valor.length === 0) return null;

  const valores = [];
  for (const item of valor) {
    const numero = Number(item);
    if (!Number.isFinite(numero)) return null;
    valores.push(numero);
    if (valores.length === LIMITE_VALORES_MUESTRA) break;
  }

  return valores;
}

export function normalizarRegistro(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null;

  const { id, expresion, resultado, tipo, fecha, operacion, valores, modoAngular } = valor;

  if (typeof id !== 'string' || !id.trim() || id.length > LONGITUD_MAXIMA_ID) return null;
  if (typeof expresion !== 'string' || !expresion.trim()) return null;
  if (expresion.length > LONGITUD_MAXIMA_EXPRESION) return null;
  if (typeof resultado !== 'string' || !resultado.trim()) return null;
  if (resultado.trim() === '—') return null;
  if (resultado.length > LONGITUD_MAXIMA_RESULTADO) return null;
  if (typeof tipo !== 'string' || !TIPOS_HISTORIAL.has(tipo)) return null;
  if (typeof fecha !== 'string' || !Number.isFinite(Date.parse(fecha))) return null;

  const registro = {
    id: id.trim(),
    expresion: expresion.trim(),
    resultado: resultado.trim(),
    tipo,
    fecha: new Date(fecha).toISOString(),
  };

  // Los registros científicos sin modo explícito (historial anterior a A4)
  // se interpretan como DEG. El modo nunca se aplica a los registros CAS.
  if (tipo === 'Científica') {
    registro.modoAngular = normalizarModoAngular(modoAngular);
  }

  const operacionNormalizada = normalizarOperacion(operacion);
  if (operacionNormalizada) registro.operacion = operacionNormalizada;

  const valoresNormalizados = normalizarValoresMuestra(valores);
  if (valoresNormalizados) registro.valores = valoresNormalizados;

  return registro;
}

export function leerHistorial() {
  const almacen = obtenerAlmacen();

  let crudo;
  try {
    crudo = almacen.getItem(CLAVE_HISTORIAL);
  } catch {
    return [];
  }

  if (!crudo) return [];

  let datos;
  try {
    datos = JSON.parse(crudo);
  } catch {
    return [];
  }

  if (!Array.isArray(datos)) return [];

  const vistos = new Set();
  const registros = [];
  for (const valor of datos) {
    const registro = normalizarRegistro(valor);
    if (!registro || vistos.has(registro.id)) continue;
    vistos.add(registro.id);
    registros.push(registro);
    if (registros.length === LIMITE_REGISTROS) break;
  }

  return registros;
}

export function escribirHistorial(registros) {
  const almacen = obtenerAlmacen();
  const vistos = new Set();
  const validos = [];

  for (const valor of registros) {
    const registro = normalizarRegistro(valor);
    if (!registro || vistos.has(registro.id)) continue;
    vistos.add(registro.id);
    validos.push(registro);
    if (validos.length === LIMITE_REGISTROS) break;
  }

  try {
    almacen.setItem(CLAVE_HISTORIAL, JSON.stringify(validos));
    return true;
  } catch {
    return false;
  }
}
