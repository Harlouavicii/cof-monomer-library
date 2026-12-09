/* COF 单体库 — 离线缓存
 * 策略：
 *   HTML / JS  → 网络优先（拿到就更新缓存，断网才回退），改完内容立即生效，不必再改版本号
 *   图片 / 清单 → 缓存优先（体积大、变动少）
 */
const CACHE = 'cof-mono-v19';
/* 注意：cif.js (2 MB) 与 3Dmol-min.js (~526 KB) 故意不放进预缓存。
 * 它们按需加载，只有当用户点「下载 CIF / 3D 孔道预览」时才会请求；
 * 而 .js 走网络优先分支，取回后会自动写进缓存 —— 点过一次之后离线也能用。 */
const ASSETS = [
  './',
  './index.html',
  './data.js',
  './mol-svg.js',
  './pxrd.js',
  './lab-tools.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* 内容可能变的资源：网络优先 */
function isFreshFirst(url){
  return /\.(html?|js|json)$/i.test(url.pathname) || url.pathname.endsWith('/');
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  const url = new URL(req.url);

  if (isFreshFirst(url)) {
    e.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true })
          .then(hit => hit || caches.match('./index.html')))
    );
    return;
  }

  /* 图片等静态资源：缓存优先 */
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
