'use strict';

const CLAVE = 'starscript-datos';
const CLAVE_BORRADOR = 'starscript-borrador'; // lo que se está escribiendo sin guardar
const CLAVE_RESPALDO = 'starscript-respaldo'; // fecha del último respaldo
const DIAS_AVISO = 7;
const META = { min: 80, max: 100 };

const PILARES = {
  duda: 'El momento de duda antes de cambiar',
  limites: 'Límites reales frente a límites cómodos',
  autoconocimiento: 'Autoconocimiento',
  adaptabilidad: 'Adaptabilidad',
};

const TIPOS = {
  frase: {
    nombre: 'Frase',
    plural: 'frases',
    estados: { idea: 'Idea', lista: 'Lista', publicada: 'Publicada' },
    filtros: { '': 'Todas', idea: 'Ideas', lista: 'Listas', publicada: 'Publicadas' },
  },
  guion: {
    nombre: 'Guion',
    plural: 'guiones',
    estados: { borrador: 'Borrador', listo: 'Listo', grabado: 'Grabado', publicado: 'Publicado' },
    filtros: { '': 'Todos', borrador: 'Borradores', listo: 'Listos', grabado: 'Grabados', publicado: 'Publicados' },
  },
};

const $ = (id) => document.getElementById(id);

let elementos = cargar();
let seccion = 'frase';
let filtro = ''; // estado elegido en los filtros rápidos; vacío = todos
let editandoId = null;
let alConfirmar = null;

// ---------- Guardar y leer en el celular ----------

function cargar() {
  const crudo = localStorage.getItem(CLAVE);
  if (!crudo) return [];
  try {
    return validar(JSON.parse(crudo));
  } catch {
    // Si los datos no se pueden leer, se apartan en vez de perderlos.
    localStorage.setItem(CLAVE + '-ilegible', crudo);
    setTimeout(() => avisar('No pude leer tus textos. Recupera tu último respaldo.'), 0);
    return [];
  }
}

// Solo cambia lo que hay en pantalla si de verdad se pudo guardar.
function guardar(nuevos) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ app: 'starscript', version: 1, elementos: nuevos }));
  } catch {
    avisar('No se pudo guardar: falta espacio en este aparato.');
    return false;
  }
  elementos = nuevos;
  pintar();
  return true;
}

function validar(datos) {
  if (datos?.app !== 'starscript' || !Array.isArray(datos.elementos)) throw new Error('No es un respaldo de StarScript');
  return datos.elementos.map((e) => {
    const valido = e && Object.hasOwn(TIPOS, e.tipo)
      && typeof e.texto === 'string'
      && typeof e.hashtags === 'string'
      && Object.hasOwn(TIPOS[e.tipo].estados, e.estado)
      && (e.pilar === '' || Object.hasOwn(PILARES, e.pilar));
    if (!valido) throw new Error('Respaldo dañado');
    return { id: crypto.randomUUID(), tipo: e.tipo, texto: e.texto, hashtags: e.hashtags, estado: e.estado, pilar: e.pilar };
  });
}

function nuevo(tipo, texto, hashtags = '') {
  const estado = Object.keys(TIPOS[tipo].estados)[0];
  return { id: crypto.randomUUID(), tipo, texto, hashtags, estado, pilar: '' };
}

// ---------- Textos ----------

const contarPalabras = (texto) => texto.split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
const contarRenglones = (texto) => texto.split('\n').filter((r) => r.trim()).length;
const sinAcentos = (texto) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function notaPalabras(texto) {
  const n = contarPalabras(texto);
  const total = plural(n, 'palabra', 'palabras');
  if (n < META.min) return { texto: `${total}: ${META.min - n === 1 ? 'falta' : 'faltan'} ${META.min - n} para llegar a ${META.min}`, bien: false };
  if (n > META.max) return { texto: `${total}: ${n - META.max === 1 ? 'sobra' : 'sobran'} ${n - META.max} para quedar en ${META.max}`, bien: false };
  return { texto: `${total}: dentro de la meta`, bien: true };
}

function notaRenglones(texto) {
  const n = contarRenglones(texto);
  return { texto: `${plural(n, 'renglón', 'renglones')} de 2`, bien: n === 2 };
}

