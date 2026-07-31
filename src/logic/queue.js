/* ──────────────────────────────────────────────────────
 *  Queue Logic — Customer state transitions & chair mgmt
 * ────────────────────────────────────────────────────── */

import { getState, saveState } from '../store/state.js';
import { upsertProfile, findProfileByPhone } from '../store/database.js';

/**
 * Build a display label for a customer.
 */
export function customerLabel(customer) {
  return customer.name?.trim() || `عميل #${customer.number}`;
}

/**
 * Find a barber by ID (or return a fallback).
 */
export function barberFor(id) {
  const state = getState();
  return (
    state.barbers.find((b) => b.id === id) || { id: 'unassigned', name: 'الحلاق' }
  );
}

/**
 * Find the first barber not currently serving anyone.
 * @returns {object|null}
 */
export function availableBarber() {
  const state = getState();
  const busy = new Set(
    state.customers
      .filter((c) => c.status === 'in_service')
      .map((c) => c.barberId)
  );
  return state.barbers.find((b) => !busy.has(b.id)) || null;
}

/**
 * Add a new customer to the queue.
 * @param {string} name - Customer name (optional)
 * @param {string} phone - Customer phone (optional)
 * @param {string|null} profileId - Linked profile ID if known
 */
export function addCustomer(name = '', phone = '', profileId = null, badgeHtml = '') {
  const state = getState();
  const number = state.customers.length + state.transactions.length + 1;
  const customer = {
    id: crypto.randomUUID(),
    number,
    name: name.trim(),
    phone: phone ? phone.replace(/\s/g, '') : '',
    profileId: profileId,
    badgeHtml: badgeHtml,
    status: 'waiting',
    createdAt: Date.now(),
  };
  state.customers.push(customer);
  saveState();
  return customer;
}

/**
 * Assign a customer to a barber, or start service if available.
 * @param {string} id - Customer ID
 * @param {string} barberId - Barber ID or 'auto'
 */
export function assignOrStartService(id, barberId = 'auto') {
  const state = getState();
  const active = state.customers.filter((c) => c.status === 'in_service');
  const customer = state.customers.find((c) => c.id === id);
  
  if (!customer || customer.status !== 'waiting') return false;

  let targetBarber = null;

  if (barberId === 'auto') {
    customer.preferredBarberId = null; // clear preference
    targetBarber = availableBarber();
  } else {
    customer.preferredBarberId = barberId;
    targetBarber = barberFor(barberId);
  }

  // If we have a target barber, check if they are busy
  if (targetBarber) {
    const isBusy = active.some(c => c.barberId === targetBarber.id);
    
    // Also check if all chairs are occupied
    const noChairs = active.length >= state.barbers.length;

    if (!isBusy && !noChairs) {
      // Start service!
      customer.status = 'in_service';
      customer.startedAt = Date.now();
      customer.barberId = targetBarber.id;
      customer.preferredBarberId = null; // Clear preference since they started
    }
  }

  saveState();
  return true;
}

/**
 * Cancel a waiting customer.
 * Strict transition: waiting -> cancelled
 */
export function cancelCustomer(id) {
  const state = getState();
  const customer = state.customers.find((c) => c.id === id);
  if (!customer || customer.status !== 'waiting') return false;

  customer.status = 'cancelled';
  customer.cancelledAt = Date.now();
  saveState();
  return true;
}

/**
 * Complete service for a customer, creating a transaction.
 * Strict transition: in_service -> done
 */
export function finishService(customerId, paymentDetails) {
  const state = getState();
  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer || customer.status !== 'in_service') return null;

  const finishedAt = Date.now();
  customer.status = 'done';
  customer.finishedAt = finishedAt;

  const transaction = {
    id: crypto.randomUUID(),
    customerId: customer.id,
    barberId: customer.barberId,
    services: paymentDetails.services,
    total: paymentDetails.total,
    paid: paymentDetails.paid,
    tip: state.tips ? paymentDetails.paid - paymentDetails.total : 0,
    rating: paymentDetails.rating || null,
    feedbackType: paymentDetails.rating ? 'emoji' : null,
    createdAt: finishedAt,
    waitMs: (customer.startedAt || finishedAt) - customer.createdAt,
    serviceMs: finishedAt - (customer.startedAt || finishedAt),
  };

  state.transactions.push(transaction);

  // Update customer profile (Phase 3 — Customer Intelligence)
  const profileData = {
    phone: customer.phone || null,
    name: customer.name || '',
    services: paymentDetails.services,
    paid: paymentDetails.paid,
    total: paymentDetails.total,
    tip: transaction.tip,
    rating: paymentDetails.rating || 0,
  };
  
  // Only update profile if customer has phone (identifiable)
  if (profileData.phone) {
    upsertProfile(profileData).then(profile => {
      // Link profile to customer for future reference
      customer.profileId = profile.id;
      saveState();
    }).catch(err => {
      console.error('Profile update failed:', err);
    });
  }
  
  // Return transaction and a flag indicating a chair just opened
  saveState();
  return transaction;
}

/**
 * Check if there is an eligible waiting customer for any available barber.
 * Priority: 1. Customer specifically waiting for this barber. 2. Customer with no preference.
 * Returns the first valid assignment found.
 * @returns {{ customerId: string, barberId: string } | null}
 */
export function getProposedAutoAssignment() {
  const state = getState();
  const active = state.customers.filter((c) => c.status === 'in_service');
  if (active.length >= state.barbers.length) return null;

  const waiting = state.customers
    .filter((c) => c.status === 'waiting')
    .sort((a, b) => a.createdAt - b.createdAt);
  
  if (waiting.length === 0) return null;

  const busyBarberIds = new Set(active.map((c) => c.barberId));
  const availableBarbers = state.barbers.filter((b) => !busyBarberIds.has(b.id));

  for (const barber of availableBarbers) {
    // 1. Find oldest waiting customer preferring THIS barber
    let nextCustomer = waiting.find(
      (c) => c.status === 'waiting' && c.preferredBarberId === barber.id
    );

    // 2. If none found, find oldest waiting customer with NO preference
    if (!nextCustomer) {
      nextCustomer = waiting.find(
        (c) => c.status === 'waiting' && !c.preferredBarberId
      );
    }

    if (nextCustomer) {
      return { customerId: nextCustomer.id, barberId: barber.id };
    }
  }
  return null;
}

/**
 * Get customers currently in service.
 */
export function activeCustomers() {
  return getState().customers.filter((c) => c.status === 'in_service');
}

/**
 * Get customers currently waiting, sorted by arrival time.
 */
export function waitingCustomers() {
  return getState()
    .customers.filter((c) => c.status === 'waiting')
    .sort((a, b) => a.createdAt - b.createdAt);
}
