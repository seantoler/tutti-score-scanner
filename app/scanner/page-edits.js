// page-edits.js — small sums for Edit page, where several pages of a piece can be changed before one Save keeps them all (Doop
// frame 8c; Sean, Dec 31, 2026).

// The number of the nearest page on one side (way: 1 or -1) that can be edited, or 0 when there is none. Pages still waiting to be
// cleaned are passed over.
export function nextToEdit(pages, number, way, isWaiting) {
  for (let at = number + way; at >= 1 && at <= pages.length; at += way) {
    if (!isWaiting(pages[at - 1])) return at;
  }
  return 0;
}

// The question before changes are thrown away. changed: the numbers of the pages that were changed; number: the page on screen.
export function discardWords(changed, number) {
  if (changed.length > 1) return `Discard your changes to ${changed.length} pages?`;
  return changed[0] === number ? 'Discard your changes to this page?' : `Discard your changes to page ${changed[0]}?`;
}

// The question before pages that something was erased on are cleaned again. losing: their numbers.
export function cleanAgainWords(losing, number) {
  if (losing.length > 1) return { title: `Clean ${losing.length} pages again?`, text: `Anything you erased on pages ${inARow(losing)} will come back.` };
  const which = losing[0] === number ? 'this page' : `page ${losing[0]}`;
  return { title: losing[0] === number ? 'Clean the page again?' : `Clean page ${losing[0]} again?`, text: `Anything you erased on ${which} will come back.` };
}

// 2, 5 and 9
function inARow(numbers) {
  return `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}
