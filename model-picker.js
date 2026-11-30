(() => {
  const select = document.querySelector('select.model-picker');
  if (!select || !('showPopover' in HTMLElement.prototype)) return;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'model-picker';
  trigger.textContent = select.options[0].text;
  trigger.setAttribute('aria-label', select.getAttribute('aria-label'));
  trigger.setAttribute('aria-expanded', 'false');

  const panel = document.createElement('nav');
  panel.id = 'model-links';
  panel.className = 'model-links';
  panel.classList.toggle('dark', !!select.closest('.album-head'));
  panel.setAttribute('popover', 'auto');
  panel.setAttribute('aria-label', 'เลือกรุ่นรถ BYD');
  trigger.setAttribute('aria-controls', panel.id);
  trigger.popoverTargetElement = panel;
  for (const option of select.options) {
    if (!option.value) continue;
    const link = document.createElement('a');
    link.href = option.value;
    link.textContent = option.text;
    panel.append(link);
  }
  select.replaceWith(trigger);
  document.body.append(panel);

  function place() {
    const r = trigger.getBoundingClientRect();
    const width = Math.min(244, innerWidth - 16);
    const below = innerHeight - r.bottom - 14;
    const above = r.top - 14;
    const upward = below < 320 && above > below;
    Object.assign(panel.style, {
      width: width + 'px',
      left: Math.max(8, Math.min(r.left, innerWidth - width - 8)) + 'px',
      top: upward ? 'auto' : r.bottom + 6 + 'px',
      bottom: upward ? innerHeight - r.top + 6 + 'px' : 'auto',
      maxHeight: Math.max(40, upward ? above : below) + 'px',
      transformOrigin: upward ? 'bottom left' : 'top left'
    });
  }
  panel.addEventListener('beforetoggle', event => {
    const open = event.newState === 'open';
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      place();
      addEventListener('resize', place);
      addEventListener('scroll', place, true);
    } else {
      removeEventListener('resize', place);
      removeEventListener('scroll', place, true);
    }
  });
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      panel.showPopover();
      panel.firstElementChild.focus();
    }
  });
  panel.addEventListener('keydown', event => {
    const step = {ArrowDown: 1, ArrowUp: -1}[event.key];
    if (!step) return;
    event.preventDefault();
    const links = [...panel.children];
    links[(links.indexOf(document.activeElement) + step + links.length) % links.length].focus();
  });
})();
