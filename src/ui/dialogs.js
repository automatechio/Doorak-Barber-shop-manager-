/* ──────────────────────────────────────────────────────
 *  Dialogs — Modal management (Add, Finish, Settings)
 * ────────────────────────────────────────────────────── */

import { getState, saveState, ensureBarbers, closeCurrentSession } from '../store/state.js';
import {
  addCustomer,
  finishService,
  customerLabel,
} from '../logic/queue.js';
import { getAllProfiles, findProfileByPhone, dbGet } from '../store/database.js';
import { money } from '../utils/formatters.js';
import { escapeHtml } from '../utils/sanitize.js';
import { playSound } from '../utils/audio.js';

/** Currently active customer for the finish dialog */
let activeCustomerId = null;

/** Currently selected rating */
let selectedRating = 0;

/** Currently active customer for cancellation/starting */
let pendingActionCustomerId = null;

/** Cached profiles for autocomplete */
let cachedProfiles = [];

/** Currently matched profile for the add dialog */
let matchedProfile = null;

/** Shorthand for getElementById */
const $ = (id) => document.getElementById(id);

// ─── Add Customer Dialog ───────────────────────────────

/**
 * Open the "Add Customer" dialog.
 */
export async function openAddDialog() {
  $('customerName').value = '';
  $('customerPhone').value = '';
  $('phoneAutocomplete').innerHTML = '';
  $('phoneAutocomplete').style.display = 'none';
  const preview = $('profilePreview');
  if (preview) { preview.hidden = true; preview.innerHTML = ''; }
  matchedProfile = null;
  
  // Pre-load profiles for autocomplete
  try { cachedProfiles = await getAllProfiles(); } catch(e) { cachedProfiles = []; }
  
  $('addDialog').showModal();
  setTimeout(() => $('customerPhone').focus(), 100);
}

/**
 * Handle phone input — search cached profiles for autocomplete.
 */
export function onPhoneInput() {
  const phone = $('customerPhone').value.replace(/\s/g, '');
  const dropdown = $('phoneAutocomplete');
  const preview = $('profilePreview');
  
  if (phone.length < 3) {
    dropdown.style.display = 'none';
    dropdown.innerHTML = '';
    if (preview) { preview.hidden = true; }
    matchedProfile = null;
    return;
  }
  
  const matches = cachedProfiles.filter(p => p.phone && p.phone.includes(phone));
  
  if (matches.length === 0) {
    dropdown.style.display = 'none';
    dropdown.innerHTML = '';
    matchedProfile = null;
    if (preview) { preview.hidden = true; }
    return;
  }
  
  dropdown.style.display = 'block';
  dropdown.innerHTML = matches.slice(0, 5).map(p => `
    <div class="autocomplete-item" data-profile-id="${p.id}">
      <strong>${escapeHtml(p.name || 'بدون اسم')}</strong>
      <span>${escapeHtml(p.phone)}</span>
      <span class="autocomplete-visits">${p.visits} زيارة</span>
    </div>
  `).join('');
  
  // Bind clicks
  dropdown.querySelectorAll('.autocomplete-item').forEach(item => {
    item.onclick = () => {
      const profile = cachedProfiles.find(p => p.id === item.dataset.profileId);
      if (profile) selectProfile(profile);
    };
  });
}

/**
 * Select a profile from autocomplete.
 */
function selectProfile(profile) {
  matchedProfile = profile;
  $('customerPhone').value = profile.phone || '';
  $('customerName').value = profile.name || '';
  $('phoneAutocomplete').style.display = 'none';
  
  // Show preview
  const preview = $('profilePreview');
  if (preview) {
    const badgeHtml = getBadgeHtml(profile);
    preview.hidden = false;
    preview.innerHTML = `
      <div class="profile-preview-inner">
        ${badgeHtml}
        <strong>${escapeHtml(profile.name || 'عميل معروف')}</strong>
        <span>${profile.visits} زيارة سابقة · إنفاق ${money(profile.totalSpent)}</span>
      </div>
    `;
  }
}

/**
 * Get badge HTML for a profile.
 */
