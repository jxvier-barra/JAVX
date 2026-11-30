import nerdamer from 'nerdamer';

const LONGITUD_MAXIMA = 500;
const VARIABLE_GRAFICA = 'x';
const PUNTO_SONDA = 0.5;
const PERMITIDOS = /^[A-Za-z0-9\s+\-*/^(),._!]+$/;
const PROHIBIDAS = [
  'eval(',
  'function(',
  'require(',
  'import(',
  'globalthis',
  'window.',
  'document.',
  '__proto__',
  'constructor',
  'prototype',
];

const MENSAJES_PROPIOS = [
  'Escribe',
  'La expresión',
  'La función',
  'El valor',
  'División',
  'No se pudo',
];

function errorLegible(error) {
  const mensaje = error && error.message ? error.message : String(error);

  if (MENSAJES_PROPIOS.some((inicio) => mensaje.startsWith(inicio))) {
    return mensaje;
  }
  if (/Missing operand/i.test(mensaje)) {
    return 'Falta un número o variable después de un operador.';
  }
  if (/Missing closing bracket/i.test(mensaje)) {
    return 'Falta cerrar un paréntesis.';
  }
  if (/Division by zero/i.test(mensaje)) {
    return 'División por cero: la función no está definida en esa x.';
  }
  if (/Cannot read properties of undefined/i.test(mensaje)) {
    return 'La expresión está vacía o incompleta.';
  }
  return 'No se pudo interpretar la función. ' + mensaje;
}

export function validarFuncion(expresion) {
  const texto = String(expresion ?? '').trim();

  if (!texto) {
    throw new Error('Escribe una función antes de graficar.');
  }
  if (texto.length > LONGITUD_MAXIMA) {
    throw new Error('La expresión es demasiado larga.');
  }
  if (!PERMITIDOS.test(texto)) {
    throw new Error('La expresión contiene caracteres no permitidos.');
  }
  if (PROHIBIDAS.some((palabra) => texto.toLowerCase().includes(palabra))) {
    throw new Error('La expresión contiene una instrucción no permitida.');
  }

  return texto;
}

function convertirX(valor) {
  if (typeof valor === 'number') return valor;

  const texto = String(valor ?? '').trim();
  if (!texto || texto.length > 200) {
    throw new Error('El valor de x debe ser un número finito.');
  }

  const directo = Number(texto);
  if (Number.isFinite(directo)) return directo;

  try {
    const simbolico = nerdamer(texto);
    const numero = Number(simbolico.evaluate({}).valueOf());
    if (Number.isFinite(numero)) return numero;
  } catch (error) {
    // Se informa con el mensaje general al final.
  }

  throw new Error('El valor de x debe ser un número finito.');
}

function validarVariables(compilada) {
  const ajenas = compilada
    .variables()
    .filter((nombre) => nombre !== VARIABLE_GRAFICA);

  if (ajenas.length > 0) {
    throw new Error(
      'La expresión solo puede usar la variable x. Nombres no admitidos: ' +
        ajenas.join(', ') +
        '.',
    );
  }
}

function crearEvaluador(compilada) {
  try {
    const compiladaJS = nerdamer.buildFunction(compilada, [VARIABLE_GRAFICA]);
    compiladaJS(PUNTO_SONDA);
    return (x) => compiladaJS(x);
  } catch (error) {
    return (x) =>
      Number(compilada.evaluate({ [VARIABLE_GRAFICA]: x }).valueOf());
  }
}

function calcularValor(evaluador, x) {
  const numeroX = convertirX(x);

  let valor;
  try {
    valor = evaluador(numeroX);
  } catch (error) {
    throw new Error(errorLegible(error));
  }

  const numero = Number(valor.valueOf());
  if (!Number.isFinite(numero)) {
    throw new Error('La función no está definida en el dominio real para esa x.');
  }
  return numero;
}

export function crearFuncion(expresion) {
  const texto = validarFuncion(expresion);

  let compilada;
  try {
    compilada = nerdamer(texto);
  } catch (error) {
    throw new Error(errorLegible(error));
  }

  validarVariables(compilada);
  const evaluador = crearEvaluador(compilada);

  const funcion = (x) => {
    try {
      return calcularValor(evaluador, x);
    } catch (error) {
      return Number.NaN;
    }
  };

  funcion.expresion = texto;
  funcion.evaluar = (x) => ({
    x: Number(x),
    y: calcularValor(evaluador, x),
  });

  return funcion;
}

export function evaluarEn(funcion, x) {
  if (typeof funcion?.evaluar !== 'function') {
    throw new Error('Primero grafica una función válida.');
  }

  const numeroX = convertirX(x);

  const { y } = funcion.evaluar(numeroX);
  return { x: numeroX, y };
}

export function formatearNumero(valor, decimales = 4) {
  if (!Number.isFinite(valor)) return '—';
  const reducido = Number(valor.toFixed(decimales));
  return Object.is(reducido, -0) ? '0' : String(reducido);
}

export function formatearCoordenadas(punto) {
  return '(' + formatearNumero(punto.x) + ', ' + formatearNumero(punto.y) + ')';
}
