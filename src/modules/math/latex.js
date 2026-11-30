import nerdamer from 'nerdamer';

const LONGITUD_MAXIMA_ENTRADA = 2000;
const LONGITUD_MAXIMA_LATEX = 4000;

const COMANDOS_PROHIBIDOS =
  /\\(?:def|newcommand|renewcommand|input|include|write|csname|expandafter|catcode|let|futurelet|immediate|openin|openout|special)\b/i;

const FUNCIONES_CIENTIFICAS = new Map([
  ['sin', '\\sin'],
  ['cos', '\\cos'],
  ['tan', '\\tan'],
  ['asin', '\\arcsin'],
  ['acos', '\\arccos'],
  ['atan', '\\arctan'],
  ['log', '\\log'],
  ['ln', '\\ln'],
  ['exp', '\\exp'],
]);

const OPERACIONES_CAS = new Set([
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
]);

const ETIQUETAS_OPERACION = new Map([
  ['notation', '\\operatorname{calcular}'],
  ['simplify', '\\operatorname{simplificar}'],
  ['expand', '\\operatorname{expandir}'],
  ['factor', '\\operatorname{factorizar}'],
  ['solve', '\\operatorname{resolver}'],
  ['solveeqs', '\\operatorname{sistema}'],
  ['evaluate', '\\operatorname{evaluar}'],
  ['samples', '\\operatorname{valores}'],
]);

function textoSeguro(valor) {
  return String(valor ?? '').trim();
}

function validarLatex(latex) {
  const resultado = textoSeguro(latex);
  if (!resultado || resultado.length > LONGITUD_MAXIMA_LATEX) return null;
  if (COMANDOS_PROHIBIDOS.test(resultado)) return null;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(resultado)) return null;
  return resultado;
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

  if (actual.trim()) partes.push(actual.trim());
  return partes;
}

function leerLlamada(texto) {
  const limpio = textoSeguro(texto);
  const nombres = [...OPERACIONES_CAS].sort((a, b) => b.length - a.length);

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
        if (resto) return null;
        return {
          nombre,
          args: dividirArgumentos(limpio.slice(nombre.length + 1, indice)),
        };
      }
    }
  }

  return null;
}

function tokenizarCientifico(texto) {
  const tokens = [];
  let indice = 0;

  while (indice < texto.length) {
    const caracter = texto[indice];

    if (/\s/.test(caracter)) {
      indice += 1;
      continue;
    }

    if (/\d/.test(caracter) || (caracter === '.' && /\d/.test(texto[indice + 1] || ''))) {
      let numero = '';
      while (/\d/.test(texto[indice] || '')) {
        numero += texto[indice];
        indice += 1;
      }
      if (texto[indice] === '.') {
        numero += texto[indice];
        indice += 1;
        while (/\d/.test(texto[indice] || '')) {
          numero += texto[indice];
          indice += 1;
        }
      }
      if (texto[indice] === 'e' || texto[indice] === 'E') {
        let siguiente = indice + 1;
        if (texto[siguiente] === '+' || texto[siguiente] === '-') siguiente += 1;
        if (/\d/.test(texto[siguiente] || '')) {
          while (/\d/.test(texto[siguiente] || '')) siguiente += 1;
          numero += texto.slice(indice, siguiente);
          indice = siguiente;
        }
      }
      tokens.push({ tipo: 'numero', valor: numero });
      continue;
    }

    if (caracter === 'π') {
      tokens.push({ tipo: 'identificador', valor: 'pi' });
      indice += 1;
      continue;
    }

    if (/[a-zA-Z]/.test(caracter)) {
      let nombre = '';
      while (/[a-zA-Z]/.test(texto[indice] || '')) {
        nombre += texto[indice];
        indice += 1;
      }
      tokens.push({ tipo: 'identificador', valor: nombre.toLowerCase() });
      continue;
    }

    if ('+-*/^!%(),'.includes(caracter)) {
      tokens.push({ tipo: 'operador', valor: caracter });
      indice += 1;
      continue;
    }

    throw new Error('Carácter no permitido en la conversión.');
  }

  tokens.push({ tipo: 'fin', valor: '' });
  return tokens;
}

