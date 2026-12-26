// Guarda una copia de la app en el celular para que abra sin internet.
// IMPORTANTE: al cambiar cualquier archivo de la app, sube este número;
// si no, el celular seguirá mostrando la versión anterior.
const VERSION = 'starscript-v12';

const ARCHIVOS = [
  './',
  'estilos.css',
  'app.js',
  'manifest.webmanifest',
  'iconos/icono-192.png',
  'iconos/icono-512.png',
];

self.addEventListener('install', (evento) => {
  self.skipWaiting();
  evento.waitUntil(
    caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c.startsWith('starscript-') && c !== VERSION).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  if (evento.request.method !== 'GET') return;
  const pedido = evento.request.mode === 'navigate' ? './' : evento.request;
  evento.respondWith(
    caches.open(VERSION).then((c) => c.match(pedido)).then((copia) => copia || fetch(evento.request)),
  );
});
