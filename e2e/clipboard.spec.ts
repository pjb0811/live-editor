import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

// Copy a section in one editor and paste it into another with the keyboard,
// through the real clipboard events (#825). Chromium.
test.describe('section clipboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/e2e/fixture.html?scenario=clipboard');
    await expect(page.getByTestId('to-source')).toContainText('Target title');
  });

  const sortables = (page: Page, name: string) =>
    page
      .getByTestId(`${name}-editor`)
      .locator('[aria-roledescription="sortable"]');

  test('copies a section and pastes it below the focused one in another editor', async ({
    page,
  }) => {
    await sortables(page, 'from').nth(1).focus();
    await page.keyboard.press('ControlOrMeta+c');

    await sortables(page, 'to').first().focus();
    await page.keyboard.press('ControlOrMeta+v');

    await expect(sortables(page, 'to')).toHaveCount(2);

    const target = (await page.getByTestId('to-source').textContent())!;

    // The copied JSX, below the target's section, with new ids.
    expect(target).toMatch(
      /data-name="Target">[\s\S]*<section data-id="(?!section-b")[^"]+" data-name="Second">\s*<h1 data-id="(?!title-b")[^"]+"/,
    );
    expect(target).not.toContain('section-b');
    expect(target).not.toContain('title-b');
    // The source editor is unchanged.
    await expect(sortables(page, 'from')).toHaveCount(2);

    // The pasted section is selected and focused, as a duplicate is.
    await expect(sortables(page, 'to').nth(1)).toBeFocused();
    await expect(sortables(page, 'to').nth(1)).toHaveClass(/sectionSelected/);
  });

  test('leaves paste in a text field to the browser', async ({ page }) => {
    await sortables(page, 'from').first().focus();
    await page.keyboard.press('ControlOrMeta+c');

    const notes = page.getByRole('textbox', { name: 'Notes' });

    await notes.focus();
    await page.keyboard.press('ControlOrMeta+v');

    await expect(notes).toHaveValue(
      /^<section data-id="section-a" data-name="First">/,
    );
    await expect(sortables(page, 'to')).toHaveCount(1);
  });
});
