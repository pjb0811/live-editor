import { expect, test } from '@playwright/test';

// `onChange`'s details for a drag (#850). jsdom has no layout, so dnd-kit
// never finds a drop target there.
test('a dragged section is reported as a move', async ({ page }) => {
  await page.goto('/e2e/fixture.html?scenario=clipboard');

  const sections = page
    .getByTestId('from-editor')
    .locator('[aria-roledescription="sortable"]');

  await expect(sections).toHaveCount(2);
  await sections.first().focus();
  await page.keyboard.press('Space');
  await expect(sections.first()).toHaveAttribute('aria-pressed', 'true');
  // dnd-kit's KeyboardSensor starts listening for the arrow keys in a
  // `setTimeout` after the pickup, so a key pressed before that is lost. This
  // later timer fires after it.
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve)));
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[aria-live]').first()).toContainText('2 of 2');
  await page.keyboard.press('Space');

  await expect(page.getByTestId('from-source')).toHaveText(
    /data-id="section-b"[\s\S]*data-id="section-a"/,
  );
  await expect(page.getByTestId('from-change')).toHaveText(
    '{"source":"dnd","action":"move","sectionId":"section-a"}',
  );
});
