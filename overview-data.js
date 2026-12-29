/* One verified dashboard download per load/refresh, shared by all chart panels.
 * The Pages build emits compressed and plain copies of the exact public parts.
 * Older deployments/browsers can still read the original parts.
 */
(function () {
  'use strict';
  const nativeFetch = window.fetch.bind(window);
  const target = new URL('./data.json', location.href);
  const parts = Array.from({length: 5}, (_, i) => 'data-part-' + (i + 1) + '.txt');
  const MAX_MS = 45000;
  const REUSE_MS = 60000;
  let active = null;
  let last = null;
  let loadedAt = 0;

  function validate(text) {
    const value = JSON.parse(text);
    if (!value || !value.data || !value.histories ||
        !['CHN', 'USA', 'JPN', 'FRA', 'DEU', 'AUS'].every(id =>
          value.data[id] && typeof value.data[id] === 'object')) {
      throw new Error('Unvollständiger Makro-Datenstand');
    }
    return text;
  }

  async function download(path, deadline, gzip) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error('Zeitlimit beim Laden erreicht');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), left);
    try {
      const response = await nativeFetch(new URL(path, target).href, {
        cache: 'no-store', signal: controller.signal
      });
      if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
      if (gzip) {
        if (!response.body) throw new Error('Komprimierte Datei fehlt');
        return await new Response(
          response.body.pipeThrough(new DecompressionStream('gzip'))
        ).text();
      }
      return await response.text();
    } finally { clearTimeout(timeout); }
  }

  async function read() {
    const deadline = Date.now() + MAX_MS;
    // Prefer a single, small compressed artifact; plain JSON is compatible
    // with browsers without DecompressionStream and servers without gzip.
    if (typeof DecompressionStream === 'function') {
      try { return validate(await download('data.json.gz', deadline, true)); }
      catch (_) { /* fall back while still within the common time budget */ }
    }
    try { return validate(await download('data.json', deadline, false)); }
    catch (_) { /* support old split-only Pages deployments */ }
    try {
      return validate((await Promise.all(parts.map(p => download(p, deadline, false)))).join(''));
    } catch (error) {
      throw new Error('Makrodaten konnten nicht geladen werden: ' +
        (error.name === 'AbortError' || Date.now() >= deadline
          ? 'Zeitlimit erreicht' : error.message));
    }
  }

  function shared(force) {
    if (active) return active;
    if (!force && last !== null && Date.now() - loadedAt < REUSE_MS)
      return Promise.resolve(last);
    active = read().then(text => {
      last = text;
      loadedAt = Date.now();
      return text;
    }).finally(() => { active = null; });
    return active;
  }

  window.fetch = function (input, init) {
    let url;
    try {
      url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
    } catch (_) { return nativeFetch(input, init); }
    const method = (init && init.method) || (input && input.method) || 'GET';
    if (method.toUpperCase() !== 'GET' || url.origin !== target.origin || url.pathname !== target.pathname)
      return nativeFetch(input, init);
    // An explicit main-dashboard refresh starts a new download; panel requests
    // join an active download or reuse the verified response for a short time.
    return shared(url.searchParams.has('refresh')).then(text =>
      new Response(text, {status: 200, headers: {'Content-Type': 'application/json; charset=utf-8'}}));
  };
})();
