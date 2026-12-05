import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type ElectronApplication,
  _electron as electron,
  expect,
  type Page,
  type TestInfo,
  test,
} from "@playwright/test";

function isHeadless(): boolean {
  return (
    process.env.SUITE_ELECTRON_HEADLESS === "1" ||
    (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY)
  );
}

function electronArgs(): string[] {
  return [
    process.cwd(),
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    ...(isHeadless() ? ["--ozone-platform=headless"] : []),
  ];
}

async function captureProofScreenshot(
  page: Page,
  proofDir: string,
  filename: string,
  testInfo: TestInfo,
): Promise<void> {
  await page.waitForLoadState("load");
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const settle = () => requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        if (document.fonts?.ready) {
          void document.fonts.ready.then(settle, settle);
        } else {
          settle();
        }
      }),
  );
  const shot = join(proofDir, filename);
  try {
    await page.screenshot({ path: shot });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to capture proof screenshot ${filename}: ${detail}`);
  }
  const info = await stat(shot).catch(() => null);
  if (info === null || info.size === 0) {
    throw new Error(`Proof screenshot ${filename} is missing or empty (${shot})`);
  }
  await testInfo.attach(filename.replace(/\.png$/u, ""), {
    path: shot,
    contentType: "image/png",
  });
}

/** Desk renders the tab picker in its own overlay window, not in the chrome. */
async function overlayWindow(app: ElectronApplication): Promise<Page> {
  const existing = app.windows().find((window) => window.url().includes("/overlay.html"));
  if (existing !== undefined) return existing;
  return app.waitForEvent("window", {
    predicate: (window) => window.url().includes("/overlay.html"),
    timeout: 20_000,
  });
}

test("opens Home, visits Settings and creates a Screen document", {
  tag: "@proof",
}, async () => {
  const testInfo = test.info();
  const userData = await mkdtemp(join(tmpdir(), "suite-desk-proof-"));
  const dataDir = join(userData, "desk");
  const proofDir = process.env.SUITE_PROOF_DIR ?? join(process.cwd(), ".dev", "proof");
  await mkdir(proofDir, { recursive: true });

  const app = await electron.launch({
    args: electronArgs(),
    env: {
      ...process.env,
      SUITE_DESK_USER_DATA: userData,
      SUITE_DESK_DATA: dataDir,
      ELECTRON_DISABLE_SECURITY_WARNINGS: "1",
      // The proof keeps the default published index on purpose: the first-run
      // path it exercises is the one a fresh install takes, including a refused
      // index. A hermetic fixture index is later work (#650).
    },
    timeout: 30_000,
  });

  // Desk opens a hidden overlay window first (a failed-load scrim), so
  // `firstWindow()` hands back the wrong page. Wait for the chrome itself.
  const page = await app.waitForEvent("window", {
    predicate: (window) => window.url().startsWith("suite-desk://app/index"),
    timeout: 30_000,
  });
  await page.waitForLoadState("domcontentloaded");
  await page.context().tracing.start({ screenshots: true, snapshots: true });

  try {
    await test.step("Finish the first run", async () => {
      await expect(page.getByRole("heading", { name: "Welcome to Suite." })).toBeVisible();
      await captureProofScreenshot(page, proofDir, "00-first-run.png", testInfo);
      await page.getByRole("button", { name: "Skip choosing for now" }).click();
      await captureProofScreenshot(page, proofDir, "00-first-run-look.png", testInfo);
      await page.getByRole("button", { name: "Continue to Home" }).click();
      await expect(page.locator("#first-run")).toBeHidden();
    });

    await test.step("Open the empty Home Screen", async () => {
      await expect(page.locator("#screen-name")).toHaveText("Home");
      await expect(page.locator(".home-empty")).toBeVisible();
      const empty = page.locator(".home-empty");
      await expect(
        empty.getByText("Add an app from the catalogue, or install a signed file."),
      ).toBeVisible();
      // The shelf also offers this action, so scope to the empty state.
      await expect(empty.getByRole("button", { name: "Install from a file…" })).toBeVisible();
      await expect(empty.getByRole("button", { name: "Add apps" })).toBeVisible();
      await captureProofScreenshot(page, proofDir, "01-home-screen.png", testInfo);
    });

    await test.step("Open Settings from the picker and change Home", async () => {
      await page.getByRole("button", { name: "New tab" }).click();
      // Settings renders inside the same overlay window as the picker.
      const overlay = await overlayWindow(app);
      await overlay.getByRole("option", { name: /^Settings/u }).click();
      await expect(overlay.getByRole("heading", { name: "Settings" })).toBeVisible();

      await overlay.locator('#settings-nav button[data-section="home"]').click();
      await expect(overlay.locator("#settings-screens .settings-screen").first()).toBeVisible();
      await captureProofScreenshot(overlay, proofDir, "02-settings-home.png", testInfo);

      await overlay.getByRole("button", { name: "Close settings" }).click();
      await expect(overlay.locator("#settings-surface")).toBeHidden();
    });

    await test.step("Create and open a Focus Screen document", async () => {
      // The picker's New screen asks the chrome for the Screens manager.
      await page.getByRole("button", { name: "New tab" }).click();
      const overlay = await overlayWindow(app);
      await overlay.getByRole("option", { name: /^New screen/u }).click();
      await page.getByLabel("New Screen name").fill("Focus");
      await page.getByRole("button", { name: "Create Screen" }).click();

      await expect(page.locator("#screen-name")).toHaveText("Focus");
      await expect(page.locator('nav[aria-label="Open tabs"] [aria-current="page"]')).toContainText(
        "Focus",
      );

      const screenFiles = await readdir(join(dataDir, "screens"));
      expect(screenFiles.filter((file) => file.endsWith(".loro")).length).toBeGreaterThanOrEqual(1);

      await captureProofScreenshot(page, proofDir, "03-focus-screen.png", testInfo);
    });
  } finally {
    const tracePath = join(proofDir, "trace.zip");
    await page
      .context()
      .tracing.stop({ path: tracePath })
      .catch(() => {});
    await app.close().catch(() => {});
    await rm(userData, { recursive: true, force: true });
  }
});