// Aparta los hashtags del final de un renglón: "sueño #umbral" → "sueño" y "#umbral".
function apartarHashtags(renglon) {
  const [, texto, hashtags] = renglon.match(/^(.*?)((?:(?:^|\s+)#[^\s#]+)*)\s*$/);
  return { texto: texto.trim(), hashtags: hashtags.trim() };
}

// Encabezados que WhatsApp agrega al copiar varios mensajes o exportar un chat:
//   Android    [25/12, 10:30 a. m.] Nombre:
//   PC         [10:30 a. m., 25/12/2026] Nombre:
//   Exportado  25/12/26, 10:30 a. m. - Nombre:
const ENCABEZADO = /^(?:\[[^\]]*\d{1,2}[/.-]\d{1,2}[^\]]*\]|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}:\d{2}[^-]{0,12}-)\s*[^:]+:\s*/;

// Un renglón vacío o un encabezado de WhatsApp separa una frase de otra.
function separarFrases(texto) {
  const frases = [];
  let renglones = [];
  let hashtags = [];

  const cerrar = () => {
    const tags = hashtags.join(' ');
    if (renglones.length) frases.push({ texto: renglones.join('\n'), hashtags: tags });
    else if (tags && frases.length) {
      const ultima = frases[frases.length - 1];
      ultima.hashtags = [ultima.hashtags, tags].filter(Boolean).join(' ');
    }
    renglones = [];
    hashtags = [];
  };

  for (const original of texto.replace(/[\u200e\u200f\u202a-\u202e]/g, '').split(/\r?\n/)) {
    let renglon = original.trim();
    if (ENCABEZADO.test(renglon)) {
      cerrar();
      renglon = renglon.replace(ENCABEZADO, '');
    }
    if (!renglon) {
      cerrar();
      continue;
    }
    const partes = apartarHashtags(renglon);
    if (partes.texto) renglones.push(partes.texto);
    if (partes.hashtags) hashtags.push(partes.hashtags);
  }
  cerrar();
  return frases;
}

// ---------- Pantalla ----------

function crear(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (texto) nodo.textContent = texto;
  return nodo;
}

let relojAviso;
function avisar(mensaje) {
  const aviso = $('aviso');
  if (aviso.matches(':popover-open')) aviso.hidePopover();
  aviso.textContent = mensaje;
  aviso.showPopover();
  clearTimeout(relojAviso);
  relojAviso = setTimeout(() => aviso.hidePopover(), 4000);
}

async function copiar(texto, mensaje) {
  try {
    await navigator.clipboard.writeText(texto);
    avisar(mensaje);
  } catch {
    avisar('No se pudo copiar. Ábrelo y copia el texto a mano.');
  }
}

function tarjeta(e) {
  const articulo = crear('article');
  const abrir = crear('button', 'abrir');
  abrir.type = 'button';
  abrir.append(crear('span', 'texto', e.texto));

  const datos = [PILARES[e.pilar] || 'Sin pilar'];
  if (e.tipo === 'guion') datos.push(plural(contarPalabras(e.texto), 'palabra', 'palabras'));
  abrir.append(crear('span', 'datos', datos.join(' · ')));
  abrir.addEventListener('click', () => abrirEditor(e.id));

  const acciones = crear('div', 'acciones');
  const marco = crear('div', 'estado');
  const estado = crear('select');
  estado.id = `estado-${e.id}`;
  estado.setAttribute('aria-label', 'Estado');
  llenarOpciones(estado, TIPOS[e.tipo].estados, e.estado);
  estado.addEventListener('change', () => {
    if (!guardar(elementos.map((x) => (x.id === e.id ? { ...x, estado: estado.value } : x)))) pintar();
    if ($(estado.id)) $(estado.id).focus();
    else avisar(`Ahora está en ${TIPOS[e.tipo].filtros[estado.value]}`);
  });
  marco.dataset.estado = e.estado; // el color del circulito está en estilos.css
  marco.append(estado);
  acciones.append(marco);

  const botonCopiar = (texto, accion) => {
    const b = crear('button', '', texto);
    b.type = 'button';
    b.addEventListener('click', accion);
    return b;
  };
  acciones.append(botonCopiar(`Copiar ${e.tipo}`, () => copiar(e.texto, `${TIPOS[e.tipo].nombre}: texto copiado`)));

  articulo.append(abrir);
  if (e.hashtags) {
    const fila = crear('div', 'hashtags');
    const copiarTags = botonCopiar('Copiar', () => copiar(e.hashtags, 'Hashtags copiados'));
    copiarTags.setAttribute('aria-label', 'Copiar hashtags');
    fila.append(crear('span', '', e.hashtags), copiarTags);
    articulo.append(fila);
  }
  articulo.append(acciones);
  return articulo;
}

