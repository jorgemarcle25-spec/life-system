// Service worker: funcionamiento sin conexión (cache-first con actualización en segundo plano).
const CACHE = 'life-system-v11';
const ASSETS = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './icons/icon.svg', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
  './src/app.js',
  './src/core/dates.js', './src/core/recurrence.js', './src/core/progression.js', './src/core/model.js', './src/core/engine.js', './src/core/store.js',
  './src/core/goals.js', './src/core/habits.js', './src/core/stats.js', './src/core/streaks.js', './src/core/quick.js',
  './src/core/bosses.js', './src/core/shop.js', './src/core/achievements.js',
  './src/core/journal.js', './src/core/review.js', './src/core/ics.js', './src/core/activity.js', './src/core/assistant.js',
  './src/ui/dom.js', './src/ui/fx.js', './src/ui/components.js', './src/ui/charts.js', './src/ui/taskEditor.js',
  './src/ui/goalSheets.js', './src/ui/habitSheets.js', './src/ui/quickSheets.js', './src/ui/streakCard.js',
  './src/ui/bossSheets.js', './src/ui/shopSheets.js', './src/ui/achievementsView.js',
  './src/ui/reviewFlow.js', './src/ui/reminders.js', './src/ui/lock.js', './src/ui/glance.js',
  './src/ui/activitySheets.js', './src/ui/assistantView.js', './src/ui/ai.js',
  './src/core/challenges.js', './src/ui/challengeCard.js', './src/ui/sound.js', './src/ui/backup.js', './src/ui/onboarding.js', './src/ui/bossArt.js',
  './src/ui/views/home.js', './src/ui/views/agenda.js', './src/ui/views/goals.js', './src/ui/views/progress.js', './src/ui/views/profile.js',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' evita copiar archivos antiguos de la caché HTTP del navegador.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Al tocar una notificación, se abre (o enfoca) la app.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => cached || caches.match('./index.html'));
      return cached || network;
    }),
  );
});
