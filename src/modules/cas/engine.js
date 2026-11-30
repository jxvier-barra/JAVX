import nerdamer from 'nerdamer';
import casos from './casos.js';

const TOLERANCIA = 1e-9;
const LONGITUD_MAXIMA = 2000;

const OPERACIONES = [
  'notation',
  'simplify',
  'expand',
  'factor',
  'diff',
  'integrate',
  'defint',
  'limit',
  'solve',
  'solveeqs',
  'evaluate',
  'samples',
];

export const operacionesDisponibles = [
  { valor: 'auto', etiqueta: 'Automática (detecta factor, diff, etc.)' },
  { valor: 'notation', etiqueta: 'Calcular expresión' },
  { valor: 'simplify', etiqueta: 'Simplificar' },
  { valor: 'factor', etiqueta: 'Factorizar' },
  { valor: 'expand', etiqueta: 'Expandir' },
  { valor: 'diff', etiqueta: 'Derivar' },
  { valor: 'integrate', etiqueta: 'Integrar' },
  { valor: 'defint', etiqueta: 'Integral definida' },
  { valor: 'limit', etiqueta: 'Límite' },
  { valor: 'solve', etiqueta: 'Resolver ecuación' },
  { valor: 'solveeqs', etiqueta: 'Resolver sistema' },
  { valor: 'evaluate', etiqueta: 'Evaluar en un punto' },
  { valor: 'samples', etiqueta: 'Muestrear valores' },
];

const ETIQUETAS = new Map(operacionesDisponibles.map((item) => [item.valor, item.etiqueta]));

export function etiquetaOperacion(operacion) {
  return ETIQUETAS.get(operacion) || operacion;
}

export function textoSeguro(valor) {
  if (valor === null || valor === undefined) return String(valor);
  try {
    if (typeof valor.text === 'function') return valor.text();
  } catch (error) {
    // Se usa la representación textual de respaldo.
  }
  return String(valor);
}

export function aNumero(valor) {
  if (typeof valor === 'number') return valor;
  if (typeof valor === 'bigint') return Number(valor);
  try {
    const numero = Number(valor.valueOf());
    if (Number.isFinite(numero)) return numero;
  } catch (error) {
    // Se intenta la representación textual a continuación.
  }
  return Number(textoSeguro(valor).replace(/\s/g, ''));
}

function mensajeAviso(aviso) {
  if (typeof aviso === 'string') return aviso;
  if (aviso && (aviso.message || aviso.code)) return aviso.message || aviso.code;
  try {
    return JSON.stringify(aviso);
  } catch (error) {
    return String(aviso);
  }
}

function avisosDesde(indice) {
  return nerdamer
    .getWarnings()
    .slice(indice)
    .map(mensajeAviso)
    .map((aviso) => String(aviso))
    .filter(Boolean);
}

function errorLegible(error) {
  const mensaje = error && error.message ? error.message : String(error);
  if (/Missing operand/i.test(mensaje)) {
    return 'Falta un número o variable después de un operador. Revisa la expresión.';
  }
  if (/Missing closing bracket/i.test(mensaje)) {
    return 'Falta cerrar un paréntesis o corchete.';
  }
  if (/Cannot read properties of undefined/i.test(mensaje)) {
    return 'La expresión está vacía o incompleta.';
  }
  if (/Operación no reconocida/i.test(mensaje)) {
    return mensaje;
  }
  return 'No se pudo calcular la expresión. ' + mensaje;
}

