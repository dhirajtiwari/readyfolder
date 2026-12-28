// Local attachment checks: size limit and magic-byte sniffing (never trust the file extension or the browser MIME alone).

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export type AcceptedType = (typeof ACCEPTED_TYPES)[number];

export function sniffType(bytes: Uint8Array): AcceptedType | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'application/pdf';
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a)
    return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  return null;
}

export interface AttachmentCheck {
  ok: boolean;
  type?: AcceptedType;
  error?: string;
}

export function checkAttachment(bytes: Uint8Array, allowed?: string[]): AttachmentCheck {
  if (bytes.length === 0) return { ok: false, error: 'File is empty' };
  if (bytes.length > MAX_ATTACHMENT_BYTES) return { ok: false, error: 'File is larger than 5 MB' };
  const type = sniffType(bytes);
  if (!type) return { ok: false, error: 'Only PDF, PNG or JPEG files are accepted' };
  if (allowed && allowed.length && !allowed.includes(type)) return { ok: false, error: `This item does not accept ${type} files` };
  return { ok: true, type };
}

/** Make a file name safe for use inside a ZIP (no paths, no traversal, no control characters). */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const noControl = Array.from(base)
    .filter((ch) => {
      const c = ch.charCodeAt(0);
      return c >= 0x20 && c !== 0x7f;
    })
    .join('');
  const cleaned = noControl
    .replace(/[^A-Za-z0-9._ -]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return (cleaned || 'file').slice(0, 120);
}
