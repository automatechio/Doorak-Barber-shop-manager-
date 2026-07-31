/* ──────────────────────────────────────────────────────
 *  Main Entry Point — Barber Queue App (دوري)
 *  Wires all modules together & bootstraps the app
 * ────────────────────────────────────────────────────── */

import { CONFIG } from './config.js';
import { loadState, getState } from './store/state.js';
import { exportDatabase, importDatabase } from './store/database.js';
import { setAnalyticsFilter } from './logic/analytics.js';
import { assignOrStartService, cancelCustomer, getProposedAutoAssignment } from './logic/queue.js';
import { initSyncEngine } from './store/sync.js';
import { registerSW } from 'virtual:pwa-register';
import { render } from './ui/renderer.js';
import { initNavigation } from './ui/navigation.js';
import { initAuth } from './ui/auth.js';
import {
  openAddDialog,
  confirmAddCustomer,
  onPhoneInput,
  openEndDayDialog,
  confirmEndDay,
  updateEndDayDifference,
  openCancelDialog,
  confirmCancel,
  openStartDialog,
  confirmStart,
  openFinishDialog,
  confirmFinish,
  paymentTotal,
  updatePayment,
  selectRating,
  openSettingsDialog,
  saveSettings,
  addEditorRow,
  openProfileDialog,
  openAutoAssignDialog,
  confirmAutoAssign
} from './ui/dialogs.js';
import { todayFormatted } from './utils/date.js';
import { playSound } from './utils/audio.js';
import { money } from './utils/formatters.js';
import { escapeHtml } from './utils/sanitize.js';

import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/views.css';

// ─── Helpers ────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

// ─── Render callbacks ───────────────────────────────────
const callbacks = {
  onFinish: (id) => openFinishDialog(id),
  onStart: (id) => openStartDialog(id),
  onCancel: (id) => openCancelDialog(id),
  onProfile: (profileId) => openProfileDialog(profileId),
};