function validarTexto(texto) {
  if (!texto) {
    throw new Error('Escribe una expresión antes de calcular.');
  }
  if (texto.length > LONGITUD_MAXIMA) {
    throw new Error('La expresión es demasiado larga.');
  }
  const permitidos = /^[A-Za-z0-9\s+\-*/^=(),;._![\]{}]+$/;
  if (!permitidos.test(texto)) {
    throw new Error('La expresión contiene caracteres no permitidos.');
  }
  const prohibidas = [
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
  const minusculas = texto.toLowerCase();
  if (prohibidas.some((palabra) => minusculas.includes(palabra))) {
    throw new Error('La expresión contiene una instrucción no permitida.');
  }
}

function dividirArgumentos(texto) {
  const partes = [];
  let actual = '';
  let profundidad = 0;

  for (const caracter of String(texto)) {
    if (caracter === '(' || caracter === '[' || caracter === '{') profundidad += 1;
    if (caracter === ')' || caracter === ']' || caracter === '}') profundidad -= 1;

    if (caracter === ',' && profundidad === 0) {
      partes.push(actual.trim());
      actual = '';
    } else {
      actual += caracter;
    }
  }

  if (actual.trim() !== '') partes.push(actual.trim());
  return partes;
}

function leerLlamada(texto) {
  const limpio = texto.trim();
  const nombres = [...OPERACIONES].sort((a, b) => b.length - a.length);

  for (const nombre of nombres) {
    const prefijo = nombre + '(';
    if (!limpio.startsWith(prefijo)) continue;

    let profundidad = 0;
    for (let indice = nombre.length; indice < limpio.length; indice += 1) {
      const caracter = limpio[indice];
      if (caracter === '(') profundidad += 1;
      if (caracter === ')') profundidad -= 1;

      if (profundidad === 0) {
        const resto = limpio.slice(indice + 1).trim();
        if (resto !== '') return null;
        const contenido = limpio.slice(nombre.length + 1, indice);
        return { nombre, args: dividirArgumentos(contenido) };
      }
    }
  }

  return null;
}

function convertirValor(valor) {
  if (typeof valor === 'number') return valor;
  const texto = String(valor).trim();
  const directo = Number(texto);
  if (Number.isFinite(directo)) return directo;

  const simbolico = nerdamer(texto);
  const numerico = Number(simbolico.valueOf());
  if (Number.isFinite(numerico)) return numerico;
  return textoSeguro(simbolico);
}

function parsearVariables(valor) {
  if (Array.isArray(valor)) {
    return valor.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof valor === 'string') return dividirArgumentos(valor);
  return [];
}

function parsearValores(valor) {
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) return valor;
  if (typeof valor !== 'string' || valor.trim() === '') {
    throw new Error('Escribe los valores como x=3.');
  }

  const resultado = {};
  for (const pareja of dividirArgumentos(valor)) {
    const coincidencia = pareja.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (!coincidencia) {
      throw new Error('Escribe los valores como x=3.');
    }
    resultado[coincidencia[1]] = convertirValor(coincidencia[2]);
  }
  return resultado;
}

function parsearLista(valor) {
  if (Array.isArray(valor)) return valor.map(convertirValor);
  if (typeof valor === 'number') return [valor];
  if (typeof valor !== 'string' || valor.trim() === '') return [];
  return dividirArgumentos(valor).map(convertirValor);
}

