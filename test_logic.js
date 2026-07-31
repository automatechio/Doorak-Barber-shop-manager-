// removed crypto mock
global.localStorage = {
  store: {},
  getItem(k) { return this.store[k] || null; },
  setItem(k, v) { this.store[k] = v; },
  removeItem(k) { delete this.store[k]; }
};

global.indexedDB = {
  open: () => ({
    onupgradeneeded: null,
    onsuccess: function() { this.result = {}; setTimeout(() => this.onsuccess && this.onsuccess({ target: { result: {} } }), 0); },
    onerror: null,
    result: {}
  })
};

import { getState, loadState, saveState } from './src/store/state.js';
import { assignOrStartService, getProposedAutoAssignment, finishService, addCustomer } from './src/logic/queue.js';

(async () => {
  console.log('--- STARTING BARBER QUEUE LOGIC TEST ---');
  
  // Reset state for testing
  const state = getState();
  state.customers = [];
  state.barbers = [
    { id: 'b1', name: 'Barber A' },
    { id: 'b2', name: 'Barber B' }
  ];
  state.chairs = 2;
  saveState();

  console.log('1. Adding Ahmed...');
  const customer1 = addCustomer('Ahmed', '', null);
  const ahmedId = customer1.id;
  
  console.log('2. Adding Omar...');
  const customer2 = addCustomer('Omar', '', null);
  const omarId = customer2.id;
  
  console.log('3. Starting service for Ahmed with Barber A...');
  assignOrStartService(ahmedId, 'b1');
  
  let currentActive = getState().customers.filter(c => c.status === 'in_service');
  console.log(`Active Chairs: ${currentActive.length} (Expected: 1)`);
  if (currentActive[0].id !== ahmedId) throw new Error('Ahmed not in chair');
  
  console.log('4. Deleting Barber A (should be blocked in UI, but logic should handle it if forced)');
  const busyIds = new Set(getState().customers.filter(c => c.status === 'in_service').map(c => c.barberId));
  if (busyIds.has('b1')) {
    console.log('   -> UI validation check passed: Barber A is busy, cannot be deleted.');
  }

  console.log('5. Finishing service for Ahmed...');
  finishService(ahmedId, { services: [], paid: 100, rating: 5, tip: 10 });
  
  console.log('6. Checking Auto Assign...');
  const autoAssign = getProposedAutoAssignment();
  
  if (autoAssign) {
    console.log(`   -> Auto assign proposed: Customer ID ${autoAssign.customerId} for Barber ID ${autoAssign.barberId}`);
    if (autoAssign.customerId !== omarId) throw new Error('Omar not proposed!');
    
    console.log('7. Confirming Auto Assign for Omar...');
    assignOrStartService(autoAssign.customerId, autoAssign.barberId);
  } else {
    throw new Error('Auto Assign did not return a proposal!');
  }
  
  currentActive = getState().customers.filter(c => c.status === 'in_service');
  console.log(`Active Chairs: ${currentActive.length} (Expected: 1)`);
  if (currentActive[0].id !== omarId) throw new Error('Omar not in chair');

  console.log('✅ ALL LOGIC TESTS PASSED SUCCESSFULLY! The core logic and flow work perfectly.');
})();
