// photo-worker.js — turns a photo upright and makes it small enough for the screen, away from the page, so that the page
// goes on drawing (upright-photos.js asks). A photo is unpacked whole for it, about 50 MB for one of a phone's camera.
//
// In: { photo (a Blob), turn (clockwise degrees), longSide (pixels, at most) }.  Out: { copy (a Blob) } or { error }.

onmessage = async ({ data }) => {
  try {
    postMessage({ copy: await uprightCopy(data) });
  } catch (error) {
    postMessage({ error: String(error) });
  }
};

async function uprightCopy({ photo, turn, longSide }) {
  const opened = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  const scale = Math.min(1, longSide / Math.max(opened.width, opened.height));
  if (turn === 0 && scale === 1) { opened.close(); return photo; }
  const width = Math.round(opened.width * scale), height = Math.round(opened.height * scale);
  const sideways = turn === 90 || turn === 270;
  const canvas = new OffscreenCanvas(sideways ? height : width, sideways ? width : height);
  const pen = canvas.getContext('2d');
  pen.translate(canvas.width / 2, canvas.height / 2);
  pen.rotate((turn * Math.PI) / 180);
  pen.drawImage(opened, -width / 2, -height / 2, width, height);
  opened.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}
