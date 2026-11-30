// start.js — starts the stand-alone web app: makes its host and mounts the scanner.
//
// Tutti Studio and the native apps will each have their own small start
// file like this one, giving the same module their own host.

import { mountScanner } from '../scanner/scanner-module.js';
import { makeStandaloneHost, askToKeepStorage } from './standalone-host.js';

const place = document.querySelector('[data-score-scanner]');

try {
  mountScanner(place, makeStandaloneHost());
  // Ask the browser to keep the library even when the device is low on room.
  askToKeepStorage();
} catch (error) {
  const problem = document.createElement('p');
  problem.className = 'standalone-start-problem';
  problem.textContent = `The scanner couldn't start: ${error.message}`;
  place.replaceChildren(problem);
}
