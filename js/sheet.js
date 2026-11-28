// Bottom sheets (help, tutorial, settings, stats): show and hide one, keep the page behind it from scrolling
// while any sheet is open, and stack them in the order they were opened (the last opened on top, whatever
// the markup order: a day's leaderboard over the archive, the leaderboard over a result card).

const BASE = 20; // the sheets' z-index in the stylesheet
let top = BASE;

function update() {
  const open = Array.from(document.querySelectorAll('.sheet')).some((s) => !s.hidden);
  document.body.classList.toggle('sheet-open', open);
  if (!open) top = BASE; // the stack is empty: start counting again
}

export function openSheet(el) {
  el.hidden = false;
  el.style.zIndex = String(++top);
  const scroll = el.querySelector('.sheet-scroll');
  if (scroll) scroll.scrollTop = 0;
  update();
}

export function closeSheet(el) {
  el.hidden = true;
  el.style.zIndex = '';
  update();
}
