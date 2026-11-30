// theme.js — the stand-alone app's light, dark or system theme, as Tutti Studio does it.
//
// Tutti Studio keeps the theme on an empty hidden element at the start of
// <body>, <span id="theme-marker" data-theme="light|dark|system">, and
// tutti-design.css picks every color from it. The stand-alone app uses the
// same marker, so the copied rules work unchanged. Tutti Studio saves the
// choice on the server; here it is saved in this browser only
// (localStorage). Inside Tutti Studio this file isn't loaded: Studio's own
// marker and Theme button are already on the page.
//
// This script is loaded right after the marker (not in <head>), so the
// saved theme is set before anything is drawn and the page never flashes
// the wrong one.

(function setUpTheme() {
  const SAVED_KEY = 'tutti-score-scanner-theme';
  const marker = document.getElementById('theme-marker');
  if (!marker) return;

  function savedTheme() {
    try {
      const saved = localStorage.getItem(SAVED_KEY);
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch {
      return 'system'; // some private windows refuse storage
    }
  }

  // What shows now: "system" means whatever the device is set to.
  function themeShown() {
    const chosen = marker.dataset.theme;
    if (chosen === 'light' || chosen === 'dark') return chosen;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  // The button's name says what a click does, as Tutti's does.
  function nameTheButton(toggle) {
    const words = themeShown() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    toggle.setAttribute('aria-label', words);
    toggle.title = words;
  }

  marker.dataset.theme = savedTheme();

  // The Theme button: shows the other theme at once and saves it as Light
  // or Dark (System is chosen only by never pressing it, as in Tutti, where
  // System is My Profile's choice). The keyboard stays on the button.
  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('[data-theme-toggle]');
    if (!toggle) return;
    nameTheButton(toggle);
    toggle.addEventListener('click', () => {
      const next = themeShown() === 'dark' ? 'light' : 'dark';
      marker.dataset.theme = next;
      try {
        localStorage.setItem(SAVED_KEY, next);
      } catch {
        // Not saved, but still shown for this visit.
      }
      nameTheButton(toggle);
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => nameTheButton(toggle));
  });
}());
