import { durationFor, playMotion } from './motion.js';
// Só mede o item que está saindo. A lista ao redor continua no fluxo, inclusive se dois avisos expirarem juntos.
const running = new WeakMap();
function play(el, done, frames, options) {
  const motion = playMotion(el, frames, options);
  if (!motion) return done();
  running.set(el, motion);
  motion.onfinish = () => {
    running.delete(el);
    done();
  };
}
function cancelMotion(el) {
  running.get(el)?.cancel();
  running.delete(el);
  el.inert = false;
}
export function listMotion(kind, enabled = () => true) {
  const row = kind === 'conversation' || kind === 'file';
  const bot = kind === 'bot';
  const skip = el => !enabled() || document.hidden || !el.animate || !durationFor(1);
  return {
    css: false,
    onEnter(el, done) {
      if (skip(el)) return done();
      const start = row ? 'translateX(-8px)' : bot ? 'translateX(14px) scale(.98)' : 'translateY(-8px) scale(.96)';
      play(el, done, [{ opacity: 0, transform: start }, { opacity: 1, transform: 'none' }],
        { duration: row ? 185 : 230, easing: 'cubic-bezier(.18,.8,.28,1)' });
    },
    onLeave(el, done) {
      if (skip(el) || !el.offsetHeight) return done();
      el.inert = true;
      const height = el.offsetHeight + 'px';
      const end = row ? 'translateX(-12px)' : bot ? 'translateX(18px) scale(.97)' : 'translateY(-6px) scale(.96)';
      const base = { minHeight: '0px', overflow: 'hidden', boxSizing: 'border-box' };
      play(el, done, [
        { ...base, height, opacity: 1, transform: 'none' },
        { ...base, offset: .48, opacity: .12, transform: end },
        { ...base, height: '0px', opacity: 0, transform: end, paddingBlock: '0px',
          borderBlockWidth: '0px', marginTop: '0px', marginBottom: row ? '0px' : '-8px' },
      ], { duration: row ? 190 : 230, easing: 'cubic-bezier(.32,0,.2,1)' });
    },
    onEnterCancelled: cancelMotion,
    onLeaveCancelled: cancelMotion,
  };
}
