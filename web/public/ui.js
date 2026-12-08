document.addEventListener('submit', event => {
  const prompt = event.target.dataset.confirm;
  if (prompt && !window.confirm(prompt)) event.preventDefault();
});

const accountMenu = document.querySelector('.account-menu');
if (accountMenu) {
  document.addEventListener('click', event => {
    if (!accountMenu.contains(event.target)) accountMenu.open = false;
  });
  accountMenu.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !accountMenu.open) return;
    accountMenu.open = false;
    accountMenu.querySelector('summary').focus();
  });
}

const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
const precisePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
const spotlightSelector = '.course-row, .stat-card, .shortcut, .welcome';
let spotlightFrame;
let spotlightPosition;

document.addEventListener('pointermove', event => {
  if (!motion.matches || !precisePointer.matches || event.pointerType === 'touch') return;
  const surface = event.target.closest?.(spotlightSelector);
  if (!surface) return;

  spotlightPosition = { surface, x: event.clientX, y: event.clientY };
  if (spotlightFrame) return;
  spotlightFrame = requestAnimationFrame(() => {
    spotlightFrame = undefined;
    const { surface, x, y } = spotlightPosition;
    const bounds = surface.getBoundingClientRect();
    surface.style.setProperty('--pointer-x', x - bounds.left + 'px');
    surface.style.setProperty('--pointer-y', y - bounds.top + 'px');
  });
}, { passive: true });

document.addEventListener('click', event => {
  if (!motion.matches || event.defaultPrevented) return;
  const control = event.target.closest?.('button:not(:disabled), a.button');
  if (!control || typeof control.animate !== 'function') return;

  const bounds = control.getBoundingClientRect();
  const ripple = document.createElement('span');
  ripple.className = 'press-ripple';
  ripple.setAttribute('aria-hidden', 'true');
  ripple.style.left = (event.detail ? event.clientX - bounds.left : bounds.width / 2) + 'px';
  ripple.style.top = (event.detail ? event.clientY - bounds.top : bounds.height / 2) + 'px';
  ripple.style.setProperty('--ripple-size', Math.max(bounds.width, bounds.height) * 2 + 'px');
  control.append(ripple);

  const animation = ripple.animate([
    { transform: 'translate(-50%, -50%) scale(0)', opacity: .28 },
    { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 }
  ], { duration: 500, easing: 'cubic-bezier(.18,.76,.27,1)' });
  const remove = () => ripple.remove();
  animation.finished.then(remove, remove);
});
