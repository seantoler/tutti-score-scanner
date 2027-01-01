// remembered.js — small choices the scanner keeps from one visit to the next (so far: whether the camera
// screen's Auto is on, whether its photos show one page or two, which side its round button stands on, and which app a
// PDF's details are written for). They are kept through the host, as one small file beside the photos, so the module
// itself never touches the browser's storage (host-contract.js). Settings (step 8) can build on this.
//
//   recall(host, name, otherwise)  → Promise of the value kept under name, or `otherwise` when there is none
//   remember(host, name, value)    → Promise, done when it is kept (a value JSON can hold)
//
// Nothing here is worth an error on screen: when a choice can't be read or kept, the app carries on with
// what it has.

const FILE_KEY = 'scanner-choices';

async function kept(host) {
  try {
    const blob = await host.files.get(FILE_KEY);
    if (!blob) return {};
    const choices = JSON.parse(await blob.text());
    return choices && typeof choices === 'object' ? choices : {};
  } catch (error) {
    return {};
  }
}

export async function recall(host, name, otherwise) {
  const choices = await kept(host);
  return Object.prototype.hasOwnProperty.call(choices, name) ? choices[name] : otherwise;
}

// Choices are kept one after another, so two changed quickly never save over each other.
let saving = Promise.resolve();
export function remember(host, name, value) {
  saving = saving.then(async () => {
    const choices = await kept(host);
    choices[name] = value;
    await host.files.put(FILE_KEY, new Blob([JSON.stringify(choices)], { type: 'application/json' }));
  }).catch((error) => { console.error('A choice couldn’t be kept:', error); });
  return saving;
}
