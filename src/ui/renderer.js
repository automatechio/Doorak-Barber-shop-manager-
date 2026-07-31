/* ──────────────────────────────────────────────────────
 *  Renderer — DOM rendering for queue & insights views
 * ────────────────────────────────────────────────────── */

import { getState, saveState, ensureBarbers } from '../store/state.js';
import { dbGet } from '../store/database.js';
import {
  activeCustomers,
  waitingCustomers,
  customerLabel,
  barberFor,
} from '../logic/queue.js';
import {
  customerTodayCount,
  computeInsights,
  barberStats,
  insightMessage,
} from '../logic/analytics.js';
import { getBadgeHtml } from './dialogs.js';
import { money, duration, initials } from '../utils/formatters.js';
import { escapeHtml } from '../utils/sanitize.js';

/** Shorthand for getElementById */
const $ = (id) => document.getElementById(id);

/**
 * Render the queue view (chairs + waiting list + summary).
 * @param {object} callbacks - { onFinish, onStart }
 */
export function renderQueue(callbacks = {}) {
  saveState();
  const state = getState();
  const active = activeCustomers();
  const waiting = waitingCustomers();
  const transactions = state.transactions;
  const income = transactions.reduce((sum, t) => sum + t.total, 0);
  const tips = transactions.reduce((sum, t) => sum + t.tip, 0);
  const hasSeat = active.length < state.barbers.length;

  // ─── Summary card ─────────────────────────────────
  $('customerCount').textContent = customerTodayCount().toLocaleString('ar-EG');
  $('incomeTotal').textContent = money(income);
  $('tipsTotal').textContent = state.tips
    ? `إكراميات ${money(tips)}`
    : 'تسجيل الإكراميات متوقف';
  $('chairStatus').textContent = `${active.length.toLocaleString('ar-EG')} / ${state.barbers.length.toLocaleString('ar-EG')} مشغول`;
  $('waitingCount').textContent = `${waiting.length.toLocaleString('ar-EG')} عميل`;

  // ─── Chairs (in-service) ─────────────────────────
  $('inServiceList').innerHTML = state.barbers
    .map((barber) => {
      const activeCustomer = active.find(c => c.barberId === barber.id);
      
      if (activeCustomer) {
        const c = activeCustomer;
        const elapsed = Date.now() - c.startedAt;
        const badge = c.badgeHtml || '';
        const profileClick = c.profileId ? `data-profile="${c.profileId}"` : '';
        return `
        <article class="chair-card">
          <div class="chair-top">
            <span class="avatar">${escapeHtml(initials(barber.name))}</span>
            <div>
              <b>${escapeHtml(barber.name)}</b>
              <small style="color: var(--status-success);">كرسي مشغول الآن</small>
            </div>
            <span class="time-badge">${duration(elapsed)}</span>
          </div>
          <h3 class="customer-title" ${profileClick} style="${c.profileId ? 'cursor:pointer;' : ''}">${escapeHtml(customerLabel(c))} ${badge}</h3>
          <p class="customer-detail">بدأت الخدمة منذ ${duration(elapsed)}</p>
          <button class="finish-button" data-finish="${c.id}">إنهاء وحساب ←</button>
        </article>`;
      } else {
        return `
        <article class="chair-card">
          <div class="chair-top">
            <span class="avatar" style="background: var(--surface-card-subtle); color: var(--text-muted);">${escapeHtml(initials(barber.name))}</span>
            <div>
              <b>${escapeHtml(barber.name)}</b>
              <small>في انتظار عميل</small>
            </div>
          </div>
          <div style="padding: var(--space-md) 0; text-align: center; color: var(--text-muted);">
            <span style="font-size: 24px; opacity: 0.5;">✂</span>
            <p style="margin-top: 8px; font-size: var(--text-body-sm);">الكرسي متاح الآن</p>
          </div>
        </article>`;
      }
    })
    .join('');

  // ─── Waiting list ─────────────────────────────────
  $('waitingList').innerHTML = waiting
    .map(
      (c, index) => {
        const prefBarber = c.preferredBarberId ? barberFor(c.preferredBarberId) : null;
        const badge = c.badgeHtml || '';
        const profileClick = c.profileId ? `data-profile="${c.profileId}"` : '';
        return `
      <article class="waiting-item">
        <span class="position">${(index + 1).toLocaleString('ar-EG')}</span>
        <div class="waiting-copy">
          <b ${profileClick} style="${c.profileId ? 'cursor:pointer;' : ''}">${escapeHtml(customerLabel(c))} ${badge}</b>
          <small>${prefBarber ? 'ينتظر الحلاق ' + escapeHtml(prefBarber.name) : 'ينتظر دوره في الصالون'}</small>
        </div>
        <span class="waiting-time">${duration(Date.now() - c.createdAt)}</span>
        <div style="display: flex; gap: 6px;">
          <button class="start-button" data-start="${c.id}">
            ${hasSeat ? 'بدء الخدمة' : 'تحديد حلاق'}
          </button>
          <button class="cancel-action" data-cancel="${c.id}" title="إلغاء">×</button>
        </div>
      </article>`
      }
    )
    .join('');

  // ─── Empty states ─────────────────────────────────
  $('capacityEmpty').style.display = 'none';
  $('emptyState').hidden = active.length + waiting.length > 0;

  // ─── Bind action buttons ──────────────────────────
  document.querySelectorAll('[data-finish]').forEach((button) => {
    button.onclick = () => callbacks.onFinish?.(button.dataset.finish);
  });
  document.querySelectorAll('[data-start]').forEach((button) => {
    button.onclick = () => callbacks.onStart?.(button.dataset.start);
  });
  document.querySelectorAll('[data-cancel]').forEach((button) => {
    button.onclick = () => callbacks.onCancel?.(button.dataset.cancel);
  });
  // Profile clicks
  document.querySelectorAll('[data-profile]').forEach((el) => {
    el.onclick = () => callbacks.onProfile?.(el.dataset.profile);
  });
}

