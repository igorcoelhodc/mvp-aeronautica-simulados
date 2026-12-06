// pwa.js — Registro do Service Worker e controle discreto de instalação PWA (CSP estrita)

let deferredInstallPrompt = null;
const installListeners = new Set();

export function canPromptInstall() {
  return Boolean(deferredInstallPrompt);
}

export function onInstallAvailabilityChange(callback) {
  if (typeof callback !== 'function') return () => {};
  installListeners.add(callback);
  callback(Boolean(deferredInstallPrompt));
  return () => installListeners.delete(callback);
}

function notifyInstallListeners() {
  const available = Boolean(deferredInstallPrompt);
  installListeners.forEach((cb) => {
    try {
      cb(available);
    } catch {
      // Ignora erros de ouvintes isolados
    }
  });
}

export async function triggerPwaInstall() {
  if (!deferredInstallPrompt) return false;
  try {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    notifyInstallListeners();
    return choice?.outcome === 'accepted';
  } catch {
    deferredInstallPrompt = null;
    notifyInstallListeners();
    return false;
  }
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  notifyInstallListeners();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  notifyInstallListeners();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Falha silenciosa caso o navegador bloqueie Service Workers
    });
  });
}
