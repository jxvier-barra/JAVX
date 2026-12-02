const LONGITUD_MAXIMA = 500;
const MODOS_VALIDOS = new Set(['DEG', 'RAD']);
const TOLERANCIA_CERO = 1e-12;

function aRadianes(valor, modo) {
  return modo === 'DEG' ? (valor * Math.PI) / 180 : valor;
}

function desdeRadianes(valor, modo) {
  return modo === 'DEG' ? (valor * 180) / Math.PI : valor;
}

function verificarDominio(valor, mensaje) {
  if (!Number.isFinite(valor)) {
    throw new Error(mensaje);
  }
  return valor;
}

function raizCuadrada(valor) {
  if (valor < 0) {
    throw new Error('La raíz cuadrada solo admite valores mayores o iguales que cero.');
  }
  return Math.sqrt(valor);
}

function raizEnesima(indice, radicando) {
  if (!Number.isInteger(indice)) {
    throw new Error('El índice de la raíz debe ser un número entero.');
  }
  if (indice === 0) {
    throw new Error('El índice de la raíz no puede ser cero.');
  }
  if (radicando < 0 && indice % 2 === 0) {
    throw new Error('La raíz de índice par requiere un radicando no negativo.');
  }
  if (radicando < 0) {
    return -Math.pow(-radicando, 1 / indice);
  }
  return Math.pow(radicando, 1 / indice);
}

function factorialEntero(valor) {
  if (!Number.isInteger(valor) || valor < 0) {
    throw new Error('El factorial solo admite números enteros no negativos.');
  }
  if (valor > 170) {
    throw new Error('El factorial es demasiado grande para mostrarse con precisión.');
  }

  let resultado = 1;
  for (let numero = 2; numero <= valor; numero += 1) {
    resultado *= numero;
  }
  return resultado;
}

function calcularPotencia(base, exponente) {
  const resultado = Math.pow(base, exponente);
  if (base === 0 && exponente < 0) {
    throw new Error('División por cero: cero no puede elevarse a un exponente negativo.');
  }
  return verificarDominio(
    resultado,
    'La potencia no está definida como número real para esos valores.',
  );
}

const FUNCIONES = {
  sin: {
    argumentos: 1,
    aplicar: (valor, modo) => Math.sin(aRadianes(valor, modo)),
  },
  cos: {
    argumentos: 1,
    aplicar: (valor, modo) => Math.cos(aRadianes(valor, modo)),
  },
  tan: {
    argumentos: 1,
    aplicar: (valor, modo) => {
      const radianes = aRadianes(valor, modo);
      if (Math.abs(Math.cos(radianes)) < TOLERANCIA_CERO) {
        throw new Error('La tangente no está definida para ese ángulo.');
      }
      return Math.tan(radianes);
    },
  },
  asin: {
    argumentos: 1,
    aplicar: (valor, modo) => {
      verificarDominio(
        valor >= -1 && valor <= 1 ? valor : Number.NaN,
        'El arcoseno solo admite valores entre -1 y 1.',
      );
      return desdeRadianes(Math.asin(valor), modo);
    },
  },
  acos: {
    argumentos: 1,
    aplicar: (valor, modo) => {
      verificarDominio(
        valor >= -1 && valor <= 1 ? valor : Number.NaN,
        'El arcocoseno solo admite valores entre -1 y 1.',
      );
      return desdeRadianes(Math.acos(valor), modo);
    },
  },
  atan: {
    argumentos: 1,
    aplicar: (valor, modo) => desdeRadianes(Math.atan(valor), modo),
  },
  log: {
    argumentos: 1,
    aplicar: (valor) => {
      if (valor <= 0) {
        throw new Error('El logaritmo decimal requiere un número mayor que cero.');
      }
      return Math.log10(valor);
    },
  },
  ln: {
    argumentos: 1,
    aplicar: (valor) => {
      if (valor <= 0) {
        throw new Error('El logaritmo natural requiere un número mayor que cero.');
      }
      return Math.log(valor);
    },
  },
  exp: {
    argumentos: 1,
    aplicar: (valor) => Math.exp(valor),
  },
  abs: {
    argumentos: 1,
    aplicar: (valor) => Math.abs(valor),
  },
  sqrt: {
    argumentos: 1,
    aplicar: raizCuadrada,
  },
  root: {
    argumentos: 2,
    aplicar: raizEnesima,
  },
};

function tokenizar(texto) {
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
      tokens.push({ tipo: 'numero', valor: Number(numero), texto: numero });
      continue;
    }

    if (caracter === 'π') {
      tokens.push({ tipo: 'identificador', valor: 'pi', texto: caracter });
      indice += 1;
      continue;
    }

    if (/[a-zA-Z]/.test(caracter)) {
      let nombre = '';
      while (/[a-zA-Z]/.test(texto[indice] || '')) {
        nombre += texto[indice];
        indice += 1;
      }
      const minusculas = nombre.toLowerCase();
      tokens.push({ tipo: 'identificador', valor: minusculas, texto: nombre });
      continue;
    }

    if ('+-*/^!%(),'.includes(caracter)) {
      tokens.push({ tipo: 'operador', valor: caracter, texto: caracter });
      indice += 1;
      continue;
    }

    throw new Error('Carácter no permitido: ' + caracter + '.');
  }

  tokens.push({ tipo: 'fin', valor: null, texto: '' });
  return tokens;
}