/**
 * Render the insights/analytics view.
 */
export function renderInsights() {
  const insights = computeInsights();
  const stats = barberStats();

  $('avgWait').textContent = insights.avgWait;
  $('avgService').textContent = insights.avgService;
  $('peakHour').textContent = insights.peakHour;
  $('ratingAverage').textContent = insights.ratingAverage;
  
  if ($('totalIncome')) $('totalIncome').textContent = money(insights.totalIncome);
  if ($('totalCustomersCount')) $('totalCustomersCount').textContent = insights.totalCustomers.toLocaleString('ar-EG');
  if ($('totalTipsValue')) $('totalTipsValue').textContent = money(insights.totalTips);

  // ─── Barber performance cards ─────────────────────
  const maxIncome = Math.max(...stats.map(b => b.income), 0);

  $('barberPerformance').innerHTML = stats
    .map((b) => {
      return `
      <article class="performance-card">
        <div class="avatar">${escapeHtml(initials(b.name))}</div>
        <div class="performance-main">
          <b>${escapeHtml(b.name)}</b>
          <small>${b.completedCount} خدمات · ${b.ratingText}</small>
        </div>
        <div class="performance-stats">
          ${money(b.income)}<br>
          <span style="color: var(--text-muted); font-size: var(--text-micro); font-weight: 500">${b.avgService}</span>
        </div>
      </article>`;
    })
    .join('');

  $('insightMessage').textContent = insightMessage();

  // ─── Top Customers Leaderboard ────────────────────
  if ($('topCustomersList')) {
    $('topCustomersList').innerHTML = '<div style="text-align:center; padding: 20px; color: var(--text-muted);">جاري التحميل...</div>';
    import('../store/database.js').then(({ getAllProfiles }) => {
      getAllProfiles().then(profiles => {
        if (!profiles || profiles.length === 0) {
          $('topCustomersList').innerHTML = '<div style="text-align:center; padding: 20px; color: var(--text-muted);">لا يوجد عملاء مسجلين بعد.</div>';
          return;
        }
        
        // Sort by visits (descending), then by total spent
        profiles.sort((a, b) => {
          if (b.visits !== a.visits) return b.visits - a.visits;
          return (b.totalSpent || 0) - (a.totalSpent || 0);
        });

        const top = profiles.slice(0, 5);
        import('../ui/dialogs.js').then(({ getBadgeHtml }) => {
          $('topCustomersList').innerHTML = top.map(p => {
            const badge = getBadgeHtml(p);
            return `
            <article class="performance-card" data-profile="${p.id}" style="cursor:pointer;">
              <div class="avatar" style="background: var(--surface-card-subtle); color: var(--text-primary); font-size: 1.2rem;">
                ${p.visits >= 5 ? '👑' : '👤'}
              </div>
              <div class="performance-main">
                <b>${escapeHtml(p.name || 'بدون اسم')} ${badge}</b>
                <small>${p.phone || 'بدون رقم هاتف'} · ${p.visits} زيارات</small>
              </div>
              <div class="performance-stats">
                ${money(p.totalSpent || 0)}
              </div>
            </article>`;
          }).join('');
          
          // Bind clicks for leaderboard
          document.querySelectorAll('#topCustomersList [data-profile]').forEach((el) => {
            el.onclick = () => window.callbacks?.onProfile?.(el.dataset.profile);
          });
        });
      }).catch(e => {
        console.error(e);
        $('topCustomersList').innerHTML = '<div style="text-align:center; color: var(--status-danger);">حدث خطأ أثناء جلب البيانات.</div>';
      });
    });
  }
}

/**
 * Full render — queue + insights.
 * @param {object} callbacks
 */
export function render(callbacks = {}) {
  ensureBarbers();
  renderQueue(callbacks);
  renderInsights();
}
