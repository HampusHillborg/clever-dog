import { supabase } from './supabase';

export const PRIVATE_CHAT_BUCKET = 'chat-images-v2';
export const LEGACY_CHAT_BUCKET = 'chat-images';
const privatePrefix = `${PRIVATE_CHAT_BUCKET}:`;
const objectName = /^[a-f0-9-]{36}\/[\w-][\w.-]{0,160}$/i;
const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;

export function chatImageObject(ref: string, projectUrl: string) {
  if (ref.startsWith(privatePrefix)) {
    const path = ref.slice(privatePrefix.length);
    return objectName.test(path) ? { bucket: PRIVATE_CHAT_BUCKET, path } : null;
  }
  try {
    const url = new URL(ref);
    const prefix = `/storage/v1/object/public/${LEGACY_CHAT_BUCKET}/`;
    if (url.origin !== new URL(projectUrl).origin || url.username || url.password || url.search || url.hash || !url.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(url.pathname.slice(prefix.length));
    return objectName.test(path) ? { bucket: LEGACY_CHAT_BUCKET, path } : null;
  } catch { return null; }
}

async function imageMime(blob: Blob): Promise<keyof typeof types | null> {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const match = (start: number, sig: number[]) => sig.every((value, i) => b[start + i] === value);
  if (match(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (match(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (match(0, [0x52, 0x49, 0x46, 0x46]) && match(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp';
  return null;
}

export async function uploadChatAttachment(authId: string, customerId: string, file: File): Promise<string> {
  if (!supabase) throw new Error('Supabase ej konfigurerad');
  if (file.size > 5 * 1024 * 1024) throw new Error('Max filstorlek 5 MB');
  const mime = await imageMime(file);
  if (!mime) throw new Error('Endast JPG, PNG eller WEBP');
  const ext = types[mime];

  // Deploy this reader to web and native before activating private writes.
  // In private mode never fall back to the public bucket if an upload fails.
  const privateWrite = import.meta.env.VITE_PRIVATE_CHAT_WRITES === 'true';
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
  const path = `${privateWrite ? authId : customerId}/${nonce}.${ext}`;
  const bucket = supabase.storage.from(privateWrite ? PRIVATE_CHAT_BUCKET : LEGACY_CHAT_BUCKET);
  const normalized = file.type === mime ? file : new Blob([file], { type: mime });
  const { error } = await bucket.upload(path, normalized, { upsert: false, contentType: mime });
  if (error) throw error;
  return privateWrite ? `${privatePrefix}${path}` : bucket.getPublicUrl(path).data.publicUrl;
}

export async function downloadChatAttachment(ref: string): Promise<Blob | null> {
  if (!supabase) return null;
  const object = chatImageObject(ref, import.meta.env.VITE_SUPABASE_URL ?? '');
  if (!object) return null;
  const { data, error } = await supabase.storage.from(object.bucket).download(object.path);
  if (error || !data) return null;
  // Historical uploads may have generic or missing MIME metadata. Safely
  // recognize the original supported image formats by their bytes, not URLs.
  const mime = await imageMime(data);
  return mime ? (data.type === mime ? data : new Blob([data], { type: mime })) : null;
}
