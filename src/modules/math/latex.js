import nerdamer from 'nerdamer';
import {
  esFuncionConocida,
  leerNotacionDerivada,
  normalizarSimbolos,
} from '../cas/normalizar.js';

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

const FUNCIONES_LOGARITMICAS = new Set(['ln', 'log', 'log10']);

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

  throw new Error('Falta cerrar un paréntesis en la conversión.');
}

function elegirPrefijoPlaceholders(texto) {
  let indice = 0;
  while (texto.includes('caslatex' + indice)) indice += 1;
  return 'caslatex' + indice;
}

function protegerLogaritmos(texto, prefijo) {
  let plantilla = '';
  let indice = 0;
  const llamadas = [];

  while (indice < texto.length) {
    const caracter = texto[indice];

    if (/[A-Za-z_]/.test(caracter)) {
      let finNombre = indice + 1;
      while (finNombre < texto.length && /[A-Za-z0-9_]/.test(texto[finNombre])) {
        finNombre += 1;
      }

      const nombre = texto.slice(indice, finNombre);
      let siguiente = finNombre;
      while (siguiente < texto.length && /\s/.test(texto[siguiente])) {
        siguiente += 1;
      }

      if (texto[siguiente] === '(' && FUNCIONES_LOGARITMICAS.has(nombre)) {
        const llamada = extraerParentesis(texto, siguiente);
        const marcador = prefijo + String(llamadas.length).padStart(4, '0');
        llamadas.push({ nombre, contenido: llamada.contenido });
        plantilla += marcador;
        indice = llamada.fin + 1;
        continue;
      }

      plantilla += nombre;
      indice = finNombre;
      continue;
    }

    plantilla += caracter;
    indice += 1;
  }

  return { plantilla, llamadas };
}

