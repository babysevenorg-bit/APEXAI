/*
 * Apex local patch: shared, typed navigation event for the workbench settings
 * panel. The sidebar owns the ControlPanel modal, so other surfaces (header,
 * onboarding, model selector) request a tab through this event instead of
 * importing the heavy settings bundle themselves.
 */

export const APEX_OPEN_SETTINGS_EVENT = 'apex-open-settings';
export const APEX_OPEN_DATABASE_TAB_EVENT = 'apex-open-database-tab';
export const APEX_OPEN_PENGUIN_ASSISTANT_EVENT = 'apex-open-penguin-assistant';

export type ApexSettingsTab =
  | 'settings'
  | 'profile'
  | 'local-database'
  | 'cloud-providers'
  | 'local-providers'
  | 'plugins'
  | 'templates'
  | 'spider'
  | 'mcp'
  | 'connectors';

export interface ApexOpenSettingsDetail {
  tab: ApexSettingsTab;
}

export function openApexSettings(tab: ApexSettingsTab = 'settings'): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<ApexOpenSettingsDetail>(APEX_OPEN_SETTINGS_EVENT, {
      detail: { tab },
    }),
  );
}

/** Request the in-app database tab. The viewer iframe stays inside Electron. */
export function openApexDatabaseTab(): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(new CustomEvent(APEX_OPEN_DATABASE_TAB_EVENT));
}

/** Open the user-clicked Penguin assistant side chat. It never inserts itself into the main chat flow. */
export function openPenguinAssistant(): void {
  if (typeof window === 'undefined') {
    return;
  }

  window.dispatchEvent(new CustomEvent(APEX_OPEN_PENGUIN_ASSISTANT_EVENT));
}