export function getBadgeHtml(profile) {
  if (!profile) return '<span class="badge badge-new">🆕 جديد</span>';
  if (profile.visits >= 5) return '<span class="badge badge-vip">👑 مميز</span>';
  const avgSpend = profile.totalSpent / Math.max(profile.visits, 1);
  const state = getState();
  const avgPrice = state.services.reduce((s, sv) => s + sv.price, 0) / Math.max(state.services.length, 1);
  if (avgSpend > avgPrice * 1.3) return '<span class="badge badge-generous">💰 سخي</span>';
  return '';
}

/**
 * Confirm adding a new customer.
 * @param {Function} onAdded - Callback after adding
 */
export async function confirmAddCustomer(onAdded) {
  const name = $('customerName').value;
  const phone = $('customerPhone').value;
  let profileId = matchedProfile ? matchedProfile.id : null;
  let badgeHtml = '';

  if (matchedProfile) {
    badgeHtml = getBadgeHtml(matchedProfile);
  } else if (phone && phone.trim().length >= 3) {
    try {
      const { findProfileByPhone } = await import('../store/database.js');
      const profile = await findProfileByPhone(phone);
      if (profile) {
        profileId = profile.id;
        badgeHtml = getBadgeHtml(profile);
      } else {
        badgeHtml = '<span class="badge badge-new">🆕 جديد</span>';
      }
    } catch (e) {
      console.error(e);
      badgeHtml = '<span class="badge badge-new">🆕 جديد</span>';
    }
  } else {
    badgeHtml = '<span class="badge badge-new">🆕 جديد</span>';
  }

  addCustomer(name, phone, profileId, badgeHtml);
  $('addDialog').close();
  matchedProfile = null;
  if (onAdded) onAdded();
}

/**
 * Open the profile dialog to show a customer's history.
 */
export async function openProfileDialog(profileId) {
  if (!profileId) return;
  const { dbGet } = await import('../store/database.js');
  const profile = await dbGet('profiles', profileId);
  if (!profile) return;
  
  const state = getState();
  
  $('profileName').textContent = profile.name || 'عميل بدون اسم';
  $('profilePhone').textContent = profile.phone ? `📱 ${profile.phone}` : 'بدون رقم هاتف';
  $('profileVisits').textContent = profile.visits.toLocaleString('ar-EG');
  $('profileSpent').textContent = money(profile.totalSpent);
  
  // Find favorite service
  const counts = profile.serviceCounts || {};
  const topServiceId = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  const topService = topServiceId ? state.services.find(s => s.id === topServiceId) : null;
  $('profileFavService').textContent = topService ? topService.name : '—';
  
  // Last visit
  if (profile.lastVisit) {
    const d = new Date(profile.lastVisit);
    $('profileLastVisit').textContent = d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
  } else {
    $('profileLastVisit').textContent = '—';
  }
  
  // Smart Insights Generation
  let insightsArr = [];
  if (profile.visits === 1) {
    insightsArr.push("هذه هي الزيارة الأولى لهذا العميل في الصالون.");
  } else {
    if (profile.firstVisit && profile.lastVisit && profile.visits > 1) {
      const daysDiff = Math.max(1, Math.round((profile.lastVisit - profile.firstVisit) / (1000 * 60 * 60 * 24)));
      const avgInterval = Math.round(daysDiff / (profile.visits - 1));
      if (avgInterval > 0) {
        insightsArr.push(`يزور الصالون كل ${avgInterval} يوم تقريباً.`);
      }
    }
  }
  
  const avgTips = profile.totalTips ? profile.totalTips / profile.visits : 0;
  if (avgTips > 10) {
    insightsArr.push(`يترك إكراميات جيدة (متوسط ${money(Math.round(avgTips))}).`);
  }
  
  if (profile.ratingSum && profile.ratingCount) {
    const avgRating = profile.ratingSum / profile.ratingCount;
    if (avgRating > 2.5) { // Assuming max is 3 (good, neutral, bad)
      insightsArr.push("غالبًا ما يكون راضياً عن الخدمة.");
    } else if (avgRating < 1.5) {
      insightsArr.push("العميل غير راضٍ في العادة، يحتاج اهتماماً خاصاً.");
    }
  }
  
  $('profileInsightNote').textContent = insightsArr.length > 0 ? insightsArr.join(" ") : "لا توجد ملاحظات كافية بعد.";
  
  $('profileDialog').showModal();
}

