const paints = [...document.querySelectorAll('.swatches button')];
const paintStage = document.querySelector('.paint-stage');
const carPhotos = paints.map((button, index) => {
  if (!index) return paintStage.querySelector('img');
  const photo = new Image();
  photo.src = button.dataset.src;
  photo.alt = button.getAttribute('aria-label');
  photo.setAttribute('aria-hidden', 'true');
  paintStage.append(photo);
  return photo;
});
let lastSelection = 0;
paints.forEach((button, index) => {
  button.addEventListener('click', async () => {
    const request = ++lastSelection;
    try { await carPhotos[index].decode(); } catch { return; }
    if (request !== lastSelection) return;
    paints.forEach((paint, i) => {
      paint.setAttribute('aria-pressed', String(i === index));
      carPhotos[i].classList.toggle('selected', i === index);
      carPhotos[i].setAttribute('aria-hidden', String(i !== index));
    });
    document.querySelector('#paint-name').textContent = button.getAttribute('aria-label');
    document.querySelector('#models').textContent = button.dataset.models;
  });
});
const cabin = document.querySelector('.cabin-view');
const paintSection = document.querySelector('.paint');
const paintEntry = new IntersectionObserver(entries => {
  if (!entries[0].isIntersecting) return;
  paintSection.classList.add('entering');
  paintEntry.disconnect();
});
paintEntry.observe(paintSection);
document.querySelector('#filter').addEventListener('change', event => {
  const groups = document.querySelector('#groups');
  groups.classList.toggle('only-diff', event.target.checked);
  if (event.target.checked) {
    for (const group of groups.querySelectorAll('details:has(.diff)')) group.open = true;
  }
});

const hero = document.querySelector('.hero');
const cards = [...document.querySelectorAll('.highlights a')];
const gallery = document.querySelector('#exterior .gallery');
const steps = [...gallery.querySelectorAll('figure')];
const story = document.createElement('div');
story.className = 'exterior-story';
const stage = document.createElement('div');
stage.className = 'exterior-stage';
stage.setAttribute('aria-hidden', 'true');
const photos = steps.map(step => stage.appendChild(step.querySelector('img').cloneNode()));
gallery.before(story);
story.append(stage, gallery);

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const desktop = matchMedia('(min-width: 721px)');
let activeStep = -1;
let scheduled = false;
let cardObserver;

function drawScroll() {
  scheduled = false;
  if (reduceMotion.matches) return;
  const progress = Math.min(1, Math.max(0, -hero.getBoundingClientRect().top / (hero.clientHeight * .45)));
  hero.style.setProperty('--title-opacity', String(1 - progress));
  hero.style.setProperty('--car-offset', (progress * (desktop.matches ? 20 : 10)) + 'px');
  const cabinBounds = cabin.getBoundingClientRect();
  const cabinProgress = Math.min(1, Math.max(0, (innerHeight - cabinBounds.top) / innerHeight));
  cabin.style.setProperty('--cabin-scale', String(1 + .04 * cabinProgress));
  if (!desktop.matches) return;
  const bounds = story.getBoundingClientRect();
  if (bounds.top > innerHeight || bounds.bottom < 0) return;
  const focalLine = innerHeight * .49;
  let nearest = 0;
  let distance = Infinity;
  steps.forEach((step, index) => {
    const box = step.getBoundingClientRect();
    const delta = Math.abs(box.top + box.height / 2 - focalLine);
    if (delta < distance) { nearest = index; distance = delta; }
  });
  if (nearest === activeStep) return;
  activeStep = nearest;
  steps.forEach((step, index) => {
    step.classList.toggle('current', index === nearest);
    photos[index].classList.toggle('current', index === nearest);
  });
}

function scheduleDraw() {
  if (scheduled || reduceMotion.matches) return;
  scheduled = true;
  requestAnimationFrame(drawScroll);
}

function configureMotion() {
  cardObserver?.disconnect();
  for (const card of cards) card.classList.remove('awaiting', 'revealed');
  if (reduceMotion.matches) return;
  cardObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const card = entry.target;
      card.classList.add('revealed');
      card.classList.remove('awaiting');
      cardObserver.unobserve(card);
    }
  }, { threshold: .08 });
  cards.forEach((card, index) => {
    card.style.setProperty('--delay', (desktop.matches ? 70 * index : 0) + 'ms');
    card.classList.add('awaiting');
    cardObserver.observe(card);
  });
  drawScroll();
}

configureMotion();
reduceMotion.addEventListener('change', configureMotion);
desktop.addEventListener('change', configureMotion);
window.addEventListener('scroll', scheduleDraw, { passive: true });
window.addEventListener('resize', scheduleDraw);
window.addEventListener('load', scheduleDraw);

const readingHeadings = document.querySelectorAll('#adas h2, #specs h2, #contact h2');
const headingObserver = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    target.classList.add('heading-arrived');
    headingObserver.unobserve(target);
  }
}, { threshold: .25 });
readingHeadings.forEach(heading => headingObserver.observe(heading));
