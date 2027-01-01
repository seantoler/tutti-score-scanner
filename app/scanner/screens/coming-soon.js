// coming-soon.js — stands in for a screen that is designed but not built yet.
//
// The design for each is on the Doop canvas "Tutti Score Scanner"; the
// steps that build them are in docs/PLAN.md. Each one says so plainly and
// offers the way back, so trying the app never ends in a blank page.

import { element } from '../dom.js';

const NAMES = new Map([
  ['new', 'New piece'],
  ['piece', 'The piece\'s page'],
]);

export function comingSoonScreen({ address }) {
  const root = element('div', 'scanner-coming-soon');
  const name = NAMES.get(address.screen) || 'This screen';
  root.append(
    element('h1', '', name),
    element('p', 'muted', 'This screen is designed and is built in the next step.'),
  );
  return { root, title: name, back: { label: 'Library', address: '#/library' } };
}
