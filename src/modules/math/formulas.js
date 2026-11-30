function urlLocal(ruta) {
  try {
    return new URL(ruta, document.baseURI).href;
  } catch {
    return ruta;
  }
}

function urlFuentesLocales() {
  return urlLocal('./mathjax-fonts/').replace(/\/$/, '');
}

let configurado = false;

function configurarMathJax() {
  if (configurado || globalThis.MathJax?.startup?.promise) return;

  const fuentes = urlFuentesLocales();
  globalThis.MathJax = {
    loader: {
      paths: {
        mathjax: urlLocal('./mathjax-local/').replace(/\/$/, ''),
        fonts: fuentes,
      },
    },
    output: {
      font: 'mathjax-newcm',
      fontPath: fuentes + '/%%FONT%%-font',
    },
    tex: {
      inlineMath: [
        ['\\(', '\\)'],
      ],
      displayMath: [
        ['\\[', '\\]'],
      ],
      processEscapes: true,
    },
    options: {
      enableMenu: false,
      skipHtmlTags: {
        '[-]': ['pre'],
      },
    },
    startup: {
      typeset: false,
    },
    __calculadorapro: true,
  };
  configurado = true;
}

configurarMathJax();

let promesaInicio = null;
let cola = Promise.resolve();
const pendientes = new Set();

function obtenerMathJax() {
  if (!promesaInicio) {
    promesaInicio = (async () => {
      await import('mathjax/es5/tex-svg.js');
      const mathjax = globalThis.MathJax;
      if (!mathjax?.startup?.promise) {
        throw new Error('MathJax no se inició correctamente.');
      }
      await mathjax.startup.promise;
      mathjax.__calculadorapro = true;
      return mathjax;
    })().catch((error) => {
      promesaInicio = null;
      throw error;
    });
  }
  return promesaInicio;
}

export function limpiarFormulas(elementos = []) {
  const mathjax = globalThis.MathJax;
  if (!mathjax?.typesetClear) return;

  try {
    mathjax.typesetClear(elementos.filter(Boolean));
  } catch {
    // Si MathJax aún no está listo, no hay fórmulas registradas que limpiar.
  }
}

function usarTextoPlano(elemento) {
  if (!elemento || elemento.dataset.formula !== 'latex') return;
  elemento.textContent = elemento.dataset.textoPlano ?? '';
  elemento.dataset.formula = 'texto';
}

async function procesarPendientes() {
  const elementos = [...pendientes];
  pendientes.clear();
  if (!elementos.length) return;

  const mathjax = await obtenerMathJax();

  for (const elemento of elementos) {
    if (!elemento?.isConnected || elemento.dataset.formula !== 'latex') continue;
    try {
      await mathjax.typesetPromise([elemento]);
    } catch {
      usarTextoPlano(elemento);
    }
  }
}

export function actualizarFormulas(elementos = []) {
  for (const elemento of elementos) {
    if (!elemento) continue;
    pendientes.add(elemento);
  }

  cola = cola
    .then(procesarPendientes)
    .catch(() => {
      for (const elemento of pendientes) usarTextoPlano(elemento);
      pendientes.clear();
    });

  return cola;
}

export function establecerFormula(elemento, latex, textoPlano) {
  if (!elemento) return;

  limpiarFormulas([elemento]);

  const texto = textoPlano ?? '';
  elemento.dataset.textoPlano = texto;
  elemento.setAttribute('aria-label', texto);

  if (latex) {
    elemento.dataset.formula = 'latex';
    elemento.textContent = '\\(' + latex + '\\)';
  } else {
    elemento.dataset.formula = 'texto';
    elemento.textContent = texto;
  }

  actualizarFormulas([elemento]);
}