// ─── Bootstrap ──────────────────────────────────────────
async function init() {
  // Load & migrate persisted data
  await loadState();

  // SaaS Auth & White-label
  await initAuth();

  // Apply Config
  document.title = CONFIG.APP_TITLE;
  const brandMark = document.querySelector('.brand-mark');
  if (brandMark) brandMark.textContent = CONFIG.APP_BRAND;
  const greeting = document.querySelector('.top-copy h1');
  if (greeting) greeting.innerHTML = CONFIG.GREETING;

  // Set today's date label
  $('todayLabel').textContent = todayFormatted();

  // Wire up navigation
  initNavigation();

  // ─── Auto Assign Logic ──────────────────────────────
  function checkAutoAssign() {
    const nextAssignment = getProposedAutoAssignment();
    if (nextAssignment) {
      openAutoAssignDialog(nextAssignment, (customerId, barberId) => {
        assignOrStartService(customerId, barberId);
        playSound('start');
        render(callbacks);
        // Recursively check for more assignments after a short delay
        setTimeout(checkAutoAssign, 300);
      });
    }
  }

  // ─── Add Customer ───────────────────────────────────
  $('addButton').onclick = openAddDialog;
  $('confirmAdd').onclick = (e) => {
    e.preventDefault();
    confirmAddCustomer(() => {
      playSound('add');
      render(callbacks);
      checkAutoAssign();
    });
  };
  // Phone autocomplete
  const phoneInput = $('customerPhone');
  if (phoneInput) phoneInput.addEventListener('input', onPhoneInput);

  // ─── End Day ────────────────────────────────────────
  const endDayBtn = $('endDayButton');
  if (endDayBtn) endDayBtn.onclick = openEndDayDialog;
  
  const confirmEndDayBtn = $('confirmEndDay');
  if (confirmEndDayBtn) {
    confirmEndDayBtn.onclick = (e) => {
      e.preventDefault();
      confirmEndDay(() => render(callbacks));
    };
  }
  
  const cashInput = $('actualCashInput');
  if (cashInput) cashInput.addEventListener('input', updateEndDayDifference);

  // ─── Cancel Customer ────────────────────────────────
  $('confirmCancel').onclick = (e) => {
    e.preventDefault();
    confirmCancel((id) => {
      cancelCustomer(id);
      playSound('cancel');
      render(callbacks);
      checkAutoAssign();
    });
  };

  // ─── Start Service ──────────────────────────────────
  $('confirmStart').onclick = (e) => {
    e.preventDefault();
    confirmStart((id, barberId) => {
      assignOrStartService(id, barberId);
      playSound('start');
      render(callbacks);
      checkAutoAssign(); // Just in case a specific barber was selected and freed up the auto queue
    });
  };

  // ─── Finish Service ─────────────────────────────────
  $('confirmFinish').onclick = (e) => {
    e.preventDefault();
    confirmFinish(() => {
      playSound('finish');
      render(callbacks);
      checkAutoAssign();
    });
  };
  
  // ─── Custom Service Logic (Finish Dialog) ───────────
  const showCustomBtn = $('showCustomServiceBtn');
  if (showCustomBtn) {
    showCustomBtn.onclick = (e) => {
      e.preventDefault();
      showCustomBtn.style.display = 'none';
      $('customServiceForm').style.display = 'flex';
      $('customServiceName').focus();
    };
  }

  const confirmCustomBtn = $('confirmCustomService');
  if (confirmCustomBtn) {
    confirmCustomBtn.onclick = (e) => {
      e.preventDefault();
      const name = $('customServiceName').value.trim();
      const price = Number($('customServicePrice').value);
      if (!name || isNaN(price) || price < 0) {
        alert('يرجى إدخال اسم الخدمة وسعر صحيح.');
        return;
      }
      
      const idStr = 'custom:' + name;

      const chipHtml = `
        <label class="service-option">
          <span>${escapeHtml(name)}<small>${money(price)}</small></span>
          <input type="checkbox" data-service="${escapeHtml(idStr)}" data-price="${price}" checked>
        </label>
      `;
      
      $('serviceChoices').insertAdjacentHTML('beforeend', chipHtml);
      
      const newCheckbox = document.querySelector(`#serviceChoices input[data-service="${idStr}"]`);
      if (newCheckbox) {
        newCheckbox.addEventListener('change', () => {
          const currentTotal = paymentTotal();
          $('paidAmount').value = currentTotal || '';
          updatePayment();
        });
      }
      
      const currentTotal = paymentTotal();
      $('paidAmount').value = currentTotal || '';
      updatePayment();
      
      $('customServiceName').value = '';
      $('customServicePrice').value = '';
      $('customServiceForm').style.display = 'none';
      showCustomBtn.style.display = 'block';
    };
  }

  $('confirmAutoAssign').onclick = (e) => {
    e.preventDefault();
    confirmAutoAssign();
  };

  $('serviceChoices').addEventListener('change', updatePayment);
  $('paidAmount').addEventListener('input', updatePayment);
  $('feedbackOptions').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rating]');
    if (btn) selectRating(btn.dataset.rating);
  });

  // ─── Settings ───────────────────────────────────────
  $('settingsNav').onclick = () => {
    $('pinDialog').showModal();
    $('pinInput').focus();
  };

  $('confirmPinBtn').onclick = (e) => {
    e.preventDefault();
    const pin = $('pinInput').value;
    if (pin === '0000' || pin === '1234') {
      $('pinInput').value = '';
      $('pinDialog').close();
      openSettingsDialog();
    } else {
      alert('رمز الدخول غير صحيح');
      $('pinInput').value = '';
    }
  };
  $('saveSettings').onclick = (e) => {
    e.preventDefault();
    saveSettings(() => render(callbacks));
  };
  $('addService').onclick = () => addEditorRow('service');
  $('addBarber').onclick = () => addEditorRow('barber');

  // ─── Backup Data ────────────────────────────────────
  const exportBtn = $('exportDataBtn');
  if (exportBtn) exportBtn.onclick = exportDatabase;
  
  const importBtn = $('importDataBtn');
  const importInput = $('importDataInput');
  if (importBtn && importInput) {
    importBtn.onclick = () => importInput.click();
    importInput.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          await importDatabase(e.target.result);
          alert('تم استيراد البيانات بنجاح! سيتم إعادة تشغيل التطبيق.');
          window.location.reload();
        } catch (err) {
          console.error('Import failed:', err);
          alert('فشل استيراد البيانات.');
        }
      };
      reader.readAsText(file);
    };
  }

  const forceSyncBtn = $('forceSyncBtn');
  if (forceSyncBtn) {
    forceSyncBtn.onclick = async () => {
      if (!confirm('هل أنت متأكد أنك تريد رفع كل البيانات المحلية للسحابة؟ (يستخدم عند مسح قاعدة البيانات بالخطأ)')) return;
      
      forceSyncBtn.textContent = 'جاري الرفع...';
      const stores = ['customers', 'transactions', 'profiles'];
      const { dbGetAll, dbPut } = await import('./store/database.js');
      for (const s of stores) {
        const records = await dbGetAll(s);
        for (const r of records) {
          r.is_dirty = 1;
          await dbPut(s, r, null, { syncInject: true });
        }
      }
      
      forceSyncBtn.textContent = 'تم الرفع! سيتم مزامنة البيانات...';
      setTimeout(() => forceSyncBtn.textContent = 'إجبار الرفع ☁️', 4000);
    };
  }

  // ─── Analytics Filters ──────────────────────────────
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.onclick = async () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      await setAnalyticsFilter(btn.dataset.filter);
      const { renderInsights } = await import('./ui/renderer.js');
      renderInsights(getState());
    };
  });

  // ─── Initial render ─────────────────────────────────
  render(callbacks);

  // ─── Customer Search in Insights ────────────────────
  const searchInput = $('insightCustomerSearch');
  const searchDropdown = $('insightCustomerSearchDropdown');
  if (searchInput && searchDropdown) {
    searchInput.addEventListener('input', async (e) => {
      const val = e.target.value.replace(/\s/g, '');
      if (val.length < 3) {
        searchDropdown.style.display = 'none';
        return;
      }
      
      const { searchProfilesByPhone } = await import('./store/database.js');
      const matches = await searchProfilesByPhone(val);
      
      if (matches.length === 0) {
        searchDropdown.style.display = 'none';
        return;
      }
      
      searchDropdown.innerHTML = matches.map(p => `
        <div class="autocomplete-item" data-profile-id="${p.id}">
          <strong>${escapeHtml(p.name || 'بدون اسم')}</strong>
          <span>${escapeHtml(p.phone)}</span>
          <span class="autocomplete-visits">${p.visits} زيارة</span>
        </div>
      `).join('');
      
      searchDropdown.style.display = 'block';
      
      searchDropdown.querySelectorAll('.autocomplete-item').forEach(item => {
        item.onclick = () => {
          searchDropdown.style.display = 'none';
          searchInput.value = '';
          callbacks.onProfile?.(item.dataset.profileId);
        };
      });
    });
    
    // Hide dropdown when clicking outside
    document.addEventListener('click', (e) => {
      if (!searchInput.contains(e.target) && !searchDropdown.contains(e.target)) {
        searchDropdown.style.display = 'none';
      }
    });
  }

  // Auto-refresh every 60s (for live timers)
  setInterval(() => render(callbacks), CONFIG.AUTO_REFRESH_INTERVAL_MS);

  // ─── PWA Service Worker ─────────────────────────────
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./service-worker.js');
  }
}

// Boot when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => init());
} else {
  init();
}