// ─── End Day Dialog ────────────────────────────────────

export function openEndDayDialog() {
  const state = getState();
  // Calculate expected cash from today's transactions
  const expectedIncome = state.transactions.reduce((sum, t) => sum + t.paid, 0);
  
  $('expectedIncome').textContent = money(expectedIncome);
  $('expectedIncome').dataset.value = expectedIncome;
  $('actualCashInput').value = '';
  $('cashDifference').textContent = 'الفرق: ٠ ج.م';
  $('cashDifference').style.color = 'var(--text-muted)';
  
  $('endDayDialog').showModal();
}

export function updateEndDayDifference() {
  const expected = Number($('expectedIncome').dataset.value || 0);
  const actual = Number($('actualCashInput').value || 0);
  const diff = actual - expected;
  const label = diff > 0 ? 'زيادة' : diff < 0 ? 'عجز' : 'مطابق';
  $('cashDifference').textContent = `الفرق: ${money(diff)} (${label})`;
  $('cashDifference').style.color = diff < 0 ? 'var(--accent-red)' : diff > 0 ? 'var(--accent-green)' : 'var(--text-muted)';
}

export function confirmEndDay(onConfirm) {
  const actual = Number($('actualCashInput').value || 0);
  const expected = Number($('expectedIncome').dataset.value || 0);
  const diff = actual - expected;
  
  if (confirm(`هل أنت متأكد من تقفيل اليوم بـ ${money(actual)}؟\n(الفرق: ${money(diff)})`)) {
    closeCurrentSession(actual, expected, diff).then(() => {
      $('endDayDialog').close();
      playSound('finish');
      if (onConfirm) onConfirm();
    });
  }
}

// ─── Cancel Dialog ─────────────────────────────────────

export function openCancelDialog(id) {
  pendingActionCustomerId = id;
  $('cancelDialog').showModal();
}

export function confirmCancel(onCancelled) {
  $('cancelDialog').close();
  if (onCancelled) onCancelled(pendingActionCustomerId);
}

// ─── Start Service Dialog ──────────────────────────────

export function openStartDialog(id) {
  const state = getState();
  pendingActionCustomerId = id;
  
  // Render barber choices
  $('barberChoices').innerHTML = `
    <label class="service-option">
      <span>توزيع تلقائي<small>أول كرسي متاح</small></span>
      <input type="radio" name="barberChoice" value="auto" checked>
    </label>
  ` + state.barbers.map((b) => `
    <label class="service-option">
      <span>${escapeHtml(b.name)}</span>
      <input type="radio" name="barberChoice" value="${b.id}">
    </label>
  `).join('');

  $('startDialog').showModal();
}

export function confirmStart(onStarted) {
  const selected = document.querySelector('input[name="barberChoice"]:checked').value;
  const barberId = selected === 'auto' ? 'auto' : selected;
  $('startDialog').close();
  if (onStarted) onStarted(pendingActionCustomerId, barberId);
}

// ─── Auto Assign Dialog (Phase 3) ──────────────────────

let pendingAutoAssignData = null;

export function openAutoAssignDialog(assignmentData, onConfirm) {
  pendingAutoAssignData = { ...assignmentData, onConfirm };
  const state = getState();
  const barber = state.barbers.find(b => b.id === assignmentData.barberId);
  const customer = state.customers.find(c => c.id === assignmentData.customerId);
  
  if (!barber || !customer) return;
  
  $('autoBarberName').textContent = barber.name;
  $('autoCustomerName').textContent = customer.name || `عميل #${customer.number}`;
  
  $('autoAssignDialog').showModal();
}

export function confirmAutoAssign() {
  if (pendingAutoAssignData && pendingAutoAssignData.onConfirm) {
    pendingAutoAssignData.onConfirm(pendingAutoAssignData.customerId, pendingAutoAssignData.barberId);
  }
  $('autoAssignDialog').close();
}

