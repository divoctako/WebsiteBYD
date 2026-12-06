// Car installment calculator (flat rate). Prices and perks come from the Offers tab through
// offer-sync.js; rates come from the "Interest Rate" tab: row 1 = years, column A = down payment %.
(() => {
  const SHEET = '1MN8TRZ-CVVis89pWGyiSuG0haZacUT_SDMhiGe0i1xo';
  const RATE_TAB = 'Interest Rate';
  const RATE_CACHE = 'pir-rates-v1-' + SHEET;
  const MAX_DOWN = 0.9; // keep at least 10% of the price financed

  // Mock table, also used offline or while the sheet tab is empty. % per year, flat rate.
  const FALLBACK = {
    downs: [10, 15, 20, 25],
    years: [4, 5, 6, 7],
    rates: {
      10: {4: 2.68, 5: 2.98, 6: 3.28, 7: 3.58},
      15: {4: 2.38, 5: 2.68, 6: 2.98, 7: 3.28},
      20: {4: 2.08, 5: 2.38, 6: 2.68, 7: 2.98},
      25: {4: 1.88, 5: 2.18, 6: 2.48, 7: 2.78}
    }
  };

  // cars/<id>.webp: each model page's lead photo, cropped tight to the car (and its white
  // backdrop removed for ATTO 1/2) so every model fills its frame the same way.
  // Sources: atto-1 color-pop-green, atto-2 green, atto-3 white, dolphin car-front-cutout,
  // seal-5 color-white, seal-6 green, sealion-5 space-grey-model, sealion-6 performance-car,
  // sealion-7 car-color-pulse-purple-hd (all in <model>/assets/).
  const heroSrc = id => 'cars/' + id + '.webp';
  const CAR_RATIO = 2; // frame width : height

  const $ = selector => document.querySelector(selector);
  const fmt = value => Math.round(value).toLocaleString('th-TH');
  const money = value => fmt(value) + ' บาท';
  const pctText = value => (Math.round(value * 10) / 10).toLocaleString('th-TH') + '%';

  let table = FALLBACK;
  const params = new URLSearchParams(location.search);
  const state = {
    model: models.some(m => m.id === params.get('model')) ? params.get('model') : models[0].id,
    trim: params.get('trim'),
    downPct: 25,       // set when a % chip is chosen
    downAmount: null,  // set when the customer types an amount
    years: 4
  };

  /* ---------- rates from Google Sheets ---------- */
  let requestId = 0;
  function gviz(sheet, range) {
    return new Promise((resolve, reject) => {
      const handler = 'pirRateSheetResponse' + ++requestId;
      const script = document.createElement('script');
      const query = new URLSearchParams({
        sheet, range, headers: '0',
        tqx: 'out:json;responseHandler:' + handler,
        t: String(Math.floor(Date.now() / 60000))
      });
      const finish = (done, value) => {
        clearTimeout(timer);
        script.remove();
        delete window[handler];
        done(value);
      };
      const fail = () => finish(reject, new Error('Sheet unavailable'));
      const timer = setTimeout(fail, 15000);
      window[handler] = result => finish(resolve, result);
      script.onerror = fail;
      script.onload = () => { if (window[handler]) fail(); };
      script.src = 'https://docs.google.com/spreadsheets/d/' + SHEET + '/gviz/tq?' + query;
      document.head.append(script);
    });
  }

  const asPercent = value => {
    const number = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(/[%\s,]/g, ''));
    if (!Number.isFinite(number)) return null;
    return number > 0 && number < 1 ? number * 100 : number; // cells formatted as % arrive as fractions
  };

  function parseRates(rows) {
    const header = rows[0] || [];
    const yearCols = [];
    header.forEach((cell, col) => {
      const years = asPercent(cell);
      if (col > 0 && Number.isInteger(years) && years > 0 && years <= 10) yearCols.push([col, years]);
    });
    const rates = {};
    const downs = [];
    for (const row of rows.slice(1)) {
      const down = asPercent(row[0]);
      if (!(down > 0 && down < 100)) continue;
      const tier = {};
      for (const [col, years] of yearCols) {
        const rate = asPercent(row[col]);
        if (rate !== null && rate >= 0 && rate < 30) tier[years] = rate;
      }
      if (Object.keys(tier).length) { rates[down] = tier; downs.push(down); }
    }
    if (!downs.length || !yearCols.length) throw Error('Rate table is empty');
    return {downs: downs.sort((a, b) => a - b), years: yearCols.map(([, y]) => y).sort((a, b) => a - b), rates};
  }

  function useRates(next, source) {
    table = next;
    document.documentElement.dataset.rateSource = source;
    if (!table.years.includes(state.years)) state.years = table.years[0];
    if (state.downAmount === null && !table.downs.includes(state.downPct)) state.downPct = table.downs.at(-1);
    renderDownChips();
    renderYearChips();
    calculate();
  }

  async function refreshRates() {
    if (document.hidden) return;
    try {
      const result = await gviz(RATE_TAB, 'A:Z');
      if (result.status !== 'ok') throw Error('Sheet unavailable');
      const rows = result.table.rows.map(row => row.c.map(cell => cell?.v ?? null));
      const next = parseRates(rows);
      if (JSON.stringify(next) !== JSON.stringify(table)) useRates(next, 'google-sheets');
      document.documentElement.dataset.rateSource = 'google-sheets';
      try { localStorage.setItem(RATE_CACHE, JSON.stringify(next)); } catch {}
    } catch (error) {
      console.warn('BYD rate sync:', error.message);
    }
  }

  /* ---------- rendering ---------- */
  function chip(label, pressed, onSelect, sub) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(pressed));
    button.append(Object.assign(document.createElement('span'), {textContent: label}));
    if (sub) button.append(Object.assign(document.createElement('small'), {textContent: sub}));
    button.addEventListener('click', onSelect);
    return button;
  }

  const offer = () => offers[state.model];
  // Perks without the Offers tab's interest line: the Interest Rate tab sets the rate shown here.
  const perkList = () => {
    const all = offer().extra ? [...new Set([...offer().highlights, ...offer().extra])] : offerDetails(offer());
    return all.filter(text => !/^ดอกเบี้ย\s*[\d.]+\s*%/.test(text));
  };
  const price = () => offer().prices[state.trim];

  function renderModels() {
    $('#model-options').replaceChildren(...models.map(model => chip(model.name, model.id === state.model, () => {
      state.model = model.id;
      state.trim = null;
      renderAll();
    })));
  }

  function renderTrims() {
    const prices = offer().prices;
    if (!Object.hasOwn(prices, state.trim)) state.trim = Object.keys(prices)[0];
    $('#trim-options').replaceChildren(...Object.entries(prices).map(([trim, amount]) =>
      chip(trim, trim === state.trim, () => { state.trim = trim; renderTrims(); calculate(); }, money(amount))));
  }

  function renderDownChips() {
    $('#down-options').replaceChildren(...table.downs.map(down =>
      chip(down + '%', state.downAmount === null && down === state.downPct, () => {
        state.downPct = down;
        state.downAmount = null;
        renderDownChips();
        calculate();
      })));
  }

  function renderYearChips() {
    $('#year-options').replaceChildren(...table.years.map(years =>
      chip(years + ' ปี', years === state.years, () => { state.years = years; renderYearChips(); calculate(); }, years * 12 + ' งวด')));
  }

  function renderCar() {
    const model = models.find(m => m.id === state.model);
    const image = $('#car-image');
    image.src = heroSrc(model.id);
    image.alt = 'BYD ' + model.name;
    $('#car-power').textContent = model.power;
    $('#car-name').textContent = 'BYD ' + model.name;
    $('#perks-title').textContent = 'BYD ' + model.name;
    const perks = perkList();
    $('#perk-list').replaceChildren(...perks.map(text => Object.assign(document.createElement('li'), {textContent: text})));
  }

  function renderAll() {
    renderModels();
    renderTrims();
    renderCar();
    calculate();
    const url = new URL(location.href);
    url.searchParams.set('model', state.model);
    url.searchParams.delete('trim');
    history.replaceState(history.state, '', url);
  }

  /* ---------- calculation ---------- */
  function rateFor(downPct, years) {
    const tier = [...table.downs].reverse().find(down => down <= downPct + 1e-9) ?? table.downs[0];
    const row = table.rates[tier];
    const rate = row[years] ?? row[Object.keys(row).map(Number).sort((a, b) => a - b).find(y => y >= years)] ?? Object.values(row).at(-1);
    return {tier, rate};
  }

  const downInput = $('#down-amount');
  let typing = false;
  let lastResult = null;

  function calculate() {
    const carPrice = price();
    const minDown = Math.ceil(carPrice * table.downs[0] / 100);
    const maxDown = Math.floor(carPrice * MAX_DOWN);
    let down = state.downAmount ?? Math.round(carPrice * state.downPct / 100);
    let hint = '';
    if (state.downAmount !== null) {
      if (down < minDown) { hint = 'เงินดาวน์ขั้นต่ำ ' + table.downs[0] + '% คือ ' + money(minDown) + ' จึงคำนวณที่ยอดนี้'; down = minDown; }
      else if (down > maxDown) { hint = 'เงินดาวน์สูงสุด ' + Math.round(MAX_DOWN * 100) + '% ของราคารถ จึงคำนวณที่ ' + money(maxDown); down = maxDown; }
    }
    const downPct = down / carPrice * 100;
    const {tier, rate} = rateFor(downPct, state.years);
    if (!hint && state.downAmount !== null) {
      hint = 'คิดเป็น ' + pctText(downPct) + ' ของราคารถ · ใช้อัตราดอกเบี้ยขั้นดาวน์ ' + tier + '%';
    }

    const financed = carPrice - down;
    const interest = financed * rate / 100 * state.years;
    const months = state.years * 12;
    const monthly = Math.ceil((financed + interest) / months);
    const total = monthly * months;

    if (!typing) downInput.value = fmt(down);
    $('#down-hint').textContent = hint;
    $('#car-price').textContent = 'ราคา ' + money(carPrice);
    $('#result-model').textContent = 'BYD ' + models.find(m => m.id === state.model).name + ' · ' + state.trim;
    $('#out-monthly').textContent = fmt(monthly);
    $('#out-rate').textContent = 'ดอกเบี้ย ' + rate.toFixed(2) + '% ต่อปี · ผ่อน ' + months + ' งวด';
    $('#out-price').textContent = money(carPrice);
    $('#out-down').textContent = money(down) + ' (' + pctText(downPct) + ')';
    $('#out-financed').textContent = money(financed);
    $('#out-interest').textContent = money(interest);
    $('#out-total').textContent = money(total);
    lastResult = {carPrice, down, downPct, financed, interest, monthly, total, months, rate};
  }

  downInput.addEventListener('input', () => {
    const digits = downInput.value.replace(/\D/g, '');
    typing = true;
    if (digits) {
      state.downAmount = Number(digits);
      downInput.value = Number(digits).toLocaleString('th-TH');
      renderDownChips();
      calculate();
    }
    typing = false;
  });
  downInput.addEventListener('blur', () => {
    if (!downInput.value.replace(/\D/g, '')) state.downAmount = null, renderDownChips();
    calculate(); // shows the clamped amount
  });
  downInput.addEventListener('keydown', event => { if (event.key === 'Enter') downInput.blur(); });
  $('#calc-form').addEventListener('submit', event => event.preventDefault());

  // Keep a typed amount as a share of the price when the trim or model changes.
  const keepShare = () => {
    if (state.downAmount === null) return;
    const before = price();
    const share = Math.min(Math.max(state.downAmount, before * table.downs[0] / 100), before * MAX_DOWN) / before;
    queueMicrotask(() => { state.downAmount = Math.round(price() * share); calculate(); });
  };
  $('#model-options').addEventListener('click', keepShare, true);
  $('#trim-options').addEventListener('click', keepShare, true);

  /* ---------- export summary as an image ---------- */
  const loadImage = src => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
  const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter('th', {granularity: 'word'}) : null;
  function wrap(ctx, text, width) {
    const parts = segmenter ? [...segmenter.segment(text)].map(s => s.segment) : [...text];
    const rows = [];
    let line = '';
    for (const part of parts) {
      if (line && ctx.measureText(line + part).width > width) { rows.push(line.trimEnd()); line = part.trimStart(); }
      else line += part;
    }
    if (line) rows.push(line);
    return rows;
  }
  function roundRect(ctx, x, y, w, h, r, fill) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  async function exportImage() {
    if (!lastResult) return;
    const button = $('#export-image');
    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'กำลังสร้างรูป…';
    try {
      const FONT = '"IBM Plex Sans Thai","Leelawadee UI",sans-serif';
      await Promise.all(['400', '600', '700'].map(w => document.fonts.load(w + ' 32px "IBM Plex Sans Thai"', 'กขค'))).catch(() => {});
      const model = models.find(m => m.id === state.model);
      const [logo, car] = await Promise.all([
        loadImage('../assets/logo.webp').catch(() => null),
        loadImage(heroSrc(model.id)).catch(() => null)
      ]);
      const perks = perkList();
      const r = lastResult;
      const W = 1080, P = 64, wine = '#590734', ink = '#271723', muted = '#685a63';

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      // measure the perk list first so the canvas fits its content
      ctx.font = '400 28px ' + FONT;
      const perkLines = perks.map(text => wrap(ctx, text, W - P * 2 - 84));
      const perkHeight = perkLines.reduce((sum, rows) => sum + rows.length * 40 + 22, 0);
      const H = 1060 + perkHeight + 230;
      const scale = 2; // crisp on phones
      canvas.width = W * scale;
      canvas.height = H * scale;
      ctx.scale(scale, scale);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, W, H);

      // header
      if (logo) ctx.drawImage(logo, P, 52, 200, 200 * logo.height / logo.width);
      ctx.textAlign = 'right';
      ctx.fillStyle = muted;
      ctx.font = '600 24px ' + FONT;
      ctx.fillText('สรุปค่างวด', W - P, 72);
      ctx.font = '400 22px ' + FONT;
      ctx.fillText(new Date().toLocaleDateString('th-TH', {day: 'numeric', month: 'long', year: 'numeric'}), W - P, 104);
      ctx.textAlign = 'left';

      // car
      let y = 150;
      if (car) { // contain the car in a 400×(400/CAR_RATIO) frame, resting on the frame's bottom
        const bw = 400, bh = bw / CAR_RATIO, by = y + (300 - bh) / 2;
        const s = Math.min(bw / car.width, bh / car.height);
        const w = car.width * s, h = car.height * s;
        ctx.drawImage(car, P + (bw - w) / 2, by + bh - h, w, h);
      }
      const tx = P + 440;
      ctx.fillStyle = wine;
      ctx.font = '700 22px ' + FONT;
      ctx.fillText(model.power, tx, y + 70);
      ctx.fillStyle = ink;
      let nameSize = 54; // shrink long names to one line
      do ctx.font = '700 ' + nameSize + 'px ' + FONT;
      while (ctx.measureText('BYD ' + model.name).width > W - tx - P && --nameSize > 30);
      ctx.fillText('BYD ' + model.name, tx, y + 135);
      ctx.font = '600 30px ' + FONT;
      ctx.fillStyle = muted;
      ctx.fillText('รุ่นย่อย ' + state.trim, tx, y + 230);
      ctx.fillStyle = wine;
      ctx.font = '700 32px ' + FONT;
      ctx.fillText('ราคา ' + money(r.carPrice), tx, y + 278);

      // result card
      y = 490;
      const cardH = 530;
      const gradient = ctx.createLinearGradient(P, y, W - P, y + cardH);
      gradient.addColorStop(0, '#7a2a56');
      gradient.addColorStop(.55, wine);
      gradient.addColorStop(1, '#3c0523');
      roundRect(ctx, P, y, W - P * 2, cardH, 36, gradient);
      const cx = P + 48, cr = W - P - 48;
      ctx.fillStyle = '#ffe1f0';
      ctx.font = '600 28px ' + FONT;
      ctx.fillText('ค่างวดต่อเดือน', cx, y + 70);
      ctx.fillStyle = '#fff';
      ctx.font = '700 96px ' + FONT;
      const monthlyText = fmt(r.monthly);
      ctx.fillText(monthlyText, cx, y + 170);
      const mw = ctx.measureText(monthlyText).width;
      ctx.font = '600 32px ' + FONT;
      ctx.fillText('บาท / เดือน', cx + mw + 20, y + 170);
      ctx.font = '400 24px ' + FONT;
      const pill = 'ดอกเบี้ย ' + r.rate.toFixed(2) + '% ต่อปี · ผ่อน ' + r.months + ' งวด (' + state.years + ' ปี)';
      roundRect(ctx, cx, y + 196, ctx.measureText(pill).width + 40, 46, 23, 'rgba(255,255,255,.14)');
      ctx.fillStyle = '#fff';
      ctx.fillText(pill, cx + 20, y + 228);
      const rows = [
        ['เงินดาวน์', money(r.down) + ' (' + pctText(r.downPct) + ')'],
        ['ยอดจัดไฟแนนซ์', money(r.financed)],
        ['ดอกเบี้ยรวมทั้งหมด', money(r.interest)],
        ['ยอดผ่อนรวม', money(r.total)]
      ];
      rows.forEach(([name, value], i) => {
        const ry = y + 290 + i * 58;
        ctx.fillStyle = 'rgba(255,255,255,.18)';
        ctx.fillRect(cx, ry, cr - cx, 1);
        ctx.font = '400 28px ' + FONT;
        ctx.fillStyle = '#ffe1f0';
        ctx.textAlign = 'left';
        ctx.fillText(name, cx, ry + 42);
        ctx.font = (i === rows.length - 1 ? '700 32px ' : '700 28px ') + FONT;
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'right';
        ctx.fillText(value, cr, ry + 42);
      });
      ctx.textAlign = 'left';

      // perks
      y = 1080;
      ctx.fillStyle = wine;
      ctx.font = '700 22px ' + FONT;
      ctx.fillText('โปรโมชันและของแถม', P, y);
      y += 30;
      ctx.font = '400 28px ' + FONT;
      for (const lines of perkLines) {
        ctx.beginPath();
        ctx.arc(P + 18, y + 22, 16, 0, Math.PI * 2);
        ctx.fillStyle = wine;
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '700 18px ' + FONT;
        ctx.textAlign = 'center';
        ctx.fillText('✓', P + 18, y + 29);
        ctx.textAlign = 'left';
        ctx.font = '400 28px ' + FONT;
        ctx.fillStyle = ink;
        lines.forEach((row, i) => ctx.fillText(row, P + 56, y + 32 + i * 40));
        y += lines.length * 40 + 22;
      }

      // footer
      y = H - 190;
      ctx.fillStyle = '#e4dade';
      ctx.fillRect(P, y, W - P * 2, 1);
      ctx.fillStyle = muted;
      ctx.font = '400 22px ' + FONT;
      wrap(ctx, 'ตัวเลขเป็นการประมาณการเบื้องต้น อัตราดอกเบี้ยและการอนุมัติขึ้นอยู่กับเงื่อนไขของสถาบันการเงิน', W - P * 2)
        .forEach((row, i) => ctx.fillText(row, P, y + 44 + i * 32));
      ctx.fillStyle = ink;
      ctx.font = '600 26px ' + FONT;
      ctx.fillText('BYD PI-R Motor · ขอนแก่น 093-319-3303 · สกลนคร 062-360-2776', P, H - 56);

      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      const name = 'ค่างวด-BYD-' + model.name.replace(/\s+/g, '-') + '-' + state.trim.replace(/\s+/g, '-') + '.png';
      const file = new File([blob], name, {type: 'image/png'});
      // phones: open the share sheet (save to Photos, send via LINE); desktop: download
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({files: [file]})) {
        await navigator.share({files: [file], title: 'สรุปค่างวด BYD ' + model.name}).catch(() => {});
      } else {
        const link = Object.assign(document.createElement('a'), {href: URL.createObjectURL(blob), download: name});
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      }
    } catch (error) {
      console.warn('Export image:', error);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }
  $('#export-image').addEventListener('click', exportImage);

  /* ---------- contact dialog ---------- */
  const contact = $('#contact-dialog');
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-contact') && !contact.open) {
      contact.showModal();
      getComputedStyle(contact, '::backdrop').opacity;
      contact.classList.add('is-visible');
    }
    if (button.hasAttribute('data-dialog-close')) closeContact();
  });
  async function closeContact() {
    if (!contact.open || contact.dataset.closing) return;
    contact.dataset.closing = '1';
    contact.classList.remove('is-visible');
    const fades = contact.getAnimations().filter(a => a.transitionProperty === 'opacity');
    await Promise.allSettled(fades.map(a => a.finished));
    contact.close();
    delete contact.dataset.closing;
  }
  contact.addEventListener('cancel', event => { event.preventDefault(); closeContact(); });
  contact.addEventListener('click', event => { if (event.target === contact) closeContact(); });

  /* ---------- start ---------- */
  if (params.get('trim') && offers[state.model]?.prices[params.get('trim')]) state.trim = params.get('trim');
  try {
    const saved = localStorage.getItem(RATE_CACHE);
    if (saved) table = JSON.parse(saved), document.documentElement.dataset.rateSource = 'cache';
  } catch {}
  if (!document.documentElement.dataset.rateSource) document.documentElement.dataset.rateSource = 'mock';
  if (!table.years.includes(state.years)) state.years = table.years[0];
  if (!table.downs.includes(state.downPct)) state.downPct = table.downs.at(-1);
  renderDownChips();
  renderYearChips();
  renderAll();
  document.addEventListener('offers-updated', () => { renderTrims(); renderCar(); calculate(); });
  refreshRates();
  setInterval(refreshRates, 60000);
  document.addEventListener('visibilitychange', refreshRates);
})();
