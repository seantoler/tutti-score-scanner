// start.js — starts the stand-alone web app: makes its host and mounts the scanner.
//
// Tutti Studio and the native apps will each have their own small start
// file like this one, giving the same module their own host.

import { mountScanner } from '../scanner/scanner-module.js';
import { makeStandaloneHost, askToKeepStorage } from './standalone-host.js';
import { loadSamplesIfAsked } from './samples.js';

const place = document.querySelector('[data-score-scanner]');

function showProblem(error) {
  const problem = document.createElement('p');
  problem.className = 'standalone-start-problem';
  problem.textContent = `The scanner couldn't start: ${error.message}`;
  place.replaceChildren(problem);
}

async function start() {
  const host = makeStandaloneHost();
  // While the app is being built: ?samples adds made-up pieces to try the Library with.
  await loadSamplesIfAsked(host);
  mountScanner(place, host);
  // Ask the browser to keep the library even when the device is low on room.
  askToKeepStorage();
}

// The app works offline once opened: service-worker.js keeps its files.
// Browsers allow this only on https or on this computer (localhost).
// Not inside the native apps: their files are already on the phone, and a service worker there
// would sit between the app and those files.
const inNativeApp = Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
if ('serviceWorker' in navigator && !inNativeApp) {
  navigator.serviceWorker.register('service-worker.js').catch(() => {
    // Without it the app still works; it just needs the network to open.
  });
}

start().catch(showProblem);
