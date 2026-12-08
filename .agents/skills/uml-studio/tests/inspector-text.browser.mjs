import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Inspector text fields commit on change (Enter / blur), not per keystroke, so typing stays
// smooth even when every element carries pinned {cx, cy} coordinates.
test('inspector text fields commit after typing finishes, even with many pinned elements', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(new URL('../demo-dist/index.html', import.meta.url).href);
    await page.waitForFunction(() => window.UmlStudio);
    await page.evaluate(() => window.UmlStudio.ready);
    const count = 60;
    const elements = Object.fromEntries(Array.from({ length: count }, (_, i) => [`nodes/n${i}`, { cx: 120 + (i % 10) * 190, cy: 90 + Math.floor(i / 10) * 150 }]));
    await page.evaluate(spec => window.UmlStudio.setSpec(spec), {
      version: 1, type: 'flowchart', title: '自定义坐标',
      nodes: Array.from({ length: count }, (_, i) => ({ id: `n${i}`, label: `节点 ${i}` })),
      edges: Array.from({ length: count - 1 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })),
      layout: { adjustments: { elements } },
    });
    const label = i => page.evaluate(i => window.UmlStudio.getSpec().nodes[i].label, i);
    const nameInput = page.locator('.studio-inspector').getByLabel('名称', { exact: true });
    await page.locator('.canvas-stage [data-editor-key="nodes/3"]').first().click();

    // Typing never commits, so the field stays enabled and keeps every character.
    await nameInput.click();
    await nameInput.press('Control+a');
    await page.keyboard.type('订单审核与复核节点', { delay: 30 });
    await page.waitForTimeout(400);
    assert.equal(await nameInput.isEnabled(), true);
    assert.equal(await nameInput.inputValue(), '订单审核与复核节点');
    assert.equal(await label(3), '节点 3', 'no commit while typing');

    // Enter commits once; pinned coordinates survive.
    await nameInput.press('Enter');
    await page.waitForFunction(() => window.UmlStudio.getSpec().nodes[3].label === '订单审核与复核节点');
    assert.equal((await page.evaluate(() => window.UmlStudio.getSpec().layout.adjustments.elements['nodes/n3'])).cx, elements['nodes/n3'].cx);

    // Blur commits as well.
    await page.waitForFunction(() => !document.querySelector('.studio-inspector input:disabled'));
    await nameInput.fill('出库');
    await nameInput.press('Tab');
    await page.waitForFunction(() => window.UmlStudio.getSpec().nodes[3].label === '出库');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
