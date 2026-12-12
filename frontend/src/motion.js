const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const active = new Set();

export function durationFor(ms) {
  const mode = document.documentElement.dataset.motion;
  if (reduced.matches || mode === 'off') return 0;
  return Math.round(ms * (mode === 'subtle' ? .6 : mode === 'expressive' ? 1.35 : 1));
}

// Finalizar, em vez de cancelar, permite ao Vue remover as linhas em saída.
export function finishIfReduced() {
  if (!durationFor(1)) for (const animation of active) animation.finish();
}
reduced.addEventListener('change', finishIfReduced);

export function playMotion(el, frames, options) {
  const duration = durationFor(options.duration);
  if (!duration || document.hidden || !el?.animate) return;
  const animation = el.animate(frames, { easing: 'cubic-bezier(.2,.75,.3,1)', ...options, duration });
  active.add(animation);
  const forget = () => active.delete(animation);
  animation.finished.then(forget, forget);
  return animation;
}

const slides = new WeakMap();
export function slidePane(el, forward, id) {
  if (!el) return;
  slides.get(el)?.cancel();
  const effect = playMotion(el, [
    { opacity: .65, transform: 'translateX(' + (forward ? 9 : -9) + 'px)' },
    { opacity: 1, transform: 'none' },
  ], { duration: 180, id });
  if (effect) slides.set(el, effect);
}
