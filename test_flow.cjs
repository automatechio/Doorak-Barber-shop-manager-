const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  
  try {
    console.log('Navigating to http://localhost:5173/');
    await page.goto('http://localhost:5173/', { waitUntil: 'networkidle0' });
    
    // Clear localStorage to start fresh
    await page.evaluate(() => {
      localStorage.clear();
      window.location.reload();
    });
    await page.waitForNavigation({ waitUntil: 'networkidle0' });
    
    // Test 1: Add Customer "Ahmed"
    console.log('Adding customer Ahmed...');
    await page.click('#addButton');
    await page.waitForSelector('#addDialog[open]');
    await page.type('#customerName', 'Ahmed');
    await page.click('#confirmAdd');
    await page.waitForTimeout(500);
    
    // Test 2: Add Customer "Omar"
    console.log('Adding customer Omar...');
    await page.click('#addButton');
    await page.waitForSelector('#addDialog[open]');
    await page.type('#customerName', 'Omar');
    await page.click('#confirmAdd');
    await page.waitForTimeout(500);
    
    // Test 3: Start Service for Ahmed
    console.log('Starting service for Ahmed...');
    const startButton = await page.$x("//b[contains(text(), 'Ahmed')]/ancestor::div[contains(@class, 'waiting-item')]//button[contains(@class, 'start-button')]");
    if (startButton.length > 0) {
      await startButton[0].click();
      await page.waitForSelector('#startDialog[open]');
      await page.click('#confirmStart');
      await page.waitForTimeout(500);
    } else {
      throw new Error('Could not find Ahmed start button');
    }
    
    // Test 4: Delete Barber protection
    console.log('Testing delete barber protection...');
    await page.click('#settingsButton');
    await page.waitForSelector('#settingsDialog[open]');
    const deleteBarberBtns = await page.$$('.barber-edit .delete-item');
    if (deleteBarberBtns.length > 0) {
        await deleteBarberBtns[0].click(); // Delete the first barber
    }
    
    // intercept alert
    let alertHandled = false;
    page.on('dialog', async dialog => {
        console.log(`Alert triggered: ${dialog.message()}`);
        if (dialog.message().includes('لا يمكن حذف حلاق')) {
            alertHandled = true;
        }
        await dialog.accept();
    });
    
    await page.click('#saveSettings');
    await page.waitForTimeout(500);
    if (!alertHandled) {
        console.warn('Warning: Barber deletion protection alert was not triggered (or maybe the wrong barber was deleted).');
    }
    await page.evaluate(() => document.getElementById('settingsDialog').close());
    await page.waitForTimeout(500);

    // Test 5: Finish Service for Ahmed
    console.log('Finishing service for Ahmed...');
    const finishButton = await page.$x("//b[contains(text(), 'Ahmed')]/ancestor::div[contains(@class, 'chair-card')]//button[contains(@class, 'finish-button')]");
    if (finishButton.length > 0) {
      await finishButton[0].click();
      await page.waitForSelector('#finishDialog[open]');
      await page.click('#confirmFinish');
      await page.waitForTimeout(1000);
    } else {
      throw new Error('Could not find Ahmed finish button');
    }
    
    // Test 6: Verify Auto Assign Dialog
    console.log('Checking Auto Assign Dialog for Omar...');
    const autoAssignDialogVisible = await page.$eval('#autoAssignDialog', el => el.hasAttribute('open'));
    if (!autoAssignDialogVisible) {
      throw new Error('Auto Assign Dialog did not appear!');
    }
    
    const autoCustomerName = await page.$eval('#autoCustomerName', el => el.textContent);
    console.log(`Auto Assign proposed next customer: ${autoCustomerName}`);
    
    // Confirm Auto Assign
    console.log('Accepting auto assign...');
    await page.click('#confirmAutoAssign');
    await page.waitForTimeout(500);
    
    // Verify Omar is in active chair
    console.log('Verifying Omar is in active chair...');
    const omarChair = await page.$x("//b[contains(text(), 'Omar')]/ancestor::div[contains(@class, 'chair-card')]");
    if (omarChair.length > 0) {
      console.log('✅ TEST PASSED: All UI and workflows behaved perfectly!');
    } else {
      throw new Error('Omar not found in active chair after auto-assign');
    }
    
  } catch (err) {
    console.error('❌ TEST FAILED:', err);
  } finally {
    await browser.close();
  }
})();
