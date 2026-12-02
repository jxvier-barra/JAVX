import nerdamer from 'nerdamer';
import casos from './casos.js';
import { buscarFalloDominio, prepararDominio } from './dominio.js';
import {
  esFuncionConocida,
  leerNotacionDerivada,
  normalizarExpresionCas,
  normalizarSimbolos,
} from './normalizar.js';

const TOLERANCIA = 1e-9;
const LONGITUD_MAXIMA = 2000;

// Tolerancia para decidir si una evaluación numérica tiene parte imaginaria.
const TOLERANCIA_COMPLEJA = 1e-9;

// Avisos que no provienen de Nerdamer sino del propio motor (por ejemplo, un
// resultado numérico aproximado). Se asocian al objeto resultado para no
// cambiar la forma pública de las respuestas.
const AVISOS_RESULTADO = new WeakMap();

// Errores de validación propios: su mensaje ya está redactado para el usuario
// y no debe recibir el prefijo genérico de errorLegible.
class ErrorCas extends Error {}

const CONSTANTES_NO_VARIABLE = new Set(['pi', 'e', 'i']);

// Símbolos que Nerdamer puede interpretar como variables o constantes
// especiales. No son expresiones matemáticas válidas para el muestreo.
const SIMBOLOS_ESPECIALES = new Set(['nan', 'infinity', 'inf']);

const OPERACIONES_CON_VARIABLE = new Set([
  'diff',
  'integrate',
  'defint',
  'limit',
  'solve',
  'solveeqs',
]);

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

function anotarAviso(resultado, aviso) {
  if (
    resultado &&
    (typeof resultado === 'object' || typeof resultado === 'function')
  ) {
    AVISOS_RESULTADO.set(resultado, aviso);
  }
  return resultado;
}

// Nerdamer reconoce Infinity en límites e integrales, pero el campo auxiliar y
// los teclados pueden escribir inf, ∞ o Infinity. Se unifica antes de calcular.
function normalizarPuntoLimite(valor) {
  return normalizarSimbolos(String(valor ?? ''))
    .trim()
    .replace(/\b(inf|infinity)\b/gi, 'Infinity');
}

function esInfinito(valor) {
  return /^[+-]?\s*Infinity$/i.test(normalizarPuntoLimite(valor));
}

function esValorInfinito(valor) {
  return /(^|[^A-Za-z0-9_])[+-]?(Inf|Infinity)(?![A-Za-z0-9_])/i.test(
    textoSeguro(valor),
  );
}

function numeroDeExpresion(expresion) {
  const texto = textoSeguro(expresion).trim();
  if (/^[+-]?(Inf|Infinity)$/i.test(texto)) {
    return texto.startsWith('-') ? -Infinity : Infinity;
  }
  try {
    const numero = aNumero(expresion);
    return Number.isFinite(numero) ? numero : null;
  } catch {
    return null;
  }
}

function partesNumericas(expresion) {
  try {
    const evaluada = nerdamer(textoSeguro(expresion)).evaluate();
    return {
      real: numeroDeExpresion(evaluada.realPart()),
      imag: numeroDeExpresion(evaluada.imagPart()),
    };
  } catch {
    return null;
  }
}

function sonEquivalentes(a, b) {
  const textoA = textoSeguro(a).trim();
  const textoB = textoSeguro(b).trim();
  const simplificarTexto = (texto) =>
    texto.replace(/\bInfinity\b/gi, 'Inf').replace(/\s+/g, '');
  if (simplificarTexto(textoA) === simplificarTexto(textoB)) return true;

  try {
    return (
      nerdamer.simplify('(' + textoA + ')-(' + textoB + ')').toString() === '0'
    );
  } catch {
    return false;
  }
}

