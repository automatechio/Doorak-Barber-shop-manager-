const ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  "'": '&#39;',
  '"': '&quot;',
};

/**
 * Escape HTML special characters to prevent XSS.
 * @param {*} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ESCAPE_MAP[char]);
}
