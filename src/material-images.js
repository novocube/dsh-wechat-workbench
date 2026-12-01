import { inspectArtworkBytes, MAX_IMAGE_BYTES } from './artwork.js';

export const MAX_MATERIAL_IMAGES = 8, MAX_MATERIAL_BYTES = 16 * 1024 ** 2;
const failure = () => new Error('图片素材无效；最多 8 张，每张 8 MiB、合计 16 MiB，说明不超过 500 字。');
export function normalizeMaterialImages(value = [], { requireMedia = false } = {}) {
  if (!Array.isArray(value) || value.length > MAX_MATERIAL_IMAGES) throw failure();
  let size = 0; const ids = new Set();
  return value.map(item => {
    if (!item || typeof item.id !== 'string' || !/^material-[a-zA-Z0-9-]{1,60}$/.test(item.id) || ids.has(item.id) || typeof item.caption !== 'string' || item.caption.length > 500) throw failure();
    ids.add(item.id);
    const clean = { id: item.id, caption: item.caption, useInArticle: item.useInArticle !== false };
    if (item.media != null) {
      const { base64, mime } = item.media;
      if (typeof base64 !== 'string' || !base64.length || base64.length % 4 || base64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw failure();
      const raw = atob(base64), bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
      size += bytes.length;
      if (bytes.length > MAX_IMAGE_BYTES || size > MAX_MATERIAL_BYTES) throw failure();
      const header = inspectArtworkBytes(bytes);
      if (header.mime !== mime) throw failure();
      clean.media = { base64, mime };
    } else if (requireMedia) throw failure();
    return clean;
  });
}
export async function packMaterialImages(images = [], includeBytes = true) {
  return normalizeMaterialImages(await Promise.all(images.map(async ({ id, caption, useInArticle, asset }) => {
    const result = { id, caption, useInArticle };
    if (includeBytes) {
      if (!(asset?.blob instanceof Blob) || asset.blob.size > MAX_IMAGE_BYTES) throw failure();
      const bytes = new Uint8Array(await asset.blob.arrayBuffer()), parts = [];
      for (let i = 0; i < bytes.length; i += 32768) parts.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
      result.media = { mime: asset.mime, base64: btoa(parts.join('')) };
    }
    return result;
  })), { requireMedia: includeBytes });
}
export function unpackMaterialImages(value) {
  return normalizeMaterialImages(value, { requireMedia: true }).map(({ media, ...item }) => {
    const bytes = Uint8Array.from(atob(media.base64), c => c.charCodeAt(0));
    return { ...item, asset: { ...inspectArtworkBytes(bytes), source: 'upload', name: `素材.${media.mime === 'image/jpeg' ? 'jpg' : media.mime === 'image/webp' ? 'webp' : 'png'}`, blob: new Blob([bytes], { type: media.mime }) } };
  });
}
