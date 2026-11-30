(() => {
  const bar = document.querySelector('.bar');
  const picker = bar.querySelector('.model-picker');
  const entries = [...bar.querySelectorAll('a[href^="#"]')].map(link => ({
    link, section: document.getElementById(link.hash.slice(1))
  })).filter(entry => entry.section);
  const sections = [...document.querySelectorAll('main > section[id], footer[id]')];
  let current;
  let scheduled = false;

  function update() {
    scheduled = false;
    const edge = bar.getBoundingClientRect().bottom + 8;
    const section = sections.filter(item => item.getBoundingClientRect().top <= edge).pop();
    const tab = entries.find(entry => entry.section === section)?.link || picker;
    if (current === tab) return;
    current?.removeAttribute('aria-current');
    tab.setAttribute('aria-current', tab === picker ? 'page' : 'location');
    current = tab;
  }

  function schedule() {
    if (!scheduled) requestAnimationFrame(update);
    scheduled = true;
  }
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  addEventListener('pageshow', schedule);
  update();
})();
