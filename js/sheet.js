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

/** A modal dialog holds the keyboard focus: on Tab, wrap from its last control to its first (and back with Shift), and bring a focus from outside it in. */
export function trapTab(e, dlg) {
  const items = Array.from(dlg.querySelectorAll('button, [href], input, select, textarea, [tabindex]')).filter((el) => !el.disabled && el.tabIndex >= 0 && !el.hidden && el.getClientRects().length > 0);
  if (!items.length) return;
  const i = items.indexOf(document.activeElement);
  let next = null;
  if (i < 0) next = e.shiftKey ? items[items.length - 1] : items[0];
  else if (e.shiftKey && i === 0) next = items[items.length - 1];
  else if (!e.shiftKey && i === items.length - 1) next = items[0];
  if (!next) return;
  e.preventDefault();
  next.focus();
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
