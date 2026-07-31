import { getSupabase, getCurrentShopId } from './supabase.js';
import { dbGetAll, dbPut, dbGet } from './database.js';

let syncInterval = null;
const SYNC_INTERVAL_MS = 10 * 1000; // 10 seconds

/**
 * Start the background sync engine.
 */
export function initSyncEngine() {
  const shopId = getCurrentShopId();
  const supabase = getSupabase();

  if (!shopId || !supabase) {
    console.warn('Sync engine stopped: No active shop or Supabase config.');
    return;
  }

  // 1. Start periodic Sync Up (Push local changes)
  if (syncInterval) clearInterval(syncInterval);
  syncInterval = setInterval(() => {
    syncUp(shopId, supabase);
  }, SYNC_INTERVAL_MS);

  // Initial Sync Down (Pull cloud changes)
  syncDownInitial(shopId, supabase);

  // 2. Realtime listener (Pull real-time changes)
  setupRealtimeListeners(shopId, supabase);
}

/**
 * Stop the sync engine.
 */
export function stopSyncEngine() {
  if (syncInterval) clearInterval(syncInterval);
  const supabase = getSupabase();
  if (supabase) {
    supabase.removeAllChannels();
  }
}

/**
 * Sync Up: Push dirty local records to Supabase
 */
async function syncUp(shopId, supabase) {
  if (!navigator.onLine) return;

  const stores = ['settings', 'customers', 'transactions', 'profiles'];

  for (const store of stores) {
    // Get all records (including deleted ones) to check is_dirty
    // Note: dbGetAll currently filters out deleted_at. 
    // Wait, we need a special dbGetAll for sync that includes deleted_at!
    // We will do a raw IndexedDB fetch here.
    const records = await getAllRaw(store);
    const dirtyRecords = records.filter(r => r.is_dirty === 1);
    if (dirtyRecords.length === 0) continue;

    console.log(`[SyncUp] Pushing ${dirtyRecords.length} records to ${store}...`);

    if (store === 'settings') {
      const settingsObj = dirtyRecords[0];
      const { is_dirty, sessionId, currentSessionId, ...cleanSettings } = settingsObj;
      const { error } = await supabase.from('shops').update({ settings: cleanSettings }).eq('id', shopId);
      if (error) {
        console.error(`[SyncUp] Error syncing settings:`, error);
      } else {
        settingsObj.is_dirty = 0;
        await dbPut('settings', settingsObj, 'main', { syncInject: false });
      }
      continue;
    }

    // Clean up local-only flags before pushing
    const payload = dirtyRecords.map(r => {
      const { is_dirty, sessionId, ...rest } = r; // Strip local-only fields
      return toDb(rest); // Convert camelCase to snake_case
    });

    const { error } = await supabase.from(store).upsert(payload);
    
    if (error) {
      console.error(`[SyncUp] Error syncing ${store}:`, error);
      const dbg = document.getElementById('syncDebugger');
      if (dbg) {
        dbg.style.display = 'block';
        dbg.innerHTML = `<b>Sync Error (${store}):</b><br/>${error.message || JSON.stringify(error)}<br/><b>Payload:</b><br/>${JSON.stringify(payload)}`;
      }
    } else {
      // Mark as clean
      for (const record of dirtyRecords) {
        record.is_dirty = 0;
        await dbPut(store, record, null, { syncInject: false });
      }
    }
  }
}

/**
 * Initial Sync Down: Fetch all data from Supabase for this shop
 */
async function syncDownInitial(shopId, supabase) {
  if (!navigator.onLine) return;

  const stores = ['settings', 'customers', 'transactions', 'profiles'];

  for (const store of stores) {
    if (store === 'settings') {
      const { data, error } = await supabase.from('shops').select('settings').eq('id', shopId).single();
      if (data && data.settings && Object.keys(data.settings).length > 0) {
        await dbPut('settings', data.settings, 'main', { syncInject: false });
      }
      continue;
    }

    // We should ideally fetch where updated_at > last_sync_time, but for simplicity, fetch all
    const { data, error } = await supabase.from(store).select('*').eq('shop_id', shopId);
    
    if (error) {
      console.error(`[SyncDown] Error fetching ${store}:`, error);
      continue;
    }

    if (data && data.length > 0) {
      for (const record of data) {
        // Save to IndexedDB WITHOUT triggering is_dirty
        await dbPut(store, fromDb(record), null, { syncInject: false });
      }
    } else {
      // Remote is empty! Check if we have local data. If we do, we need to force upload it (Recovery mode)
      const localRecords = await dbGetAll(store);
      if (localRecords.length > 0) {
        console.warn(`[Sync] Remote ${store} is empty, but local has ${localRecords.length} records. Forcing upload...`);
        for (const record of localRecords) {
          record.is_dirty = 1;
          await dbPut(store, record, null, { syncInject: true }); // This will be caught by next syncUp
        }
      }
    }
  }
}

/**
 * Realtime Sync Down
 */
function setupRealtimeListeners(shopId, supabase) {
  const channel = supabase.channel(`shop-${shopId}`);

  const stores = ['customers', 'transactions', 'profiles'];

  stores.forEach(store => {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: store, filter: `shop_id=eq.${shopId}` }, async (payload) => {
      console.log(`[Realtime] Change received on ${store}:`, payload);
      const newRecord = payload.new;
      
      if (newRecord && newRecord.id) {
        // Save to IndexedDB WITHOUT triggering is_dirty
        await dbPut(store, fromDb(newRecord), null, { syncInject: false });
        
        // Dispatch event to UI to refresh
        window.dispatchEvent(new CustomEvent('sync-update', { detail: { store } }));
      }
    });
  });

  channel.subscribe();
}

/**
 * Helper: Raw fetch from IndexedDB bypassing filters
 */
async function getAllRaw(storeName) {
  const { initDB } = await import('./database.js');
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Convert camelCase object (IndexedDB) to snake_case object (Supabase)
 */
function toDb(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const result = {};
  for (const key of Object.keys(obj)) {
    const snakeKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
    result[snakeKey] = obj[key];
  }
  return result;
}

/**
 * Convert snake_case object (Supabase) to camelCase object (IndexedDB)
 */
function fromDb(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const result = {};
  for (const key of Object.keys(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    result[camelKey] = obj[key];
  }
  return result;
}