function renderizarLogaritmo(nombre, contenido) {
  const args = dividirArgumentos(contenido);
  const argumento = (texto) => convertirArgumentoCas(texto);

  if (nombre === 'ln') {
    if (args.length !== 1) return null;
    return '\\ln\\left(' + argumento(args[0]) + '\\right)';
  }

  if (nombre === 'log10') {
    if (args.length !== 1) return null;
    return '\\log_{10}\\left(' + argumento(args[0]) + '\\right)';
  }

  if (nombre === 'log') {
    if (args.length === 1) {
      return '\\log\\left(' + argumento(args[0]) + '\\right)';
    }
    if (args.length === 2) {
      return (
        '\\log_{' +
        argumento(args[1]) +
        '}\\left(' +
        argumento(args[0]) +
        '\\right)'
      );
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

  iniciaFactorImplicito() {
    const token = this.actual();
    if (token.tipo === 'numero' || token.tipo === 'identificador') return true;
    return token.tipo === 'operador' && token.valor === '(';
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
        latex += '\\cdot ' + this.unario();
      } else if (this.coincide('/')) {
        latex = '\\frac{' + latex + '}{' + this.unario() + '}';
      } else if (this.iniciaFactorImplicito()) {
        // La multiplicación implícita se muestra por yuxtaposición. No se
        // inserta ningún operador entre la función y su argumento porque la
        // función consume su propio paréntesis en primario().
        latex += this.unario();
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

      const siguiente = this.actual();
      const esLlamada =
        siguiente.tipo === 'operador' && siguiente.valor === '(';
      const esFuncion =
        FUNCIONES_CIENTIFICAS.has(token.valor) ||
        token.valor === 'sqrt' ||
        token.valor === 'abs' ||
        token.valor === 'root';

      if (esLlamada && esFuncion) {
        this.avanzar();
        return this.argumentoFuncion(token.valor);
      }

      // Un nombre desconocido seguido de paréntesis sigue siendo una función
      // no reconocida. Un nombre suelto se conserva como variable completa:
      // 3ab no se divide en 3*a*b.
      if (esLlamada) {
        throw new Error('Función no reconocida en la conversión.');
      }

      return token.valor.length === 1
        ? token.valor
        : '\\mathrm{' + token.valor + '}';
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
  const entrada = normalizarSimbolos(textoSeguro(texto));
  if (!entrada || entrada.length > 500) return null;

  try {
    const tokens = tokenizarCientifico(entrada);
    const latex = new ConvertidorCientifico(tokens, textoSeguro(modo).toUpperCase()).parsear();
    return validarLatex(latex);
  } catch {
    return null;
  }
}

const FUNCIONES_ESTRUCTURADAS = new Set([
  ...FUNCIONES_CIENTIFICAS.keys(),
  'log10',
  'sqrt',
  'abs',
  'root',
]);

const CONSTANTES_ESTRUCTURADAS = new Set(['pi', 'e', 'i']);

function tokenizarEstructurado(texto) {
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

    if (/[A-Za-z_]/.test(caracter)) {
      let finNombre = indice + 1;
      while (finNombre < texto.length && /[A-Za-z0-9_]/.test(texto[finNombre])) {
        finNombre += 1;
      }
      tokens.push({ tipo: 'identificador', valor: texto.slice(indice, finNombre) });
      indice = finNombre;
      continue;
    }

    if ('+-*/^!%(),=;[]{}'.includes(caracter)) {
      tokens.push({ tipo: 'operador', valor: caracter });
      indice += 1;
      continue;
    }

    throw new Error('Carácter no permitido en la conversión.');
  }

  tokens.push({ tipo: 'fin', valor: '' });
  return tokens;
}

function identificadorEstructurado(nombre) {
  if (nombre === 'pi') return '\\pi';
  if (nombre === 'e') return 'e';
  if (nombre === 'i') return 'i';
  if (nombre.length === 1) return nombre;

  const seguro = nombre.replace(/[^A-Za-z0-9_]/g, '').replace(/_/g, '\\_');
  return seguro ? '\\mathrm{' + seguro + '}' : nombre;
}

function renderizarFuncionEstructurada(nombre, args) {
  if (nombre === 'sqrt') {
    if (args.length !== 1) return null;
    return '\\sqrt{' + args[0] + '}';
  }

  if (nombre === 'abs') {
    if (args.length !== 1) return null;
    return '\\left|' + args[0] + '\\right|';
  }

  if (nombre === 'root') {
    if (args.length !== 2) return null;
    return '\\sqrt[' + args[0] + ']{' + args[1] + '}';
  }

  if (nombre === 'log10') {
    if (args.length !== 1) return null;
    return '\\log_{10}\\left(' + args[0] + '\\right)';
  }

  if (nombre === 'log') {
    if (args.length === 1) return '\\log\\left(' + args[0] + '\\right)';
    if (args.length === 2) {
      return '\\log_{' + args[1] + '}\\left(' + args[0] + '\\right)';
    }
    return null;
  }

  const macro = FUNCIONES_CIENTIFICAS.get(nombre);
  if (!macro || args.length !== 1) return null;
  return macro + '\\left(' + args[0] + '\\right)';
}

class ConvertidorEstructuradoCas {
  constructor(tokens) {
    this.tokens = tokens;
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

  iniciaFactorImplicito() {
    const token = this.actual();
    if (token.tipo === 'numero' || token.tipo === 'identificador') return true;
    return token.tipo === 'operador' && token.valor === '(';
  }

  esperarCierre() {
    if (!this.coincide(')')) throw new Error('Falta cerrar un paréntesis.');
  }

  parsear() {
    if (this.actual().tipo === 'fin') throw new Error('Expresión vacía.');
    const latex = this.igualdad();
    if (this.actual().tipo !== 'fin') throw new Error('Expresión incompleta.');
    return latex;
  }

  igualdad() {
    let latex = this.expresion();
    while (this.coincide('=')) {
      latex += '=' + this.expresion();
    }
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
        latex += '\\cdot ' + this.unario();
      } else if (this.coincide('/')) {
        latex = '\\frac{' + latex + '}{' + this.unario() + '}';
      } else if (this.iniciaFactorImplicito()) {
        latex += this.unario();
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
      return base + '^{' + this.unario() + '}';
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

  llamadaFuncion(nombre) {
    const args = [];

    if (!this.coincide(')')) {
      do {
        args.push(this.expresion());
      } while (this.coincide(','));
      this.esperarCierre();
    }

    const render = renderizarFuncionEstructurada(nombre, args);
    if (!render) throw new Error('No se pudo convertir la función.');
    return render;
  }

  primario() {
    const token = this.actual();

    if (token.tipo === 'numero') {
      this.avanzar();
      return numeroLatex(token.valor);
    }

    if (token.tipo === 'identificador') {
      this.avanzar();
      const nombre = token.valor;
      const siguiente = this.actual();
      const esLlamada =
        siguiente.tipo === 'operador' && siguiente.valor === '(';

      if (esLlamada && FUNCIONES_ESTRUCTURADAS.has(nombre)) {
        this.avanzar();
        return this.llamadaFuncion(nombre);
      }

      const esVariableSimple = nombre.length === 1 && !esFuncionConocida(nombre);
      const esConstante = CONSTANTES_ESTRUCTURADAS.has(nombre);

      // Las funciones conocidas por Nerdamer que no tienen una representación
      // propia se dejan a Nerdamer. Las variables simples y las constantes
      // pueden multiplicarse implícitamente: x(x+1), pi(x+1).
      if (esLlamada && !esVariableSimple && !esConstante) {
        throw new Error('Función no reconocida en la conversión.');
      }

      return identificadorEstructurado(nombre);
    }

    if (this.coincide('(')) {
      const latex = this.igualdad();
      this.esperarCierre();
      return '\\left(' + latex + '\\right)';
    }

    throw new Error('Expresión incompleta en la conversión.');
  }
}

function esRaizCuadradaAislada(texto) {
  const limpio = textoSeguro(texto);
  if (!/^sqrt\s*\(/i.test(limpio)) return false;

  try {
    return extraerParentesis(limpio, limpio.indexOf('(')).fin === limpio.length - 1;
  } catch {
    return false;
  }
}

function convertirEntradaEstructurada(texto) {
  const entrada = textoSeguro(texto);
  if (!entrada || esRaizCuadradaAislada(entrada)) return null;

  try {
    const tokens = tokenizarEstructurado(entrada);
    return validarLatex(new ConvertidorEstructuradoCas(tokens).parsear());
  } catch {
    return null;
  }
}

function entradaCasSegura(texto) {
  const entrada = normalizarSimbolos(textoSeguro(texto));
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

function naturalizarProductos(latex) {
  let salida = String(latex);

  const implicitos = [
    /\s*\\cdot\s*(?=\\left\()/g,
    /\s*\\cdot\s*(?=\\left\|)/g,
    /\s*\\cdot\s*(?=\\(?:sin|cos|tan|arcsin|arccos|arctan|log|ln|exp|sqrt|pi)\b)/g,
    /\s*\\cdot\s*(?=\\frac\{)/g,
    /\s*\\cdot\s*(?=\\mathrm\{)/g,
    /\s*\\cdot\s*(?=[A-Za-z]{2,}(?![A-Za-z0-9_]))/g,
  ];

  for (const patron of implicitos) {
    salida = salida.replace(patron, '');
  }

  return salida;
}

function latexDeNerdamer(valor) {
  try {
    if (valor && typeof valor.toTeX === 'function') {
      const latex = validarLatex(valor.toTeX());
      // Nerdamer representa su logaritmo natural como \mathrm{log}.
      // En la aplicación se muestra como \ln para no confundirlo con log decimal.
      return latex
        ? validarLatex(
            naturalizarProductos(latex.replace(/\\mathrm\{log\}/g, '\\ln')),
          )
        : null;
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
    const prefijo = elegirPrefijoPlaceholders(entrada);
    const { plantilla, llamadas } = protegerLogaritmos(entrada, prefijo);
    const latexBase = latexDeNerdamer(nerdamer(plantilla));
    if (!latexBase) return null;
    if (llamadas.length === 0) return latexBase;

    let latex = latexBase;
    llamadas.forEach((llamada, indice) => {
      const render = renderizarLogaritmo(llamada.nombre, llamada.contenido);
      if (!render) throw new Error('No se pudo convertir el logaritmo.');
      const marcador = prefijo + String(indice).padStart(4, '0');
      latex = latex.split(marcador).join(render);
    });
    return validarLatex(latex);
  } catch {
    return null;
  }
}

function convertirArgumentoCas(texto) {
  return (
    convertirCas(texto) ||
    convertirEntradaEstructurada(texto) ||
    '\\text{' + textoSeguro(texto).replace(/[\\{}]/g, '') + '}'
  );
}

export function convertirEntradaCas(texto) {
  const entrada = entradaCasSegura(texto);
  if (!entrada) return null;

  const notacionDerivada = leerNotacionDerivada(entrada);
  if (notacionDerivada) {
    const variable =
      textoSeguro(notacionDerivada.variable).replace(/[^A-Za-z0-9_]/g, '') || 'x';
    return (
      '\\frac{d}{d' +
      variable +
      '}\\left(' +
      convertirArgumentoCas(notacionDerivada.expresion) +
      '\\right)'
    );
  }

  const llamada = leerLlamada(entrada);
  if (!llamada) {
    return (
      convertirEntradaEstructurada(entrada) ||
      convertirCas(entrada) ||
      '\\text{' + entrada.replace(/[\\{}]/g, '') + '}'
    );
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

function datosMuestra(resultado) {
  if (Array.isArray(resultado)) return resultado;
  if (Array.isArray(resultado?.valores)) return resultado.valores;
  return null;
}

function formatearValoresMuestra(valores) {
  const numeros = [];
  for (const valor of valores) {
    const numero = Number(valor);
    if (!Number.isFinite(numero)) return null;
    numeros.push(String(numero));
  }
  return numeros.length ? '\\left(' + numeros.join(',\\ ') + '\\right)' : null;
}

function listaNumerica(texto) {
  const partes = textoSeguro(texto)
    .split(',')
    .map((parte) => parte.trim())
    .filter(Boolean);

  if (partes.length < 2) return null;

  const numeros = [];
  for (const parte of partes) {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(parte)) {
      return null;
    }
    const numero = Number(parte);
    if (!Number.isFinite(numero)) return null;
    numeros.push(String(numero));
  }

  return '\\left(' + numeros.join(',\\ ') + '\\right)';
}

function convertirSolucionSistema(texto) {
  const limpio = textoSeguro(texto);
  if (!limpio.startsWith('[') || !limpio.endsWith(']')) return null;

  const tuplas = dividirArgumentos(limpio.slice(1, -1));
  if (tuplas.length === 0) return null;

  const partes = [];
  for (const tupla of tuplas) {
    const bloque = tupla.trim();
    if (!bloque.startsWith('{') || !bloque.endsWith('}')) return null;

    const asignaciones = dividirArgumentos(bloque.slice(1, -1));
    if (asignaciones.length === 0) return null;

    for (const asignacion of asignaciones) {
      const coincidencia = /^[A-Za-z_][A-Za-z0-9_]*\s*=>\s*(.+)$/.exec(asignacion);
      if (!coincidencia) return null;

      const valorLatex = convertirCas(coincidencia[1]);
      if (!valorLatex) return null;
      partes.push(valorLatex);
    }
  }

  return partes.length ? validarLatex(partes.join(',\\ ')) : null;
}

export function convertirResultadoCas(texto, resultado, operacion) {
  const valores = datosMuestra(resultado);
  if (valores && (operacion === 'samples' || Array.isArray(resultado))) {
    const muestra = formatearValoresMuestra(valores);
    if (muestra) return muestra;
  }

  const directo = latexDeNerdamer(resultado);
  if (directo) return directo;

  const lista = listaNumerica(texto);
  if (lista) return lista;

  const sistema = convertirSolucionSistema(texto);
  if (sistema) return sistema;

  return convertirCas(texto);
}
