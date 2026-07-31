/**
 * Get a date string key for grouping (e.g. "Wed Jul 30 2026").
 * @param {number} time - Timestamp
 * @returns {string}
 */
export function dateKey(time) {
  return new Date(time).toDateString();
}

/**
 * Check if a timestamp belongs to today.
 * @param {number} time - Timestamp
 * @returns {boolean}
 */
export function isToday(time) {
  return dateKey(time) === new Date().toDateString();
}

/**
 * Format today's date in Arabic (e.g. "الأربعاء، ٣٠ يوليو").
 * @returns {string}
 */
export function todayFormatted() {
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
}
