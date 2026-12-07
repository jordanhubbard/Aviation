// Private isolated-browser qualification; no application or transport mutation.
import { expect } from '@playwright/test';

export async function waitForMissionsLayout(page, missionId) {
  // Use the existing Playwright assertion timeout, including its bounded failure.
  await expect.poll(() => page.evaluate(id => {
    const visible = element => !!element && element.getClientRects().length > 0
      && getComputedStyle(element).visibility !== 'hidden';
    return {
      structure: ['missionsGrid', 'filtersPanel', 'loadingIndicator', 'errorDisplay'].every(id => document.getElementById(id)),
      mission: visible(document.querySelector(`.mission-card[data-mission-id="${CSS.escape(String(id))}"]`)),
      filters: visible(document.getElementById('filtersPanel')),
      loading: visible(document.getElementById('loadingIndicator')),
      error: visible(document.getElementById('errorDisplay')),
    };
  }, missionId), { message: 'Missions layout requires loaded seeded content and visible filters' })
    .toEqual({ structure: true, mission: true, filters: true, loading: false, error: false });
}
