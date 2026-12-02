import nerdamer from 'nerdamer';
import { esFuncionConocida } from './normalizar.js';

// Constantes que no se sustituyen como variables libres.
const CONSTANTES = new Set(['pi', 'e', 'i']);

// La tangente tiene polos en pi/2 + k*pi. Se usa una tolerancia numérica
// pequeña porque los valores de muestra llegan como números de coma flotante.
const TOLERANCIA_POLO_TAN = 1e-12;

class ErrorSintaxisDominio extends Error {}

function leerNumero(texto, inicio) {
  let indice = inicio + 1;
  while (indice < texto.length && /[0-9.]/.test(texto[indice])) indice += 1;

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

function tokenizar(texto) {
  const tokens = [];
  let indice = 0;

  while (indice < texto.length) {
    const caracter = texto[indice];

    if (/\s/.test(caracter)) {
      indice += 1;
      continue;
    }

    if (/[0-9.]/.test(caracter)) {
      const fin = leerNumero(texto, indice);
      tokens.push({ tipo: 'numero', valor: texto.slice(indice, fin) });
      indice = fin;
      continue;
    }

    if (/[A-Za-z_]/.test(caracter)) {
      const fin = leerIdentificador(texto, indice);
      tokens.push({ tipo: 'identificador', valor: texto.slice(indice, fin) });
      indice = fin;
      continue;
    }

    if ('+-*/^!(),'.includes(caracter)) {
      tokens.push({ tipo: caracter, valor: caracter });
      indice += 1;
      continue;
    }

    throw new ErrorSintaxisDominio('Carácter no analizable: ' + caracter);
  }

  tokens.push({ tipo: 'fin', valor: '' });
  return tokens;
}

class Analizador {
  constructor(tokens) {
    this.tokens = tokens;
    this.posicion = 0;
  }

  actual() {
    return this.tokens[this.posicion];
  }

  es(tipo) {
    return this.actual().tipo === tipo;
  }

  consumir(tipo) {
    if (!this.es(tipo)) {
      throw new ErrorSintaxisDominio('Se esperaba ' + tipo + '.');
    }
    this.posicion += 1;
    return this.tokens[this.posicion - 1];
  }

  analizar() {
    const nodo = this.parsearSuma();
    this.consumir('fin');
    return nodo;
  }

  parsearSuma() {
    let nodo = this.parsearMultiplicacion();

    while (this.es('+') || this.es('-')) {
      const operador = this.actual().tipo;
      this.posicion += 1;
      const derecho = this.parsearMultiplicacion();
      nodo = { tipo: 'binaria', op: operador, izquierda: nodo, derecha: derecho };
    }

    return nodo;
  }

  comienzaPrimario() {
    const tipo = this.actual().tipo;
    return tipo === 'numero' || tipo === 'identificador' || tipo === '(';
  }

  parsearMultiplicacion() {
    let nodo = this.parsearUnario();

    while (true) {
      if (this.es('*') || this.es('/')) {
        const operador = this.actual().tipo;
        this.posicion += 1;
        const derecho = this.parsearUnario();
        nodo = { tipo: 'binaria', op: operador, izquierda: nodo, derecha: derecho };
        continue;
      }

      // Multiplicación implícita: 2x, x(x+1), (x+1)(x-1), 2pi.
      if (this.comienzaPrimario()) {
        const derecho = this.parsearUnario();
        nodo = { tipo: 'binaria', op: '*', izquierda: nodo, derecha: derecho };
        continue;
      }

      break;
    }

    return nodo;
  }

  parsearUnario() {
    if (this.es('+') || this.es('-')) {
      const operador = this.actual().tipo;
      this.posicion += 1;
      return { tipo: 'unaria', op: operador, argumento: this.parsearUnario() };
    }

    return this.parsearPotencia();
  }

  parsearPotencia() {
    let nodo = this.parsearPostfijo();

    if (this.es('^')) {
      this.posicion += 1;
      const derecho = this.parsearUnario();
      nodo = { tipo: 'binaria', op: '^', izquierda: nodo, derecha: derecho };
    }

    return nodo;
  }

  parsearPostfijo() {
    let nodo = this.parsearPrimario();

    while (this.es('!')) {
      this.posicion += 1;
      nodo = { tipo: 'factorial', argumento: nodo };
    }

    return nodo;
  }

  parsearPrimario() {
    const token = this.actual();

    if (token.tipo === 'numero') {
      this.posicion += 1;
      return { tipo: 'numero', texto: token.valor };
    }

    if (token.tipo === 'identificador') {
      this.posicion += 1;

      if (
        this.es('(') &&
        esFuncionConocida(token.valor) &&
        !CONSTANTES.has(token.valor)
      ) {
        return this.parsearFuncion(token.valor);
      }

      if (CONSTANTES.has(token.valor)) {
        return { tipo: 'constante', nombre: token.valor };
      }

      return { tipo: 'variable', nombre: token.valor };
    }

    if (token.tipo === '(') {
      this.posicion += 1;
      const nodo = this.parsearSuma();
      this.consumir(')');
      return nodo;
    }

    throw new ErrorSintaxisDominio('Expresión incompleta.');
  }

  parsearFuncion(nombre) {
    this.consumir('(');
    const argumentos = [];

    if (!this.es(')')) {
      argumentos.push(this.parsearSuma());
      while (this.es(',')) {
        this.posicion += 1;
        argumentos.push(this.parsearSuma());
      }
    }

    this.consumir(')');
    return { tipo: 'funcion', nombre, argumentos };
  }
}

function textoDeNodo(nodo) {
  switch (nodo.tipo) {
    case 'numero':
      return nodo.texto;
    case 'variable':
    case 'constante':
      return nodo.nombre;
    case 'unaria':
      return '(' + nodo.op + textoDeNodo(nodo.argumento) + ')';
    case 'binaria':
      return (
        '(' +
        textoDeNodo(nodo.izquierda) +
        nodo.op +
        textoDeNodo(nodo.derecha) +
        ')'
      );
    case 'funcion':
      return (
        nodo.nombre +
        '(' +
        nodo.argumentos.map(textoDeNodo).join(',') +
        ')'
      );
    case 'factorial':
      return '(' + textoDeNodo(nodo.argumento) + ')!';
    default:
      throw new ErrorSintaxisDominio('Nodo desconocido.');
  }
}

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

function numeroDe(valor) {
  if (typeof valor === 'number') return valor;

  try {
    const directo = Number(valor.valueOf());
    if (Number.isFinite(directo)) return directo;
  } catch (error) {
    // Se intenta la representación textual.
  }

  try {
    const texto = typeof valor.text === 'function' ? valor.text() : String(valor);
    return Number(texto.replace(/\s/g, ''));
  } catch (error) {
    return NaN;
  }
}

function valorDeNodo(nodo, variable, valor) {
  try {
    const texto = textoDeNodo(nodo);
    const sustituido = variable
      ? sustituirIdentificador(texto, variable, '(' + String(valor) + ')')
      : texto;
    const evaluado = nerdamer(sustituido).evaluate();
    const numero = numeroDe(evaluado);
    return Number.isFinite(numero) ? numero : null;
  } catch (error) {
    return null;
  }
}

// Devuelve el denominador de la fracción irreducible que mejor representa un
// exponente constante. Se usa para reconocer raíces pares como x^(1/2).
function denominadorRacional(valor) {
  if (!Number.isFinite(valor) || Number.isInteger(valor)) return null;

  const objetivo = Math.abs(valor);
  let h0 = 0;
  let h1 = 1;
  let k0 = 1;
  let k1 = 0;
  let resto = objetivo;

  for (let iteracion = 0; iteracion < 32; iteracion += 1) {
    const entero = Math.floor(resto);
    const h2 = entero * h1 + h0;
    const k2 = entero * k1 + k0;

    if (k2 > 64) return null;

    if (
      k2 > 0 &&
      Math.abs(objetivo - h2 / k2) <= 1e-12 * Math.max(1, objetivo)
    ) {
      return k2;
    }

    h0 = h1;
    h1 = h2;
    k0 = k1;
    k1 = k2;

    const fraccion = resto - entero;
    if (fraccion < 1e-15) return null;
    resto = 1 / fraccion;
  }

  return null;
}

function revisarFuncion(nodo, variable, valor) {
  const primero = nodo.argumentos[0];

  if (nodo.nombre === 'log' || nodo.nombre === 'ln' || nodo.nombre === 'log10') {
    if (!primero) return null;
    const argumento = valorDeNodo(primero, variable, valor);
    if (argumento !== null && !(argumento > 0)) {
      return 'El argumento del logaritmo no es positivo';
    }
  }

  if (nodo.nombre === 'sqrt') {
    if (!primero) return null;
    const radicando = valorDeNodo(primero, variable, valor);
    if (radicando !== null && radicando < 0) {
      return 'El radicando de una raíz par es negativo';
    }
  }

  if (nodo.nombre === 'nthroot') {
    if (!primero || nodo.argumentos.length < 2) return null;
    const indice = valorDeNodo(nodo.argumentos[1], variable, valor);
    if (
      indice !== null &&
      Number.isInteger(indice) &&
      Math.abs(indice) % 2 === 0
    ) {
      const radicando = valorDeNodo(primero, variable, valor);
      if (radicando !== null && radicando < 0) {
        return 'El radicando de una raíz par es negativo';
      }
    }
  }

  if (nodo.nombre === 'tan') {
    if (!primero) return null;
    const argumento = valorDeNodo(primero, variable, valor);
    if (
      argumento !== null &&
      Number.isFinite(argumento) &&
      Math.abs(Math.cos(argumento)) <= TOLERANCIA_POLO_TAN
    ) {
      return 'La tangente no está definida en un polo';
    }
  }

  return null;
}

function revisarNodo(nodo, variable, valor) {
  switch (nodo.tipo) {
    case 'binaria': {
      if (nodo.op === '/') {
        const denominador = valorDeNodo(nodo.derecha, variable, valor);
        if (denominador === 0) {
          return 'El denominador se anula';
        }
      }

      if (nodo.op === '^') {
        const base = valorDeNodo(nodo.izquierda, variable, valor);
        const exponente = valorDeNodo(nodo.derecha, variable, valor);

        if (exponente !== null) {
          if (exponente < 0 && base === 0) {
            return 'La base de una potencia negativa es cero';
          }

          if (!Number.isInteger(exponente)) {
            const denominador = denominadorRacional(exponente);
            if (denominador !== null && denominador % 2 === 0) {
              if (base !== null && base < 0) {
                return 'El radicando de una raíz par es negativo';
              }
            }
          }
        }
      }

      return (
        revisarNodo(nodo.izquierda, variable, valor) ||
        revisarNodo(nodo.derecha, variable, valor)
      );
    }

    case 'unaria':
    case 'factorial':
      return revisarNodo(nodo.argumento, variable, valor);

    case 'funcion': {
      const motivo = revisarFuncion(nodo, variable, valor);
      if (motivo) return motivo;

      for (const argumento of nodo.argumentos) {
        const fallo = revisarNodo(argumento, variable, valor);
        if (fallo) return fallo;
      }

      return null;
    }

    default:
      return null;
  }
}

/**
 * Analiza la estructura de una expresión normalizada antes de que Nerdamer la
 * simplifique. Devuelve null si la sintaxis no puede analizarse; en ese caso se
 * conserva la validación numérica de A3.1 como respaldo.
 */
export function prepararDominio(expresion) {
  try {
    return new Analizador(tokenizar(String(expresion ?? ''))).analizar();
  } catch (error) {
    return null;
  }
}

/**
 * Devuelve el primer motivo de dominio incumplido para una muestra, o null si
 * las reglas implementadas no detectan ninguna restricción.
 */
export function buscarFalloDominio(ast, variable, valor) {
  try {
    return revisarNodo(ast, variable, valor);
  } catch (error) {
    return null;
  }
}
