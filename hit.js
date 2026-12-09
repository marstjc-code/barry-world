/* Visit counter for Barry's public pages (9 Dec 2026). One anonymous tick per page view to his postbox: which page, and roughly where
   the visitor came from. No cookie, nothing about the visitor is kept. Only counts on the public site, never in ?shot mode, never for a
   browser that has opened any page once with ?me=1 (John's own devices; ?me=0 switches counting back on). */
(function () {
  try {
    var q = new URLSearchParams(location.search);
    if (q.get('me') === '1') localStorage.setItem('barry-me', '1');
    if (q.get('me') === '0') localStorage.removeItem('barry-me');
    if (location.hostname !== 'marstjc-code.github.io' || q.has('shot') || navigator.webdriver || localStorage.getItem('barry-me')) return;
    var path = location.pathname, ref = document.referrer || '';
    var r = /tiktok/i.test(ref) || /tiktok|musical_ly|bytedance/i.test(navigator.userAgent) ? 'tiktok' : /gumroad/i.test(ref) ? 'gumroad'
          : /google|bing|duckduckgo|yahoo|ecosia/i.test(ref) ? 'search' : !ref || ref.indexOf(location.origin) === 0 ? 'direct' : 'other';
    var send = function (p) {
      fetch('https://barry-postbox.pages.dev/hit', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p: p, r: r }) }).catch(function () {});
    };
    var page = /shop\.html$/.test(path) ? 'shop' : /\/art\//.test(path) ? 'art' : /\/pages\//.test(path) ? 'other' : (location.hash === '#village' ? 'village' : 'front');
    send(page);
    if (page === 'front') { var done = false; addEventListener('hashchange', function () { if (!done && location.hash === '#village') { done = true; send('village'); } }); }
  } catch (e) {}
})();