function completarArgumentos(operacion, args, opciones) {
  const valores = opciones.valores ?? opciones.values;
  const extras = parsearVariables(opciones.variables);

  switch (operacion) {
    case 'notation':
    case 'simplify':
    case 'expand':
    case 'factor':
      return [args[0]];

    case 'diff':
    case 'integrate':
      return [args[0], args[1] || extras[0] || 'x'];

    case 'defint': {
      const variable = args[1] || extras[0] || 'x';
      const inferior = args[2] ?? extras[1];
      const superior = args[3] ?? extras[2];
      if (inferior === undefined || superior === undefined) {
        throw new Error('La integral definida necesita límites: defint(expresión,x,0,1).');
      }
      return [args[0], variable, String(inferior), String(superior)];
    }

    case 'limit': {
      const variable = args[1] || extras[0] || 'x';
      const punto = args[2] ?? extras[1] ?? opciones.punto;
      if (punto === undefined || punto === '') {
        throw new Error('El límite necesita un punto: limit(expresión,x,0).');
      }
      return [args[0], variable, String(punto)];
    }

    case 'solve':
      return [args[0], args[1] || extras[0] || 'x'];

    case 'solveeqs': {
      const ecuaciones = String(args[0] || '')
        .split(';')
        .map((ecuacion) => ecuacion.trim())
        .filter(Boolean);
      if (ecuaciones.length === 0) {
        throw new Error('Escribe al menos una ecuación.');
      }
      const variables = parsearVariables(extras.length ? extras : args.slice(1));
      if (variables.length === 0) {
        throw new Error('Indica las variables, por ejemplo x,y.');
      }
      return [ecuaciones, variables];
    }

    case 'evaluate':
      return [args[0], parsearValores(valores ?? args[1])];

    case 'samples': {
      const lista = parsearLista(valores ?? args.slice(1).join(','));
      if (lista.length === 0) {
        throw new Error('Escribe valores de x, por ejemplo -2,-1,0,1,2.');
      }
      return [args[0], lista];
    }

    default:
      throw new Error('Operación no reconocida: ' + operacion);
  }
}

function ejecutar(operacion, args) {
  switch (operacion) {
    case 'notation':
      return nerdamer(args[0]);
    case 'simplify':
      return nerdamer.simplify(args[0]);
    case 'expand':
      return nerdamer.expand(args[0]);
    case 'factor':
      return nerdamer.factor(args[0]);
    case 'diff':
      return nerdamer.diff(args[0], args[1]);
    case 'integrate':
      return nerdamer.integrate(args[0], args[1]);
    case 'defint':
      return nerdamer.defint(args[0], args[1], args[2], args[3]);
    case 'limit':
      return nerdamer('limit(' + args.join(',') + ')');
    case 'solve':
      return nerdamer.solve(args[0], args[1]);
    case 'solveeqs':
      return nerdamer.solveeqs(args[0], args[1]);
    case 'evaluate':
      return nerdamer(args[0]).evaluate(args[1]);
    case 'samples':
      return {
        valores: args[1].map((valor) =>
          aNumero(nerdamer(args[0]).evaluate({ x: valor })),
        ),
      };
    default:
      throw new Error('Operación no reconocida: ' + operacion);
  }
}

function formatearTexto(resultado, operacion) {
  if (operacion === 'samples' && resultado && Array.isArray(resultado.valores)) {
    return resultado.valores.map((valor) => String(valor)).join(', ');
  }
  return textoSeguro(resultado);
}

export function evaluar(expresion, operacionSolicitada = 'auto', opciones = {}) {
  const entrada = String(expresion ?? '').trim();
  const indiceAvisos = nerdamer.getWarnings().length;
  let operacion = operacionSolicitada === 'auto' ? 'notation' : operacionSolicitada;

  try {
    validarTexto(entrada);

    const detectada = leerLlamada(entrada);
    const usarDetectada =
      detectada &&
      (operacionSolicitada === 'auto' ||
        !operacionSolicitada ||
        operacionSolicitada === detectada.nombre);

    let args = [entrada];
    if (usarDetectada) {
      operacion = detectada.nombre;
      args = detectada.args;
    }

    const argumentos = completarArgumentos(operacion, args, opciones);
    const resultado = ejecutar(operacion, argumentos);

    return {
      ok: true,
      operacion,
      entrada,
      texto: formatearTexto(resultado, operacion),
      resultado,
      avisos: avisosDesde(indiceAvisos),
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      operacion,
      entrada,
      texto: '',
      resultado: null,
      avisos: avisosDesde(indiceAvisos),
      error: errorLegible(error),
    };
  }
}

export function evaluarCaso(caso) {
  const expresion = Array.isArray(caso.expr) ? caso.expr.join(' ; ') : String(caso.expr ?? '');
  return evaluar(expresion, caso.operacion, {
    valores: caso.values,
    variables: caso.variables,
    punto: caso.punto,
  });
}

