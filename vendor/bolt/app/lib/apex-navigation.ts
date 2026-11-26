/*
 * Apex local patch: shared, typed navigation event for the workbench settings
 * panel. The sidebar owns the ControlPanel modal, so other surfaces (header,
 * onboarding, model selector) request a tab through this event instead of
 * importing the heavy settings bundle themselves.
 */

export const APEX_OPEN_SETTINGS_EVENT = 'apex-open-settings';

export type ApexSettingsTab =
  | 'settings'
  | 'profile'
  | 'local-database'
  | 'cloud-providers'
  | 'local-providers'
  | 'plugins'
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
