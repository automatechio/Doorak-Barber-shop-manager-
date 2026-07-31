/* ──────────────────────────────────────────────────────
 *  Store — State management for Barber Queue
 *  Handles: IndexedDB sync, Day Management, Legacy migration
 * ────────────────────────────────────────────────────── */

import { CONFIG } from '../config.js';
import { dbGet, dbPut, dbGetAll, dbDelete } from './database.js';
import { dateKey } from '../utils/date.js';

let state = {
  ...CONFIG.DEFAULT_SETTINGS,
  customers: [],
  transactions: [],
};

/**
 * Ensure the barbers array has at least as many entries as chairs.
 */
export function ensureBarbers() {
  state.barbers = Array.isArray(state.barbers) ? state.barbers : [];
  while (state.barbers.length < state.chairs) {
    const n = state.barbers.length + 1;
    state.barbers.push({
      id: `barber-${Date.now()}-${n}`,
      name: `حلاق ${n}`,
    });
  }
}

/**
 * Perform a one-time migration from localStorage to IndexedDB.
 */
async function migrateFromLegacy() {
  const stored = localStorage.getItem(CONFIG.LEGACY_STORAGE_KEY);
  if (!stored) return;

  try {
    const legacyState = JSON.parse(stored);
    
    // Migrate settings
    const settings = {
      chairs: legacyState.chairs || CONFIG.DEFAULT_SETTINGS.chairs,
      tips: legacyState.tips !== undefined ? legacyState.tips : CONFIG.DEFAULT_SETTINGS.tips,
      services: legacyState.services || CONFIG.DEFAULT_SETTINGS.services,
      barbers: legacyState.barbers || CONFIG.DEFAULT_SETTINGS.barbers,
    };
    await dbPut('settings', settings, 'main');

    // Migrate customers & transactions to current session (today)
    const todayId = dateKey(Date.now());
    
    if (legacyState.customers) {
      for (const c of legacyState.customers) {
        c.sessionId = todayId;
        await dbPut('customers', c);
      }
    }
    
    if (legacyState.transactions) {
      for (const t of legacyState.transactions) {
        t.sessionId = todayId;
        await dbPut('transactions', t);
      }
    }

    // Clear legacy storage to save space and prevent re-migration
    localStorage.removeItem(CONFIG.LEGACY_STORAGE_KEY);
    console.log('✅ Migrated legacy data to IndexedDB');
  } catch (e) {
    console.error('Migration failed:', e);
  }
}

/**
 * Load state from IndexedDB into memory for fast synchronous access.
 * Manages daily sessions (clears queue if it's a new day).
 */
export async function loadState() {
  // 1. Migrate if needed
  await migrateFromLegacy();

  // 2. Load settings
  const storedSettings = await dbGet('settings', 'main');
  if (storedSettings) {
    Object.assign(state, storedSettings);
  } else {
    // Save defaults to DB
    const { customers, transactions, ...defaultSettings } = state;
    await dbPut('settings', defaultSettings, 'main');
  }

  ensureBarbers();

  // 3. Day Management
  const todayId = dateKey(Date.now());
  
  // If we don't have a current session, or it's from a previous day, start a new one automatically
  if (!state.currentSessionId || !state.currentSessionId.startsWith(todayId)) {
    state.currentSessionId = `${todayId}-${Date.now()}`;
    // Save the new session ID to settings so we don't lose it on refresh
    const { customers, transactions, ...settingsToSave } = state;
    await dbPut('settings', settingsToSave, 'main');
    
    // Create new session record
    await dbPut('sessions', { id: state.currentSessionId, date: new Date().toISOString(), lastAccessed: Date.now() });
  } else {
    // Update lastAccessed
    await dbPut('sessions', { id: state.currentSessionId, lastAccessed: Date.now() });
  }

  // Load active session's customers & transactions
  const allCustomers = await dbGetAll('customers', 'sessionId', state.currentSessionId);
  const allTransactions = await dbGetAll('transactions', 'sessionId', state.currentSessionId);
  
  state.customers = allCustomers || [];
  state.transactions = allTransactions || [];
}

/**
 * Persist current in-memory state to IndexedDB in the background.
 * Uses fire-and-forget approach for snappiness.
 */
export async function saveState() {
  try {
    // Save settings
    const { customers, transactions, ...settingsToSave } = state;
    await dbPut('settings', settingsToSave, 'main');

    // Save customers
    for (const c of state.customers) {
      if (!c.sessionId) c.sessionId = state.currentSessionId;
      await dbPut('customers', c);
    }

    // Save transactions
    for (const t of state.transactions) {
      if (!t.sessionId) t.sessionId = state.currentSessionId;
      await dbPut('transactions', t);
    }
  } catch (e) {
    console.error('Failed to save state to IndexedDB:', e);
  }
}

/**
 * Get the current state (synchronous read).
 * @returns {object}
 */
export function getState() {
  return state;
}

/**
 * Update state with partial changes and save.
 * @param {object} partial
 */
export function updateState(partial) {
  Object.assign(state, partial);
  saveState(); // async save in background
}

/**
 * End the current day/shift and archive the session.
 */
export async function closeCurrentSession(actualCash, expectedCash, difference) {
  if (!state.currentSessionId) return;

  // Update session record with cash info and mark as closed
  const sessionRecord = await dbGet('sessions', state.currentSessionId);
  if (sessionRecord) {
    sessionRecord.closedAt = Date.now();
    sessionRecord.actualCash = actualCash;
    sessionRecord.expectedCash = expectedCash;
    sessionRecord.difference = difference;
    await dbPut('sessions', sessionRecord);
  }

  // Ensure any pending state is saved first
  await saveState();

  // Clear current active memory
  state.customers = [];
  state.transactions = [];
  
  // Reset session ID to force a new one
  state.currentSessionId = null;
  const { customers, transactions, ...settingsToSave } = state;
  await dbPut('settings', settingsToSave, 'main');

  // Reload state to create the new session
  await loadState();
}
