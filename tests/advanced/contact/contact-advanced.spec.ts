import { expect, test, type Page } from '@playwright/test';
import {
  expectNoBlockedMutations,
  fulfillJson,
  installFailClosedGuard,
  mockCurrentUser,
  mockJwt,
  mockUserProfile,
  seedAuthToken,
} from '../support/advanced-mock-support';
import { apiOrigin } from '../../../utils/env';

// Canonical Order 16 CONT-* implementations. All message POSTs are
// intercepted locally (fail-closed blanket guard underneath); no real
// contact message is ever sent. Attachment fixtures are in-memory buffers.
//
// Known application defect (contact.component.ts changeFile): a non-empty
// file sets {incorrectSize} while a zero-byte file sets no error, i.e.
// valid .txt attachments are rejected and empty ones accepted.
// CONT-P-003 and CONT-N-006 assert the official expectations and are
// therefore expected to FAIL against the current application, evidencing
// that defect rather than hiding it.

const validMessage = 'Hello, this is a synthetic Order 16 contact message.';

async function openGuestContact(page: Page): Promise<{ bodies: unknown[]; blocked: Awaited<ReturnType<typeof installFailClosedGuard>> }> {
  const blocked = await installFailClosedGuard(page);
  const bodies: unknown[] = [];
  await page.route(`${apiOrigin}/users/me`, async (route) => {
    await fulfillJson(route, 401, { message: 'Unauthorized' });
  });
  await page.route(`${apiOrigin}/messages`, async (route) => {
    if (route.request().method() === 'POST') {
      bodies.push(route.request().postDataJSON());
      await fulfillJson(route, 201, { id: 99 });
      return;
    }
    await route.continue();
  });
  await page.goto('/contact');
  await expect(page.locator('[data-test="first-name"]')).toBeVisible();
  return { bodies, blocked };
}

async function fillGuestIdentity(page: Page): Promise<void> {
  await page.locator('[data-test="first-name"]').fill('Guest');
  await page.locator('[data-test="last-name"]').fill('Tester');
  await page.locator('[data-test="email"]').fill('guest-order16@example.com');
}

test.describe('P0 advanced contact scenarios', () => {
  test('CONT-P-001 | Submit as guest', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    await fillGuestIdentity(page);
    await page.locator('[data-test="subject"]').selectOption('customer-service');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.locator('.alert-success')).toBeVisible();
    expect(bodies).toEqual([
      {
        name: 'Guest Tester',
        subject: 'customer-service',
        message: validMessage,
        email: 'guest-order16@example.com',
      },
    ]);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-P-002 | Submit as authenticated user', async ({ page, context }) => {
    const blocked = await installFailClosedGuard(page);
    const userToken = mockJwt('user');
    await seedAuthToken(context, userToken);
    await mockCurrentUser(page, mockUserProfile, userToken);
    const bodies: unknown[] = [];
    await page.route(`${apiOrigin}/messages`, async (route) => {
      if (route.request().method() === 'POST') {
        bodies.push(route.request().postDataJSON());
        await fulfillJson(route, 201, { id: 100 });
        return;
      }
      await route.continue();
    });

    await page.goto('/contact');
    await expect(page.getByText('Hello Mock User')).toBeVisible();
    await expect(page.locator('[data-test="first-name"]')).toHaveCount(0);
    await page.locator('[data-test="subject"]').selectOption('return');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.locator('.alert-success')).toBeVisible();
    expect(bodies).toEqual([
      { name: 'Mock User', subject: 'return', message: validMessage },
    ]);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-N-001 | Guest identity empty', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    await page.locator('[data-test="subject"]').selectOption('webmaster');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.locator('[data-test="first-name-error"]')).toBeVisible();
    await expect(page.locator('[data-test="last-name-error"]')).toBeVisible();
    await expect(page.locator('[data-test="email-error"]')).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-N-002 | Invalid guest email', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    await page.locator('[data-test="first-name"]').fill('Guest');
    await page.locator('[data-test="last-name"]').fill('Tester');
    await page.locator('[data-test="email"]').fill('not-an-email');
    await page.locator('[data-test="subject"]').selectOption('customer-service');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.locator('[data-test="email-error"]')).toHaveText('Email format is invalid');
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-N-003 | Subject not selected', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    await fillGuestIdentity(page);
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.locator('[data-test="subject-error"]')).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-N-004 | Message too short', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    await fillGuestIdentity(page);
    await page.locator('[data-test="subject"]').selectOption('warranty');
    await page.locator('[data-test="message"]').fill('x'.repeat(49));
    await page.locator('[data-test="message"]').blur();
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.locator('[data-test="message-error"]')).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-N-005 | Invalid attachment type', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    await fillGuestIdentity(page);
    await page.locator('[data-test="subject"]').selectOption('payments');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="attachment"]').setInputFiles({
      name: 'synthetic.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 synthetic'),
    });
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.locator('[data-test="attachment-error"]')).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-N-006 | Zero-byte attachment', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    await fillGuestIdentity(page);
    await page.locator('[data-test="subject"]').selectOption('payments');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="attachment"]').setInputFiles({
      name: 'empty.txt',
      mimeType: 'text/plain',
      buffer: Buffer.alloc(0),
    });
    await page.locator('[data-test="contact-submit"]').click();

    // Official expectation: incorrect-size error prevents submission.
    // Current application accepts zero-byte files (defect) — see header.
    await expect(page.locator('[data-test="attachment-error"]')).toBeVisible();
    expect(bodies).toHaveLength(0);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-P-003 | Submit text attachment', async ({ page }) => {
    const { bodies, blocked } = await openGuestContact(page);
    const uploads: string[] = [];
    await page.route(`${apiOrigin}/messages/*/attach-file`, async (route) => {
      uploads.push(route.request().method());
      await fulfillJson(route, 200, { success: true });
    });
    await fillGuestIdentity(page);
    await page.locator('[data-test="subject"]').selectOption('status-of-order');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="attachment"]').setInputFiles({
      name: 'note.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('synthetic attachment body'),
    });
    await page.locator('[data-test="contact-submit"]').click();

    // Official expectation: valid .txt attachment is accepted and the
    // submission completes. Current application rejects non-empty files
    // (defect) — see header.
    await expect(page.locator('.alert-success')).toBeVisible();
    expect(bodies).toHaveLength(1);
    expect(uploads).toEqual(['POST']);
    expectNoBlockedMutations(blocked);
  });

  test('CONT-N-007 | Submit service failure', async ({ page }) => {
    const blocked = await installFailClosedGuard(page);
    await page.route(`${apiOrigin}/users/me`, async (route) => {
      await fulfillJson(route, 401, { message: 'Unauthorized' });
    });
    await page.route(`${apiOrigin}/messages`, async (route) => {
      if (route.request().method() === 'POST') {
        await fulfillJson(route, 503, { message: ['Contact service temporarily unavailable'] });
        return;
      }
      await route.continue();
    });

    await page.goto('/contact');
    await fillGuestIdentity(page);
    await page.locator('[data-test="subject"]').selectOption('customer-service');
    await page.locator('[data-test="message"]').fill(validMessage);
    await page.locator('[data-test="contact-submit"]').click();

    await expect(page.getByText('Contact service temporarily unavailable')).toBeVisible();
    await expect(page.locator('.alert-success')).toHaveCount(0);
    expectNoBlockedMutations(blocked);
  });
});