class Parser {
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
    if (!this.coincide(')')) {
      throw new Error('Falta cerrar un paréntesis.');
    }
  }

  iniciaFactorImplicito() {
    const token = this.actual();
    if (token.tipo === 'identificador') return true;
    return token.tipo === 'operador' && token.valor === '(';
  }

  parsear() {
    if (this.actual().tipo === 'fin') {
      throw new Error('Escribe una expresión antes de calcular.');
    }
    const valor = this.expresion();
    if (this.actual().tipo !== 'fin') {
      throw new Error('Falta un operador antes de "' + this.actual().texto + '".');
    }
    return valor;
  }

  expresion() {
    let valor = this.termino();
    while (true) {
      if (this.coincide('+')) {
        valor += this.termino();
      } else if (this.coincide('-')) {
        valor -= this.termino();
      } else {
        return valor;
      }
    }
  }

  termino() {
    let valor = this.unario();
    while (true) {
      if (this.coincide('*')) {
        valor *= this.unario();
      } else if (this.coincide('/')) {
        const divisor = this.unario();
        if (divisor === 0) {
          throw new Error('División por cero.');
        }
        valor /= divisor;
      } else if (this.iniciaFactorImplicito()) {
        valor *= this.unario();
      } else {
        return valor;
      }
    }
  }

  potencia() {
    const base = this.postfijo();
    if (this.coincide('^')) {
      return calcularPotencia(base, this.unario());
    }
    return base;
  }

  unario() {
    if (this.coincide('+')) return this.unario();
    if (this.coincide('-')) return -this.unario();
    return this.potencia();
  }

  postfijo() {
    let valor = this.primario();
    while (true) {
      if (this.coincide('!')) {
        valor = factorialEntero(valor);
      } else if (this.coincide('%')) {
        valor /= 100;
      } else {
        return valor;
      }
    }
  }

  primario() {
    const token = this.actual();

    if (token.tipo === 'numero') {
      this.avanzar();
      return token.valor;
    }

    if (token.tipo === 'identificador') {
      const nombre = token.valor;
      this.avanzar();

      if (nombre === 'pi') return Math.PI;
      if (nombre === 'e') return Math.E;

      const definicion = FUNCIONES[nombre];
      if (!definicion) {
        throw new Error('Función o constante no reconocida: ' + token.texto + '.');
      }

      const apertura = this.actual();
      if (apertura.tipo !== 'operador' || apertura.valor !== '(') {
        throw new Error('Falta "(" después de ' + token.texto + '.');
      }
      this.avanzar();

      const primerArgumento = this.expresion();
      let segundoArgumento;
      if (this.coincide(',')) {
        segundoArgumento = this.expresion();
      }
      this.esperarCierre();

      if (definicion.argumentos === 1 && segundoArgumento !== undefined) {
        throw new Error('La función ' + token.texto + ' solo admite un argumento.');
      }
      if (definicion.argumentos === 2 && segundoArgumento === undefined) {
        throw new Error('La función ' + token.texto + ' necesita dos argumentos, por ejemplo root(3,8).');
      }

      const calculado =
        definicion.argumentos === 1
          ? definicion.aplicar(primerArgumento, this.modo)
          : definicion.aplicar(primerArgumento, segundoArgumento);

      return verificarDominio(
        calculado,
        'La función ' + token.texto + ' no produce un número finito para esos valores.',
      );
    }

    if (token.tipo === 'operador' && token.valor === '(') {
      this.avanzar();
      const valor = this.expresion();
      this.esperarCierre();
      return valor;
    }

    if (token.tipo === 'fin') {
      throw new Error('Expresión incompleta: falta un número o función.');
    }

    throw new Error('Expresión incompleta cerca de "' + token.texto + '".');
  }
}

export function formatearValor(valor) {
  if (!Number.isFinite(valor)) return '—';
  const reducido = Number(valor.toPrecision(12));
  return Object.is(reducido, -0) ? '0' : String(reducido);
}

export function evaluarCientifico(expresion, modo = 'DEG') {
  const texto = String(expresion ?? '').trim();
  const modoNormalizado = String(modo ?? 'DEG').toUpperCase();

  try {
    if (!texto) {
      throw new Error('Escribe una expresión antes de calcular.');
    }
    if (texto.length > LONGITUD_MAXIMA) {
      throw new Error('La expresión es demasiado larga.');
    }
    if (!MODOS_VALIDOS.has(modoNormalizado)) {
      throw new Error('Modo angular no reconocido. Usa DEG o RAD.');
    }

    const valor = new Parser(tokenizar(texto), modoNormalizado).parsear();
    if (!Number.isFinite(valor)) {
      throw new Error('El resultado no es un número finito.');
    }

    return { ok: true, valor, texto: formatearValor(valor), error: null };
  } catch (error) {
    return {
      ok: false,
      valor: null,
      texto: '—',
      error: error?.message || 'No se pudo calcular la expresión.',
    };
  }
}