// ─── Finish Service Dialog ─────────────────────────────

/**
 * Open the "Finish Service" dialog for a customer.
 * @param {string} id - Customer ID
 */
export function openFinishDialog(id) {
  const state = getState();
  activeCustomerId = id;
  selectedRating = 0;

  const customer = state.customers.find((c) => c.id === id);
  if (!customer) return;

  $('finishTitle').textContent = `حساب ${customerLabel(customer)}`;

  // Render service checkboxes
  $('serviceChoices').innerHTML = state.services
    .map(
      (service, index) => `
      <label class="service-option">
        <span>${escapeHtml(service.name)}<small>${money(service.price)}</small></span>
        <input type="checkbox" data-service="${service.id}" data-price="${service.price}">
      </label>`
    )
    .join('');

  $('paidAmount').value = '';

  // Listen for checkbox changes to auto-fill paidAmount
  const checkboxes = document.querySelectorAll('#serviceChoices input[type="checkbox"]');
  checkboxes.forEach(input => {
    input.addEventListener('change', () => {
      const currentTotal = paymentTotal();
      $('paidAmount').value = currentTotal || '';
      updatePayment();
    });
  });

  // Reset rating buttons
  $('feedbackOptions')
    .querySelectorAll('button')
    .forEach((btn) => btn.classList.remove('selected'));

  // Reset custom service form
  const customForm = $('customServiceForm');
  const showBtn = $('showCustomServiceBtn');
  if (customForm && showBtn) {
    customForm.style.display = 'none';
    showBtn.style.display = 'block';
    $('customServiceName').value = '';
    $('customServicePrice').value = '';
  }

  updatePayment();
  $('finishDialog').showModal();
}

/**
 * Calculate total from selected services.
 * @returns {number}
 */
export function paymentTotal() {
  return [...document.querySelectorAll('#serviceChoices input:checked')].reduce(
    (sum, input) => sum + Number(input.dataset.price),
    0
  );
}

/**
 * Update payment display (total, tip preview).
 */
export function updatePayment() {
  const state = getState();
  const total = paymentTotal();
  const paid = Number($('paidAmount').value || 0);
  const tip = state.tips ? Math.max(0, paid - total) : 0;

  $('paymentTotal').textContent = money(total);
  $('tipPreview').textContent = state.tips
    ? `الإكرامية: ${money(tip)}`
    : 'تسجيل الإكراميات متوقف';
}

/**
 * Set the emoji rating selection.
 * @param {number|string} rating
 */
export function selectRating(rating) {
  selectedRating = Number(rating);
  $('feedbackOptions')
    .querySelectorAll('button')
    .forEach((btn) =>
      btn.classList.toggle(
        'selected',
        Number(btn.dataset.rating) === selectedRating
      )
    );
}

/**
 * Confirm finish and create transaction.
 * @param {Function} onFinished - Callback after finishing
 * @returns {boolean} Success
 */
export function confirmFinish(onFinished) {
  const total = paymentTotal();

  if (!total) {
    alert('اختر خدمة واحدة على الأقل.');
    return false;
  }

  const paid = Number($('paidAmount').value || 0);
  if (paid < total) {
    alert('المبلغ المدفوع أقل من الإجمالي.');
    return false;
  }

  const services = [
    ...document.querySelectorAll('#serviceChoices input:checked'),
  ].map((input) => input.dataset.service);

  finishService(activeCustomerId, {
    services,
    total,
    paid,
    rating: selectedRating,
  });

  $('finishDialog').close();
  if (onFinished) onFinished();
  return true;
}

// ─── Settings Dialog ───────────────────────────────────

/**
 * Render the settings editor form.
 */
