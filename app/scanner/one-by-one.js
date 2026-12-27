// one-by-one.js — makes large pictures one at a time, the one that is needed first.
//
// A photo that has to be turned upright for the viewer is unpacked whole first: about 50 MB for one of a phone's camera.
// The viewer asks for those of the pages near the one on screen as well. Made all at once, the page on screen waited for the
// others, and nothing showed (Sean's Pixel 6, Dec 26, 2026). So they stand in line here:
//
//   const pictures = oneByOne(make);        make(item) → Promise of the picture, or null when there is none
//   pictures.order(keys)                    what is needed now, the most needed first; anything else in line is let go
//   pictures.ask(key, item) → Promise of the picture, made once and kept; null when it was let go, or couldn't be made
//                                           (tried twice; the next time it is asked for it is tried again)
//   pictures.stop()                         lets go of everything in line, for good

export function oneByOne(make) {
  const kept = new Map();      // key → its picture
  const line = new Map();      // key → { item, answer, say }
  let wanted = [];
  let busy = false;
  let stopped = false;

  function order(keys) {
    wanted = keys;
    for (const [key, { say }] of line) {
      if (keys.includes(key)) continue;
      line.delete(key);
      say(null);
    }
  }

  function stop() {
    stopped = true;
    order([]);
  }

  function ask(key, item) {
    if (stopped) return Promise.resolve(null);
    if (kept.has(key)) return Promise.resolve(kept.get(key));
    if (!line.has(key)) {
      const entry = { item, answer: null, say: null };
      entry.answer = new Promise((resolve) => { entry.say = resolve; });
      line.set(key, entry);
    }
    const { answer } = line.get(key);
    if (!busy) work();
    return answer;
  }

  async function work() {
    busy = true;
    while (line.size > 0) {
      const key = wanted.find((each) => line.has(each)) || line.keys().next().value;
      const { item, say } = line.get(key);
      // (let go while it was being made and then asked for again, it may be there already)
      const picture = kept.get(key) || await tried(item) || await tried(item);
      if (picture) kept.set(key, picture);
      // (let go in the meantime, it has had its answer; the picture is kept for the next time)
      if (line.has(key)) line.delete(key);
      say(picture);
    }
    busy = false;
  }

  async function tried(item) {
    try {
      return await make(item);
    } catch (error) {
      console.error('A picture couldn’t be made:', error);
      return null;
    }
  }

  return { order, ask, stop };
}
