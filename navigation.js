(() => {
  const bar = document.querySelector('.bar');
  const picker = bar.querySelector('.model-picker');
  const entries = [...bar.querySelectorAll('a[href^="#"]')].map(link => ({
    link, section: document.getElementById(link.hash.slice(1))
  })).filter(entry => entry.section);
  const sections = [...document.querySelectorAll('main > section[id], footer[id]')];
  const rail = bar.querySelector('nav');
  const mobile = matchMedia('(max-width: 960px)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let railWidth;
  let current;
  let scheduled = false;

  function update() {
    scheduled = false;
    const edge = bar.getBoundingClientRect().bottom + 8;
    const section = sections.filter(item => item.getBoundingClientRect().top <= edge).pop();
    const tab = entries.find(entry => entry.section === section && entry.link.offsetWidth)?.link || picker;
    if (current === tab && railWidth === rail.clientWidth) return;
    railWidth = rail.clientWidth;
    current?.removeAttribute('aria-current');
    tab.setAttribute('aria-current', tab === picker ? 'page' : 'location');
    current = tab;
    if (mobile.matches && rail.contains(tab)) {
      const bounds = rail.getBoundingClientRect();
      const item = tab.getBoundingClientRect();
      if (item.left < bounds.left + 4 || item.right > bounds.right - 4) {
        rail.scrollBy({
          left: (item.left + item.right - bounds.left - bounds.right) / 2,
          behavior: reducedMotion.matches ? 'instant' : 'smooth'
        });
      }
    }
  }

  function schedule() {
    if (!scheduled) requestAnimationFrame(update);
    scheduled = true;
  }
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--model-header-height', bar.offsetHeight + 'px');
    schedule();
  }).observe(bar);
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  addEventListener('pageshow', schedule);
  update();
})();
