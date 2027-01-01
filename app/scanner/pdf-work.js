// pdf-work.js: the PDFs being made for someone who asked for one, and how far each is (Doop frame 3l).
//
// A PDF goes on being made whatever screen is open, so this belongs to the whole module, not to the piece's page. The
// top bar says "Making PDF 40 of 184" (scanner-module.js), and the piece's page keeps its Export button gray meanwhile.
// A short piece is done before anyone could read that, so a PDF is only spoken of once it has taken a second. The
// screen is kept from going to sleep for as long as a PDF is being made (the host's stayAwake): the app would stop with it.

const SPOKEN_OF_AFTER = 1000;   // milliseconds

export function createPdfWork(host = {}) {
  const underWay = new Map();    // piece's id → { title, done, total, stop, spokenOf }
  const listeners = new Set();
  const tell = () => { for (const listener of listeners) listener(); };
  const stayAwake = (on) => {
    if (host.stayAwake) Promise.resolve(host.stayAwake(on)).catch((error) => console.error('The screen can’t be kept on:', error));
  };

  return {
    // A PDF has been asked for. done: the pages that were made already; stop() lets go of it.
    // Answers { step(done), end() }, to be told as it goes and once it is over, however it ended.
    start({ pieceId, title, done = 0, total, stop }) {
      const entry = { title, done, total, stop, spokenOf: false };
      if (underWay.size === 0) stayAwake(true);
      underWay.set(pieceId, entry);
      const waiting = setTimeout(() => { entry.spokenOf = true; tell(); }, SPOKEN_OF_AFTER);
      return {
        step(pages) {
          entry.done = pages;
          if (entry.spokenOf) tell();
        },
        end() {
          clearTimeout(waiting);
          if (underWay.get(pieceId) !== entry) return;
          underWay.delete(pieceId);
          if (underWay.size === 0) stayAwake(false);
          tell();
        },
      };
    },

    // Whether a piece's PDF is being made and spoken of.
    isMaking(pieceId) {
      return Boolean(underWay.get(pieceId)?.spokenOf);
    },

    // What the top bar's status line says of them (host-contract.js, showWork).
    entries(shownPieceId) {
      return [...underWay].filter(([, entry]) => entry.spokenOf).map(([pieceId, { title, done, total, stop }]) => {
        const page = Math.min(done + 1, total);   // (the one being made now)
        return {
          id: `pdf-${pieceId}`,
          kind: 'running',
          who: title,
          address: `#/piece/${encodeURIComponent(pieceId)}`,
          here: pieceId === shownPieceId,
          words: `Making PDF ${page} of ${total}`,
          panel: { heading: `Making the PDF, page ${page} of ${total}`, fraction: done / total, note: 'Keep the app open until it is done.', stop },
        };
      });
    },

    // listener() is called when anything here changes. Returns the function that stops it.
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
