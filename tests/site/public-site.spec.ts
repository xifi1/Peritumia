import { expect, test } from "@playwright/test";

test("Site public : installation sans compte ni appel API", async ({
  page,
}) => {
  const apiRequests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/"))
      apiRequests.push(request.url());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "dans votre environnement.",
  );
  await expect(
    page.getByRole("link", { name: "Ouvrir l’application" }),
  ).toHaveCount(0);
  await expect(page.locator('a[href="/app"]')).toHaveCount(0);
  await page
    .getByRole("link", { name: "Installer Peritumia", exact: true })
    .click();
  await expect(page).toHaveURL(/#installation$/);
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
  await page
    .getByText("Puis-je utiliser Peritumia dès maintenant ?", { exact: true })
    .click();
  await expect(page.locator("details[open]")).toContainText(
    "il ne propose pas de compte en ligne",
  );
  await expect(page.locator("form")).toHaveCount(0);
  await page.goto("/#installation");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(apiRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("Vercel : anciennes routes app redirigées, API et fichiers privés absents", async ({
  request,
  page,
}) => {
  test.skip(
    !process.env.SITE_TEST_URL,
    "Routage à vérifier sur le déploiement Vercel.",
  );
  for (const path of ["/app", "/app/", "/app/documents"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe("/#installation");
  }
  for (const path of [
    "/api/auth/me",
    "/.data/peritumia.sqlite",
    "/.env",
    "/server/index.ts",
  ]) {
    expect((await request.get(path)).status()).toBe(404);
  }
  await page.goto("/app");
  await expect(page).toHaveURL(/\/#installation$/);
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Installez votre espace de travail." }),
  ).toBeInViewport();
});