function pintar() {
  for (const boton of document.querySelectorAll('[data-seccion]')) {
    const tipo = boton.dataset.seccion;
    boton.toggleAttribute('aria-current', tipo === seccion);
    if (tipo === seccion) boton.setAttribute('aria-current', 'true');
    boton.querySelector('span').textContent = `(${elementos.filter((e) => e.tipo === tipo).length})`;
  }

  pintarRespaldo();

  const { plural: nombre, estados } = TIPOS[seccion];
  $('buscador').placeholder = `Buscar en ${nombre}`;
  $('abrir-pegar').hidden = seccion !== 'frase';
  for (const boton of document.querySelectorAll('[data-filtro]')) {
    boton.setAttribute('aria-pressed', String(boton.dataset.filtro === filtro));
  }

  const buscado = sinAcentos($('buscador').value.trim());
  const deSeccion = elementos.filter((e) => e.tipo === seccion);
  const visibles = deSeccion.filter((e) => (!filtro || e.estado === filtro)
    && sinAcentos([e.texto, e.hashtags, estados[e.estado], PILARES[e.pilar] || 'Sin pilar'].join('\n')).includes(buscado));

  $('lista').replaceChildren(...visibles.map(tarjeta));
  $('vacio').hidden = visibles.length > 0;
  $('vacio').textContent = deSeccion.length
    ? (buscado ? 'Nada coincide con tu búsqueda.' : `No hay ${nombre} en este apartado.`)
    : `Aún no hay ${nombre}. Escribe una idea arriba y toca "Guardar ${seccion}".`;
}

function confirmar(titulo, texto, boton, accion) {
  $('confirmar-titulo').textContent = titulo;
  $('confirmar-texto').textContent = texto;
  $('confirmar-si').textContent = boton;
  alConfirmar = accion;
  $('confirmar').showModal();
}

$('confirmar-si').addEventListener('click', () => {
  $('confirmar').close();
  alConfirmar();
});

function irA(tipo) {
  seccion = tipo;
  filtro = '';
  $('buscador').value = '';
  crearFiltros();
  pintar();
  scrollTo(0, 0);
}

function crearFiltros() {
  $('filtro').replaceChildren(...Object.entries(TIPOS[seccion].filtros).map(([estado, texto]) => {
    const boton = crear('button', '', texto);
    boton.type = 'button';
    boton.dataset.filtro = estado;
    if (estado) boton.dataset.estado = estado;
    boton.addEventListener('click', () => {
      filtro = estado;
      pintar();
    });
    return boton;
  }));
}

// ---------- Editor ----------

function llenarOpciones(select, opciones, elegido) {
  select.replaceChildren(...Object.entries(opciones).map(([valor, texto]) => {
    const opcion = new Option(texto, valor, false, valor === elegido);
    if (Object.values(TIPOS).some((t) => t.estados === opciones)) opcion.dataset.estado = valor;
    return opcion;
  }));
}

function pintarNota() {
  const texto = $('editor-texto').value;
  const esGuion = elementos.find((e) => e.id === editandoId)?.tipo === 'guion';
  const nota = texto.trim()
    ? (esGuion ? notaPalabras(texto) : notaRenglones(texto))
    : { texto: 'El texto no puede quedar vacío. Se conserva lo último que escribiste.', bien: false };
  $('editor-nota').textContent = nota.texto;
  $('editor-nota').classList.toggle('bien', nota.bien);
}

