// TaskBan's service worker. The app works online only, so it caches nothing and answers no request
// itself; it exists because Chrome offers "Install app" only to sites that have one with a fetch
// handler. An empty handler leaves every request to the network as usual.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
