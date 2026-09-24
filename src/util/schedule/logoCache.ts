import { loadImage, Image, createCanvas } from 'canvas';

type LogoCacheEntry = {
  image: Image;
  width: number;
  height: number;
};

const logoCache = new Map<string, LogoCacheEntry>();

export async function getOrDownloadLogo(url: string, targetHeight: number): Promise<LogoCacheEntry | undefined> {
  if (!url) return undefined;
  if (logoCache.has(url)) {
    return logoCache.get(url);
  }
  try {
    const img = await loadImage(url);
    const scale = targetHeight / img.height;
    const width = img.width * scale;
    const height = targetHeight;
    const entry = { image: img, width, height };
    logoCache.set(url, entry);
    return entry;
  } catch (err) {
    // On error, cache as undefined so we don't keep retrying
    logoCache.set(url, undefined as any);
    return undefined;
  }
}

// For global use in all files
export { logoCache };

const logoBrightnessCache = new Map<string, 'light' | 'dark'>();

export async function getLogoBrightness(url: string, targetHeight: number): Promise<'light' | 'dark'> {
  if (logoBrightnessCache.has(url)) return logoBrightnessCache.get(url)!;

  const entry = await getOrDownloadLogo(url, targetHeight);
  if (!entry) return 'light';

  // Create offscreen canvas
  const canvas = createCanvas(entry.width, entry.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(entry.image, 0, 0, entry.width, entry.height);

  const imageData = ctx.getImageData(0, 0, entry.width, entry.height);
  let totalLuminance = 0;
  let count = 0;
  for (let i = 0; i < imageData.data.length; i += 4) {
    const r = imageData.data[i];
    const g = imageData.data[i + 1];
    const b = imageData.data[i + 2];
    const a = imageData.data[i + 3];
    if (a < 32) continue; // ignore transparent
    // Perceived luminance
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    totalLuminance += luminance;
    count++;
  }
  const avgLuminance = count ? totalLuminance / count : 255;
  // You can tweak this threshold!
  const result = avgLuminance < 128 ? 'dark' : 'light';
  logoBrightnessCache.set(url, result);
  return result;
}