function numeroLatex(texto) {
  const coincidencia = /^(-?\d+(?:\.\d+)?)[eE]([+-]?\d+)$/.exec(texto);
  if (!coincidencia) return texto;
  return coincidencia[1] + '\\times10^{' + coincidencia[2] + '}';
}

class ConvertidorCientifico {
  constructor(tokens, modo) {
    this.tokens = tokens;
    this.modo = modo;
    this.posicion = 0;
  }

  actual() {
    return this.tokens[this.posicion];
  }

  avanzar() {
    const token = this.tokens[this.posicion];
    this.posicion += 1;
    return token;
  }

  coincide(valor) {
    const token = this.actual();
    if (token.tipo === 'operador' && token.valor === valor) {
      this.posicion += 1;
      return true;
    }
    return false;
  }

  esperarCierre() {
    if (!this.coincide(')')) throw new Error('Falta cerrar un paréntesis.');
  }

  parsear() {
    if (this.actual().tipo === 'fin') throw new Error('Expresión vacía.');
    const latex = this.expresion();
    if (this.actual().tipo !== 'fin') throw new Error('Expresión incompleta.');
    return latex;
  }

  expresion() {
    let latex = this.termino();
    while (true) {
      if (this.coincide('+')) {
        latex += '+' + this.termino();
      } else if (this.coincide('-')) {
        latex += '-' + this.termino();
      } else {
        return latex;
      }
    }
  }

  termino() {
    let latex = this.unario();
    while (true) {
      if (this.coincide('*')) {
        latex += '\\cdot' + this.unario();
      } else if (this.coincide('/')) {
        latex = '\\frac{' + latex + '}{' + this.unario() + '}';
      } else {
        return latex;
      }
    }
  }

  unario() {
    if (this.coincide('+')) return this.unario();
    if (this.coincide('-')) return '-' + this.unario();
    return this.potencia();
  }

  potencia() {
    const base = this.postfijo();
    if (this.coincide('^')) {
      return '{' + base + '}^{' + this.unario() + '}';
    }
    return base;
  }

  postfijo() {
    let latex = this.primario();
    while (true) {
      if (this.coincide('!')) {
        latex += '!';
      } else if (this.coincide('%')) {
        latex += '\\%';
      } else {
        return latex;
      }
    }
  }

  argumentoFuncion(nombre) {
    const primero = this.expresion();
    if (nombre === 'root') {
      if (!this.coincide(',')) throw new Error('root necesita dos argumentos.');
      const radicando = this.expresion();
      this.esperarCierre();
      return '\\sqrt[' + primero + ']{' + radicando + '}';
    }

    this.esperarCierre();

    if (nombre === 'sqrt') return '\\sqrt{' + primero + '}';
    if (nombre === 'abs') return '\\left|' + primero + '\\right|';

    const macro = FUNCIONES_CIENTIFICAS.get(nombre);
    if (!macro) throw new Error('Función no reconocida en la conversión.');
    const sufijo =
      this.modo === 'DEG' && ['sin', 'cos', 'tan'].includes(nombre) ? '^\\circ' : '';
    return macro + '\\left(' + primero + sufijo + '\\right)';
  }

  primario() {
    const token = this.actual();

    if (token.tipo === 'numero') {
      this.avanzar();
      return numeroLatex(token.valor);
    }

    if (token.tipo === 'identificador') {
      this.avanzar();
      if (token.valor === 'pi') return '\\pi';
      if (token.valor === 'e') return 'e';
      if (!this.coincide('(')) throw new Error('Falta "(" después de la función.');
      return this.argumentoFuncion(token.valor);
    }

    if (this.coincide('(')) {
      const latex = this.expresion();
      this.esperarCierre();
      return '\\left(' + latex + '\\right)';
    }

    throw new Error('Expresión incompleta en la conversión.');
  }
}

export function convertirCientifico(texto, modo = 'DEG') {
  const entrada = textoSeguro(texto);
  if (!entrada || entrada.length > 500) return null;

  try {
    const tokens = tokenizarCientifico(entrada);
    const latex = new ConvertidorCientifico(tokens, textoSeguro(modo).toUpperCase()).parsear();
    return validarLatex(latex);
  } catch {
    return null;
  }
}

