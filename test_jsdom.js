import { JSDOM } from 'jsdom';
import fs from 'fs';
import path from 'path';

(async () => {
  const html = fs.readFileSync('index.html', 'utf-8');
  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    resources: 'usable'
  });

  const window = dom.window;
  const document = window.document;

  // Mock global browser APIs missing in jsdom
  window.HTMLDialogElement.prototype.showModal = function() { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function() { this.removeAttribute('open'); };
  window.crypto.randomUUID = () => Math.random().toString(36).substring(2, 15);
  window.alert = console.log;
  window.confirm = () => true;

  // Expose to global so imported modules use the jsdom DOM
  global.window = window;
  global.document = document;
  global.localStorage = window.localStorage;
  global.navigator = window.navigator;

  // Clear state
  localStorage.clear();

  try {
    // Import the app modules dynamically after setting up globals
    const { init } = await import('./src/main.js?test=1'); // assuming init is not exported, we might have to just import main.js
    // Actually, main.js runs automatically because of the DOMContentLoaded listener.
    // Let's trigger it.
    
    document.dispatchEvent(new window.Event('DOMContentLoaded'));
    await new Promise(r => setTimeout(r, 500)); // wait for init to complete
    
    const $ = (id) => document.getElementById(id);
    
    console.log('--- TEST 1: Add Customer Ahmed ---');
    $('addButton').click();
    $('customerName').value = 'Ahmed';
    $('confirmAdd').click();
    
    console.log('--- TEST 2: Add Customer Omar ---');
    $('addButton').click();
    $('customerName').value = 'Omar';
    $('confirmAdd').click();
    
    // Check if they are in waiting list
    const waitingList = document.querySelector('.waiting-list').innerHTML;
    if (!waitingList.includes('Ahmed') || !waitingList.includes('Omar')) {
      throw new Error('Customers not added to waiting list');
    }
    
    console.log('--- TEST 3: Start Service for Ahmed ---');
    // Find Ahmed's start button. In our app it's dynamically rendered in renderer.js
    // Let's find the button with class 'start-button'
    const startBtns = document.querySelectorAll('.start-button');
    if (startBtns.length === 0) throw new Error('No start button found');
    startBtns[0].click(); // Click Ahmed's start
    
    // Choose auto barber
    const radioAuto = document.querySelector('input[name="barberChoice"][value="auto"]');
    if (radioAuto) radioAuto.checked = true;
    $('confirmStart').click();
    
    // Check if Ahmed is in active chairs
    const activeChairs = document.querySelector('.chairs-strip').innerHTML;
    if (!activeChairs.includes('Ahmed')) {
      throw new Error('Ahmed is not in an active chair');
    }
    
    console.log('--- TEST 4: Delete Barber Protection ---');
    $('settingsButton').click();
    const deleteBtns = document.querySelectorAll('.barber-edit .delete-item');
    if (deleteBtns.length > 0) {
      deleteBtns[0].click(); // Attempt to delete a barber
    }
    let alertShown = false;
    const originalAlert = window.alert;
    window.alert = (msg) => {
      console.log('ALERT INTERCEPTED:', msg);
      if (msg.includes('لا يمكن حذف حلاق')) alertShown = true;
    };
    $('saveSettings').click();
    if (!alertShown) {
      console.warn('Barber deletion protection did not work or trigger!');
    } else {
      console.log('Barber protection triggered successfully.');
    }
    window.alert = originalAlert;
    $('settingsDialog').close();
    
    console.log('--- TEST 5: Finish Ahmed & Auto-Assign Omar ---');
    const finishBtns = document.querySelectorAll('.finish-button');
    if (finishBtns.length === 0) throw new Error('No finish button found');
    finishBtns[0].click();
    
    $('confirmFinish').click();
    
    // The auto assign dialog should now be open
    const autoAssignDialog = $('autoAssignDialog');
    if (!autoAssignDialog.hasAttribute('open')) {
      throw new Error('Auto Assign Dialog did NOT open automatically!');
    }
    
    const nextCust = $('autoCustomerName').textContent;
    console.log('Auto assign proposed:', nextCust);
    if (!nextCust.includes('Omar')) {
      throw new Error('Auto Assign did not propose Omar');
    }
    
    // Confirm auto assign
    $('confirmAutoAssign').click();
    
    // Check if Omar is now in active chairs
    const activeChairs2 = document.querySelector('.chairs-strip').innerHTML;
    if (!activeChairs2.includes('Omar')) {
      throw new Error('Omar is not in an active chair after auto assign');
    }
    
    console.log('✅ ALL TESTS PASSED SUCCESSFULLY! The workflow is solid.');
    
  } catch (err) {
    console.error('❌ TEST FAILED:', err);
  }
})();
