import nerdamer from 'nerdamer';

// Constantes que pueden aparecer junto a un paréntesis como multiplicación
// implícita, por ejemplo pi(x+1) o e(x).
const CONSTANTES = new Set(['pi', 'e', 'i']);

// Variables de una letra que la interfaz ofrece de forma directa. Sus
// combinaciones (xy, 2xy, xn...) se leen como producto incluso fuera de una
// operación con variable explícita. Otros nombres como "ab" se conservan como
// variables de varias letras en las operaciones generales.
const VARIABLES_CANONICAS = new Set(['x', 'y', 'n']);

// Nerdamer registra sus funciones en tiempo de ejecución. Se usa esa lista
// para no rechazar funciones válidas y para detectar nombres desconocidos.
const FUNCIONES_CONOCIDAS = (() => {
  try {
    const registro = nerdamer.functions();
    return new Set([...(registro.system || []), ...(registro.user || [])]);
  } catch {
    return new Set();
  }
})();

// ln no forma parte del registro de Nerdamer. Se reconoce aquí porque la
// aplicación la normaliza al logaritmo natural antes de evaluar.
FUNCIONES_CONOCIDAS.add('ln');

// Los sufijos más largos deben probarse primero: arcsin antes que sin,
// log10 antes que log y cosh antes que cos.
const FUNCIONES_POR_LONGITUD = [...FUNCIONES_CONOCIDAS].sort(
  (a, b) => b.length - a.length,
);

const SUPERINDICES = new Map([
  ['⁰', '0'],
  ['¹', '1'],
  ['²', '2'],
  ['³', '3'],
  ['⁴', '4'],
  ['⁵', '5'],
  ['⁶', '6'],
  ['⁷', '7'],
  ['⁸', '8'],
  ['⁹', '9'],
  ['⁺', '+'],
  ['⁻', '-'],
  ['ⁿ', 'n'],
]);

const SIMBOLOS = new Map([
  ['×', '*'],
  ['·', '*'],
  ['∙', '*'],
  ['÷', '/'],
  ['−', '-'],
  ['π', 'pi'],
  ['∞', 'Infinity'],
]);

export function esFuncionConocida(nombre) {
  return FUNCIONES_CONOCIDAS.has(nombre);
}

// Convierte símbolos que suelen introducir los teclados móviles o el portapapeles
// (², ³, ×, ÷, −, π, ∞) a la sintaxis que entiende Nerdamer. No modifica letras,
// números ni funciones conocidas.
export function normalizarSimbolos(texto) {
  const entrada = String(texto ?? '');
  let salida = '';

  for (let indice = 0; indice < entrada.length; indice += 1) {
    const caracter = entrada[indice];

    if (SUPERINDICES.has(caracter)) {
      let contenido = '';
      while (indice < entrada.length && SUPERINDICES.has(entrada[indice])) {
        contenido += SUPERINDICES.get(entrada[indice]);
        indice += 1;
      }
      indice -= 1;

      const anterior = salida.replace(/\s+$/, '').slice(-1);
      if (anterior === '^') {
        salida += contenido;
      } else if (/^[0-9]+$/.test(contenido)) {
        salida += '^' + contenido;
      } else {
        salida += '^(' + contenido + ')';
      }
      continue;
    }

    salida += SIMBOLOS.get(caracter) ?? caracter;
  }

  return salida;
}

function extraerParentesis(texto, apertura) {
  let profundidad = 0;

  for (let indice = apertura; indice < texto.length; indice += 1) {
    const caracter = texto[indice];
    if (caracter === '(') profundidad += 1;
    if (caracter === ')') {
      profundidad -= 1;
      if (profundidad === 0) {
        return {
          contenido: texto.slice(apertura + 1, indice),
          fin: indice,
        };
      }
    }
  }

  throw new Error('Falta cerrar un paréntesis en la expresión.');
}

// Reconoce la notación d/dx(expresión) o d/dx expresión. El icono de la
// herramienta usa d/dx, así que esta forma debe llegar al motor como una
// derivada y no como una llamada a una función llamada "dx".
const PATRON_NOTACION_DERIVADA = /^d\s*\/\s*d\s*([A-Za-z_][A-Za-z0-9_]*)\s*/i;

