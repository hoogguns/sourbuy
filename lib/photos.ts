import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./supabase/env";
export { sniffImage } from "./photo-kinds";

export const PHOTO_BUCKET = "device-photos";
export const MAX_PHOTOS_PER_QUOTE = 12;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Uploads need the server-only secret key; without it the photo step simply doesn't show. */
export const photosEnabled = () => !!process.env.SUPABASE_SECRET_KEY && !!SUPABASE_URL;

function bucket() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key || !SUPABASE_URL) throw new Error("Photo storage is not configured");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(PHOTO_BUCKET);
}

/**
 * Re-encoding *is* the privacy scrub: GPS coordinates, camera serial numbers and timestamps live in
 * EXIF metadata, and sharp drops all of it unless you ask it to keep it. rotate() first bakes the
 * EXIF orientation into the pixels so the photo still faces the right way afterwards.
 */
export async function normalizeImage(input: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const sharp = (await import("sharp")).default;
  const { data, info } = await sharp(input, { failOn: "error", limitInputPixels: 60_000_000 })
    .rotate()
    .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export async function storePhoto(path: string, data: Buffer): Promise<void> {
  const { error } = await bucket().upload(path, data, { contentType: "image/jpeg", upsert: false, cacheControl: "0" });
  if (error) throw new Error(`Photo upload failed: ${error.message}`);
}

export async function readPhoto(path: string): Promise<Buffer | null> {
  const { data, error } = await bucket().download(path);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}
