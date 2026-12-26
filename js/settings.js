// Preferences for this device. The storage key is the app's first name, so
// choices made before it was renamed still apply.
const KEY = 'murdoku';
const DEFAULTS = { view: 'scene', dim: true, nudge: false, timer: true, helped: false, lang: '' };

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...DEFAULTS }; }
}
export const settings = load();
export function saveSettings(changes) {
  Object.assign(settings, changes);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}