const PATRONES_SIN_RESOLVER = {
  diff: /(^|[^A-Za-z0-9_])diff\s*\(/i,
  integrate: /(^|[^A-Za-z0-9_])integrate\s*\(/i,
  defint: /(^|[^A-Za-z0-9_])defint\s*\(/i,
  limit: /(^|[^A-Za-z0-9_])limit\s*\(/i,
  solve: /(^|[^A-Za-z0-9_])solve\s*\(/i,
};

const MENSAJES_SIN_RESOLVER = {
  diff: 'No se pudo calcular la derivada en forma cerrada. La expresión puede requerir una regla que el motor no implementa.',
  integrate:
    'No se pudo calcular la integral indefinida en forma cerrada. La expresión puede no tener primitiva elemental o requerir un método no implementado.',
  defint:
    'No se pudo calcular la integral definida en forma cerrada ni numéricamente con los métodos disponibles.',
  limit:
    'No se pudo calcular el límite con los métodos disponibles. Comprueba el punto o si el límite existe.',
  solve: 'No se pudo resolver la ecuación con los métodos disponibles.',
};

function resultadoSinResolver(operacion, resultado) {
  const patron = PATRONES_SIN_RESOLVER[operacion];
  if (!patron) return false;
  return patron.test(textoSeguro(resultado));
}

function lanzarSiSinResolver(operacion, resultado) {
  if (resultadoSinResolver(operacion, resultado)) {
    throw new ErrorCas(
      MENSAJES_SIN_RESOLVER[operacion] ||
        'No se pudo completar la operación con los métodos disponibles.',
    );
  }
}

function normalizarDireccion(valor) {
  const texto = String(valor ?? '').trim().toLowerCase();
  if (texto === 'left' || texto === 'izquierda' || texto === 'izq' || texto === '-') {
    return 'left';
  }
  if (
    texto === 'right' ||
    texto === 'derecha' ||
    texto === 'der' ||
    texto === '+'
  ) {
    return 'right';
  }
  return '';
}

// Acepta 0+, 0- y pi/2+ como atajos del campo de punto. No confunde el signo
// inicial de -1 o +2 con una dirección lateral.
function separarDireccionPunto(valor) {
  const texto = String(valor ?? '').trim();
  const coincidencia = /^(.+?)\s*([+-])$/.exec(texto);
  if (!coincidencia) return { punto: texto, direccion: '' };

  const base = coincidencia[1].trim();
  if (!base || /[+\-*/^]$/.test(base)) return { punto: texto, direccion: '' };

  return {
    punto: base,
    direccion: coincidencia[2] === '-' ? 'left' : 'right',
  };
}

function limiteNerdamer(expresion, variable, punto, direccion) {
  const argumentos = [expresion, variable, punto];
  if (direccion) argumentos.push(direccion);
  return nerdamer('limit(' + argumentos.join(',') + ')');
}

function calcularLimite(expresion, variable, punto, direccion) {
  const normalizada = normalizarExpresionCas(expresion, {
    variables: [variable],
  });
  const puntoNormalizado = normalizarPuntoLimite(punto);
  const direccionNormalizada = normalizarDireccion(direccion);

  if (direccionNormalizada) {
    const lateral = limiteNerdamer(
      normalizada,
      variable,
      puntoNormalizado,
      direccionNormalizada,
    );
    lanzarSiSinResolver('limit', lateral);
    return lateral;
  }

  const bilateral = limiteNerdamer(normalizada, variable, puntoNormalizado);
  if (!resultadoSinResolver('limit', bilateral)) return bilateral;

  // Si el punto es finito, los límites laterales permiten distinguir entre un
  // límite que existe y una discontinuidad de salto. Nerdamer no resuelve
  // todos los límites laterales, así que el fallo se informa con claridad.
  if (!esInfinito(puntoNormalizado)) {
    let izquierda = null;
    let derecha = null;

    try {
      const resultado = limiteNerdamer(
        normalizada,
        variable,
        puntoNormalizado,
        'left',
      );
      if (!resultadoSinResolver('limit', resultado)) izquierda = resultado;
    } catch {
      // Se conserva null y se prueba el otro lado.
    }

    try {
      const resultado = limiteNerdamer(
        normalizada,
        variable,
        puntoNormalizado,
        'right',
      );
      if (!resultadoSinResolver('limit', resultado)) derecha = resultado;
    } catch {
      // Se conserva null.
    }

    if (izquierda !== null && derecha !== null) {
      if (sonEquivalentes(izquierda, derecha)) {
        return anotarAviso(
          derecha,
          'El límite bilateral no se resolvió directamente; los límites laterales coinciden en ' +
            textoSeguro(derecha) +
            '.',
        );
      }
      throw new ErrorCas(
        'El límite bilateral no existe: por la izquierda tiende a ' +
          textoSeguro(izquierda) +
          ' y por la derecha a ' +
          textoSeguro(derecha) +
          '.',
      );
    }

    if (izquierda !== null || derecha !== null) {
      throw new ErrorCas(
        'Solo se pudo calcular un límite lateral (' +
          (izquierda !== null
            ? 'izquierda = ' + textoSeguro(izquierda)
            : 'derecha = ' + textoSeguro(derecha)) +
          '). El límite bilateral no se pudo determinar.',
      );
    }
  }

  lanzarSiSinResolver('limit', bilateral);
  return bilateral;
}

function formatearNumeroPunto(valor) {
  if (Number.isInteger(valor)) return String(valor);
  return String(Number(valor.toPrecision(8)));
}

function numeroDePunto(valor) {
  const normalizado = normalizarPuntoLimite(valor);
  if (esInfinito(normalizado)) {
    return normalizado.trim().startsWith('-') ? -Infinity : Infinity;
  }
  try {
    const evaluado = nerdamer(normalizado).evaluate();
    return numeroDeExpresion(evaluado);
  } catch {
    return null;
  }
}

function raicesDenominador(expresion, variable) {
  try {
    const simplificada = nerdamer.simplify(expresion);
    const denominador = textoSeguro(simplificada.denominator());
    if (!denominador || denominador === '1' || !denominador.includes(variable)) {
      return [];
    }

    const soluciones = nerdamer(
      'solve(' + denominador + '=0,' + variable + ')',
    );
    const elementos = Array.isArray(soluciones?.elements)
      ? soluciones.elements
      : [];

    return elementos
      .map((elemento) => {
        const partes = partesNumericas(elemento);
        if (!partes || partes.real === null) return null;
        if (
          partes.imag !== null &&
          Math.abs(partes.imag) > TOLERANCIA_COMPLEJA
        ) {
          return null;
        }
        return partes.real;
      })
      .filter((valor) => valor !== null && Number.isFinite(valor));
  } catch {
    return [];
  }
}

// Comprueba que la función no tenga singularidades estrictamente dentro del
// intervalo. Las singularidades en los extremos se permiten porque se evalúan
// mediante límites (integrales impropias convergentes).
function revisarIntervaloIntegracion(expresion, variable, inferior, superior) {
  const a = numeroDePunto(inferior);
  const b = numeroDePunto(superior);
  const raices = raicesDenominador(expresion, variable);

  const dentroDelIntervalo = (valor) => {
    if (!Number.isFinite(valor)) return false;
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const desde = Math.min(a, b);
      const hasta = Math.max(a, b);
      const margen = Math.max(1e-9, Math.abs(hasta - desde) * 1e-9);
      return valor > desde + margen && valor < hasta - margen;
    }
    if (Number.isFinite(a) && b === Infinity) return valor > a + 1e-9;
    if (a === -Infinity && Number.isFinite(b)) return valor < b - 1e-9;
    if (a === -Infinity && b === Infinity) return true;
    return false;
  };

  for (const raiz of raices) {
    if (dentroDelIntervalo(raiz)) {
      return (
        'La integral no está definida en el intervalo: el denominador se anula en ' +
        variable +
        ' = ' +
        formatearNumeroPunto(raiz) +
        '.'
      );
    }
  }

  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  const desde = Math.min(a, b);
  const hasta = Math.max(a, b);
  const dominio = prepararDominio(expresion);
  if (!dominio) return null;

  const pasos = 400;
  const margen = Math.max(1e-9, Math.abs(hasta - desde) * 1e-9);

  for (let indice = 1; indice < pasos; indice += 1) {
    const punto = desde + ((hasta - desde) * indice) / pasos;
    if (punto <= desde + margen || punto >= hasta - margen) continue;

    const fallo = buscarFalloDominio(dominio, variable, punto);
    if (fallo) {
      return (
        'La integral no está definida dentro del intervalo: ' +
        fallo +
        ' en ' +
        variable +
        ' = ' +
        formatearNumeroPunto(punto) +
        '.'
      );
    }
  }

  return null;
}

function evaluarPrimitivaEn(primitiva, variable, punto) {
  const texto = textoSeguro(primitiva);
  const puntoNormalizado = normalizarPuntoLimite(punto);

  if (esInfinito(puntoNormalizado)) {
    try {
      const limite = limiteNerdamer(texto, variable, puntoNormalizado);
      if (!resultadoSinResolver('limit', limite)) {
        return { valor: limite, aproximado: false };
      }
    } catch {
      // Se intenta la evaluación numérica.
    }

    try {
      const evaluada = nerdamer(texto).evaluate({
        [variable]: puntoNormalizado,
      });
      const real = numeroDeExpresion(evaluada.realPart());
      const imag = numeroDeExpresion(evaluada.imagPart());

      if (real !== null && !Number.isFinite(real)) {
        return {
          valor: nerdamer(real > 0 ? 'Infinity' : '-Infinity'),
          aproximado: false,
        };
      }
      if (real !== null) {
        return { valor: evaluada, aproximado: true, imag };
      }
    } catch {
      // Se informa abajo.
    }

    throw new ErrorCas(
      'No se pudo evaluar la primitiva en ' +
        variable +
        ' = ' +
        puntoNormalizado +
        '.',
    );
  }

  try {
    const sustituida = nerdamer.simplify(
      nerdamer(texto).sub(variable, puntoNormalizado),
    );
    const textoSustituido = textoSeguro(sustituida);
    if (!/\bnan\b/i.test(textoSustituido)) {
      return { valor: sustituida, aproximado: false };
    }
  } catch {
    // Se intenta el límite en el extremo.
  }

  try {
    const limite = limiteNerdamer(texto, variable, puntoNormalizado);
    if (!resultadoSinResolver('limit', limite)) {
      return { valor: limite, aproximado: false };
    }
  } catch {
    // Se intenta la evaluación numérica.
  }

  try {
    const evaluada = nerdamer(texto).evaluate({
      [variable]: puntoNormalizado,
    });
    const real = numeroDeExpresion(evaluada.realPart());
    if (real !== null && Number.isFinite(real)) {
      return { valor: evaluada, aproximado: true };
    }
  } catch {
    // Se informa abajo.
  }

  throw new ErrorCas(
    'No se pudo evaluar la primitiva en ' +
      variable +
      ' = ' +
      puntoNormalizado +
      '.',
  );
}

function calcularIntegralDefinida(expresion, variable, inferior, superior) {
  const normalizada = normalizarExpresionCas(expresion, {
    variables: [variable],
  });
  const a = normalizarPuntoLimite(inferior);
  const b = normalizarPuntoLimite(superior);

  const problemaIntervalo = revisarIntervaloIntegracion(
    normalizada,
    variable,
    a,
    b,
  );
  if (problemaIntervalo) throw new ErrorCas(problemaIntervalo);

  let primitiva = null;
  try {
    primitiva = nerdamer.integrate(normalizada, variable);
  } catch {
    primitiva = null;
  }

  if (primitiva && !resultadoSinResolver('integrate', primitiva)) {
    try {
      const valorSuperior = evaluarPrimitivaEn(primitiva, variable, b);
      const valorInferior = evaluarPrimitivaEn(primitiva, variable, a);

      if (
        esValorInfinito(valorSuperior.valor) ||
        esValorInfinito(valorInferior.valor)
      ) {
        throw new ErrorCas(
          'La integral definida es divergente en el intervalo indicado.',
        );
      }

      let diferencia = nerdamer.simplify(
        '(' +
          textoSeguro(valorSuperior.valor) +
          ')-(' +
          textoSeguro(valorInferior.valor) +
          ')',
      );
      let texto = textoSeguro(diferencia);

      if (
        resultadoSinResolver('limit', diferencia) ||
        /\bnan\b/i.test(texto)
      ) {
        throw new ErrorCas(
          'No se pudo evaluar la integral definida con los métodos disponibles.',
        );
      }

      if (esValorInfinito(diferencia)) {
        throw new ErrorCas(
          'La integral definida es divergente en el intervalo indicado.',
        );
      }

      let aproximado = valorSuperior.aproximado || valorInferior.aproximado;
      const partes = partesNumericas(diferencia);

      if (partes) {
        if (partes.real !== null && !Number.isFinite(partes.real)) {
          throw new ErrorCas(
            'La integral definida es divergente en el intervalo indicado.',
          );
        }

        if (
          partes.imag !== null &&
          Math.abs(partes.imag) > TOLERANCIA_COMPLEJA
        ) {
          throw new ErrorCas(
            'El resultado de la integral es complejo; es probable que la función tenga una singularidad dentro del intervalo.',
          );
        }

        if (
          partes.real !== null &&
          (/imagpart|realpart/i.test(texto) || texto.includes('.'))
        ) {
          diferencia = nerdamer(String(partes.real));
          texto = textoSeguro(diferencia);
          aproximado = true;
        }
      }

      if (aproximado) {
        anotarAviso(
          diferencia,
          'Resultado aproximado: la evaluación de la integral requirió cálculo numérico.',
        );
      }

      return diferencia;
    } catch (error) {
      if (error instanceof ErrorCas) throw error;
      // Sin primitiva evaluable se intenta el respaldo numérico.
    }
  }

  // Respaldo numérico solo para intervalos finitos. Nerdamer no resuelve
  // integrales impropias y su integración numérica no es fiable cerca de polos.
  if (!esInfinito(a) && !esInfinito(b)) {
    try {
      const numerica = nerdamer.defint(normalizada, variable, a, b);
      if (!resultadoSinResolver('defint', numerica)) {
        const partes = partesNumericas(numerica);
        if (
          partes &&
          partes.real !== null &&
          Number.isFinite(partes.real) &&
          Math.abs(partes.imag || 0) <= TOLERANCIA_COMPLEJA
        ) {
          const resultado = nerdamer(String(partes.real));
          anotarAviso(
            resultado,
            'Resultado aproximado mediante integración numérica: no se encontró una primitiva exacta.',
          );
          return resultado;
        }
      }
    } catch {
      // Se informa el error general.
    }
  }

  throw new ErrorCas(
    'No se pudo calcular la integral definida con los métodos disponibles' +
      (esInfinito(a) || esInfinito(b) ? ' (integral impropia).' : '.'),
  );
}

function errorLegible(error) {
  const mensaje = error && error.message ? error.message : String(error);
  if (error instanceof ErrorCas) {
    return mensaje;
  }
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
  if (/^(Función no reconocida|ln necesita|log admite|log10 admite)/i.test(mensaje)) {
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

  const simbolico = nerdamer(normalizarExpresionCas(texto));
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

function esNombreVariableValido(valor) {
  const nombre = String(valor ?? '').trim();
  if (!nombre) return false;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(nombre)) return false;
  if (CONSTANTES_NO_VARIABLE.has(nombre)) return false;
  if (esFuncionConocida(nombre)) return false;
  return true;
}

function validarVariable(valor) {
  const nombre = String(valor ?? '').trim();
  if (!nombre) return null;

  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(nombre)) {
    throw new ErrorCas(
      'Variable no válida: "' +
        nombre +
        '". Usa un nombre simple, por ejemplo x.',
    );
  }
  if (CONSTANTES_NO_VARIABLE.has(nombre)) {
    throw new ErrorCas(
      'Variable no válida: "' +
        nombre +
        '" es una constante. Usa un nombre simple, por ejemplo x.',
    );
  }
  if (esFuncionConocida(nombre)) {
    throw new ErrorCas(
      'Variable no válida: "' +
        nombre +
        '" es una función. Usa un nombre simple, por ejemplo x.',
    );
  }

  return nombre;
}

function elegirVariable(...candidatos) {
  for (const candidato of candidatos) {
    const nombre = validarVariable(candidato);
    if (nombre) return nombre;
  }
  return 'x';
}

function parsearValores(valor) {
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) return valor;
  if (typeof valor !== 'string' || valor.trim() === '') {
    throw new ErrorCas('Escribe los valores como x=3.');
  }

  const resultado = {};
  for (const pareja of dividirArgumentos(valor)) {
    const coincidencia = pareja.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (!coincidencia) {
      throw new ErrorCas('Escribe los valores como x=3.');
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

// El campo auxiliar de límites admite tanto "x,0" como "x=0" o solo "0".
function interpretarAsignacionPunto(valor) {
  const coincidencia = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/.exec(
    String(valor ?? '').trim(),
  );
  if (!coincidencia) return null;
  return { variable: coincidencia[1], punto: coincidencia[2].trim() };
}

// Mensajes de sintaxis para el argumento principal obligatorio de cada
// operación. El texto vacío nunca debe llegar al motor simbólico.
const MENSAJES_EXPRESION_REQUERIDA = {
  notation: 'Escribe una expresión antes de calcular.',
  simplify: 'Simplificar necesita una expresión: simplify(expresión).',
  expand: 'Expandir necesita una expresión: expand(expresión).',
  factor: 'Factorizar necesita una expresión: factor(expresión).',
  diff: 'Derivar necesita una expresión: diff(expresión,x).',
  integrate: 'Integrar necesita una expresión: integrate(expresión,x).',
  defint:
    'La integral definida necesita una expresión: defint(expresión,x,0,1).',
  limit: 'El límite necesita una expresión: limit(expresión,x,0).',
  solve: 'Resolver necesita una ecuación: solve(ecuación,x).',
  solveeqs: 'Escribe al menos una ecuación.',
  evaluate: 'Evaluar necesita una expresión: evaluate(expresión,x=3).',
  samples: 'Muestrear necesita una expresión: samples(expresión,-1,0,1).',
};

function validarExpresionPrincipal(operacion, valor) {
  const texto = String(valor ?? '').trim();
  if (texto === '') {
    throw new ErrorCas(
      MENSAJES_EXPRESION_REQUERIDA[operacion] ||
        'Escribe una expresión antes de calcular.',
    );
  }
  return valor;
}

function completarArgumentos(operacion, args, opciones) {
  const valores = opciones.valores ?? opciones.values;
  const extras = parsearVariables(opciones.variables);
  const principal = validarExpresionPrincipal(operacion, args[0]);

  switch (operacion) {
    case 'notation':
    case 'simplify':
    case 'expand':
    case 'factor':
      return [principal];

    // diff, integrate y solve usan x como variable predeterminada cuando no
    // se indica otra. La interfaz no cambia: solo se documenta aquí.
    case 'diff':
    case 'integrate':
      return [principal, elegirVariable(args[1], extras[0])];

    case 'defint': {
      let variable;
      let inferior;
      let superior;

      if (args.length > 1) {
        variable = elegirVariable(args[1], extras[0]);
        inferior = args[2] ?? extras[1];
        superior = args[3] ?? extras[2];
      } else if (extras.length >= 3) {
        variable = elegirVariable(extras[0]);
        inferior = extras[1];
        superior = extras[2];
      } else if (extras.length === 2) {
        // El campo auxiliar "0,1" contiene solo los límites; la variable es x.
        variable = 'x';
        inferior = extras[0];
        superior = extras[1];
      } else {
        variable = 'x';
      }

      if (
        inferior === undefined ||
        superior === undefined ||
        String(inferior).trim() === '' ||
        String(superior).trim() === ''
      ) {
        throw new ErrorCas(
          'La integral definida necesita límites: defint(expresión,x,0,1).',
        );
      }
      return [principal, variable, String(inferior), String(superior)];
    }

    case 'limit': {
      let variable;
      let punto;
      let direccion = '';

      if (args.length > 1) {
        variable = elegirVariable(args[1], extras[0]);
        punto = args[2] ?? extras[1] ?? opciones.punto;
        if (args.length > 3) {
          direccion = normalizarDireccion(args[3]);
          if (!direccion) {
            throw new ErrorCas(
              'La dirección del límite debe ser left (izquierda) o right (derecha).',
            );
          }
        }
      } else if (extras.length >= 2) {
        variable = elegirVariable(extras[0]);
        punto = extras[1];
        if (extras.length > 2) {
          direccion = normalizarDireccion(extras[2]);
          if (!direccion) {
            throw new ErrorCas(
              'La dirección del límite debe ser left (izquierda) o right (derecha).',
            );
          }
        }
      } else if (extras.length === 1) {
        const asignacion = interpretarAsignacionPunto(extras[0]);
        if (asignacion) {
          variable = elegirVariable(asignacion.variable);
          punto = asignacion.punto;
        } else if (esNombreVariableValido(extras[0])) {
          // "x" o "t" indican la variable; el punto debe venir aparte.
          variable = elegirVariable(extras[0]);
          punto = opciones.punto;
        } else {
          // "0", "pi", "1/2"... son el punto; la variable predeterminada es x.
          variable = 'x';
          punto = extras[0];
        }
      } else {
        variable = 'x';
        punto = opciones.punto;
      }

      if (punto === undefined || String(punto).trim() === '') {
        throw new ErrorCas('El límite necesita un punto: limit(expresión,x,0).');
      }

      const separado = separarDireccionPunto(punto);
      if (!direccion) direccion = separado.direccion;

      return [principal, variable, String(separado.punto), direccion];
    }

    case 'solve':
      return [principal, elegirVariable(args[1], extras[0])];

    case 'solveeqs': {
      const ecuaciones = String(principal)
        .split(';')
        .map((ecuacion) => ecuacion.trim())
        .filter(Boolean);
      if (ecuaciones.length === 0) {
        throw new ErrorCas('Escribe al menos una ecuación.');
      }
      const variables = parsearVariables(extras.length ? extras : args.slice(1)).map(
        (variable) => validarVariable(variable),
      );
      if (variables.length === 0 || variables.some((variable) => !variable)) {
        throw new ErrorCas('Indica las variables, por ejemplo x,y.');
      }
      return [ecuaciones, variables];
    }

    case 'evaluate':
      return [principal, parsearValores(valores ?? args[1])];

    case 'samples': {
      const lista = parsearLista(valores ?? args.slice(1).join(','));
      if (lista.length === 0) {
        throw new ErrorCas('Escribe valores de muestra, por ejemplo -2,-1,0,1,2.');
      }
      return [principal, lista];
    }

    default:
      throw new Error('Operación no reconocida: ' + operacion);
  }
}

function normalizarValores(valores) {
  if (!valores || typeof valores !== 'object' || Array.isArray(valores)) return valores;

  const salida = {};
  for (const [clave, valor] of Object.entries(valores)) {
    salida[clave] = typeof valor === 'string' ? convertirValor(valor) : valor;
  }
  return salida;
}

function leerNumero(texto, inicio) {
  let indice = inicio + 1;
  while (indice < texto.length && /[0-9.]/.test(texto[indice])) indice += 1;

  // Notación científica: 2e3, 2E3, 1e-3. No debe confundirse la e con una
  // variable ni con la constante e.
  if (texto[indice] === 'e' || texto[indice] === 'E') {
    let siguiente = indice + 1;
    if (texto[siguiente] === '+' || texto[siguiente] === '-') siguiente += 1;
    if (/[0-9]/.test(texto[siguiente] || '')) {
      indice = siguiente;
      while (indice < texto.length && /[0-9]/.test(texto[indice])) indice += 1;
    }
  }

  return indice;
}

function leerIdentificador(texto, inicio) {
  let indice = inicio + 1;
  while (indice < texto.length && /[A-Za-z0-9_]/.test(texto[indice])) indice += 1;
  return indice;
}

function identificadoresMatematicos(texto) {
  const identificadores = [];
  let indice = 0;

  while (indice < texto.length) {
    const caracter = texto[indice];
    if (/[0-9.]/.test(caracter)) {
      indice = leerNumero(texto, indice);
      continue;
    }
    if (/[A-Za-z_]/.test(caracter)) {
      const fin = leerIdentificador(texto, indice);
      identificadores.push(texto.slice(indice, fin));
      indice = fin;
      continue;
    }
    indice += 1;
  }

  return identificadores;
}

// Sustituye únicamente el identificador exacto, sin tocar números ni nombres
// más largos. Así 2e3 no se altera y x no se confunde con exp(x).
function sustituirIdentificador(texto, objetivo, reemplazo) {
  let salida = '';
  let indice = 0;

  while (indice < texto.length) {
    const caracter = texto[indice];
    if (/[0-9.]/.test(caracter)) {
      const fin = leerNumero(texto, indice);
      salida += texto.slice(indice, fin);
      indice = fin;
      continue;
    }
    if (/[A-Za-z_]/.test(caracter)) {
      const fin = leerIdentificador(texto, indice);
      const nombre = texto.slice(indice, fin);
      salida += nombre === objetivo ? reemplazo : nombre;
      indice = fin;
      continue;
    }
    salida += caracter;
    indice += 1;
  }

  return salida;
}

function simboloEspecialEn(texto) {
  for (const nombre of identificadoresMatematicos(texto)) {
    if (SIMBOLOS_ESPECIALES.has(nombre.toLowerCase())) return nombre;
  }
  return null;
}

function variablesLibresDeTexto(texto) {
  const variables = new Set();

  for (const nombre of identificadoresMatematicos(texto)) {
    if (CONSTANTES_NO_VARIABLE.has(nombre)) continue;
    if (esFuncionConocida(nombre)) continue;
    variables.add(nombre);
  }

  return [...variables];
}

function esErrorDeDominio(error) {
  return /division by zero|not defined|is undefined/i.test(
    String(error && error.message ? error.message : error),
  );
}

function evaluarMuestras(expresion, lista) {
  const normalizada = normalizarExpresionCas(expresion);
  const especial = simboloEspecialEn(normalizada);
  if (especial) {
    throw new ErrorCas(
      'El símbolo "' +
        especial +
        '" no es una expresión válida para muestrear. Usa una expresión matemática.',
    );
  }

  // Se analiza la estructura de la expresión normalizada antes de simplificar.
  // Si la sintaxis no se puede analizar, prepararDominio devuelve null y se
  // conserva la validación numérica de A3.1 como respaldo.
  const dominio = prepararDominio(normalizada);

  // La expresión original se conserva sin simplificar. Nerdamer simplifica
  // x/x a 1 y 0/x a 0, lo que oculta el dominio. Para no perderlo, cada valor
  // se sustituye en el texto normalizado antes de que Nerdamer lo parsee.
  let simbolica;
  try {
    simbolica = nerdamer(normalizada);
  } catch (error) {
    if (esErrorDeDominio(error)) {
      throw new ErrorCas(
        'La expresión no está definida en su dominio: ' +
          (error && error.message ? error.message : String(error)),
      );
    }
    throw error;
  }

  const detectadas = typeof simbolica.variables === 'function'
    ? simbolica.variables().map((variable) => String(variable).trim()).filter(Boolean)
    : [];
  const variables = [
    ...new Set([...detectadas, ...variablesLibresDeTexto(normalizada)]),
  ];

  if (variables.length > 1) {
    throw new ErrorCas(
      'La expresión contiene varias variables (' +
        variables.join(', ') +
        '). El muestreo solo admite una variable libre.',
    );
  }

  const variable = variables[0] || null;
  const valores = lista.map((valor) => {
    try {
      const falloDominio = dominio
        ? buscarFalloDominio(dominio, variable, valor)
        : null;
      if (falloDominio) {
        throw new ErrorCas(
          falloDominio +
            (variable ? ' en ' + variable + ' = ' + valor : '') +
            ': la expresión no está definida en ese punto.',
        );
      }

      const evaluada = variable
        ? nerdamer(
            sustituirIdentificador(normalizada, variable, '(' + String(valor) + ')'),
          ).evaluate()
        : simbolica.evaluate();
      const numero = aNumero(evaluada);

      if (!Number.isFinite(numero)) {
        throw new ErrorCas(mensajeMuestraNoValida(variable, valor));
      }

      return numero;
    } catch (error) {
      if (error instanceof ErrorCas) throw error;
      throw new ErrorCas(
        'El muestreo no puede evaluarse' +
          (variable ? ' en ' + variable + ' = ' + valor : '') +
          ': la expresión no está definida en ese punto.',
      );
    }
  });

  return { valores, variable };
}

function mensajeMuestraNoValida(variable, valor) {
  return (
    'El muestreo no produce un número finito' +
    (variable ? ' en ' + variable + ' = ' + valor : '') +
    '. Revisa el dominio de la expresión.'
  );
}

function ejecutar(operacion, args) {
  switch (operacion) {
    case 'notation':
      return nerdamer(normalizarExpresionCas(args[0]));
    case 'simplify':
      return nerdamer.simplify(normalizarExpresionCas(args[0]));
    case 'expand':
      return nerdamer.expand(normalizarExpresionCas(args[0]));
    case 'factor':
      return nerdamer.factor(normalizarExpresionCas(args[0]));
    case 'diff': {
      const resultado = nerdamer.diff(
        normalizarExpresionCas(args[0], { variables: [args[1]] }),
        args[1],
      );
      lanzarSiSinResolver('diff', resultado);
      return resultado;
    }
    case 'integrate': {
      const resultado = nerdamer.integrate(
        normalizarExpresionCas(args[0], { variables: [args[1]] }),
        args[1],
      );
      lanzarSiSinResolver('integrate', resultado);
      return resultado;
    }
    case 'defint':
      return calcularIntegralDefinida(args[0], args[1], args[2], args[3]);
    case 'limit':
      return calcularLimite(args[0], args[1], args[2], args[3]);
    case 'solve': {
      const resultado = nerdamer.solve(
        normalizarExpresionCas(args[0], { variables: [args[1]] }),
        args[1],
      );
      lanzarSiSinResolver('solve', resultado);
      return resultado;
    }
    case 'solveeqs':
      return nerdamer.solveeqs(
        args[0].map((ecuacion) =>
          normalizarExpresionCas(ecuacion, { variables: args[1] }),
        ),
        args[1],
      );
    case 'evaluate':
      return nerdamer(normalizarExpresionCas(args[0])).evaluate(
        normalizarValores(args[1]),
      );
    case 'samples':
      return evaluarMuestras(args[0], args[1]);
    default:
      throw new Error('Operación no reconocida: ' + operacion);
  }
}

function textoCasVisible(texto) {
  // Nerdamer usa log() para el logaritmo natural. En la aplicación se muestra
  // como ln() para no confundirlo con el logaritmo decimal.
  return String(texto).replace(/(^|[^A-Za-z0-9_])log\(/g, '$1ln(');
}

function formatearTexto(resultado, operacion) {
  if (operacion === 'samples' && resultado && Array.isArray(resultado.valores)) {
    return resultado.valores.map((valor) => String(valor)).join(', ');
  }
  return textoCasVisible(textoSeguro(resultado));
}

export function operacionEfectiva(expresion, operacionSolicitada = 'auto') {
  if (operacionSolicitada === 'auto' || !operacionSolicitada) {
    const texto = normalizarSimbolos(String(expresion ?? '')).trim();
    if (leerNotacionDerivada(texto)) return 'diff';
    const detectada = leerLlamada(texto);
    return detectada ? detectada.nombre : 'notation';
  }
  return operacionSolicitada;
}

// Clasifica el campo auxiliar del formulario según la operación que se va a
// ejecutar. Nunca devuelve el mismo campo como valores y como variable.
export function opcionesDesdeCampo(operacion, campo) {
  const texto = String(campo ?? '').trim();
  if (!texto) return {};

  if (operacion === 'evaluate' || operacion === 'samples') {
    return { valores: texto };
  }
  if (OPERACIONES_CON_VARIABLE.has(operacion)) {
    return { variables: texto };
  }
  return {};
}

export function evaluar(expresion, operacionSolicitada = 'auto', opciones = {}) {
  const entrada = String(expresion ?? '').trim();
  const entradaNormalizada = normalizarSimbolos(entrada);
  const indiceAvisos = nerdamer.getWarnings().length;
  let operacion = operacionSolicitada === 'auto' ? 'notation' : operacionSolicitada;

  try {
    validarTexto(entradaNormalizada);

    const notacionDerivada = leerNotacionDerivada(entradaNormalizada);
    const usarNotacionDerivada =
      notacionDerivada &&
      (operacionSolicitada === 'auto' ||
        !operacionSolicitada ||
        operacionSolicitada === 'diff');

    let args = [entradaNormalizada];

    if (usarNotacionDerivada) {
      operacion = 'diff';
      if (!notacionDerivada.expresion) {
        throw new ErrorCas(
          'Escribe la expresión que quieres derivar, por ejemplo d/dx(x^2).',
        );
      }
      args = [notacionDerivada.expresion, notacionDerivada.variable];
    } else {
      const detectada = leerLlamada(entradaNormalizada);
      const usarDetectada =
        detectada &&
        (operacionSolicitada === 'auto' ||
          !operacionSolicitada ||
          operacionSolicitada === detectada.nombre);

      if (usarDetectada) {
        operacion = detectada.nombre;
        args = detectada.args;
      }
    }

    const argumentos = completarArgumentos(operacion, args, opciones);
    const resultado = ejecutar(operacion, argumentos);
    const avisos = avisosDesde(indiceAvisos);
    const avisoResultado =
      resultado &&
      (typeof resultado === 'object' || typeof resultado === 'function')
        ? AVISOS_RESULTADO.get(resultado)
        : null;

    if (avisoResultado && !avisos.includes(avisoResultado)) {
      avisos.push(avisoResultado);
    }

    return {
      ok: true,
      operacion,
      entrada,
      texto: formatearTexto(resultado, operacion),
      resultado,
      avisos,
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
      const esperado = normalizarExpresionCas(String(caso.expected));
      const diferencia = nerdamer
        .simplify('(' + obtenido + ')-(' + esperado + ')')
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
