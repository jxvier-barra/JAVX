import {
  convertirCientifico,
  convertirEntradaCas,
  convertirResultadoCientifico,
  convertirResultadoCas,
} from '../math/latex.js';
import { establecerFormula, limpiarFormulas } from '../math/formulas.js';

export function configurarHistorial({ historial, alRecuperar } = {}) {
  const lista = document.querySelector('#lista-historial');
  const vacio = document.querySelector('#historial-vacio');
  const contador = document.querySelector('#contador-historial');
  const estado = document.querySelector('#estado-historial');
  const botonBorrar = document.querySelector('#borrar-historial');

  if (!lista || !historial) return;

  let confirmandoBorrado = false;
  let temporizadorConfirmacion = null;
  let temporizadorEstado = null;

  function mostrarEstado(texto) {
    if (!estado) return;
    estado.textContent = texto;
    if (temporizadorEstado) clearTimeout(temporizadorEstado);
    temporizadorEstado = setTimeout(() => {
      if (estado) estado.textContent = '';
    }, 3500);
  }

  function formatearFecha(valor) {
    const fecha = new Date(valor);
    if (!Number.isFinite(fecha.getTime())) return 'Fecha desconocida';
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(fecha);
  }

  function reiniciarConfirmacion() {
    confirmandoBorrado = false;
    if (temporizadorConfirmacion) clearTimeout(temporizadorConfirmacion);
    temporizadorConfirmacion = null;
    if (botonBorrar) {
      botonBorrar.textContent = 'Borrar todo';
      botonBorrar.classList.remove('peligro');
    }
  }

  function crearBoton(texto, accion, etiqueta) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'secundario';
    boton.dataset.accion = accion;
    boton.textContent = texto;
    boton.setAttribute('aria-label', etiqueta);
    return boton;
  }

  function render() {
    const registros = historial.listar();

    if (contador) contador.textContent = String(registros.length);
    limpiarFormulas([lista]);
    lista.replaceChildren();

    if (!registros.length) {
      if (vacio) vacio.hidden = false;
      return;
    }

    if (vacio) vacio.hidden = true;

    const fragmento = document.createDocumentFragment();

    for (const registro of registros) {
      const item = document.createElement('li');
      item.className = 'historial-item';
      item.dataset.id = registro.id;

      const cabecera = document.createElement('div');
      cabecera.className = 'historial-item-cabecera';

      const esCas = registro.tipo === 'CAS';
      const modoAngular = esCas ? null : registro.modoAngular || 'DEG';

      const tipo = document.createElement('span');
      tipo.className =
        'historial-tipo ' + (esCas ? 'tipo-cas' : 'tipo-cientifica');
      tipo.textContent = esCas ? registro.tipo : registro.tipo + ' · ' + modoAngular;

      const fecha = document.createElement('time');
      fecha.dateTime = registro.fecha;
      fecha.textContent = formatearFecha(registro.fecha);

      cabecera.append(tipo, fecha);

      const expresion = document.createElement('p');
      expresion.className = 'historial-expresion';
      establecerFormula(
        expresion,
        esCas
          ? convertirEntradaCas(registro.expresion)
          : convertirCientifico(registro.expresion, modoAngular),
        registro.expresion,
      );

      const resultado = document.createElement('p');
      resultado.className = 'historial-resultado';
      establecerFormula(
        resultado,
        esCas
          ? convertirResultadoCas(
              registro.resultado,
              registro.valores,
              registro.operacion,
            )
          : convertirResultadoCientifico(registro.resultado),
        registro.resultado,
      );

      const acciones = document.createElement('div');
      acciones.className = 'historial-acciones';
      acciones.append(
        crearBoton('Usar', 'recuperar', 'Volver a utilizar la expresión ' + registro.expresion),
        crearBoton('Copiar expr.', 'copiar-expresion', 'Copiar la expresión ' + registro.expresion),
        crearBoton('Copiar res.', 'copiar-resultado', 'Copiar el resultado ' + registro.resultado),
        crearBoton('Eliminar', 'eliminar', 'Eliminar este registro del historial'),
      );

      item.append(cabecera, expresion, resultado, acciones);
      fragmento.appendChild(item);
    }

    lista.appendChild(fragmento);
  }

  async function copiarTexto(texto) {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(texto);
        return true;
      } catch {
        // Se intenta el método alternativo si el navegador lo bloquea.
      }
    }

    if (typeof document === 'undefined' || typeof document.execCommand !== 'function') {
      return false;
    }

    const anterior = document.activeElement;
    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();

    let copiado = false;
    try {
      copiado = document.execCommand('copy');
    } catch {
      copiado = false;
    }

    area.remove();
    if (anterior && typeof anterior.focus === 'function') anterior.focus();
    return copiado;
  }

  lista.addEventListener('click', async (evento) => {
    if (!(evento.target instanceof Element)) return;
    const boton = evento.target.closest('button[data-accion]');
    if (!boton) return;

    reiniciarConfirmacion();

    const item = boton.closest('li[data-id]');
    const id = item?.dataset.id;
    const registro = historial.listar().find((entrada) => entrada.id === id);
    if (!registro) return;

    const accion = boton.dataset.accion;

    if (accion === 'recuperar') {
      if (typeof alRecuperar === 'function') {
        try {
          alRecuperar(registro.expresion, registro.tipo, registro);
          mostrarEstado('Expresión recuperada.');
        } catch {
          mostrarEstado('No se pudo recuperar la expresión.');
        }
      }
      return;
    }

    if (accion === 'copiar-expresion' || accion === 'copiar-resultado') {
      const texto =
        accion === 'copiar-expresion' ? registro.expresion : registro.resultado;
      const copiado = await copiarTexto(texto);
      mostrarEstado(
        copiado
          ? accion === 'copiar-expresion'
            ? 'Expresión copiada.'
            : 'Resultado copiado.'
          : 'No se pudo copiar. Selecciona el texto manualmente.',
      );
      return;
    }

    if (accion === 'eliminar') {
      historial.eliminar(registro.id);
      render();
      mostrarEstado('Registro eliminado.');
    }
  });

  botonBorrar?.addEventListener('click', () => {
    if (!confirmandoBorrado) {
      confirmandoBorrado = true;
      botonBorrar.textContent = 'Confirmar borrado';
      botonBorrar.classList.add('peligro');
      mostrarEstado('Pulsa de nuevo para borrar todo el historial.');
      temporizadorConfirmacion = setTimeout(reiniciarConfirmacion, 5000);
      return;
    }

    reiniciarConfirmacion();
    historial.borrar();
    render();
    mostrarEstado('Historial borrado.');
  });

  render();

  return { render };
}
