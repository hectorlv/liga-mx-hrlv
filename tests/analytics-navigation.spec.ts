import { expect, test, type Page } from 'playwright/test';

async function trackedPageLocations(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const layer =
      (window as Window & { dataLayer?: unknown[][] }).dataLayer || [];
    return layer
      .filter(entry => entry[0] === 'event' && entry[1] === 'page_view')
      .map(entry => (entry[2] as { page_path: string }).page_path);
  });
}

test('cuenta una vista inicial con UTM y una por cada transición real', async ({
  page,
}) => {
  // Keep measurement requests and credentials out of production in this test.
  await page.route('**/*', route => {
    const { hostname } = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(hostname)
      ? route.continue()
      : route.abort();
  });
  const first =
    '/?match=0&utm_source=x&utm_medium=social&utm_campaign=clausura_2027&utm_content=j01_alineaciones_p0';
  const second = '/?tab=Tabla+General';
  await page.goto(first);
  await expect.poll(() => trackedPageLocations(page)).toEqual([first]);

  // Authentication, reconnects, or routing may notify the same location again.
  await page.evaluate(() => {
    window.dispatchEvent(new PopStateEvent('popstate'));
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect.poll(() => trackedPageLocations(page)).toEqual([first]);

  // A real route change counts. Navigating back to an earlier URL counts too.
  await page.evaluate(path => {
    history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, second);
  await expect.poll(() => trackedPageLocations(page)).toEqual([first, second]);
  await page.goBack();
  await expect
    .poll(() => trackedPageLocations(page))
    .toEqual([first, second, first]);
  await page.goForward();
  await expect
    .poll(() => trackedPageLocations(page))
    .toEqual([first, second, first, second]);

  // A reload is a separate document and is allowed to count the same URL.
  await page.reload();
  await expect.poll(() => trackedPageLocations(page)).toEqual([second]);
});
