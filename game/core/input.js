import { saved } from './storage.js';
const ACTIONS = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  action: ['Space', 'Enter'], pause: ['Escape', 'KeyP'], leave: ['KeyQ'], mute: ['KeyM'], help: ['Slash'],
  super: ['KeyE'], dash: ['ShiftLeft', 'ShiftRight'],
};
// A few binds are the player's to change, from the Esc menu. They are kept in localStorage.
const KEYBINDABLE = ['action', 'super', 'dash', 'pause'];
const BIND_LABELS = { action: 'SHOOT', super: 'SUPER', dash: 'DASH', pause: 'PAUSE' };
let binds = saved.get('binds', {});
function applyBinds() {
  for (const a of KEYBINDABLE) if (Array.isArray(binds[a]) && binds[a].length) ACTIONS[a] = binds[a];
}
applyBinds();
function keyName(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5);
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  return code;
}

export { ACTIONS, KEYBINDABLE, BIND_LABELS, binds, applyBinds, keyName };
