// Offline copy. A new version is downloaded whole in the background. The app
// switches to it only when `idle()` says so, never during a game or a scan.
let registration = null, outdated = false, idle = () => false;

export function switchVersion() {
  if (!idle()) return;
  if (outdated) location.reload();
  else if (navigator.serviceWorker?.controller) registration?.waiting?.postMessage('activate');
}

export async function keepOffline(isIdle) {
  idle = isIdle;
  const sw = navigator.serviceWorker;
  if (!sw) return;
  if (location.hostname === 'localhost') { // while developing, always use the files as they are
    for (const reg of await sw.getRegistrations()) reg.unregister();
    return;
  }
  let had = !!sw.controller; // the first one ever is this same version
  sw.addEventListener('controllerchange', () => {
    if (had) { outdated = true; switchVersion(); }
    had = true;
  });
  registration = await sw.register('./sw.js');
  registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', switchVersion));
  // A version already waiting only shows up here a moment later.
  setTimeout(switchVersion, 500);
}
