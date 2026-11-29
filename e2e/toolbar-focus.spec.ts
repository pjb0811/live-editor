import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

// Where focus goes after the built-in toolbar's buttons, pressed from the
// keyboard, in Chromium (#505, #805). The pressed button disables itself or
// goes away with the selection; focus must not drop to the page.
const sortables = (page: Page) =>
  page.locator('[aria-roledescription="sortable"]');

const press = async (page: Page, index: number, name: string) => {
  const button = sortables(page).nth(index).getByRole('button', { name });

  await button.focus();
  await page.keyboard.press('Enter');
};

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/fixture.html?scenario=live-history');
  await expect(sortables(page)).toHaveCount(2);
  await sortables(page)
    .first()
    .click({ position: { x: 5, y: 5 } });
});

test('a move to the last place keeps focus on the moved section', async ({
  page,
}) => {
  await press(page, 0, 'Move section down');

  await expect(sortables(page).nth(1)).toContainText('First');
  await expect(sortables(page).nth(1)).toBeFocused();
});

test('a duplicate focuses the copy', async ({ page }) => {
  await press(page, 0, 'Duplicate section');

  await expect(sortables(page)).toHaveCount(3);
  await expect(sortables(page).nth(1)).toBeFocused();
  await expect(sortables(page).nth(1)).toHaveClass(/sectionSelected/);
});

test('a delete focuses the section that takes its place', async ({ page }) => {
  await press(page, 0, 'Delete section');

  await expect(sortables(page)).toHaveCount(1);
  await expect(sortables(page).first()).toBeFocused();
});
