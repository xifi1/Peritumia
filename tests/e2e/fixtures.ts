import { test as base, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
export async function register(
  request: APIRequestContext,
  options: Record<string, unknown> = {},
  startOnboarding = false,
) {
  const data = {
    name: "Compte test",
    email: `test-${randomUUID()}@example.test`,
    password: "test-only-password-1234",
    ...options,
  };
  const response = await request.post("/api/auth/register", {
    headers: { "x-peritumia-client": "local" },
    data,
  });
  expect(response.status(), await response.text()).toBe(201);
  if (!startOnboarding) {
    const deferred = await request.post("/api/account/onboarding", {
      headers: { "x-peritumia-client": "local" },
      data: { step: 0, status: "deferred" },
    });
    expect(deferred.ok()).toBeTruthy();
  }
  return { ...data, identity: await response.json() };
}
export const test = base.extend<{
  account: Awaited<ReturnType<typeof register>>;
}>({
  account: [
    async ({ context, request }, use) => {
      const account = await register(context.request);
      const response = await request.post("/api/auth/login", {
        headers: { "x-peritumia-client": "local" },
        data: { email: account.email, password: account.password },
      });
      expect(response.ok()).toBeTruthy();
      await use(account);
    },
    { auto: true },
  ],
});
export { expect };

export type { Page } from "@playwright/test";
