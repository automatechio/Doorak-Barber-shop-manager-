/* ──────────────────────────────────────────────────────
 *  Database — IndexedDB Wrapper
 *  Stores: settings, sessions, customers, transactions, profiles
 * ────────────────────────────────────────────────────── */

import { CONFIG } from '../config.js';
import { getCurrentShopId } from './supabase.js';

let dbInstance = null;

/**
 * Initialize IndexedDB and run migrations if needed.
 * @returns {Promise<IDBDatabase>}
 */
export function initDB() {
  return new Promise((resolve, reject) => {
    if (dbInstance) return resolve(dbInstance);

    const request = indexedDB.open(CONFIG.DB_NAME, CONFIG.DB_VERSION);

    request.onerror = (e) => reject(e.target.error);

    request.onsuccess = (e) => {
      dbInstance = e.target.result;
      resolve(dbInstance);
    };

    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      
      // Store for settings
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings');
      }
      
      // Store for historical sessions (days)
      if (!db.objectStoreNames.contains('sessions')) {
        db.createObjectStore('sessions', { keyPath: 'id' });
      }
      
      // Store for customers
      if (!db.objectStoreNames.contains('customers')) {
        const customersStore = db.createObjectStore('customers', { keyPath: 'id' });
        customersStore.createIndex('sessionId', 'sessionId', { unique: false });
        customersStore.createIndex('createdAt', 'createdAt', { unique: false });
      } else {
        const customersStore = e.target.transaction.objectStore('customers');
        if (!customersStore.indexNames.contains('sessionId')) customersStore.createIndex('sessionId', 'sessionId', { unique: false });
        if (!customersStore.indexNames.contains('createdAt')) customersStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      
      // Store for transactions
      if (!db.objectStoreNames.contains('transactions')) {
        const transactionsStore = db.createObjectStore('transactions', { keyPath: 'id' });
        transactionsStore.createIndex('sessionId', 'sessionId', { unique: false });
        transactionsStore.createIndex('customerId', 'customerId', { unique: false });
        transactionsStore.createIndex('createdAt', 'createdAt', { unique: false });
      } else {
        const transactionsStore = e.target.transaction.objectStore('transactions');
        if (!transactionsStore.indexNames.contains('sessionId')) transactionsStore.createIndex('sessionId', 'sessionId', { unique: false });
        if (!transactionsStore.indexNames.contains('customerId')) transactionsStore.createIndex('customerId', 'customerId', { unique: false });
        if (!transactionsStore.indexNames.contains('createdAt')) transactionsStore.createIndex('createdAt', 'createdAt', { unique: false });
      }

      // Store for customer profiles (Phase 3 — Customer Intelligence)
      if (!db.objectStoreNames.contains('profiles')) {
        const profilesStore = db.createObjectStore('profiles', { keyPath: 'id' });
        profilesStore.createIndex('phone', 'phone', { unique: true });
        profilesStore.createIndex('name', 'name', { unique: false });
      }
    };
  });
}

// ─── Profile Helpers ────────────────────────────────────────

/**
 * Find a customer profile by phone number.
 * @param {string} phone
 * @returns {Promise<object|null>}
 */
