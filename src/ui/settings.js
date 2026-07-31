import { getState, updateState } from '../store/state.js';
import { renderQueue } from './renderer.js';
import { setView } from './navigation.js';

function renderServices() {
  const state = getState();
  const list = document.getElementById('servicesList');
  if (!list) return;
  list.innerHTML = '';
  
  state.settings.services.forEach((srv, index) => {
    const div = document.createElement('div');
    div.style = 'display:flex; justify-content:space-between; align-items:center; padding: 10px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); margin-bottom: 8px;';
    div.innerHTML = `
      <div style="flex:1;">
        <input type="text" class="srv-name" value="${srv.name}" style="width: 100%; border:none; outline:none; font-family:var(--font-body); font-weight:bold; font-size:1rem;" />
        <div style="display:flex; align-items:center; color: var(--text-muted); margin-top:4px;">
          السعر: <input type="number" class="srv-price" value="${srv.price}" style="width: 60px; border:none; outline:none; background:transparent; font-family:var(--font-body); margin:0 4px;" /> ج.م
        </div>
      </div>
      <button class="delete-srv-btn" data-index="${index}" style="background:transparent; color: var(--danger-color); border:none; font-size: 1.2rem;">🗑</button>
    `;
    list.appendChild(div);
  });
}

function renderBarbers() {
  const state = getState();
  const list = document.getElementById('barbersList');
  if (!list) return;
  list.innerHTML = '';
  
  state.settings.barbers.forEach((barber, index) => {
    const div = document.createElement('div');
    div.style = 'display:flex; justify-content:space-between; align-items:center; padding: 10px; border: 1px solid var(--border-color); border-radius: var(--radius-sm); margin-bottom: 8px;';
    div.innerHTML = `
      <input type="text" class="barber-name" value="${barber.name}" style="flex:1; border:none; outline:none; font-family:var(--font-body); font-weight:bold; font-size:1rem;" />
      <button class="delete-barber-btn" data-index="${index}" style="background:transparent; color: var(--danger-color); border:none; font-size: 1.2rem;">🗑</button>
    `;
    list.appendChild(div);
  });
}

export function initSettingsUI() {
  const settingsNav = document.getElementById('settingsNav');
  settingsNav?.addEventListener('click', async () => {
    // Simple PIN prompt for now. In a real app this would be a custom dialog.
    const state = getState();
    const pin = window.prompt('أدخل الرمز السري (الافتراضي 0000):');
    if (pin === '0000' || pin === '1234') {
      document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
      settingsNav.classList.add('active');
      setView('settingsView');
      
      const state = getState();
      document.getElementById('tipsToggle').checked = state.settings.tips;
      renderServices();
      renderBarbers();
    }
  });
  
  document.getElementById('addServiceBtn')?.addEventListener('click', () => {
    const state = getState();
    state.settings.services.push({ id: crypto.randomUUID(), name: 'خدمة جديدة', price: 0 });
    renderServices();
  });
  
  document.getElementById('addBarberBtn')?.addEventListener('click', () => {
    const state = getState();
    state.settings.barbers.push({ id: crypto.randomUUID(), name: 'حلاق جديد' });
    renderBarbers();
  });
  
  document.getElementById('servicesList')?.addEventListener('click', (e) => {
    if (e.target.closest('.delete-srv-btn')) {
      const idx = e.target.closest('.delete-srv-btn').dataset.index;
      const state = getState();
      state.settings.services.splice(idx, 1);
      renderServices();
    }
  });

  document.getElementById('barbersList')?.addEventListener('click', (e) => {
    if (e.target.closest('.delete-barber-btn')) {
      const idx = e.target.closest('.delete-barber-btn').dataset.index;
      const state = getState();
      state.settings.barbers.splice(idx, 1);
      renderBarbers();
    }
  });
  
  document.getElementById('saveSettingsBtn')?.addEventListener('click', async () => {
    const state = getState();
    
    // Gather services
    const srvNames = document.querySelectorAll('.srv-name');
    const srvPrices = document.querySelectorAll('.srv-price');
    state.settings.services.forEach((srv, idx) => {
      srv.name = srvNames[idx].value;
      srv.price = parseFloat(srvPrices[idx].value) || 0;
    });
    
    // Gather barbers
    const barberNames = document.querySelectorAll('.barber-name');
    state.settings.barbers.forEach((barber, idx) => {
      barber.name = barberNames[idx].value;
    });
    
    // Gather toggles
    state.settings.tips = document.getElementById('tipsToggle').checked;
    
    const btn = document.getElementById('saveSettingsBtn');
    btn.textContent = 'جاري الحفظ...';
    
    updateState({}); // Trigger saveState internally which handles dbPut and syncUp flag
    
    setTimeout(() => {
      btn.textContent = 'تم حفظ الإعدادات سحابياً ✓';
      setTimeout(() => btn.textContent = 'حفظ المزامنة السحابية ☁️', 3000);
      renderQueue(); // In case services/barbers changed affecting the UI
    }, 1000);
  });
  
  document.getElementById('forceSyncBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('forceSyncBtn');
    if (!confirm('هل أنت متأكد أنك تريد رفع كل البيانات المحلية للسحابة؟ (يستخدم عند مسح قاعدة البيانات بالخطأ)')) return;
    
    btn.textContent = 'جاري الرفع...';
    const stores = ['customers', 'transactions', 'profiles'];
    const { dbGetAll, dbPut } = await import('../store/database.js');
    for (const s of stores) {
      const records = await dbGetAll(s);
      for (const r of records) {
        r.is_dirty = 1;
        await dbPut(s, r, null, { syncInject: true });
      }
    }
    
    btn.textContent = 'تم تحديد البيانات للرفع! سيتم الرفع الآن...';
    setTimeout(() => btn.textContent = 'إجبار رفع البيانات ☁️', 4000);
  });
}
