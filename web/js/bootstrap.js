'use strict';
// The application scripts share one classic-script scope. Load the data before
// running them and preserve the order of their top-level initializers.
(async function boot() {
  const datasets = {
    DATA: 'catalog',
    CLIP_INFO: 'clips',
    levelData: 'levels',
    verTotals: 'totals',
    ICONS: 'icons',
    media: 'media',
  };
  const modules = [
    'ui',
    'catalog',
    'navigation',
    'online',
    'details',
    'facets',
    'relations',
    'logic',
    'logic-plan',
    'logic-editor',
    'coverage',
    'filters',
    'precise',
    'keywords',
    'results',
    'search',
    'events',
    'exports',
    'selection',
    'versions',
    'tray',
    'fields',
    'people',
    'query',
    'episode-review',
    'episodes',
    'filter-builder',
    'player',
    'csv-reader',
    'csv-search',
    'start',
    'playlist',
  ];
  const main = document.querySelector('#main');
  document.body.inert = true;
  main.setAttribute('aria-busy', 'true');
  let bootError;
  const onError = (e) => {
    bootError = e.error || new Error(e.message);
  };
  window.addEventListener('error', onError);
  try {
    await Promise.all(
      Object.entries(datasets).map(async ([key, name]) => {
        const res = await fetch('./data/' + name + '.json');
        if (!res.ok) throw new Error(name + '.json HTTP ' + res.status);
        const data = await res.json();
        if (name === 'catalog') {
          window.catalogApi = res.headers.get('X-Catalog-API') === '1';
          const demo = window.catalogApi && !data.localCatalog && !data.internal;
          window.catalogPreviews = demo && res.headers.get('X-Catalog-Previews') === '1';
          window.catalogExtraPreviews = demo
            ? (res.headers.get('X-Catalog-Extra-Previews') || '').split(',').filter(Boolean)
            : [];
        }
        if (key === 'media') {
          window.IMAGES = data.images;
          window.BIG = data.large;
        } else window[key] = data;
      }),
    );
    await Promise.all(
      modules.map(
        (name) =>
          new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.async = false;
            script.src = './js/' + name + '.js';
            script.onload = resolve;
            script.onerror = () => reject(new Error('无法加载 ' + name + '.js'));
            document.head.appendChild(script);
          }),
      ),
    );
    if (bootError) throw bootError;
  } catch (err) {
    console.error('影视资源库加载失败', err);
    main.innerHTML =
      '<div class="empty" role="alert"><h2>资源库加载失败</h2><p>请通过站点地址访问，并检查网络连接。</p><button type="button" class="primary">重新加载</button></div>';
    main.querySelector('button').onclick = () => location.reload();
  } finally {
    window.removeEventListener('error', onError);
    main.removeAttribute('aria-busy');
    document.body.inert = false;
  }
})();
