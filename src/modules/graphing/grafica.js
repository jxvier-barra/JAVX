import JXG from 'jsxgraph';
import '../../../node_modules/jsxgraph/distrib/jsxgraph.css';

const COLOR_CURVA = '#60A5FA';
const COLOR_PUNTO = '#2563EB';
const COLOR_TEXTO = '#F1F5F9';

export function crearBoard(id) {
  return JXG.JSXGraph.initBoard(id, {
    boundingbox: [-6, 6, 6, -6],
    axis: true,
    grid: true,
    keepaspectratio: false,
    showCopyright: false,
    showNavigation: true,
    showInfobox: false,
    defaultAxes: {
      x: { strokeColor: '#94A3B8', labelColor: COLOR_TEXTO },
      y: { strokeColor: '#94A3B8', labelColor: COLOR_TEXTO },
    },
  });
}

export function crearCurva(board, funcion, color = COLOR_CURVA) {
  return board.create('functiongraph', [funcion, -6, 6], {
    strokeColor: color,
    strokeWidth: 2,
  });
}

export function marcarPunto(board, x, y) {
  return board.create('point', [x, y], {
    name: 'P',
    size: 4,
    color: COLOR_PUNTO,
    fillColor: COLOR_PUNTO,
    strokeColor: COLOR_TEXTO,
    labelColor: COLOR_TEXTO,
  });
}

export function borrarElementos(board, elementos = {}) {
  for (const elemento of [elementos.punto, elementos.curva]) {
    if (!elemento) continue;
    try {
      board.removeObject(elemento);
    } catch (error) {
      // Si el objeto ya no existe, se continúa con el siguiente.
    }
  }
  board.update();
}

export function ajustarTamano(board, contenedor) {
  if (!board || !contenedor) return false;

  const ancho = contenedor.clientWidth;
  const alto = contenedor.clientHeight;
  if (!ancho || !alto) return false;
  if (board.canvasWidth === ancho && board.canvasHeight === alto) return false;

  board.resizeContainer(ancho, alto, true, false);
  return true;
}

export { JXG };
