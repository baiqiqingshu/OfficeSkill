import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Corner-drag resizing of the selected node / group against the built offline HTML.
test('corner handles resize nodes and groups without moving group members', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(new URL('../demo-dist/index.html', import.meta.url).href);
    await page.waitForFunction(() => window.UmlStudio);
    await page.evaluate(() => window.UmlStudio.ready);
    const spec = {
      version: 1, type: 'component', title: '尺寸调整',
      groups: [{ id: 'system', label: '交易系统' }],
      nodes: [
        { id: 'api', label: '订单 API', kind: 'component', group: 'system' },
        { id: 'db', label: '订单库', kind: 'database', group: 'system' },
        { id: 'client', label: '客户端', kind: 'component' },
      ],
      edges: [{ from: 'client', to: 'api' }, { from: 'api', to: 'db' }],
    };
    await page.evaluate(spec => window.UmlStudio.setSpec(spec), spec);
    await page.getByRole('button', { name: '原始大小', exact: true }).click();
    const elements = () => page.evaluate(() => window.UmlStudio.getSpec().layout?.adjustments?.elements ?? {});
    const settle = () => page.waitForTimeout(150).then(() => page.waitForFunction(() => document.querySelector('.diagram-canvas')?.getAttribute('aria-busy') !== 'true')).then(() => page.waitForTimeout(200));
    // Layout-root coordinates: the artboard recentres when the diagram size changes.
    const shapeBox = key => page.evaluate(key => {
      const { x, y, width, height } = document.querySelector(`.canvas-svg [data-adjustment-key="${key}"] > :is(rect, path)`).getBBox();
      return { x, y, width, height };
    }, key);
    const select = async key => {
      const box = await page.locator(`.canvas-svg [data-editor-key="${key}"]`).first().boundingBox();
      await page.mouse.click(box.x + 6, box.y + box.height / 2);
      await page.locator('[data-resize-handles] [data-resize-corner="se"]').waitFor();
    };
    const dragCorner = async (corner, dx, dy) => {
      const handle = await page.locator(`[data-resize-handles] [data-resize-corner="${corner}"]`).boundingBox();
      const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 });
      assert.equal(await page.locator('.canvas-resize-preview').count(), 1, 'a dashed outline previews the new size');
      await page.mouse.move(x + dx, y + dy, { steps: 3 });
      await page.mouse.up();
      await settle();
    };

    // Node: the south-east corner grows it while the north-west corner stays put.
    await select('nodes/0');
    assert.equal(await page.locator('[data-resize-handles] rect').count(), 4);
    const before = await shapeBox('nodes/api');
    await dragCorner('se', 90, 50);
    const after = await shapeBox('nodes/api');
    assert.ok(Math.abs(after.x - before.x) < 2 && Math.abs(after.y - before.y) < 2, `fixed corner moved: ${JSON.stringify({ before, after })}`);
    assert.ok(after.width > before.width + 60 && after.height > before.height + 30, `node did not grow: ${JSON.stringify({ before, after })}`);
    const node = (await elements())['nodes/api'];
    assert.ok(node.width > 0 && node.height > 0 && 'cx' in node, JSON.stringify(node));

    // A later move keeps the manual size.
    const moveFrom = await shapeBox('nodes/api');
    await page.mouse.move(moveFrom.x + moveFrom.width / 2, moveFrom.y + moveFrom.height / 2);
    await page.mouse.down();
    await page.mouse.move(moveFrom.x + moveFrom.width / 2 + 30, moveFrom.y + moveFrom.height / 2 + 10, { steps: 4 });
    await page.mouse.up();
    await settle();
    const moved = (await elements())['nodes/api'];
    assert.equal(moved.width, node.width);
    assert.equal(moved.height, node.height);

    // Group: dragging the north-west corner outward enlarges it; members stay where they were.
    const members = { api: await shapeBox('nodes/api'), db: await shapeBox('nodes/db') };
    await select('groups/0');
    const group = await shapeBox('groups/system');
    await dragCorner('nw', -70, -60);
    const grown = await shapeBox('groups/system');
    assert.ok(grown.x < group.x - 50 && grown.y < group.y - 40, `group did not grow up-left: ${JSON.stringify({ group, grown })}`);
    assert.ok(Math.abs(grown.x + grown.width - (group.x + group.width)) < 2 && Math.abs(grown.y + grown.height - (group.y + group.height)) < 2, 'opposite corner stays fixed');
    for (const [id, box] of Object.entries(members)) {
      const now = await shapeBox(`nodes/${id}`);
      assert.ok(Math.abs(now.x - box.x) < 2 && Math.abs(now.y - box.y) < 2, `${id} moved when its group was resized`);
    }
    const saved = await elements();
    assert.ok(saved['groups/system'].width > 0 && 'cx' in saved['nodes/db'], JSON.stringify(saved));

    // A group never shrinks past its members.
    await dragCorner('se', -2000, -2000);
    const shrunk = await shapeBox('groups/system');
    for (const id of Object.keys(members)) {
      const box = await shapeBox(`nodes/${id}`);
      assert.ok(box.x >= shrunk.x && box.y >= shrunk.y && box.x + box.width <= shrunk.x + shrunk.width && box.y + box.height <= shrunk.y + shrunk.height, `${id} escapes its shrunk group`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
