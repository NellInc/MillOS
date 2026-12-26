import { createStore } from 'zustand';

/**
 * The incident being typed in the advisory form. The command centre and the phone's
 * sheet hand their form this one, so it follows the player across workspaces and layout
 * changes. Page memory only: a reload clears it.
 */
export const incidentDraft = createStore<string>(() => '');