export async function findProfileByPhone(phone) {
  if (!phone || !phone.trim()) return null;
  const cleanPhone = phone.replace(/\s/g, '');
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('profiles', 'readonly');
    const store = tx.objectStore('profiles');
    const index = store.index('phone');
    const request = index.getAll(IDBKeyRange.only(cleanPhone));
    request.onsuccess = () => resolve(request.result?.[0] || null);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Create or update a customer profile after a visit.
 * @param {object} data - { phone, name, services, paid, total }
 * @returns {Promise<object>} The updated profile
 */
export async function upsertProfile(data) {
  let profile = data.phone ? await findProfileByPhone(data.phone) : null;

  if (profile) {
    // Update existing
    profile.name = data.name || profile.name;
    profile.visits += 1;
    profile.totalSpent += data.paid || 0;
    profile.totalTips = (profile.totalTips || 0) + (data.tip || 0);
    profile.lastVisit = Date.now();
    // Track service frequency
    if (data.services) {
      data.services.forEach(sId => {
        profile.serviceCounts[sId] = (profile.serviceCounts[sId] || 0) + 1;
      });
    }
    // Track ratings
    if (data.rating) {
      profile.ratingSum = (profile.ratingSum || 0) + data.rating;
      profile.ratingCount = (profile.ratingCount || 0) + 1;
    }
  } else {
    // Create new profile
    profile = {
      id: crypto.randomUUID(),
      phone: data.phone ? data.phone.replace(/\s/g, '') : null,
      name: data.name || '',
      visits: 1,
      totalSpent: data.paid || 0,
      totalTips: data.tip || 0,
      ratingSum: data.rating || 0,
      ratingCount: data.rating ? 1 : 0,
      firstVisit: Date.now(),
      lastVisit: Date.now(),
      serviceCounts: {},
    };
    if (data.services) {
      data.services.forEach(sId => {
        profile.serviceCounts[sId] = 1;
      });
    }
  }

  await dbPut('profiles', profile);
  return profile;
}

/**
 * Get all profiles.
 */
export async function getAllProfiles() {
  return dbGetAll('profiles');
}

/**
 * Search profiles by phone prefix for autocomplete.
 * Returns profiles whose phone starts with the given digits.
 * @param {string} phonePrefix
 * @returns {Promise<object[]>}
 */
export async function searchProfilesByPhone(phonePrefix) {
  if (!phonePrefix || phonePrefix.length < 3) return [];
  const clean = phonePrefix.replace(/\s/g, '');
  const all = await dbGetAll('profiles');
  return all.filter(p => p.phone && p.phone.startsWith(clean)).slice(0, 5);
}

/**
 * Insert or update an item in a store.
 * Automatically injects shop_id, updated_at, and is_dirty=1 for Sync Engine (if syncInject=true).
 */
export async function dbPut(storeName, item, key = null, options = { syncInject: true }) {
  // Inject Sync fields for syncable stores
  const syncableStores = ['customers', 'transactions', 'profiles'];
  if (options.syncInject && syncableStores.includes(storeName) && typeof item === 'object') {
    item.shop_id = getCurrentShopId();
    item.updated_at = new Date().toISOString();
    item.is_dirty = 1;
    item.deleted_at = null; // Ensure it's not marked as deleted
  }

  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const request = key ? store.put(item, key) : store.put(item);
    
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Generic function to get an item by key.
 */
export async function dbGet(storeName, key) {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const request = store.get(key);
    
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Get all items from a store, optionally filtering by an index.
 * @param {string} storeName 
 * @param {string} indexName 
 * @param {string|number} indexValue 
 */
export async function dbGetAll(storeName, indexName = null, indexValue = null) {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    
    let request;
    if (indexName && indexValue) {
      const index = store.index(indexName);
      request = index.getAll(IDBKeyRange.only(indexValue));
    } else {
      request = store.getAll();
    }
    
    request.onsuccess = () => {
      let result = request.result;
      const syncableStores = ['customers', 'transactions', 'profiles'];
      if (syncableStores.includes(storeName) && Array.isArray(result)) {
        result = result.filter(item => !item.deleted_at);
      }
      resolve(result);
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * Delete an item from a store. (Soft Delete for Sync Engine)
 */
export async function dbDelete(storeName, key) {
  const syncableStores = ['customers', 'transactions', 'profiles'];
  
  // If it's a syncable store, we do a SOFT delete instead of hard delete.
  if (syncableStores.includes(storeName)) {
    const item = await dbGet(storeName, key);
    if (item) {
      item.deleted_at = new Date().toISOString();
      item.updated_at = new Date().toISOString();
      item.is_dirty = 1;
      return dbPut(storeName, item, storeName === 'settings' ? 'main' : null, { syncInject: true });
    }
  }

  // Hard delete fallback
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.delete(key);
    
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Export all data as a JSON file download.
 */
export async function exportDatabase() {
  const settings = await dbGetAll('settings');
  const sessions = await dbGetAll('sessions');
  const customers = await dbGetAll('customers');
  const transactions = await dbGetAll('transactions');
  const profiles = await dbGetAll('profiles');

  const dump = {
    version: 2,
    exportDate: new Date().toISOString(),
    data: { settings, sessions, customers, transactions, profiles }
  };

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(dump));
  const downloadAnchorNode = document.createElement('a');
  downloadAnchorNode.setAttribute("href", dataStr);
  downloadAnchorNode.setAttribute("download", `barber-backup-${Date.now()}.json`);
  document.body.appendChild(downloadAnchorNode);
  downloadAnchorNode.click();
  downloadAnchorNode.remove();
}

/**
 * Import database from JSON string, wiping old data.
 */
export async function importDatabase(jsonData) {
  const parsed = JSON.parse(jsonData);
  if (!parsed.data) throw new Error("ملف النسخة الاحتياطية غير صالح.");

  const db = await initDB();
  const stores = ['settings', 'sessions', 'customers', 'transactions', 'profiles'];
  
  // Clear all stores
  for (const storeName of stores) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  // Insert new data
  for (const storeName of stores) {
    if (parsed.data[storeName]) {
      for (const item of parsed.data[storeName]) {
        // Settings store in this app currently uses 'main' as key if it has no keyPath, wait, let's check initDB
        // Settings store has no keyPath. But in state.js we do dbPut('settings', obj, 'main').
        // Since dbGetAll returns array of values without keys, we can't blindly insert into 'settings' without a key.
        // Let's special-case 'settings' or just assume the first item is 'main'.
        if (storeName === 'settings') {
          await dbPut(storeName, item, 'main');
        } else {
          await dbPut(storeName, item);
        }
      }
    }
  }
}

/**
 * Clear all data from IndexedDB (Useful for logout to prevent cross-tenant data bleed)
 */
export async function clearAllData() {
  const db = await initDB();
  const stores = ['settings', 'sessions', 'customers', 'transactions', 'profiles'];
  
  for (const storeName of stores) {
    if (db.objectStoreNames.contains(storeName)) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        const req = store.clear();
        req.onsuccess = resolve;
        req.onerror = reject;
      });
    }
  }
}
