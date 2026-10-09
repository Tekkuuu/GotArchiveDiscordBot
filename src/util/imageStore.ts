import { promises as fs, constants } from "node:fs";
import path from "node:path";

/**
 * PNG store for rendered schedule images. Backed by a directory on disk
 * (e.g. a Railway volume mounted at `/data`) when writable, otherwise an
 * in-memory map so the bot still works without a volume.
 */
const STORE_DIR = process.env.IMAGE_STORE_DIR ?? "/data";
const SUBDIR = "schedules";

const memory = new Map<string, Buffer>();
let diskPromise: Promise<boolean> | null = null;

/** Filesystem-safe segment (timezones contain `/`). */
function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function filePath(datecode: string, timeZone: string): string {
  return path.join(STORE_DIR, SUBDIR, sanitize(datecode), `${sanitize(timeZone)}.png`);
}

async function detectDisk(): Promise<boolean> {
  try {
    const dir = path.join(STORE_DIR, SUBDIR);
    await fs.mkdir(dir, { recursive: true });
    await fs.access(dir, constants.W_OK);
    console.log(`Image store: using disk at ${dir}`);
    return true;
  } catch {
    console.warn(
      `Image store: ${STORE_DIR} is not writable; using in-memory store instead`,
    );
    return false;
  }
}

function useDisk(): Promise<boolean> {
  if (!diskPromise) diskPromise = detectDisk();
  return diskPromise;
}

/** Reads a stored PNG, or null when absent. */
export async function getImage(datecode: string, timeZone: string): Promise<Buffer | null> {
  if (await useDisk()) {
    try {
      return await fs.readFile(filePath(datecode, timeZone));
    } catch {
      return null;
    }
  }
  return memory.get(`${datecode}|${timeZone}`) ?? null;
}

/** Stores a PNG, overwriting any existing one. */
export async function putImage(
  datecode: string,
  timeZone: string,
  buffer: Buffer,
): Promise<void> {
  if (await useDisk()) {
    const file = filePath(datecode, timeZone);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, buffer);
    return;
  }
  memory.set(`${datecode}|${timeZone}`, buffer);
}

/** Deletes every stored image for a week (used after a send-update). */
export async function invalidateDatecode(datecode: string): Promise<void> {
  if (await useDisk()) {
    try {
      await fs.rm(path.join(STORE_DIR, SUBDIR, sanitize(datecode)), {
        recursive: true,
        force: true,
      });
    } catch (error) {
      console.warn("Image store: failed to invalidate", datecode, error);
    }
    return;
  }

  const prefix = `${datecode}|`;
  for (const key of memory.keys()) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
}
