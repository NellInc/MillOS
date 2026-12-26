import { expect, Page, test } from '@playwright/test';
import { withOpenQuestion } from '../src/test/openQuestion';
import { expectNoWcagViolations } from './support/wcag';

interface RuntimeDiagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  requestFailures: string[];
}

interface E2EInteraction {
  at: number;
  kind: 'click' | 'mode';
  target?: string;
  trusted?: boolean;
  mode?: string | null;
  sidebarVisible?: string | null;
}

interface E2EDownload {
  filename: string;
  href: string;
}

function collectRuntimeDiagnostics(page: Page): RuntimeDiagnostics {
  const diagnostics: RuntimeDiagnostics = {
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
  };

  page.on('console', (message) => {
    if (message.type() === 'error') diagnostics.consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => diagnostics.pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText ?? 'unknown failure';
    if (reason === 'net::ERR_ABORTED') return;
    diagnostics.requestFailures.push(`${request.method()} ${request.url()}: ${reason}`);
  });

  return diagnostics;
}

async function expectClientDownload(
  page: Page,
  action: () => Promise<void>,
  filenamePattern: RegExp
) {
  const countBefore = await page.evaluate(
    () =>
      (
        window as typeof window & {
          __millosE2EDownloads?: E2EDownload[];
        }
      ).__millosE2EDownloads?.length ?? 0
  );

  await action();

  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          (
            window as typeof window & {
              __millosE2EDownloads?: E2EDownload[];
            }
          ).__millosE2EDownloads?.length ?? 0
      )
    )
    .toBeGreaterThan(countBefore);

  const download = await page.evaluate(
    () =>
      (
        window as typeof window & {
          __millosE2EDownloads?: E2EDownload[];
        }
      ).__millosE2EDownloads?.at(-1) ?? null
  );
  expect(download?.filename).toMatch(filenamePattern);
  expect(download?.href).toMatch(/^blob:/);
}

async function activateRadioByLabel(page: Page, label: string) {
  await page.evaluate((accessibleLabel) => {
    const radio = Array.from(document.querySelectorAll<HTMLElement>('[role="radio"]')).find(
      (control) => control.getAttribute('aria-label') === accessibleLabel
    );
    if (!radio) throw new Error(`Radio control not found: ${accessibleLabel}`);
    radio.click();
  }, label);
}

async function waitForCoreExperience(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'millos-ui',
      JSON.stringify({ state: { hasSeenIntro: true }, version: 1 })
    );
    sessionStorage.clear();

    const testWindow = window as typeof window & {
      __millosE2EInteractions?: E2EInteraction[];
      __millosE2EDownloads?: E2EDownload[];
    };
    const interactions: E2EInteraction[] = [];
    testWindow.__millosE2EInteractions = interactions;
    testWindow.__millosE2EDownloads = [];

    const nativeAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function millosE2EAnchorClick() {
      if (this.download) {
        testWindow.__millosE2EDownloads?.push({
          filename: this.download,
          href: this.href,
        });
      }
      nativeAnchorClick.call(this);
    };

    document.addEventListener(
      'click',
      (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const control = target?.closest<HTMLElement>(
          'button, [role="button"], [role="menuitem"], [data-dock-mode]'
        );
        interactions.push({
          at: performance.now(),
          kind: 'click',
          target:
            control?.dataset.dockMode ??
            control?.getAttribute('aria-label') ??
            control?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 120) ??
            target?.tagName ??
            'unknown',
          trusted: event.isTrusted,
        });
      },
      true
    );

    const modeObserver = new MutationObserver((records) => {
      for (const record of records) {
        if (
          record.type !== 'attributes' ||
          !(record.target instanceof HTMLElement) ||
          record.target.dataset.testid !== 'game-interface'
        ) {
          continue;
        }
        interactions.push({
          at: performance.now(),
          kind: 'mode',
          mode: record.target.dataset.activeMode ?? null,
          sidebarVisible: record.target.dataset.sidebarVisible ?? null,
        });
      }
    });
    modeObserver.observe(document, {
      attributes: true,
      attributeFilter: ['data-active-mode', 'data-sidebar-visible'],
      subtree: true,
    });
  });
  await page.goto('/');
  await waitForCoreScene(page);
}