function entradaCasSegura(texto) {
  const entrada = textoSeguro(texto);
  if (!entrada || entrada.length > LONGITUD_MAXIMA_ENTRADA) return null;
  if (!/^[A-Za-z0-9\s+\-*/^=(),;._![\]{}]+$/.test(entrada)) return null;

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
  const minusculas = entrada.toLowerCase();
  if (prohibidas.some((palabra) => minusculas.includes(palabra))) return null;
  return entrada;
}

function latexDeNerdamer(valor) {
  try {
    if (valor && typeof valor.toTeX === 'function') {
      return validarLatex(valor.toTeX());
    }
    if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
    if (typeof valor === 'string') return convertirCas(valor);
    if (Array.isArray(valor?.elements)) {
      const partes = valor.elements.map(latexDeNerdamer).filter(Boolean);
      return partes.length ? partes.join(',\\ ') : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function convertirCas(texto) {
  const entrada = entradaCasSegura(texto);
  if (!entrada) return null;

  try {
    return latexDeNerdamer(nerdamer(entrada));
  } catch {
    return null;
  }
}

function convertirArgumentoCas(texto) {
  return convertirCas(texto) || '\\text{' + textoSeguro(texto).replace(/[\\{}]/g, '') + '}';
}

export function convertirEntradaCas(texto) {
  const entrada = entradaCasSegura(texto);
  if (!entrada) return null;

  const llamada = leerLlamada(entrada);
  if (!llamada) {
    return convertirCas(entrada) || '\\text{' + entrada.replace(/[\\{}]/g, '') + '}';
  }

  const args = llamada.args;
  const principal = convertirArgumentoCas(args[0] ?? '');

  switch (llamada.nombre) {
    case 'diff':
      return (
        '\\frac{d}{d' +
        textoSeguro(args[1] || 'x').replace(/[^A-Za-z]/g, '') +
        '}\\left(' +
        principal +
        '\\right)'
      );

    case 'integrate':
      return (
        '\\int ' +
        principal +
        '\\,d' +
        textoSeguro(args[1] || 'x').replace(/[^A-Za-z]/g, '')
      );

    case 'defint':
      return (
        '\\int_{' +
        convertirArgumentoCas(args[2] ?? '0') +
        '}^{' +
        convertirArgumentoCas(args[3] ?? '1') +
        '}' +
        principal +
        '\\,d' +
        textoSeguro(args[1] || 'x').replace(/[^A-Za-z]/g, '')
      );

    case 'limit':
      return (
        '\\lim_{' +
        textoSeguro(args[1] || 'x').replace(/[^A-Za-z]/g, '') +
        '\\to' +
        convertirArgumentoCas(args[2] ?? '0') +
        '}\\left(' +
        principal +
        '\\right)'
      );

    case 'solveeqs': {
      const ecuaciones = args[0]
        .split(';')
        .map((ecuacion) => convertirArgumentoCas(ecuacion))
        .join('\\\\');
      return '\\begin{cases}' + ecuaciones + '\\end{cases}';
    }

    default: {
      const etiqueta = ETIQUETAS_OPERACION.get(llamada.nombre) || '\\operatorname{calcular}';
      return etiqueta + '\\left(' + args.map(convertirArgumentoCas).join(',\\ ') + '\\right)';
    }
  }
}

export function convertirResultadoCientifico(texto) {
  const resultado = textoSeguro(texto);
  if (!resultado || resultado === '—') return null;
  if (resultado.length > 200) return null;
  return validarLatex(numeroLatex(resultado));
}

export function convertirResultadoCas(texto, resultado, operacion) {
  if (operacion === 'samples' && Array.isArray(resultado?.valores)) {
    const valores = resultado.valores
      .map((valor) => (Number.isFinite(Number(valor)) ? String(Number(valor)) : null))
      .filter(Boolean);
    return valores.length ? '\\left(' + valores.join(',\\ ') + '\\right)' : null;
  }

  const directo = latexDeNerdamer(resultado);
  if (directo) return directo;

  return convertirCas(texto);
}
