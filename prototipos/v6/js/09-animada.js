// 8b.js 2 — the one script of a format 6 page, the same on every template. Pages carry no script of their own: they ask
(() => {
const root = document.documentElement;
const live = matchMedia('(prefers-reduced-motion: no-preference)').matches
&& CSS.supports('animation-timeline: view()') && CSS.supports('order: sibling-index()');
const ready = fn => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn, { once: true }) : fn();
const sheet = css => { const s = new CSSStyleSheet(); s.replaceSync(css); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; };
const guard = (name, fn) => { try { fn(); } catch (error) { console.error(`[8b] ${name} failed`, error); } };
const measures = new Set();
let queued = false;
const measure = fn => { measures.add(fn); guard('measure', fn); };
const remeasure = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; measures.forEach(fn => guard('measure', fn)); }); };
const box = element => {
if (!(element instanceof HTMLElement)) { const r = element.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }
let x = 0, y = 0, node = element;
while (node) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent; }
return { x, y, w: element.offsetWidth, h: element.offsetHeight };
};
let settled;
window.motionReady = new Promise(resolve => { settled = resolve; });

ready(() => {
if (live) guard('copies', () => document.querySelectorAll('[data-8b-copies]').forEach(element => {
const [count, mode] = element.getAttribute('data-8b-copies').trim().split(/\s+/);
const n = Math.max(0, parseInt(count, 10) || 0);
const sources = mode === 'children' ? [...element.children] : [element];
const clean = copy => {
copy.removeAttribute('data-8b-copies');
copy.setAttribute('aria-hidden', 'true');
copy.setAttribute('inert', '');
copy.classList.add('is-copy');
[copy, ...copy.querySelectorAll('[id]')].forEach(node => node.removeAttribute('id'));
[copy, ...copy.querySelectorAll('[data-8b-box]')].forEach(node => node.removeAttribute('data-8b-box'));
copy.querySelectorAll('img').forEach(img => { img.alt = ''; img.removeAttribute('fetchpriority'); });
if (copy.tagName === 'IMG') { copy.alt = ''; copy.removeAttribute('fetchpriority'); }
};
sources.forEach(source => { source.style.setProperty('--copy', 0); source.style.setProperty('--copies', n); });
let anchor = element;
for (let k = 1; k <= n; k++) {
const made = sources.map(source => { const copy = source.cloneNode(true); clean(copy); copy.style.setProperty('--copy', k); return copy; });
if (mode === 'children') element.append(...made);
else { anchor.after(made[0]); anchor = made[0]; }
}
}));

new ResizeObserver(remeasure).observe(document.body);
document.fonts.ready.then(remeasure);
addEventListener('load', remeasure);

guard('box', () => {
const boxes = [...document.querySelectorAll('[data-8b-box]')];
measure(() => {
const writes = [[root, '--doc-h', root.scrollHeight + 'px']], bases = new Map();
for (const element of boxes) {
const section = element.closest('[data-8b-section]') || root;
if (!bases.has(section)) bases.set(section, box(section));
const own = box(element), base = bases.get(section);
const values = { x: own.x - base.x, y: own.y - base.y, px: own.x, py: own.y, w: own.w, h: own.h, cw: element.clientWidth, ch: element.clientHeight, sw: element.scrollWidth, sh: element.scrollHeight };
for (const token of element.getAttribute('data-8b-box').trim().split(/\s+/)) {
const [name, where] = token.split('@');
const target = where === 'section' ? section : where === 'html' ? root : element;
for (const [key, value] of Object.entries(values)) {
const rounded = Math.round(value * 100) / 100;
writes.push([target, `--${name}-${key}`, rounded + 'px'], [target, `--${name}-${key}-n`, rounded]);
}
}
}
for (const [target, name, value] of writes) target.style.setProperty(name, value);
});
});

if (live && matchMedia('(pointer: fine)').matches) guard('wheel', () => {
let target = scrollY, current = scrollY, last = 0, running = false;
const inner = (node, dy) => {
for (; node && node !== document.body && node !== root; node = node.parentElement) {
if (!/(auto|scroll)/.test(getComputedStyle(node).overflowY) || node.scrollHeight <= node.clientHeight) continue;
if (dy > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 0) return true;
}
return false;
};
const step = now => {
current += (target - current) * (1 - Math.exp(-5.3 * Math.min(0.05, (now - last) / 1000)));
last = now;
if (Math.abs(target - current) < 0.5) current = target;
scrollTo({ top: current, behavior: 'instant' });
if (current !== target) requestAnimationFrame(step); else running = false;
};
addEventListener('wheel', event => {
if (event.ctrlKey || document.querySelector(':popover-open') || Math.abs(event.deltaX) > Math.abs(event.deltaY) || inner(event.target, event.deltaY)) return;
event.preventDefault();
if (!running) target = current = scrollY;
const unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? innerHeight : 1;
target = Math.max(0, Math.min(root.scrollHeight - innerHeight, target + event.deltaY * unit * 0.95));
if (!running) { running = true; last = performance.now(); requestAnimationFrame(step); }
}, { passive: false });
});

if (live) guard('enter', () => {
const at = element => { const own = parseFloat(element.getAttribute('data-8b-enter')); return own >= 0 && own <= 100 ? own / 100 : 0.88; };
let pending = [...document.querySelectorAll('[data-8b-motion]')].map(element => ({ element, y: 0, at: at(element), back: /\btoggle\b/.test(element.getAttribute('data-8b-enter')) }));
let checking = false;
const check = () => {
checking = false;
pending = pending.filter(item => { const out = item.y >= scrollY + innerHeight * item.at; item.element.classList.toggle('is-in', !out); return out || item.back; });
};
const queue = () => { if (!checking) { checking = true; requestAnimationFrame(check); } };
measure(() => { pending.forEach(item => { item.y = box(item.element).y; }); queue(); });
addEventListener('scroll', queue, { passive: true });
});

if (live) guard('split', () => {
sheet('[data-8b-split=lines]>.line{display:block;overflow:clip;padding-block:.12em;margin-block:-.12em}[data-8b-split=lines]>.line:not(:last-child){margin-bottom:0}[data-8b-split=lines]>.line+.line{margin-top:-.24em}.line+.line>.line__in{text-indent:0}:where(h1,h2,h3,h4,h5,h6,p,div,blockquote,figcaption,dd,dt):where([data-8b-split="lines"]:has(>.line)){display:flow-root}.line__in{display:block}.kit-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}');
const sources = new WeakMap(), widths = new WeakMap(), segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const span = (className, text) => { const element = document.createElement('span'); element.className = className; if (text != null) element.textContent = text; return element; };
const split = element => {
const mode = element.getAttribute('data-8b-split'), again = sources.has(element);
if (again) element.innerHTML = sources.get(element); else sources.set(element, element.innerHTML);
const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT), texts = [];
while (walker.nextNode()) texts.push(walker.currentNode);
let index = 0;
for (const node of texts) {
const fragment = document.createDocumentFragment();
for (const piece of node.data.split(/(\s+)/)) {
if (!piece) continue;
if (/^\s+$/.test(piece)) { fragment.append(piece); continue; }
const word = span('w');
if (mode === 'chars') {
word.setAttribute('aria-hidden', 'true');
for (const part of segmenter.segment(piece)) { const c = span('c', part.segment); c.style.setProperty('--i', index++); word.append(c); }
} else { word.textContent = piece; if (mode === 'words') word.style.setProperty('--i', index++); }
fragment.append(word);
}
node.replaceWith(fragment);
}
if (mode === 'chars') element.append(span('kit-sr', element.textContent.replace(/\s+/g, ' ').trim()));
if (mode === 'lines') {
const lines = [];
let top = null;
for (const child of [...element.childNodes]) {
const probe = child.nodeType === 1 ? child : null;
const y = probe ? probe.getBoundingClientRect().top : top;
if (probe && (top === null || Math.abs(y - top) > 2)) { lines.push([]); top = y; }
if (!lines.length) lines.push([]);
lines.at(-1).push(child);
}
lines.forEach((nodes, i) => { const line = span('line'), inner = span('line__in'); line.style.setProperty('--i', i); nodes[0].before(line); inner.append(...nodes); line.append(inner); });
index = lines.length;
widths.set(element, element.clientWidth);
}
element.style.setProperty('--n', index);
if (again) element.getAnimations({ subtree: true }).forEach(animation => { if (animation.timeline === document.timeline) try { animation.finish(); } catch {} });
};
const pending = [];
let busy = false;
const drain = () => {
if (busy) return;
const element = pending.shift();
if (!element) return;
busy = true;
setTimeout(() => { guard('split', () => split(element)); busy = false; drain(); }, 0);
};
const near = new IntersectionObserver(entries => entries.forEach(entry => { if (!entry.isIntersecting) return; near.unobserve(entry.target); pending.push(entry.target); drain(); }), { rootMargin: '100% 0px' });
document.fonts.ready.then(() => document.querySelectorAll('[data-8b-split]').forEach(element => near.observe(element)));
measures.add(() => document.querySelectorAll('[data-8b-split="lines"]').forEach(element => { if (sources.has(element) && widths.get(element) !== element.clientWidth) { pending.push(element); drain(); } }));
});

if (live) guard('loops', () => {
sheet('[data-8b-off],[data-8b-off]::before,[data-8b-off]::after{animation-play-state:paused!important}');
const seen = new Set(), loops = new Map(), started = new Set();
let looking = false;
const watch = new IntersectionObserver(entries => {
entries.forEach(entry => entry.isIntersecting ? seen.add(entry.target) : seen.delete(entry.target));
loops.forEach((section, element) => element.toggleAttribute('data-8b-off', !seen.has(element) && !seen.has(section)));
});
const look = animations => animations.forEach(animation => {
const element = animation.effect?.target;
if (!element || loops.has(element) || animation.timeline !== document.timeline || animation.effect.getTiming().iterations !== Infinity) return;
const section = element.closest('[data-8b-section],section,header,footer') || element;
loops.set(element, section); watch.observe(element); watch.observe(section);
});
look(document.getAnimations());
addEventListener('load', () => look(document.getAnimations()));
document.addEventListener('animationstart', event => {
started.add(event.target);
if (!looking) { looking = true; requestAnimationFrame(() => { looking = false; started.forEach(element => look(element.getAnimations({ subtree: true }))); started.clear(); }); }
}, true);
});

document.querySelectorAll('[data-8b-bar~="hide"]').forEach(bar => guard('bar', () => {
let after = 0, last = scrollY, travel = 0, frame = 0;
measure(() => {
const value = (bar.getAttribute('data-8b-bar-after') || '0px').trim();
if (/h$/.test(value)) after = parseFloat(value) * bar.offsetHeight;
else if (/px$|^\d/.test(value)) after = parseFloat(value);
else { const element = document.querySelector(value); after = element ? box(element).y + element.offsetHeight - bar.offsetHeight : 0; }
});
const update = () => {
frame = 0;
const y = scrollY, dy = y - last;
last = y;
if (y <= after || document.querySelector(':popover-open')) { bar.removeAttribute('data-8b-hidden'); travel = 0; return; }
if (Math.sign(dy) !== Math.sign(travel)) travel = 0;
travel += dy;
if (travel > 6) bar.setAttribute('data-8b-hidden', '');
else if (travel < -6) bar.removeAttribute('data-8b-hidden');
};
addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
bar.addEventListener('focusin', () => bar.removeAttribute('data-8b-hidden'));
update();
}));

document.addEventListener('click', event => {
const link = event.target.closest?.('a[href]');
const open = link?.closest(':popover-open');
if (open) open.hidePopover();
});

if (live) document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(settled))); else settled();
});
})();