async function waitForCoreScene(page: Page) {
  await page.getByRole('button', { name: 'Mill Overview' }).waitFor({ timeout: 240_000 });
  await page.waitForFunction(
    () => document.documentElement.dataset.sceneReady === 'true',
    undefined,
    { timeout: 240_000 }
  );
  // The core scene intentionally becomes interactive before the deferred
  // authored world finishes mounting. Starting the onboarding click sequence
  // during that handover lets the loading surface briefly reclaim the pointer
  // between steps, which made the final action intermittently unactionable.
  await page.waitForFunction(
    () => document.documentElement.dataset.millosWorldReady === 'true',
    undefined,
    { timeout: 240_000 }
  );
  // World readiness is not the end of loading: the 'Loading MillOS' cover
  // stays over the scene until strict startup readiness, then fades for
  // 220 ms before it unmounts. On a loaded machine the first axe scan ran
  // over that cover, so wait for both, as capture-operational-review.mjs does.
  // The cover's 'Open loaded scene' path sets millosStartupDegraded, never
  // millosStartupReady; this suite never takes it.
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.millosStartupReady === 'true' &&
      document.querySelector('[aria-label="Loading MillOS"]') === null,
    undefined,
    { timeout: 240_000 }
  );
}

test.describe('MillOS master refinement runtime', () => {
  test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus || page.isClosed()) return;
    const interactions = await page
      .evaluate(
        () =>
          (
            window as typeof window & {
              __millosE2EInteractions?: E2EInteraction[];
            }
          ).__millosE2EInteractions ?? []
      )
      .catch(() => []);
    await testInfo.attach('workspace-interactions', {
      body: Buffer.from(JSON.stringify(interactions, null, 2)),
      contentType: 'application/json',
    });
  });

  test('operates the core scene, SCADA, safety, settings, access, and responsive surfaces', async ({
    page,
  }, testInfo) => {
    test.setTimeout(600_000);
    const diagnostics = collectRuntimeDiagnostics(page);
    await waitForCoreExperience(page);

    await expect(page.getByRole('banner', { name: 'System status bar' })).toBeVisible();
    const sceneCanvas = page.locator('canvas').first();
    await expect(sceneCanvas).toBeVisible();
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      if (!(canvas instanceof HTMLCanvasElement)) {
        throw new Error('MillOS scene canvas is unavailable');
      }
      canvas.dataset.e2eStableCanvas = 'true';
    });

    await expect(page.getByRole('region', { name: /Getting started, step/ })).toHaveCount(0);
    await expectNoWcagViolations(page, testInfo, 'default-desktop');

    const overviewDockButton = page.getByRole('button', { name: 'Mill Overview', exact: true });
    await overviewDockButton.click();
    const overviewSidebar = page.getByRole('complementary', {
      name: 'Mill Overview sidebar panel',
    });
    await expect(overviewSidebar).toBeVisible();
    await expect(
      overviewSidebar.getByRole('heading', { name: 'Batch genealogy and quality' })
    ).toBeVisible();
    const versionSelector = overviewSidebar.getByRole('combobox', {
      name: 'Select MillOS version',
    });
    await expect(versionSelector).toHaveValue('v0.40');
    await expect(versionSelector.locator('option')).toHaveText([
      '0.40 (current)',
      '0.30 (historical)',
      '0.20 (historical)',
      '0.10 (historical)',
    ]);
    await expect(
      overviewSidebar.getByRole('alert', { name: 'Mill Overview unavailable' })
    ).toHaveCount(0);
    await expectNoWcagViolations(page, testInfo, 'mill-overview');

    // A jump scrolls the column only. When a box around the row of buttons could
    // scroll as well, the row went out of view with the first press.
    const jumpRow = overviewSidebar.getByRole('navigation', { name: 'Overview sections' });
    await jumpRow.getByRole('button', { name: 'Shift debrief' }).click();
    await expect(overviewSidebar.locator('[data-overview-section="debrief"]')).toBeFocused();
    expect(
      await jumpRow.evaluate((row) => {
        for (let box = row.parentElement; box; box = box.parentElement) {
          box.scrollTop = 200;
          if (box.scrollTop > 0) return box.className;
          if (box.hasAttribute('data-context-sidebar')) return null;
        }
        return 'outside the sidebar';
      })
    ).toBeNull();
    await expect(jumpRow).toBeInViewport({ ratio: 1 });

    await overviewSidebar.getByRole('button', { name: 'Close sidebar panel' }).click();
    await expect(overviewSidebar).toBeHidden();
    await expect(overviewDockButton).toBeFocused();

    // The dock's Production entry opened this same Overview panel and is gone
    // (12 November 2026, plan item 2.10): Overview is the one entry.
    await expect(page.getByRole('button', { name: 'Production', exact: true })).toHaveCount(0);

    // The partner has its own dock button; SCADA opens from More (or its key, O).
    const aiDockButton = page.getByRole('button', { name: 'AI Partner', exact: true });
    await aiDockButton.click();
    const aiSidebar = page.getByRole('complementary', { name: 'AI Partner sidebar panel' });
    await expect(aiSidebar).toBeVisible();
    await expect(aiSidebar.getByTestId('ai-command-center')).toBeVisible();
    // No CPU or MEM tile: the rules layer has no such reading (review 10, F3).
    await expect(aiSidebar.getByTestId('ai-cpu-value')).toHaveCount(0);
    await expect(aiSidebar.getByTestId('ai-memory-value')).toHaveCount(0);
    await expect(aiSidebar.getByTestId('ai-decisions-count')).toHaveText(/^\d+$/);
    await aiSidebar.getByRole('button', { name: 'Close sidebar panel' }).click();
    await expect(aiSidebar).toBeHidden();
    await expect(aiDockButton).toBeFocused();

    const moreDockMenu = page.getByRole('button', { name: 'More workspaces and view controls' });
    await moreDockMenu.click();
    await page.getByRole('menuitem', { name: 'Simulated SCADA O', exact: true }).click();
    const scadaSidebar = page.getByRole('complementary', {
      name: 'Simulated SCADA sidebar panel',
    });
    await expect(scadaSidebar).toBeVisible();
    await expect(scadaSidebar.getByText('SCADA Simulation')).toBeVisible();
    await scadaSidebar.getByRole('tab', { name: /Alarms/ }).click();
    await expect(scadaSidebar.getByRole('tabpanel', { name: /Alarms/ })).toBeVisible();
    await scadaSidebar.getByRole('tab', { name: /Tags/ }).click();

    const workspaceOpener = scadaSidebar.getByRole('button', {
      name: 'Open full SCADA workspace',
    });
    await workspaceOpener.click();
    const workspace = page.getByRole('dialog', { name: 'Full simulated SCADA workspace' });
    await expect(workspace).toBeVisible();
    const workspaceBox = await workspace.boundingBox();
    expect(workspaceBox?.width ?? 0).toBeGreaterThan(1100);
    await expect(workspace.getByRole('button', { name: 'Close SCADA panel' })).toBeFocused();

    await workspace.getByRole('tab', { name: 'Tags', exact: true }).click();
    await expect(workspace.getByLabel('Search tags')).toBeVisible();

    await workspace.getByRole('tab', { name: 'Trends', exact: true }).click();
    const trendOptions = workspace.getByTestId('scada-trend-tag-option');
    await expect.poll(() => trendOptions.count()).toBeGreaterThanOrEqual(6);
    for (let index = 0; index < 6; index += 1) {
      await trendOptions.nth(index).click();
    }
    await expect(workspace.getByText('6/6 tags selected')).toBeVisible();
    await workspace.getByRole('button', { name: 'table', exact: true }).click();
    await expect(workspace.getByRole('table')).toBeVisible();

    await expectClientDownload(
      page,
      () => workspace.getByRole('button', { name: 'CSV', exact: true }).click(),
      /\.csv$/
    );

    await workspace.getByRole('tab', { name: 'Simulation Lab', exact: true }).click();
    await workspace.getByRole('button', { name: /spike/i }).click();
    await expect(workspace.getByText('Active Faults')).toBeVisible();

    await workspace.getByRole('tab', { name: /Alarms/ }).click();
    await workspace.getByLabel('Control identity').fill('Runtime verification controller');
    await workspace
      .getByLabel('Control note or disposition reason')
      .fill('Deterministic browser verification');
    const acknowledgeAll = workspace.getByRole('button', { name: /Acknowledge All/ });
    await expect(acknowledgeAll).toBeVisible({ timeout: 15_000 });
    await acknowledgeAll.click();
    await expect(acknowledgeAll).toBeHidden();

    await workspace.getByRole('tab', { name: 'Events', exact: true }).click();
    await workspace.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(workspace.getByRole('list', { name: 'SCADA alarm event timeline' })).toBeVisible({
      timeout: 15_000,
    });

    await workspace.getByRole('tab', { name: 'Simulation Lab', exact: true }).click();
    await workspace.getByRole('button', { name: 'Clear All Faults' }).click();
    await expect(workspace.getByText('Active Faults')).toBeHidden();

    await workspace.getByRole('tab', { name: 'Connections', exact: true }).click();
    await expect(workspace.getByText('Current mode:')).toBeVisible();
    await expectNoWcagViolations(page, testInfo, 'scada-workspace');
    await page.screenshot({
      path: testInfo.outputPath('scada-workspace.png'),
      animations: 'disabled',
    });

    await workspace.getByRole('button', { name: 'Close SCADA panel' }).click();
    await expect(workspace).toBeHidden();
    await expect(workspaceOpener).toBeFocused();
    await scadaSidebar.getByRole('button', { name: 'Close sidebar panel' }).click();
    await expect(scadaSidebar).toBeHidden();
    await expect(moreDockMenu).toBeFocused();

    const gameInterface = page.getByTestId('game-interface');
    const safetyDockButton = page.getByRole('button', {
      name: 'Safety & Emergency',
      exact: true,
    });
    const safetySidebar = page.getByRole('complementary', {
      name: 'Safety & Emergency sidebar panel',
    });
    await test.step('keep the Safety workspace uncrewed and accessible', async () => {
      await safetyDockButton.click();
      await expect(gameInterface).toHaveAttribute('data-active-mode', 'safety');
      await expect(safetySidebar).toBeVisible();
      await expect(safetySidebar.getByRole('button', { name: 'START DRILL' })).toBeVisible();
      await expect(safetySidebar.getByRole('button', { name: 'END DRILL' })).toHaveCount(0);
      await expect(page.getByRole('alert', { name: 'Egress verification drill' })).toHaveCount(0);
      // The 'AI reflection' absence check is gone: D14 removed the card, so it
      // passed whatever this screen drew (AINarration.tsx is listed dead).
      await expectNoWcagViolations(page, testInfo, 'safety-uncrewed');
      await page.screenshot({
        path: testInfo.outputPath('safety-uncrewed.png'),
        animations: 'disabled',
      });
      await expect(gameInterface).toHaveAttribute('data-active-mode', 'safety');
      await expect(safetyDockButton).toHaveAttribute('aria-pressed', 'true');
    });

    await test.step('run the automated service-egress verification to completion', async () => {
      await safetySidebar.getByRole('button', { name: 'START DRILL' }).click();
      const drillBanner = page.getByRole('alert', { name: 'Egress verification drill' });
      await expect(drillBanner).toBeVisible();
      await expect(safetySidebar.getByRole('button', { name: 'END DRILL' })).toBeVisible();
      await expect(
        safetySidebar.getByRole('group', { name: 'Emergency egress verification drill' })
      ).toContainText('zones verified');
      // Four zones at 4 s each, followed by the sequencer's next tick and 5 s hold.
      await expect(
        safetySidebar.getByRole('group', { name: 'Emergency egress verification drill' })
      ).toContainText('All zones verified', { timeout: 22_000 });
      await expect(drillBanner).toBeHidden({ timeout: 12_000 });
      await expect(safetySidebar.getByRole('button', { name: 'START DRILL' })).toBeVisible();
      await expect(safetySidebar.getByRole('button', { name: 'END DRILL' })).toHaveCount(0);
    });

    await test.step('trigger and clear the facility emergency interlock', async () => {
      await safetySidebar.getByRole('button', { name: 'TRIGGER EMERGENCY STOP' }).click();
      const emergencyDialog = page.getByRole('dialog', {
        name: 'Trigger facility emergency stop?',
      });
      await expect(emergencyDialog).toBeVisible();
      await emergencyDialog.getByRole('button', { name: 'Trigger emergency stop' }).click();
      await expect(safetySidebar.getByRole('button', { name: 'CLEAR EMERGENCY' })).toBeVisible();
      const emergencyBanner = page.getByRole('alert', {
        name: 'Facility emergency stop',
        exact: true,
      });
      await expect(emergencyBanner).toBeVisible();
      await safetySidebar.getByRole('button', { name: 'CLEAR EMERGENCY' }).click();
      await expect(
        safetySidebar.getByRole('button', { name: 'TRIGGER EMERGENCY STOP' })
      ).toBeVisible();
      await expect(emergencyBanner).toBeHidden();
      // D13: clearing left the line idle; the restart is its own act.
      const restartLine = safetySidebar.getByRole('button', { name: 'RESTART LINE' });
      await expect(restartLine).toBeFocused();
      await restartLine.click();
      await expect(restartLine).toHaveCount(0);
      await expect(gameInterface).toHaveAttribute('data-active-mode', 'safety');
      await safetySidebar.getByRole('button', { name: 'Close sidebar panel' }).click();
      await expect(safetyDockButton).toBeFocused();
    });

    const settingsDockButton = page.getByRole('button', { name: 'Settings', exact: true });
    await settingsDockButton.click();
    const settingsSidebar = page.getByRole('complementary', {
      name: 'System Settings sidebar panel',
    });
    await expect(settingsSidebar).toBeVisible();
    await expect(gameInterface).toHaveAttribute('data-active-mode', 'settings');

    const muteButton = settingsSidebar.getByRole('button', { name: /Mute audio|Unmute audio/ });
    const muteWasPressed = await muteButton.getAttribute('aria-pressed');
    await muteButton.click();
    await expect(muteButton).not.toHaveAttribute('aria-pressed', muteWasPressed ?? 'false');
    await muteButton.click();

    const captionsButton = settingsSidebar.getByRole('button', {
      name: 'PA captions',
      exact: true,
    });
    const captionsWerePressed = await captionsButton.getAttribute('aria-pressed');
    await captionsButton.click();
    await expect(captionsButton).not.toHaveAttribute(
      'aria-pressed',
      captionsWerePressed ?? 'false'
    );
    await captionsButton.click();

    // PA mode is On or Off (SettingsPanel.messages.ts paFocused, paOff); Reduce
    // motion also has an 'On' radio, so the lookup is scoped to the PA group.
    const paMode = settingsSidebar.getByRole('radiogroup', { name: 'PA mode', exact: true });
    await paMode.getByRole('radio', { name: 'Off', exact: true }).click();
    await expect(paMode.getByRole('radio', { name: 'Off', exact: true })).toBeChecked();
    await paMode.getByRole('radio', { name: 'On', exact: true }).click();
    await expect(paMode.getByRole('radio', { name: 'On', exact: true })).toBeChecked();

    // Switching render presets remounts expensive scene resources. Dispatch the
    // activation directly, then prove the resulting accessible state and canvas
    // continuity instead of making Playwright retain a handle through the remount.
    await activateRadioByLabel(page, 'low quality');
    await expect(settingsSidebar.getByRole('radio', { name: 'low quality' })).toBeChecked();
    await expect(page.locator('canvas[data-e2e-stable-canvas="true"]')).toHaveCount(1);
    await activateRadioByLabel(page, 'medium quality');
    await expect(settingsSidebar.getByRole('radio', { name: 'medium quality' })).toBeChecked();
    await expect(page.locator('canvas[data-e2e-stable-canvas="true"]')).toHaveCount(1);

    const uiScale = settingsSidebar.locator('#ui-scale-slider');
    await uiScale.fill('1.25');
    await expect(settingsSidebar.locator('output[for="ui-scale-slider"]')).toHaveText('125%');
    await expect(settingsSidebar.getByText('Build and cache', { exact: true })).toBeVisible();
    await expect(settingsSidebar.getByText('Application build', { exact: true })).toBeVisible();
    await expect(settingsSidebar.getByText('Connection', { exact: true })).toBeVisible();
    await expectNoWcagViolations(page, testInfo, 'settings-desktop');

    await expectClientDownload(
      page,
      () => settingsSidebar.getByRole('button', { name: 'Export JSON', exact: true }).click(),
      /^millos-diagnostic-.*\.json$/
    );
    await page.screenshot({
      path: testInfo.outputPath('settings-desktop.png'),
      animations: 'disabled',
    });

    await page.keyboard.press('Escape');
    await expect(settingsSidebar).toBeHidden();
    await expect(settingsDockButton).toBeFocused();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedTransitionDuration = await settingsDockButton.evaluate((button) =>
      Number.parseFloat(getComputedStyle(button).transitionDuration)
    );
    expect(reducedTransitionDuration).toBeLessThanOrEqual(0.001);

    await page.setViewportSize({ width: 390, height: 844 });
    const dock = page.getByRole('navigation', { name: 'Main Navigation' });
    await expect(dock).toBeVisible();
    // Viewport emulation can return before React commits the compact dock.
    // Keep the actual bounds assertion, retrying through that resize commit.
    await expect(async () => {
      const dockBox = await dock.boundingBox();
      expect(dockBox).not.toBeNull();
      expect((dockBox?.x ?? 0) + (dockBox?.width ?? 0)).toBeLessThanOrEqual(390.5);
      expect(dockBox?.x ?? 0).toBeGreaterThanOrEqual(-0.5);
    }).toPass({ timeout: 15_000 });

    const minimumDockTarget = await dock.locator('button:visible').evaluateAll((buttons) =>
      Math.min(
        ...buttons.map((button) => {
          const rect = button.getBoundingClientRect();
          return Math.min(rect.width, rect.height);
        })
      )
    );
    expect(minimumDockTarget).toBeGreaterThanOrEqual(43.5);
    await expectNoWcagViolations(page, testInfo, 'mill-phone');

    const moreDockButton = page.getByRole('button', {
      name: 'More workspaces and view controls',
    });
    await moreDockButton.click();
    await expect(page.getByRole('menuitem', { name: 'Workforce', exact: true })).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Autonomy', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(moreDockButton).toBeFocused();

    await moreDockButton.click();
    await page.getByRole('menuitem', { name: 'Autonomy', exact: true }).click();
    const mobileAutonomy = page.getByRole('dialog', { name: 'Autonomy mobile panel' });
    await expect(mobileAutonomy).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(mobileAutonomy).toBeHidden();
    await expect(moreDockButton).toBeFocused();

    await settingsDockButton.click();
    const mobileSettings = page.getByRole('dialog', { name: 'Settings mobile panel' });
    await expect(mobileSettings).toBeVisible();
    await expect(gameInterface).toHaveAttribute('inert', '');
    await expect(gameInterface).toHaveAttribute('aria-hidden', 'true');
    const music = page.locator('section[aria-label="Music player"]');
    await expect(music).toBeHidden();
    await page.keyboard.press('Shift+Tab');
    expect(await mobileSettings.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(
      true
    );
    await expectNoWcagViolations(page, testInfo, 'settings-mobile');
    await page.screenshot({
      path: testInfo.outputPath('settings-mobile.png'),
      animations: 'disabled',
    });
    await page.keyboard.press('Escape');
    await expect(mobileSettings).toBeHidden();
    await expect(settingsDockButton).toBeFocused();
    await expect(music).toBeVisible();

    expect(diagnostics.consoleErrors, diagnostics.consoleErrors.join('\n')).toEqual([]);
    expect(diagnostics.pageErrors, diagnostics.pageErrors.join('\n')).toEqual([]);
    expect(diagnostics.requestFailures, diagnostics.requestFailures.join('\n')).toEqual([]);
  });

  // A question comes up only in a plant that has been played, so this one is
  // put into the mill's own save and the page loaded again (withOpenQuestion).
  test('passes the scan with a partner question waiting, and with its card open', async ({
    page,
  }, testInfo) => {
    test.setTimeout(900_000);
    await waitForCoreExperience(page);
    const save = 'millos-physical-session';
    const readSave = () => page.evaluate((key) => localStorage.getItem(key), save);
    await expect.poll(readSave, { timeout: 60_000 }).not.toBeNull();
    const asked = withOpenQuestion((await readSave())!);
    // The running page sees a record it did not write and stops saving over it.
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [save, asked]);
    await page.reload();
    await waitForCoreScene(page);

    // The guide shows the same question, so the bar's own line stands aside
    // until the guide is closed.
    const question = page.getByTestId('hud-question');
    await expect(page.getByRole('button', { name: /Partner plans to choose/ })).toBeVisible();
    await expect(question).toHaveCount(0);
    await expectNoWcagViolations(page, testInfo, 'question-in-guide');
    await page.getByRole('button', { name: 'Close guided delivery' }).click();
    await expect(question).toBeVisible();
    await expectNoWcagViolations(page, testInfo, 'question-waiting');
    await question.click();
    const card = page.getByTestId('partner-proposal-proposal-00001');
    await expect(card).toBeVisible();
    await expect(card).toBeFocused();
    await expectNoWcagViolations(page, testInfo, 'question-card');
  });
});
