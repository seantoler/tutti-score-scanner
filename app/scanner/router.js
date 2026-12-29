// router.js — which screen to show, read from the page's address.
//
// Every screen has its own address, as every view in Tutti Studio has, so
// the phone's Back button, refreshing and bookmarks all work. The
// addresses live after the "#", so the app stays one page: changing screens
// never reloads it, and the work cleaning pages in the background (a Web
// Worker, built later) is never stopped by moving around.
//
//   #/library?q=mermaid&work=The+Little+Mermaid&sort=title   the Library, with its search and filters
//   #/new                                                    New piece
//   #/piece/<id>                                             a piece's page
//   #/piece/<id>/camera                                      its camera, photos one after another
//   #/piece/<id>/details                                     Edit details
//   #/piece/<id>/view/<page number>                         one page, large (the viewer)
//   #/piece/<id>/edit/<page number>                         Edit page: its corners, Rotate, an eraser

export function readAddress() {
  const hash = window.location.hash.replace(/^#/, '') || '/library';
  const [path, query = ''] = hash.split('?');
  const parts = path.split('/').filter(Boolean);
  return {
    screen: parts[0] || 'library',
    id: parts[1] || null,
    sub: parts[2] || null,
    subId: parts[3] || null,
    query: new URLSearchParams(query),
  };
}

// Writes a new address. replace: true changes it without adding a Back
// step, for things that change as you type (the search box).
export function goTo(path, query, { replace = false } = {}) {
  const text = query && query.toString() ? `${path}?${query.toString()}` : path;
  const address = `#${text}`;
  if (window.location.hash === address) return;
  if (replace) {
    // Replacing the address fires no hashchange, so the module is told here: a screen that
    // can follow its own new address (the viewer's page, the Library's filters) updates
    // itself, and any other change of screen (Delete piece → the Library, Retake → the
    // camera and back) shows the new screen.
    window.history.replaceState(null, '', address);
    window.dispatchEvent(new Event(ADDRESS_REPLACED));
  } else {
    window.location.hash = text;
  }
}

// Calls onChange whenever the address changes (a link, Back or Forward).
const ADDRESS_REPLACED = 'scanner-address-replaced';

export function watchAddress(onChange, signal) {
  window.addEventListener('hashchange', () => onChange(readAddress()), { signal });
  window.addEventListener(ADDRESS_REPLACED, () => onChange(readAddress()), { signal });
}