export function leerNotacionDerivada(texto) {
  const entrada = normalizarSimbolos(String(texto ?? '')).trim();
  const coincidencia = PATRON_NOTACION_DERIVADA.exec(entrada);
  if (!coincidencia) return null;

  const variable = coincidencia[1];
  const resto = entrada.slice(coincidencia[0].length).trim();
  if (!resto) return { variable, expresion: '' };

  if (resto.startsWith('(')) {
    try {
      const grupo = extraerParentesis(resto, 0);
      // Solo se acepta la notación cuando el paréntesis cierra al final.
      if (resto.slice(grupo.fin + 1).trim() !== '') return null;
      return { variable, expresion: grupo.contenido.trim() };
    } catch {
      // Paréntesis sin cerrar: se deja que el motor produzca el error de
      // sintaxis correspondiente.
      return { variable, expresion: resto };
    }
  }

  return { variable, expresion: resto };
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

function leerNumero(texto, inicio) {
  let indice = inicio;

  while (indice < texto.length && /[0-9]/.test(texto[indice])) indice += 1;

  if (texto[indice] === '.') {
    indice += 1;
    while (indice < texto.length && /[0-9]/.test(texto[indice])) indice += 1;
  }

  // Notación científica: 2e3, 2E3, 1e-3. No debe confundirse la e con la
  // constante e ni con una variable.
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

function variablesDeOpciones(opciones) {
  const variables = new Set();
  const lista = opciones?.variables;

  if (Array.isArray(lista)) {
    for (const item of lista) {
      const nombre = String(item ?? '').trim();
      if (/^[A-Za-z]$/.test(nombre)) variables.add(nombre);
    }
  } else if (typeof lista === 'string') {
    for (const item of lista.split(',')) {
      const nombre = item.trim();
      if (/^[A-Za-z]$/.test(nombre)) variables.add(nombre);
    }
  }

  return variables;
}

function buscarSufijoFuncion(nombre) {
  for (const funcion of FUNCIONES_POR_LONGITUD) {
    if (nombre.length <= funcion.length) continue;
    if (!nombre.endsWith(funcion)) continue;

    const prefijo = nombre.slice(0, -funcion.length);
    if (/^[A-Za-z]+$/.test(prefijo)) {
      return { prefijo, funcion };
    }
  }
  return null;
}

function normalizarLlamada(nombre, contenido, opciones) {
  if (nombre === 'ln') {
    const args = dividirArgumentos(contenido);
    if (args.length !== 1) {
      throw new Error('ln necesita exactamente un argumento: ln(x).');
    }
    // Nerdamer usa log para el logaritmo natural.
    return 'log(' + normalizarFragmento(args[0], opciones) + ')';
  }

  if (nombre === 'log10') {
    const args = dividirArgumentos(contenido);
    if (args.length !== 1) {
      throw new Error('log10 admite un solo argumento; usa log(x,base) para otra base.');
    }
    return 'log10(' + normalizarFragmento(args[0], opciones) + ')';
  }

  if (nombre === 'log') {
    const args = dividirArgumentos(contenido);
    if (args.length === 1) {
      // La aplicación define log como logaritmo decimal.
      return 'log10(' + normalizarFragmento(args[0], opciones) + ')';
    }
    if (args.length === 2) {
      // Nerdamer ya interpreta log(x,base) como logaritmo en esa base.
      return (
        'log(' +
        normalizarFragmento(args[0], opciones) +
        ',' +
        normalizarFragmento(args[1], opciones) +
        ')'
      );
    }
    throw new Error('log admite uno o dos argumentos: log(x) o log(x,base).');
  }

  if (!FUNCIONES_CONOCIDAS.has(nombre)) {
    throw new Error(
      'Función no reconocida: "' +
        nombre +
        '". Revisa el nombre o usa una función admitida.',
    );
  }

  const args = dividirArgumentos(contenido);
  return (
    nombre +
    '(' +
    args.map((argumento) => normalizarFragmento(argumento, opciones)).join(',') +
    ')'
  );
}

function normalizarFragmento(texto, opciones = {}) {
  const variables = variablesDeOpciones(opciones);
  let salida = '';
  let indice = 0;
  let anterior = null; // 'numero' | 'valor' | null
  let espacio = false;

  const emitir = (pieza, tipo) => {
    if (tipo === 'numero' && anterior === 'numero') {
      // Dos números separados por un espacio se conservan como dos tokens;
      // no se convierten en un único número.
      if (espacio) salida += ' ';
    } else if (tipo === 'valor' && (anterior === 'numero' || anterior === 'valor')) {
      salida += '*';
    } else if (tipo === 'numero' && anterior === 'valor') {
      salida += '*';
    }

    salida += pieza;
    anterior = tipo;
    espacio = false;
  };

  const emitirIdentificador = (nombre) => {
    if (CONSTANTES.has(nombre) || FUNCIONES_CONOCIDAS.has(nombre)) {
      emitir(nombre, 'valor');
      return;
    }

    if (/^[A-Za-z]+$/.test(nombre) && nombre.length > 1) {
      const esProductoCanonico = [...nombre].every((letra) =>
        VARIABLES_CANONICAS.has(letra),
      );
      if (variables.size > 0 || esProductoCanonico) {
        for (const letra of nombre) emitir(letra, 'valor');
        return;
      }
    }

    emitir(nombre, 'valor');
  };

  const emitirLlamada = (nombre, contenido) => {
    if (
      nombre === 'ln' ||
      nombre === 'log' ||
      nombre === 'log10' ||
      FUNCIONES_CONOCIDAS.has(nombre)
    ) {
      emitir(normalizarLlamada(nombre, contenido, opciones), 'valor');
      return;
    }

    if (CONSTANTES.has(nombre)) {
      emitir(nombre + '*(' + normalizarFragmento(contenido, opciones) + ')', 'valor');
      return;
    }

    if (/^[A-Za-z]$/.test(nombre)) {
      emitir(nombre + '*(' + normalizarFragmento(contenido, opciones) + ')', 'valor');
      return;
    }

    const sufijo = buscarSufijoFuncion(nombre);
    if (sufijo) {
      emitirIdentificador(sufijo.prefijo);
      emitir(normalizarLlamada(sufijo.funcion, contenido, opciones), 'valor');
      return;
    }

    // En operaciones que trabajan respecto de una variable, un nombre de varias
    // letras que contiene esa variable se interpreta como producto: xy -> x*y.
    // Los nombres de funciones conocidas y los identificadores con dígitos o
    // guiones bajos se conservan como tales.
    if (
      variables.size > 0 &&
      /^[A-Za-z]+$/.test(nombre) &&
      [...nombre].some((letra) => variables.has(letra))
    ) {
      for (const letra of nombre) emitir(letra, 'valor');
      emitir('(' + normalizarFragmento(contenido, opciones) + ')', 'valor');
      return;
    }

    throw new Error(
      'Función no reconocida: "' +
        nombre +
        '". Revisa el nombre o usa una función admitida.',
    );
  };

  while (indice < texto.length) {
    const caracter = texto[indice];

    if (/\s/.test(caracter)) {
      espacio = true;
      indice += 1;
      continue;
    }

    if (/[0-9]/.test(caracter) || (caracter === '.' && /[0-9]/.test(texto[indice + 1] || ''))) {
      const fin = leerNumero(texto, indice);
      emitir(texto.slice(indice, fin), 'numero');
      indice = fin;
      continue;
    }

    if (/[A-Za-z_]/.test(caracter)) {
      let fin = indice + 1;
      while (fin < texto.length && /[A-Za-z0-9_]/.test(texto[fin])) fin += 1;

      const nombre = texto.slice(indice, fin);
      let siguiente = fin;
      while (siguiente < texto.length && /\s/.test(texto[siguiente])) siguiente += 1;

      if (texto[siguiente] === '(') {
        const llamada = extraerParentesis(texto, siguiente);
        emitirLlamada(nombre, llamada.contenido);
        indice = llamada.fin + 1;
        continue;
      }

      emitirIdentificador(nombre);
      indice = fin;
      continue;
    }

    if (caracter === '(') {
      const grupo = extraerParentesis(texto, indice);
      emitir('(' + normalizarFragmento(grupo.contenido, opciones) + ')', 'valor');
      indice = grupo.fin + 1;
      continue;
    }

    if ('+-*/^=<>'.includes(caracter)) {
      salida += caracter;
      anterior = null;
      espacio = false;
      indice += 1;
      continue;
    }

    if (caracter === '!' || caracter === '%') {
      salida += caracter;
      anterior = 'valor';
      espacio = false;
      indice += 1;
      continue;
    }

    if (caracter === ',' || caracter === ';') {
      salida += caracter;
      anterior = null;
      espacio = false;
      indice += 1;
      continue;
    }

    // Corchetes, llaves y otros signos admitidos se conservan sin introducir
    // multiplicaciones que puedan alterar su significado.
    salida += caracter;
    anterior = null;
    espacio = false;
    indice += 1;
  }

  return salida;
}

/**
 * Normaliza símbolos y multiplicación implícita antes de entregar una expresión
 * a Nerdamer.
 *
 * - 2x²       -> 2*x^2
 * - 2(x+3)    -> 2*(x+3)
 * - (x+1)(x-1)-> (x+1)*(x-1)
 * - 2sin(x)   -> 2*sin(x)
 * - xy        -> x*y (cuando la operación trabaja respecto de x o y)
 * - ln(x)     -> log(x) (logaritmo natural de Nerdamer)
 * - log(x)    -> log10(x) (logaritmo decimal de la aplicación)
 * - log(x,b)  -> log(x,b)
 *
 * Las variables de varias letras se conservan en operaciones generales
 * (simplificar, expandir, factorizar, muestrear) para no romper nombres como
 * "ab". En derivadas, integrales, límites y ecuaciones, donde se indica una
 * variable, las letras consecutivas se interpretan como producto.
 */
export function normalizarExpresionCas(texto, opciones = {}) {
  const entrada = normalizarSimbolos(String(texto ?? ''));
  if (entrada.trim() === '') return entrada;
  return normalizarFragmento(entrada, opciones);
}
