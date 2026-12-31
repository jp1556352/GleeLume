import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createApp } from '../server/src/server.mjs';
import axe from 'axe-core';

const browserPath = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const app = createApp();
const { port } = await app.listen(0, '127.0.0.1');
console.log('server ready', port);
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
console.log('browser ready');
try {
  const host = await browser.newPage();
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  host.setDefaultTimeout(8000); phone.setDefaultTimeout(8000);
  const origin = `http://127.0.0.1:${port}`;
  await host.goto(`${origin}/walkabout/`);
  console.log('host loaded');
  await host.getByText('Waiting for the phone to scan the QR code.').waitFor();
  const link = await host.locator('#link').textContent();
  console.log('pair link ready');
  assert.match(link, /#join=[A-Za-z0-9_-]{32}$/);
  await phone.goto(link.replace(/^http:\/\/[^/]+/, origin));
  console.log('phone loaded');
  await phone.getByText(/Connected to the game screen|Connected\. Choose a place/).waitFor();
  await phone.getByRole('button', { name: /The Shop/ }).click();
  await host.getByRole('heading', { name: 'Walking to The Shop' }).waitFor();
  for (let i = 0; i < 4; i++) await phone.getByRole('button', { name: '+10 test steps' }).click();
  await host.getByRole('link', { name: 'Enter Market Basket' }).waitFor();
  assert.equal(await host.getByRole('link', { name: 'Enter Market Basket' }).getAttribute('href'), '../market-basket/');
  for (const page of [host, phone]) {
    await page.evaluate(axe.source);
    const scan = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    assert.deepEqual(scan.violations.map(item => item.id), []);
  }
  await host.getByRole('link', { name: 'Enter Market Basket' }).click();
  assert.match(await host.title(), /Market Basket/);
  console.log('Walkabout browser pairing, choice, steps and game entry passed.');
} finally { await browser.close(); await app.close(); }
