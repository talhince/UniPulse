import { API_BASE_URL } from '../api/client.js';

const MAX_SIDE = 1600;
const MAX_BYTES = 2 * 1024 * 1024; // same limit as the API

/** Full address of an event's poster, or null when it has none. */
export const posterSrc = (event) => (event?.image_url ? `${API_BASE_URL}${event.image_url}` : null);

/**
 * Shrinks a chosen picture before upload (phone photos are far larger than needed).
 * Re-encoding also drops EXIF data such as the location a photo was taken.
 */
export async function preparePoster(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Choose a JPG, PNG or WEBP image.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('That file couldn’t be read as an image.');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // transparent PNGs would otherwise turn black as JPEG
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.85, 0.7, 0.5]) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('That picture is too large. Try a smaller one.');
}