export function comparar(caso, evaluado) {
  const resultado = evaluado.resultado;

  switch (caso.modo) {
    case 'text': {
      const obtenido = textoSeguro(resultado);
      return { ok: obtenido === caso.expected, obtenido };
    }
    case 'zero': {
      const obtenido = textoSeguro(resultado);
      const diferencia = nerdamer
        .simplify('(' + obtenido + ')-(' + caso.expected + ')')
        .text();
      return {
        ok: diferencia === '0',
        obtenido,
        detalle: 'diferencia=' + diferencia,
      };
    }
    case 'numeric': {
      const obtenido = aNumero(resultado);
      return {
        ok: Math.abs(obtenido - caso.expected) <= TOLERANCIA,
        obtenido: String(obtenido),
      };
    }
    case 'solutions': {
      const elementos = Array.isArray(resultado?.elements) ? resultado.elements : [];
      const obtenido = elementos.map(aNumero).sort((a, b) => a - b);
      const esperado = [...caso.expected].sort((a, b) => a - b);
      const ok =
        obtenido.length === esperado.length &&
        obtenido.every((valor, indice) => Math.abs(valor - esperado[indice]) <= TOLERANCIA);
      return { ok, obtenido: obtenido.join(', ') };
    }
    case 'systems': {
      const elementos = Array.isArray(resultado?.elements) ? resultado.elements : [];
      const obtenido = elementos
        .map((solucion) =>
          caso.variables.map((variable) =>
            aNumero(typeof solucion?.get === 'function' ? solucion.get(variable) : undefined),
          ),
        )
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const esperado = caso.expected
        .map((tupla) => [...tupla])
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return {
        ok: JSON.stringify(obtenido) === JSON.stringify(esperado),
        obtenido: obtenido.map((tupla) => '(' + tupla.join(', ') + ')').join('; '),
      };
    }
    case 'samples': {
      const obtenido = resultado?.valores || [];
      const ok =
        obtenido.length === caso.expected.length &&
        obtenido.every(
          (valor, indice) => Math.abs(valor - caso.expected[indice]) <= TOLERANCIA,
        );
      return { ok, obtenido: obtenido.join(', ') };
    }
    default:
      throw new Error('Modo de comparación no reconocido: ' + caso.modo);
  }
}

export function formatearEntrada(caso) {
  if (Array.isArray(caso.expr)) return caso.expr.join(' ; ');
  if (caso.values && !Array.isArray(caso.values)) {
    return caso.expr + '  ' + JSON.stringify(caso.values);
  }
  if (Array.isArray(caso.values)) {
    return caso.expr + '  x=' + caso.values.join(', ');
  }
  return caso.expr;
}

export function formatearEsperado(caso) {
  if (Array.isArray(caso.expected)) return JSON.stringify(caso.expected);
  return String(caso.expected);
}

export function verificarCasos(lista = casos) {
  return lista.map((caso) => {
    const evaluado = evaluarCaso(caso);
    const avisos = evaluado.avisos.length ? evaluado.avisos.join('; ') : '—';

    if (!evaluado.ok) {
      return {
        id: caso.id,
        grupo: caso.grupo,
        entrada: formatearEntrada(caso),
        esperado: formatearEsperado(caso),
        obtenido: 'ERROR: ' + evaluado.error,
        ok: false,
        avisos,
        nota: caso.nota || '',
      };
    }

    const comparacion = comparar(caso, evaluado);
    return {
      id: caso.id,
      grupo: caso.grupo,
      entrada: formatearEntrada(caso),
      esperado: formatearEsperado(caso),
      obtenido:
        comparacion.obtenido +
        (comparacion.detalle ? ' [' + comparacion.detalle + ']' : ''),
      ok: comparacion.ok,
      avisos,
      nota: caso.nota || '',
    };
  });
}