function abrirEditor(id) {
  const e = elementos.find((x) => x.id === id);
  if (!e) return;
  editandoId = id;
  $('editor-titulo').textContent = `Editar ${e.tipo}`;
  $('editor-texto').value = e.texto;
  $('editor-texto').rows = e.tipo === 'guion' ? 12 : 3;
  $('campo-hashtags').hidden = e.tipo !== 'frase';
  $('editor-hashtags').value = e.hashtags;
  llenarOpciones($('editor-estado'), TIPOS[e.tipo].estados, e.estado);
  $('editor-estado').parentElement.dataset.estado = e.estado;
  llenarOpciones($('editor-pilar'), { '': 'Sin pilar', ...PILARES }, e.pilar);
  $('borrar').textContent = `Borrar ${e.tipo}`;
  pintarNota();
  $('editor').showModal();
}

$('borrar').addEventListener('click', () => {
  const e = elementos.find((x) => x.id === editandoId);
  if (!e) return;
  confirmar(`¿Borrar ${e.tipo === 'frase' ? 'esta frase' : 'este guion'}?`, 'No se puede deshacer.', 'Borrar', () => {
    if (!guardar(elementos.filter((x) => x.id !== e.id))) return;
    $('editor').close();
    avisar(e.tipo === 'frase' ? 'Frase borrada' : 'Guion borrado');
  });
});

$('editor').addEventListener('input', () => {
  const cambios = {
    hashtags: $('editor-hashtags').value.trim(),
    estado: $('editor-estado').value,
    pilar: $('editor-pilar').value,
  };
  if ($('editor-texto').value.trim()) cambios.texto = $('editor-texto').value.trim();
  guardar(elementos.map((e) => (e.id === editandoId ? { ...e, ...cambios } : e)));
  $('editor-estado').parentElement.dataset.estado = cambios.estado;
  pintarNota();
});

// ---------- Captura, secciones y buscador ----------

function pintarCaptura() {
  const texto = $('captura-texto').value;
  $('captura-acciones').hidden = !texto.trim();
  $('captura-nota').textContent = `${plural(contarPalabras(texto), 'palabra', 'palabras')} (meta de un guion: ${META.min}-${META.max})`;
}

// Conserva lo que se está escribiendo por si Android cierra la app.
$('captura-texto').addEventListener('input', () => {
  try {
    localStorage.setItem(CLAVE_BORRADOR, $('captura-texto').value);
  } catch { /* Sin espacio: al guardar la idea se avisará. */ }
  pintarCaptura();
});

$('captura').addEventListener('submit', (evento) => {
  evento.preventDefault();
  const campo = $('captura-texto');
  const texto = campo.value.trim();
  const tipo = evento.submitter?.value || seccion;
  if (!texto) return;
  // En una frase, los hashtags van a su propio campo para no copiarlos a la imagen.
  const renglones = texto.split('\n').map(apartarHashtags);
  const frase = renglones.map((r) => r.texto).filter(Boolean).join('\n');
  const hashtags = renglones.map((r) => r.hashtags).filter(Boolean).join(' ');
  const idea = tipo === 'frase' && frase ? nuevo(tipo, frase, hashtags) : nuevo(tipo, texto);
  if (!guardar([idea, ...elementos])) return;
  campo.value = '';
  localStorage.removeItem(CLAVE_BORRADOR);
  pintarCaptura();
  irA(tipo);
  avisar(tipo === 'frase' ? 'Frase guardada como idea' : 'Guion guardado como borrador');
});

for (const boton of document.querySelectorAll('[data-seccion]')) {
  boton.addEventListener('click', () => irA(boton.dataset.seccion));
}
$('buscador').addEventListener('input', pintar);

for (const boton of document.querySelectorAll('[data-cerrar]')) {
  boton.addEventListener('click', () => boton.closest('dialog').close());
}

// ---------- Pegar varias frases ----------

function pintarPrevia() {
  const frases = separarFrases($('pegar-texto').value);
  const raras = frases.filter((f) => contarRenglones(f.texto) !== 2).length;
  $('pegar-previa').replaceChildren(...frases.map((f) => crear('li', '', [f.texto, f.hashtags].filter(Boolean).join('\n'))));
  $('pegar-nota').textContent = frases.length
    ? `Encontré ${plural(frases.length, 'frase', 'frases')}.` + (raras ? ` ${raras} no ${raras === 1 ? 'tiene' : 'tienen'} dos renglones: revisa los espacios vacíos.` : '')
    : '';
  $('pegar-guardar').disabled = !frases.length;
  $('pegar-guardar').textContent = frases.length ? `Guardar ${plural(frases.length, 'frase', 'frases')}` : 'Guardar';
}

