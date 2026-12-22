import {
  test as base,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { Provider } from "../../shared/providers";

export async function seedModel(page: Page, provider: Provider, model: string) {
  const identity = await page.request.get("/api/auth/me", {
    headers: { "x-peritumia-client": "local" },
  });
  expect(identity.ok(), await identity.text()).toBe(true);
  const { user, workspace } = await identity.json();
  await page.addInitScript(
    ({ scope, provider, model }) => {
      localStorage.setItem(`pt.provider.${scope}`, provider);
      localStorage.setItem(`pt.model.${provider}.${scope}`, model);
    },
    { scope: `${user.id}.${workspace.id}`, provider, model },
  );
}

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

// These practice journeys need separate cabinet records but can use the same
// member. Keep registration below the real per-IP limit on full-suite runs.
export const cabinetTest = base.extend<
  {},
  { practitioner: { email: string; password: string } }
>({
  practitioner: [
    async ({ playwright }, use, workerInfo) => {
      const client = await playwright.request.newContext({
        baseURL: workerInfo.project.use.baseURL,
      });
      try {
        const account = await register(client);
        await use({ email: account.email, password: account.password });
      } finally {
        await client.dispose();
      }
    },
    { scope: "worker" },
  ],
  storageState: async ({ playwright, baseURL, practitioner }, use) => {
    const client = await playwright.request.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    });
    const post = async (path: string, data: unknown) => {
      const response = await client.post(path, {
        headers: { "x-peritumia-client": "local" },
        data,
      });
      expect(response.ok(), await response.text()).toBeTruthy();
    };
    try {
      await post("/api/auth/login", practitioner);
      await post("/api/account/teams", {
        name: "Cabinet de test " + randomUUID(),
      });
      await post("/api/account/onboarding", { step: 0, status: "deferred" });
      await use(await client.storageState());
    } finally {
      await client.dispose();
    }
  },
});
