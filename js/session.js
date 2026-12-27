// While a case is on screen: saves it, runs its clock, keeps the screen awake.
import { complain } from './ui.js';
import { stopwatch } from './game.js';
import { putCase } from './store.js';

// `onTick` runs twice a second, to show the time.
export function openSession(c, onTick) {
  const watch = stopwatch(c.elapsed);
  let saveTimer = 0, lock = null, over = false;
  const flush = () => {
    clearTimeout(saveTimer);
    c.updated = Date.now();
    c.elapsed = watch.read();
    return putCase(c).catch(complain);
  };
  const resume = () => {
    if (!c.solved) watch.start();
    navigator.wakeLock?.request('screen').then((l) => { if (over) l.release(); else lock = l; }).catch(() => {});
  };
  const onVisibility = () => { if (document.hidden) { watch.pause(); flush(); } else resume(); };
  document.addEventListener('visibilitychange', onVisibility);
  const autosave = setInterval(() => { if (!document.hidden && !c.solved) flush(); }, 15000);
  const tick = setInterval(onTick, 500);
  if (!document.hidden) resume();

  return {
    time: watch.read,
    startClock: watch.start,
    stopClock: watch.pause,
    save() { clearTimeout(saveTimer); if (!over) saveTimer = setTimeout(flush, 250); },
    async close() {
      over = true;
      watch.pause();
      clearInterval(tick);
      clearInterval(autosave);
      document.removeEventListener('visibilitychange', onVisibility);
      lock?.release().catch(() => {});
      await flush();
    },
  };
}