export function renderSettingsEditor() {
  const state = getState();
  ensureBarbers();

  $('tipsToggle').checked = state.tips;
  $('soundToggle').checked = state.soundEnabled !== false;

  // Barbers editor
  $('barbersEditor').innerHTML = state.barbers
    .map(
      (b) => `
    <div class="barber-edit" data-id="${b.id}">
      <input class="barber-name" value="${escapeHtml(b.name)}" aria-label="اسم الحلاق">
      <button type="button" class="delete-item" aria-label="حذف الحلاق">×</button>
    </div>`
    )
    .join('');

  // Services editor
  $('servicesEditor').innerHTML = state.services
    .map(
      (s) => `
    <div class="service-edit" data-id="${s.id}">
      <input class="service-name" value="${escapeHtml(s.name)}" aria-label="اسم الخدمة">
      <input class="service-price" type="number" min="0" value="${s.price}" aria-label="سعر الخدمة">
      <button type="button" class="delete-item" aria-label="حذف الخدمة">×</button>
    </div>`
    )
    .join('');

  bindDeleteButtons();
}

/**
 * Bind delete buttons inside editors.
 */
function bindDeleteButtons() {
  document.querySelectorAll('.delete-item').forEach((button) => {
    button.onclick = () => {
      playSound('cancel');
      button.closest('.service-edit, .barber-edit').remove();
    };
  });
}

/**
 * Add a new row to the barber or service editor.
 * @param {'barber'|'service'} type
 */
export function addEditorRow(type) {
  const target = type === 'barber' ? 'barbersEditor' : 'servicesEditor';

  const markup =
    type === 'barber'
      ? `<div class="barber-edit">
          <input class="barber-name" placeholder="اسم الحلاق" aria-label="اسم الحلاق">
          <button type="button" class="delete-item" aria-label="حذف الحلاق">×</button>
        </div>`
      : `<div class="service-edit">
          <input class="service-name" placeholder="اسم الخدمة" aria-label="اسم الخدمة">
          <input class="service-price" type="number" min="0" placeholder="السعر" aria-label="سعر الخدمة">
          <button type="button" class="delete-item" aria-label="حذف الخدمة">×</button>
        </div>`;

  $(target).insertAdjacentHTML('beforeend', markup);
  bindDeleteButtons();
}

/**
 * Open settings dialog.
 */
export function openSettingsDialog() {
  renderSettingsEditor();
  $('settingsDialog').showModal();
}

/**
 * Save settings from the editor form.
 * @param {Function} onSaved - Callback after saving
 * @returns {boolean} Success
 */
export function saveSettings(onSaved) {
  const state = getState();

  const services = [...document.querySelectorAll('.service-edit')]
    .map((row) => ({
      id: row.dataset.id || crypto.randomUUID(),
      name: row.querySelector('.service-name').value.trim(),
      price: Number(row.querySelector('.service-price').value),
    }))
    .filter((item) => item.name && item.price >= 0);

  const barbers = [...document.querySelectorAll('.barber-edit')]
    .map((row) => ({
      id: row.dataset.id || crypto.randomUUID(),
      name: row.querySelector('.barber-name').value.trim(),
    }))
    .filter((item) => item.name);

  if (!services.length) {
    alert('أضف خدمة واحدة على الأقل.');
    return false;
  }
  if (!barbers.length) {
    alert('أضف حلاقًا واحدًا على الأقل.');
    return false;
  }

  // Check if any barber being deleted is currently serving a customer
  const activeBarbersIds = new Set(
    state.customers
      .filter((c) => c.status === 'in_service')
      .map((c) => c.barberId)
  );
  
  const newBarbersIds = new Set(barbers.map(b => b.id));
  let hasActiveDeletedBarber = false;
  
  for (const activeId of activeBarbersIds) {
    if (activeId !== 'unassigned' && !newBarbersIds.has(activeId)) {
      hasActiveDeletedBarber = true;
      break;
    }
  }

  if (hasActiveDeletedBarber) {
    alert('لا يمكن حذف حلاق يقوم حالياً بخدمة عميل. الرجاء إنهاء الخدمة أولاً.');
    return false;
  }

  state.chairs = barbers.length;
  state.tips = $('tipsToggle').checked;
  state.soundEnabled = $('soundToggle').checked;
  state.services = services;
  state.barbers = barbers;
  ensureBarbers();

  saveState();
  $('settingsDialog').close();
  if (onSaved) onSaved();
  return true;
}