$('abrir-pegar').addEventListener('click', () => {
  pintarPrevia();
  $('pegar').showModal();
});
$('pegar-texto').addEventListener('input', pintarPrevia);
$('pegar-guardar').addEventListener('click', () => {
  const frases = separarFrases($('pegar-texto').value);
  if (!guardar([...frases.map((f) => nuevo('frase', f.texto, f.hashtags)), ...elementos])) return;
  $('pegar-texto').value = '';
  $('pegar').close();
  irA('frase');
  avisar(frases.length === 1 ? '1 frase guardada' : `${frases.length} frases guardadas`);
});

// ---------- Respaldo ----------

const resumen = (lista) => {
  const cuantos = (tipo) => lista.filter((e) => e.tipo === tipo).length;
  return `${plural(cuantos('frase'), 'frase', 'frases')} y ${plural(cuantos('guion'), 'guion', 'guiones')}`;
};

function anotarRespaldo() {
  try {
    localStorage.setItem(CLAVE_RESPALDO, String(Date.now()));
  } catch { /* Sin espacio: solo se pierde la fecha. */ }
  pintarRespaldo();
}

function pintarRespaldo() {
  const fecha = Number(localStorage.getItem(CLAVE_RESPALDO));
  const inicioDelDia = (d) => new Date(d).setHours(0, 0, 0, 0);
  const dias = Math.round((inicioDelDia(Date.now()) - inicioDelDia(fecha)) / 86400000);
  const cuando = dias <= 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
  $('respaldo-fecha').textContent = fecha ? `Último respaldo: ${cuando}.` : 'Aún no has hecho un respaldo.';

  const pendiente = elementos.length > 0 && (!fecha || dias >= DIAS_AVISO);
  $('abrir-respaldo').classList.toggle('pendiente', pendiente);
  $('abrir-respaldo').setAttribute('aria-label', pendiente ? 'Respaldo pendiente' : 'Respaldo');
}

$('abrir-respaldo').addEventListener('click', () => {
  pintarRespaldo();
  $('respaldo').showModal();
});

$('descargar').addEventListener('click', () => {
  const contenido = JSON.stringify({ app: 'starscript', version: 1, elementos }, null, 2);
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([contenido], { type: 'application/json' }));
  enlace.download = `starscript-respaldo-${new Date().toLocaleDateString('sv')}.json`;
  enlace.click();
  anotarRespaldo();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 60000);
  avisar(`Respaldo con ${resumen(elementos)}. Búscalo en Descargas.`);
});

$('elegir').addEventListener('click', () => $('archivo').click());
$('archivo').addEventListener('change', async () => {
  const archivo = $('archivo').files[0];
  $('archivo').value = '';
  if (!archivo) return;
  let recuperados;
  try {
    recuperados = validar(JSON.parse(await archivo.text()));
  } catch {
    avisar('Ese archivo no es un respaldo de StarScript o está dañado. No cambié nada.');
    return;
  }
  confirmar(
    '¿Reemplazar lo que tienes?',
    `El respaldo tiene ${resumen(recuperados)}. Reemplazará lo que hay ahora en la app: ${resumen(elementos)}.`,
    'Reemplazar',
    () => {
      if (!guardar(recuperados)) return;
      anotarRespaldo();
      $('respaldo').close();
      irA(seccion);
      avisar('Respaldo recuperado');
    },
  );
});

// ---------- Arranque ----------

// Si la app está abierta dos veces, ambas muestran lo mismo.
window.addEventListener('storage', (evento) => {
  if (evento.key !== CLAVE) return;
  $('editor').close();
  elementos = cargar();
  pintar();
});

// Pide a Android que no borre los datos para liberar espacio.
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
irA(seccion);
$('captura-texto').value = localStorage.getItem(CLAVE_BORRADOR) || '';
pintarCaptura();
