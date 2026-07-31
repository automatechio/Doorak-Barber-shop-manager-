/* ──────────────────────────────────────────────────────
 *  Analytics — Insight calculations for the dashboard
 * ────────────────────────────────────────────────────── */

import { getState } from '../store/state.js';
import { dbGetAll } from '../store/database.js';
import { isToday } from '../utils/date.js';
import { duration } from '../utils/formatters.js';

let currentFilter = 'today';
let historicalTransactions = null;

export async function setAnalyticsFilter(filter) {
  currentFilter = filter;
  if (filter === 'today') {
    historicalTransactions = null;
    return;
  }
  
  const allTx = await dbGetAll('transactions');
  const now = new Date();
  
  historicalTransactions = allTx.filter(t => {
    const d = new Date(t.createdAt);
    if (filter === 'week') {
      const weekAgo = new Date();
      weekAgo.setDate(now.getDate() - 7);
      return d >= weekAgo;
    }
    if (filter === 'month') {
      const monthAgo = new Date();
      monthAgo.setMonth(now.getMonth() - 1);
      return d >= monthAgo;
    }
    return true; // all
  });
}

/**
 * Get active transactions based on current filter.
 */
function getActiveTransactions() {
  if (currentFilter === 'today') {
    // Only return today's transactions from the current session
    return getState().transactions.filter((t) => isToday(t.createdAt));
  }
  return historicalTransactions || [];
}

/**
 * Count unique customers served or waiting (only meaningful for 'today').
 */
export function customerTodayCount() {
  const state = getState();
  const tx = getActiveTransactions();
  
  // If not today, just return the number of completed transactions
  if (currentFilter !== 'today') return tx.length;

  const ids = new Set([
    ...tx.map((t) => t.customerId),
    ...state.customers
      .filter((c) => isToday(c.createdAt) && (c.status === 'waiting' || c.status === 'in_service'))
      .map((c) => c.id),
  ]);
  return ids.size;
}

function average(list) {
  return list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : 0;
}

/**
 * Determine the peak hour from active transactions.
 */
export function hourlyPeak() {
  const tx = getActiveTransactions();
  const source = tx.map((t) => t.createdAt);
  
  if (currentFilter === 'today') {
    const state = getState();
    const active = state.customers
      .filter((c) => isToday(c.createdAt) && (c.status === 'waiting' || c.status === 'in_service'))
      .map((c) => c.createdAt);
    source.push(...active);
  }

  if (!source.length) return '—';

  const hours = {};
  source.forEach((time) => {
    const h = new Date(time).getHours();
    hours[h] = (hours[h] || 0) + 1;
  });

  const peak = Number(Object.keys(hours).sort((a, b) => hours[b] - hours[a])[0]);
  const format = (h) => `${String(h % 12 || 12).toLocaleString('ar-EG')}${h < 12 ? ' ص' : ' م'}`;
  return format(peak);
}

/**
 * Compute insights summary.
 */
export function computeInsights() {
  const tx = getActiveTransactions();
  const withWait = tx.filter((t) => typeof t.waitMs === 'number');
  const withService = tx.filter((t) => typeof t.serviceMs === 'number');
  const rated = tx.filter((t) => t.rating);

  const totalIncome = tx.reduce((sum, t) => sum + (t.total || 0), 0);
  const totalTips = tx.reduce((sum, t) => sum + (t.tip || 0), 0);
  const totalCustomers = tx.length;

  return {
    avgWait: withWait.length ? duration(average(withWait.map((t) => t.waitMs))) : '٠ د',
    avgService: withService.length ? duration(average(withService.map((t) => t.serviceMs))) : '٠ د',
    peakHour: hourlyPeak(),
    ratingAverage: rated.length ? `${average(rated.map((t) => t.rating)).toFixed(1)} / ٣` : '—',
    totalIncome,
    totalTips,
    totalCustomers,
    transactions: tx,
  };
}

/**
 * Compute per-barber performance stats.
 */
export function barberStats() {
  const state = getState();
  const tx = getActiveTransactions();

  return state.barbers.map((barber) => {
    const completed = tx.filter((t) => t.barberId === barber.id);
    const barberRatings = completed.filter((t) => t.rating);
    const avgService = completed.length ? duration(average(completed.map((t) => t.serviceMs || 0))) : '—';
    const ratingText = barberRatings.length ? `${average(barberRatings.map((t) => t.rating)).toFixed(1)}★` : 'بدون تقييم';
    
    const income = completed.reduce((sum, t) => sum + t.paid, 0);

    return {
      ...barber,
      completedCount: completed.length,
      avgService,
      ratingText,
      income,
      percentage: 0 // Will be calculated in renderer
    };
  });
}

/**
 * Generate a contextual insight message.
 */
export function insightMessage() {
  const state = getState();
  const tx = getActiveTransactions();

  if (!tx.length) {
    return currentFilter === 'today' 
      ? 'عند إنهاء أول خدمة ستظهر هنا قراءة مفيدة عن وقتك وأداء فريقك.'
      : 'لا توجد بيانات متاحة لهذه الفترة.';
  }

  const totalTips = tx.reduce((sum, t) => sum + t.tip, 0);
  const totalIncome = tx.reduce((sum, t) => sum + t.paid, 0);
  const tipsNote = state.tips && totalTips > 0
    ? `والإكراميات تمثل نسبة جيدة من إجمالي الدخل.`
    : '';

  return `أنهيت ${tx.length.toLocaleString('ar-EG')} خدمة. إجمالي الدخل ${totalIncome.toLocaleString('ar-EG')} ج.م. ${tipsNote}`;
}
