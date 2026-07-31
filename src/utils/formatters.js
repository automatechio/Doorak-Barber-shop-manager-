/**
 * Format a number as Egyptian Pound currency string.
 * @param {number} n - Amount
 * @returns {string} e.g. "١٥٠ ج.م"
 */
export function money(n) {
  return `${Number(n || 0).toLocaleString('ar-EG')} ج.م`;
}

/**
 * Convert milliseconds to rounded minutes.
 * @param {number} ms
 * @returns {number}
 */
export function msToMinutes(ms) {
  return Math.max(0, Math.round(ms / 60000));
}

/**
 * Human-readable duration string from milliseconds.
 * @param {number} ms
 * @returns {string} e.g. "٥ د" or "الآن"
 */
export function duration(ms) {
  const minutes = msToMinutes(ms);
  return minutes < 1 ? 'الآن' : `${minutes.toLocaleString('ar-EG')} د`;
}

/**
 * Extract initials from a name (max 2 characters).
 * @param {string} name
 * @returns {string}
 */
export function initials(name) {
  if (!name) return '';
  return name
    .trim()
    .split(/\s+/)
    .map((word) => word[0])
    .join('')
    .slice(0, 2);
}
