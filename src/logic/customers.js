/* ──────────────────────────────────────────────────────
 *  Customer Intelligence — Profiles, badges, smart insights
 *  Phase 3: Builds "memory" for the salon
 * ────────────────────────────────────────────────────── */

import { getState } from '../store/state.js';

/**
 * Classification thresholds.
 */
const THRESHOLDS = {
  VIP_VISITS: 5,          // 5+ visits = VIP
  GENEROUS_TIP_RATIO: 0.1, // Tips > 10% of spend = generous
};

/**
 * Classify a customer profile into badge categories.
 * @param {object} profile - Customer profile from DB
 * @returns {{ badge: string, emoji: string, cssClass: string } | null}
 */
export function classifyCustomer(profile) {
  if (!profile) return { badge: 'عميل جديد', emoji: '🆕', cssClass: 'badge-new' };

  if (profile.visits <= 1) {
    return { badge: 'عميل جديد', emoji: '🆕', cssClass: 'badge-new' };
  }

  // Check generous first (it's rarer and more special)
  const tipRatio = profile.totalSpent > 0
    ? (profile.totalTips || 0) / profile.totalSpent
    : 0;

  if (tipRatio >= THRESHOLDS.GENEROUS_TIP_RATIO && profile.visits >= 3) {
    return { badge: 'عميل سخي', emoji: '💰', cssClass: 'badge-generous' };
  }

  // VIP check
  if (profile.visits >= THRESHOLDS.VIP_VISITS) {
    return { badge: 'عميل مميز', emoji: '👑', cssClass: 'badge-vip' };
  }

  // Returning customer (more than 1 visit but not VIP yet)
  if (profile.visits > 1) {
    return { badge: 'عميل دائم', emoji: '🔄', cssClass: 'badge-returning' };
  }

  return null;
}

/**
 * Get the favorite service name from a profile's service counts.
 * @param {object} profile
 * @returns {string} Service name or '—'
 */
export function favoriteService(profile) {
  if (!profile?.serviceCounts) return '—';
  const state = getState();
  const entries = Object.entries(profile.serviceCounts);
  if (!entries.length) return '—';

  // Sort by count descending
  entries.sort((a, b) => b[1] - a[1]);
  const topServiceId = entries[0][0];
  const service = state.services.find(s => s.id === topServiceId);
  return service ? service.name : '—';
}

/**
 * Calculate the average rating for a profile.
 * @param {object} profile
 * @returns {string} e.g. "2.5 / 3" or "—"
 */
export function avgRating(profile) {
  if (!profile?.ratingCount) return '—';
  return `${(profile.ratingSum / profile.ratingCount).toFixed(1)} / ٣`;
}

/**
 * Format "time since last visit" as a human-readable Arabic string.
 * @param {number} timestamp
 * @returns {string}
 */
export function timeSinceVisit(timestamp) {
  if (!timestamp) return '—';
  const diff = Date.now() - timestamp;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return 'اليوم';
  if (days === 1) return 'أمس';
  if (days < 7) return `منذ ${days} أيام`;
  if (days < 30) return `منذ ${Math.floor(days / 7)} أسبوع`;
  if (days < 365) return `منذ ${Math.floor(days / 30)} شهر`;
  return `منذ ${Math.floor(days / 365)} سنة`;
}

/**
 * Generate a contextual smart insight about a customer.
 * These appear as small hints under in-service customers.
 * @param {object} profile
 * @returns {string|null}
 */
export function getSmartInsight(profile) {
  if (!profile) return null;

  const insights = [];

  // Visit frequency insight
  if (profile.visits >= 2 && profile.firstVisit) {
    const daysSinceFirst = (Date.now() - profile.firstVisit) / (1000 * 60 * 60 * 24);
    const avgDaysBetween = Math.round(daysSinceFirst / profile.visits);
    if (avgDaysBetween > 0 && avgDaysBetween <= 60) {
      insights.push(`يزور كل ${avgDaysBetween} يوم تقريبًا`);
    }
  }

  // Favorite service insight
  const fav = favoriteService(profile);
  if (fav !== '—') {
    insights.push(`يفضل عادة ${fav}`);
  }

  // Tips insight
  if (profile.totalTips > 0 && profile.visits >= 2) {
    const avgTip = Math.round(profile.totalTips / profile.visits);
    if (avgTip > 0) {
      insights.push(`يترك إكرامية بمتوسط ${avgTip.toLocaleString('ar-EG')} ج.م`);
    }
  }

  // Last visit distance insight
  if (profile.lastVisit) {
    const daysSinceLast = Math.floor((Date.now() - profile.lastVisit) / (1000 * 60 * 60 * 24));
    if (daysSinceLast > 30) {
      insights.push(`لم يزر الصالون منذ ${timeSinceVisit(profile.lastVisit)}`);
    }
  }

  // Return a random insight (or the most relevant one)
  return insights.length > 0 ? insights[0] : null;
}

/**
 * Build profile stats for the profile dialog.
 * @param {object} profile
 * @returns {object}
 */
export function getProfileStats(profile) {
  if (!profile) {
    return {
      visits: 0,
      totalSpent: 0,
      totalTips: 0,
      favoriteService: '—',
      avgRating: '—',
      lastVisit: '—',
      firstVisit: '—',
      badge: classifyCustomer(null),
    };
  }

  return {
    visits: profile.visits || 0,
    totalSpent: profile.totalSpent || 0,
    totalTips: profile.totalTips || 0,
    favoriteService: favoriteService(profile),
    avgRating: avgRating(profile),
    lastVisit: timeSinceVisit(profile.lastVisit),
    firstVisit: timeSinceVisit(profile.firstVisit),
    badge: classifyCustomer(profile),
  };
}
