import { signInShop, getCurrentShopId, fetchShopProfile, getSupabase, signOutShop } from '../store/supabase.js';
import { initSyncEngine } from '../store/sync.js';
import { clearAllData } from '../store/database.js';

export async function initAuth() {
  const shopId = getCurrentShopId();
  const authView = document.getElementById('authView');
  const queueView = document.getElementById('queueView');
  const topbar = document.querySelector('.topbar');
  const nav = document.querySelector('.bottom-nav');
  const pinView = document.getElementById('pinView');

  // Helper to hide main UI
  const hideMainUI = () => {
    if (queueView) queueView.classList.remove('active');
    if (topbar) topbar.style.display = 'none';
    if (nav) nav.style.display = 'none';
  };

  // Helper to show main UI
  const showMainUI = () => {
    if (queueView) queueView.classList.add('active');
    if (topbar) topbar.style.display = 'flex';
    if (nav) nav.style.display = 'flex';
  };

  // If no shopId, show Auth View
  if (!shopId) {
    hideMainUI();
    authView.style.display = 'block';
    setupAuthListeners();
    return;
  }

  // If shopId exists, verify subscription and white-label
  try {
    const profile = await fetchShopProfile(shopId);
    if (profile) {
      // Check Subscription
      const subEnd = new Date(profile.subscription_end_date);
      if (subEnd < new Date()) {
        alert('لقد انتهى اشتراكك. يرجى التواصل مع الإدارة للتجديد.');
        hideMainUI();
        return;
      }

      // Apply White-labeling
      document.querySelectorAll('.brand-mark').forEach(el => {
        el.textContent = profile.name;
      });
      document.title = `${profile.name} | إدارة الصالون`;
    }
  } catch (err) {
    console.error('Offline or error fetching profile:', err);
    // Proceed anyway for offline-first approach
  }

  // Check PIN Lock
  if (requiresPinLock()) {
    hideMainUI();
    authView.style.display = 'none';
    pinView.style.display = 'block';
    setupPinListeners(() => {
      pinView.style.display = 'none';
      showMainUI();
      initSyncEngine();
    });
  } else {
    // All good, show main UI and start sync
    authView.style.display = 'none';
    pinView.style.display = 'none';
    showMainUI();
    initSyncEngine();
  }
}

function requiresPinLock() {
  const savedPin = localStorage.getItem('doorak_pin');
  if (!savedPin) return true; // Needs setup

  const lastUnlockDate = localStorage.getItem('doorak_last_unlock');
  const today = new Date().toDateString();

  return lastUnlockDate !== today;
}

function setupAuthListeners() {
  const btn = document.getElementById('authLoginBtn');
  const emailInput = document.getElementById('authEmail');
  const passInput = document.getElementById('authPassword');
  const errorMsg = document.getElementById('authError');

  btn.addEventListener('click', async () => {
    try {
      errorMsg.style.display = 'none';
      btn.textContent = 'جاري التحقق...';
      btn.disabled = true;

      await signInShop(emailInput.value, passInput.value);
      
      // Reload to apply auth state properly
      window.location.reload();
    } catch (err) {
      errorMsg.textContent = err.message === 'Invalid login credentials' ? 'البيانات غير صحيحة' : 'خطأ في الاتصال بالسيرفر';
      errorMsg.style.display = 'block';
      btn.textContent = 'دخول';
      btn.disabled = false;
    }
  });

  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (confirm('هل أنت متأكد من تسجيل الخروج؟ سيتم مسح البيانات المحلية من هذا الجهاز.')) {
        await signOutShop();
        await clearAllData();
        localStorage.removeItem('doorak_pin');
        localStorage.removeItem('doorak_last_unlock');
        window.location.reload();
      }
    });
  }
}

function setupPinListeners(onSuccess) {
  const inputs = document.querySelectorAll('.pin-digit');
  const btn = document.getElementById('pinSubmitBtn');
  const errorMsg = document.getElementById('pinError');
  const title = document.getElementById('pinTitle');
  const subtitle = document.getElementById('pinSubtitle');

  const savedPin = localStorage.getItem('doorak_pin');
  let isSetupMode = !savedPin;

  if (isSetupMode) {
    title.textContent = 'إعداد القفل';
    subtitle.textContent = 'قم بتعيين رمز سري جديد (4 أرقام)';
  }

  // Auto-focus next input
  inputs.forEach((input, index) => {
    input.addEventListener('input', () => {
      if (input.value && index < inputs.length - 1) {
        inputs[index + 1].focus();
      }
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value && index > 0) {
        inputs[index - 1].focus();
      }
    });
  });

  btn.addEventListener('click', () => {
    let pin = '';
    inputs.forEach(i => pin += i.value);

    if (pin.length < 4) {
      errorMsg.textContent = 'يرجى إدخال 4 أرقام';
      errorMsg.style.display = 'block';
      return;
    }

    if (isSetupMode) {
      localStorage.setItem('doorak_pin', pin);
      localStorage.setItem('doorak_last_unlock', new Date().toDateString());
      onSuccess();
    } else {
      if (pin === savedPin) {
        localStorage.setItem('doorak_last_unlock', new Date().toDateString());
        onSuccess();
      } else {
        errorMsg.textContent = 'الرمز غير صحيح!';
        errorMsg.style.display = 'block';
        inputs.forEach(i => i.value = '');
        inputs[0].focus();
      }
    }
  });
}
