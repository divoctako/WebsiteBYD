// Public, read-only Google Sheets feed. The bundled offers are the offline starting point.
(() => {
  const sheet = '1MN8TRZ-CVVis89pWGyiSuG0haZacUT_SDMhiGe0i1xo';
  const endpoint = 'https://docs.google.com/spreadsheets/d/' + sheet + '/gviz/tq';
  const cacheKey = 'pir-offers-v1-' + sheet;
  const detailId = document.currentScript.dataset.model;
  const section = detailId && document.querySelector('[data-live-offer]');
  const lines = value => String(value ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  let previous = '';
  let loading = false;
  let requestId = 0;

  function readSheet() {
    // The public Visualization endpoint delivers its result to a script callback.
    return new Promise((resolve, reject) => {
      const callback = 'pirOfferSheetResponse' + ++requestId;
      const script = document.createElement('script');
      const query = new URLSearchParams({
        sheet: 'Offers',
        headers: '1',
        range: 'A:E',
        tqx: 'out:json;responseHandler:' + callback,
        t: String(Math.floor(Date.now() / 60000))
      });
      const finish = (callback, value) => {
        clearTimeout(timeout);
        script.remove();
        delete window[handler];
        callback(value);
      };
      const handler = callback;
      const fail = () => finish(reject, new Error('Sheet unavailable'));
      const timeout = setTimeout(fail, 15000);
      window[handler] = result => finish(resolve, result);
      script.onerror = fail;
      script.onload = () => {
        if (window[handler]) fail();
      };
      script.src = endpoint + '?' + query;
      document.head.append(script);
    });
  }

  function updateDetail() {
    if (!section) return;
    const offer = offers[detailId];
    const prices = section.querySelector('dl');
    const perks = section.querySelector('ul');
    prices.replaceChildren();
    perks.replaceChildren();
    for (const [name, price] of Object.entries(offer.prices)) {
      const row = document.createElement('div');
      for (const [tag, text] of [['dt',name], ['dd',baht(price)]]) {
        const cell = document.createElement(tag);
        cell.textContent = text;
        row.append(cell);
      }
      prices.append(row);
    }
    for (const text of offerDetails(offer)) {
      const li = document.createElement('li');
      li.textContent = text;
      perks.append(li);
    }
  }

  function apply(rows) {
    const snapshot = JSON.stringify(rows);
    if (snapshot === previous) return;
    const next = Object.create(null);
    for (const [id, trim, amount, highlights, extra] of rows) {
      if (!models.some(model => model.id === id) || typeof trim !== 'string' || !trim.trim() ||
          !Number.isSafeInteger(amount) || amount <= 0) throw Error('Invalid price row');
      const offer = next[id] ??= {prices:Object.create(null), highlights:[], extra:[]};
      if (Object.hasOwn(offer.prices, trim.trim())) throw Error('Duplicate trim');
      offer.prices[trim.trim()] = amount;
      offer.highlights.push(...lines(highlights));
      offer.extra.push(...lines(extra));
    }
    if (!models.every(model => next[model.id])) throw Error('Incomplete model list');
    Object.assign(offers, next);
    previous = snapshot;
    updateDetail();
    document.dispatchEvent(new Event('offers-updated'));
  }

  async function refresh() {
    if (loading || document.hidden) return;
    loading = true;
    try {
      const result = await readSheet();
      if (result.status !== 'ok') throw Error('Sheet unavailable');
      const rows = result.table.rows.map(row => row.c.map(cell => cell?.v ?? null))
        .filter(row => row.some(value => value !== null && value !== ''));
      apply(rows);
      document.documentElement.dataset.offerSource = 'google-sheets';
      try { localStorage.setItem(cacheKey, JSON.stringify(rows)); } catch {}
    } catch (error) { console.warn('BYD price sync:', error.message); }
    finally { loading = false; }
  }

  updateDetail();
  try { const saved = localStorage.getItem(cacheKey); if (saved) apply(JSON.parse(saved)); } catch {}
  refresh();
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', refresh);
})();
