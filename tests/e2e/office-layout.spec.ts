import { cabinetTest as test, expect, type Page } from "./fixtures";

test.use({ hasTouch: true });

async function openWord(page: Page) {
  const title = "Chronologie de l’affaire fictive";
  const headers = { "x-peritumia-client": "local" };
  const matter = await page.request.post("/api/matters", {
    headers,
    data: { title: "Affaire fictive", client: "Client test", area: "Civil" },
  });
  expect(matter.ok()).toBe(true);
  const created = await page.request.post("/api/drafts", {
    headers,
    data: {
      title,
      matterId: (await matter.json()).id,
      html: "<p>Extrait détaillé de la chronologie.</p>".repeat(80),
    },
  });
  expect(created.ok()).toBe(true);

  // CI uses the real editor. Without an office server we also exercise
  // replacement of the iframe during startup.
  const realOffice = process.env.CLAUSE_OFFICE_TEST === "1";
  const translations: Record<string, number> = {};
  let unloadWarnings = 0;
  if (realOffice) {
    // Keep the session capability out of assertion failures and CI logs.
    page.on("console", (message) => {
      if (
        /permissions policy/i.test(message.text()) &&
        /\bunload\b/i.test(message.text())
      )
        unloadWarnings++;
    });
    page.on("response", (response) => {
      const file = new URL(response.url()).pathname.match(
        /^\/office-bridge\/[^/]+\/[^/]+\/translations\/(langs|fr-FR)\.json$/,
      )?.[1];
      if (file) translations[file] ??= response.status();
    });
  } else {
    await page.route("**/api/office/sessions", (route) =>
      route.fulfill({ json: { config: {}, channel: "layout" } }),
    );
    await page.addInitScript(() => {
      // Answer after the toolbar has entered its busy state, like the real bridge.
      window.addEventListener("message", ({ source, data }) => {
        if (source !== window || data?.channel !== "layout") return;
        const { command, channel, id } = data;
        let value;
        switch (command) {
          case "exhibitText":
            value = "Chronologie fictive.";
            break;
          case "commentCount":
            value = 0;
            break;
          case "clauseSelection":
            value = "";
            break;
          case "revisionSnapshot":
            value = [{ index: 0, key: "p1", text: "Chronologie fictive." }];
            break;
          case "documentClauses":
            value = [];
            break;
          default:
            return;
        }
        requestAnimationFrame(() =>
          window.postMessage(
            { channel, id, type: "result", value },
            location.origin,
          ),
        );
      });
      window.DocsAPI = {
        DocEditor: class {
          constructor(
            id: string,
            config: { events: { onDocumentReady(): void } },
          ) {
            document
              .getElementById(id)!
              .replaceWith(document.createElement("iframe"));
            config.events.onDocumentReady();
            window.postMessage(
              { channel: "layout", type: "ready" },
              location.origin,
            );
          }
          destroyEditor() {}
          downloadAs() {}
        },
      };
    });
  }
  await page.goto("/app");
  await page
    .getByRole("button", { name: "Mes documents", exact: true })
    .click();
  await page.locator(".document-preview").filter({ hasText: title }).click();
  const frame = page.locator(".office-frame iframe");
  if (realOffice) {
    test.setTimeout(120000);
    await expect(
      page.getByText("Euro-Office connecté", { exact: true }),
    ).toBeVisible({ timeout: 90000 });
    await expect(frame).not.toHaveAttribute("onmousewheel");
    await expect
      .poll(() => translations, { timeout: 15000 })
      .toEqual({ langs: 200, "fr-FR": 200 });
    // Also cover browsers where the obsolete unload handler is still allowed.
    await expect
      .poll(async () => {
        const plugin = page.frame({
          url: /^https?:\/\/[^/]+\/office-bridge\/[^/]+\/[^/]+\/index\.html(?:[?#].*)?$/,
        });
        const editor = await frame
          .contentFrame()
          .locator("body")
          .evaluate(
            () =>
              !!window.onpagehide &&
              !window.onunload &&
              !!window.onbeforeunload,
          );
        return (
          editor &&
          (await plugin?.evaluate(
            () => !!window.onpagehide && !window.onunload,
          ))
        );
      })
      .toBe(true);
    expect(unloadWarnings).toBe(0);
  } else {
    await expect(frame).toHaveAccessibleName("Éditeur Word Euro-Office");
    // Let the editor request focus from its own browsing context, as Word does.
    const url = "https://office.example.test/word";
    await page.route(url, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<script>onmessage = e => {
          if (e.source === parent && e.data === "focus-editor") window.focus();
        }</script>`,
      }),
    );
    await frame.evaluate(
      (el, url) =>
        new Promise<void>((resolve) => {
          const replacement = document.createElement("iframe");
          replacement.onload = () => resolve();
          replacement.src = url;
          el.replaceWith(replacement);
        }),
      url,
    );
  }
  await expect(frame).toHaveAccessibleName("Éditeur Word Euro-Office");
  return { frame, realOffice, title };
}

const exhibits = "Vérifier les pièces citées";
const consistency = "Contrôler la cohérence de l’acte";

test("Word ne redemande pas le clavier pendant le retour à l’application", async ({
  page,
}) => {
  test.skip(process.env.CLAUSE_OFFICE_TEST !== "1", "Éditeur réel requis");
  const { frame } = await openWord(page);
  const area = frame.contentFrame().locator("#area_id");
  const back = page.getByRole("button", { name: "← Mes documents" });
  await area.evaluate((field) => {
    window.focus();
    field.focus();
  });
  await expect(frame).toBeFocused();
  // An immediate focus() in the blur handler can take the *next* keystroke
  // even when the host subsequently restores its own activeElement.
  await area.evaluate((field) => {
    const focus = field.focus;
    field.focus = function (options) {
      field.dataset.refocused = "yes";
      focus.call(this, options);
    };
  });
  await back.focus();
  await expect(back).toBeFocused();
  expect(
    await area.evaluate((field) => {
      delete (field as Partial<HTMLElement>).focus;
      return field.dataset.refocused;
    }),
  ).toBeUndefined();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main", { name: "Mes documents" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("main .workspace-menu-trigger")).toBeFocused();
});

for (const label of [
  "Jurisprudence sur la sélection",
  "Réviser des passages",
]) {
  test(`Word · l’assistant rend le focus après « ${label} »`, async ({
    page,
  }) => {
    await openWord(page);
    const assistant = page.locator("#writing-assistant");
    const opener = assistant.getByRole("button", { name: label, exact: true });
    const passages = label === "Réviser des passages";
    const next = passages
      ? assistant.getByRole("button", { name: "Négocier les clauses" })
      : assistant.locator(".company-use > summary");
    const dialog = page.getByRole("dialog", { name: label, exact: true });
    await expect(opener).toBeEnabled({ timeout: 30000 });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const close of ["Échap", "Fermer"]) {
        await test.step(`${close} · ${width} px`, async () => {
          await opener.press("Enter");
          await expect(dialog).toBeVisible();
          if (passages) {
            const checkbox = dialog.getByRole("checkbox").first();
            await expect(checkbox).toBeVisible();
            await expect(checkbox).toHaveCSS("width", "20px");
            await expect(checkbox).toHaveCSS("height", "20px");
            await expect(checkbox.locator("..")).toHaveCSS(
              "min-height",
              "44px",
            );
          }
          if (close === "Échap") await page.keyboard.press("Escape");
          else
            await dialog
              .getByRole("button", { name: "Fermer", exact: true })
              .press("Enter");
          await expect(dialog).toBeHidden();
          await expect(opener).toBeFocused();
          await expect(opener).toBeInViewport();
          await page.keyboard.press("Tab");
          await expect(next).toBeFocused();
          await expect(next).toBeInViewport();
        });
      }
    }
  });
}

test("Word · le chargement de l’éditeur ne reprend pas le clavier au clausier", async ({
  page,
}) => {
  const { frame } = await openWord(page);
  const opener = page.getByRole("button", { name: "Clausier", exact: true });
  const dialog = page.getByRole("dialog", { name: "Clausier" });
  await opener.press("Enter");
  await dialog.getByRole("button", { name: "Nouvelle clause" }).click();
  const examples = dialog.getByLabel("Point de départ");
  await expect(examples).toBeFocused();
  await examples.selectOption("Réversibilité · restitution simple");
  await dialog
    .getByRole("button", { name: "Enregistrer le brouillon" })
    .click();
  const notice = dialog.getByText("Brouillon enregistré pour relecture.");
  await expect(notice).toBeFocused();
  await frame
    .contentFrame()
    .locator("html")
    .evaluate(() => window.focus());
  await expect(notice).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.locator("summary").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});

test("Word · les rubriques du clausier gardent le focus après lecture", async ({
  page,
}) => {
  await openWord(page);
  const opener = page.getByRole("button", { name: "Clausier", exact: true });
  const dialog = page.getByRole("dialog", { name: "Clausier" });
  await opener.press("Enter");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ["Dans ce document", "Publications", "Brouillons"]) {
      const tab = dialog.getByRole("button", { name, exact: true });
      await expect(tab).toBeEnabled({ timeout: 30000 });
      await tab.press("Enter");
      await expect(tab).toHaveAttribute("aria-pressed", "true");
      await expect(tab).toBeEnabled();
      await expect(tab).toBeFocused();
      await expect(tab).toBeInViewport();
    }
  }
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});

test("Word · fermer un contrôle direct restitue le focus et la première tabulation", async ({
  page,
}) => {
  await openWord(page);
  const command = (name: string) =>
    page.getByRole("button", { name, exact: true });
  for (const [label, footer, next] of [
    [exhibits, "Fermer la vérification", consistency],
    [consistency, "Fermer le contrôle", "Exporter en Word"],
  ]) {
    const opener = command(label);
    const dialog = page.getByRole("dialog", { name: label, exact: true });
    await expect(opener).toBeEnabled({ timeout: 30000 });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const close of ["Échap", "Fermer", footer]) {
        await test.step(`${label} · ${close} · ${width} px`, async () => {
          await opener.press("Enter");
          await expect(dialog).toBeVisible();
          if (close === "Échap") await page.keyboard.press("Escape");
          else
            await dialog
              .getByRole("button", { name: close, exact: true })
              .press("Enter");
          await expect(dialog).toBeHidden();
          await expect(opener).toBeFocused();
          await expect(opener).toBeInViewport();
          await page.keyboard.press("Tab");
          await expect(command(next)).toBeFocused();
          await expect(command(next)).toBeInViewport();
        });
      }
    }
  }
});

for (const [name, moved] of [
  ["rend le focus à la commande", false],
  ["respecte un déplacement volontaire du focus", true],
] as const) {
  test(`Word · échec de la vérification des pièces · ${name}`, async ({
    page,
  }) => {
    await openWord(page);
    const opener = page.getByRole("button", { name: exhibits, exact: true });
    const other = page.locator(".assistant-toggle");
    await expect(opener).toBeEnabled({ timeout: 30000 });
    await page.route("**/api/matters/*/exhibit-index", async (route) => {
      if (moved) await other.focus();
      await route.fulfill({
        status: 503,
        json: { error: "Bordereau indisponible" },
      });
    });
    await opener.press("Enter");
    await expect(page.getByRole("alert")).toContainText(
      "Bordereau indisponible",
    );
    await expect(moved ? other : opener).toBeFocused();
  });
}

test("Word · rouvrir le document depuis les travaux du dossier conserve l’éditeur et le clavier", async ({
  page,
}) => {
  const { frame, title } = await openWord(page);
  const original = await frame.elementHandle();
  const editor = page.getByRole("main", { name: "Atelier de rédaction" });
  const menu = editor.getByRole("button", { name: "Ouvrir le menu" });
  const works = page.locator("#dossier-travaux");
  for (const width of [390, 1440]) {
    await page
      .getByRole("button", { name: "Retour au dossier" })
      .press("Enter");
    await expect(
      page.locator(
        '.matter-title h1:focus, [data-current-section="travaux"]:focus',
      ),
    ).toBeVisible();
    await expect(frame).toBeHidden();
    await page.setViewportSize({ width, height: 844 });
    const index = page.locator(".brief-index");
    await index.press("Enter");
    await expect(page.getByLabel("Filtrer les rubriques")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(index).toBeFocused();
    await works.getByRole("button", { name: title }).press("Enter");
    await expect(editor).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(menu).toBeFocused();
    await expect(menu).toBeInViewport();
    expect(await original!.evaluate((el) => el.isConnected)).toBe(true);
    await expect(frame).toBeVisible();
  }
});

test("Word · l’assistant reste accessible de part et d’autre du passage en colonne", async ({
  page,
}) => {
  const { frame, realOffice, title } = await openWord(page);
  const original = await frame.elementHandle();
  const assistant = page.getByRole("complementary", {
    name: "Assistant de rédaction",
  });
  const instruction = assistant.getByLabel("Instruction de rédaction");
  const send = assistant.getByRole("button", { name: "Envoyer" });
  const toggle = page.locator(".assistant-toggle");
  await instruction.fill("Vérifier la chronologie");
  await expect(send).toBeEnabled();
  for (const width of [1000, 1001, 1024, 1152, 1200, 1201]) {
    await page.setViewportSize({ width, height: 768 });
    await page.evaluate(() => window.scrollTo(0, 0));
    if (width <= 1200) {
      await page.mouse.move(400, 30);
    } else {
      await assistant.hover();
    }
    await page.mouse.wheel(0, 2000);
    await expect(instruction).toBeInViewport({ ratio: 1 });
    await expect(send).toBeInViewport();

    // Closing from the keyboard brings the toolbar back above Word.
    // A reverse wheel gesture at the same coordinates goes to the iframe.
    await toggle.press("Enter");
    await expect(assistant).toBeHidden();
    await expect(toggle).toBeInViewport({ ratio: 1 });
    await toggle.tap();
    await expect(assistant).toBeFocused();
    await expect(assistant).toBeInViewport();
    await expect(instruction).toBeInViewport({ ratio: 1 });
    await instruction.tap();
    await expect(instruction).toBeFocused();
    await expect(instruction).toHaveValue("Vérifier la chronologie");
    await page.keyboard.press("Tab");
    await expect(send).toBeFocused();
    await expect(send).toBeInViewport();
    expect(await original!.evaluate((el) => el.isConnected)).toBe(true);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Historique du document" }).click();
  const history = page.getByRole("dialog", { name: "Historique du document" });
  const preview = history.getByRole("region", {
    name: "Aperçu de la version · " + title,
  });
  await expect(preview).toContainText("Extrait détaillé");
  await history.getByRole("button", { name: /^Version 1 / }).focus();
  await page.keyboard.press("Tab");
  await expect(preview).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(() => preview.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  await page.keyboard.press("Tab");
  await expect(preview).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(history).toBeHidden();

  const list = page.getByRole("main", { name: "Mes documents" });
  const back = page.getByRole("button", { name: "← Mes documents" });
  const menuToggle = list.getByRole("button", {
    name: /^(Ouvrir|Réduire) le menu$/,
  });
  const menu = page.locator("#workspace-menu");
  async function requestEditorFocus() {
    await frame.evaluate(
      (el: HTMLIFrameElement) =>
        new Promise<void>((resolve) => {
          window.addEventListener("blur", () => resolve(), { once: true });
          el.contentWindow!.postMessage(
            "focus-editor",
            "https://office.example.test",
          );
        }),
    );
  }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const via of ["← Mes documents", "menu"]) {
      await test.step(`${via} · retour à la liste à ${width} px`, async () => {
        if (via === "← Mes documents") await back.press("Enter");
        else {
          await page
            .getByRole("button", { name: "Ouvrir le menu" })
            .press("Enter");
          await menu
            .getByRole("button", { name: "Mes documents", exact: true })
            .press("Enter");
        }
        await expect(list).toBeFocused();
        await expect(frame).toBeHidden();
        if (!realOffice) {
          await requestEditorFocus();
          await expect(list).toBeFocused();
        }
        await page.keyboard.press("Tab");
        await expect(menuToggle).toBeFocused();
        if (!realOffice) {
          // A delayed editor callback must not undo the user's Tab.
          await requestEditorFocus();
          await expect(menuToggle).toBeFocused();
        }
        await list
          .getByRole("button", { name: "Ouvrir " + title })
          .press("Enter");
        await expect(frame).toBeVisible();
        expect(await original!.evaluate((el) => el.isConnected)).toBe(true);
        await expect(instruction).toHaveValue("Vérifier la chronologie");
      });
    }
  }
});
