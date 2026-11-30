import JXG from 'jsxgraph';
import '../../../node_modules/jsxgraph/distrib/jsxgraph.css';

const COLOR_CURVA = '#60A5FA';
const COLOR_PUNTO = '#2563EB';
const COLOR_TEXTO = '#F1F5F9';
const MINIMO_PUNTOS_VISIBLES = 2;

export const VISTA_INICIAL = [-6, 6, 6, -6];

export function crearBoard(id) {
  return JXG.JSXGraph.initBoard(id, {
    boundingbox: [...VISTA_INICIAL],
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
  return board.create('functiongraph', [funcion], {
    strokeColor: color,
    strokeWidth: 2,
  });
}

export function centrarVista(board, vista = VISTA_INICIAL) {
  if (!board || typeof board.setBoundingBox !== 'function') return false;

  board.setBoundingBox([...vista]);
  return true;
}

function tramoVisible(x1, y1, x2, y2, ancho, alto) {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1, ancho - x1, y1, alto - y1];

  for (let i = 0; i < p.length; i += 1) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
      continue;
    }

    const r = q[i] / p[i];
    if (p[i] < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }

  return t0 <= t1;
}

export function analizarVisibilidad(board, curva) {
  const puntos = curva?.points;

  if (!board || !Array.isArray(puntos)) {
    return { disponible: false, finitos: 0, visibles: 0, segmentosVisibles: 0 };
  }

  const ancho = Number(board.canvasWidth);
  const alto = Number(board.canvasHeight);
  if (!Number.isFinite(ancho) || !Number.isFinite(alto) || ancho <= 0 || alto <= 0) {
    return { disponible: false, finitos: 0, visibles: 0, segmentosVisibles: 0 };
  }

  let finitos = 0;
  let segmentosVisibles = 0;
  const visibles = new Set();
  const puntosPantalla = [];

  for (const punto of puntos) {
    const usuario = punto?.usrCoords;
    if (usuario && Number.isFinite(usuario[1]) && Number.isFinite(usuario[2])) {
      finitos += 1;
    }

    const pantalla = punto?.scrCoords;
    if (!pantalla || !Number.isFinite(pantalla[1]) || !Number.isFinite(pantalla[2])) {
      puntosPantalla.push(null);
      continue;
    }

    const x = pantalla[1];
    const y = pantalla[2];
    if (x >= 0 && x <= ancho && y >= 0 && y <= alto) {
      visibles.add(puntosPantalla.length);
    }
    puntosPantalla.push({ x, y });
  }

  for (let i = 1; i < puntosPantalla.length; i += 1) {
    const anterior = puntosPantalla[i - 1];
    const actual = puntosPantalla[i];
    if (!anterior || !actual) continue;

    const dx = actual.x - anterior.x;
    const dy = actual.y - anterior.y;
    if (Math.hypot(dx, dy) <= 1e-6) continue;

    if (tramoVisible(anterior.x, anterior.y, actual.x, actual.y, ancho, alto)) {
      segmentosVisibles += 1;
      visibles.add(i - 1);
      visibles.add(i);
    }
  }

  return { disponible: true, finitos, visibles: visibles.size, segmentosVisibles };
}

export { MINIMO_PUNTOS_VISIBLES };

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
