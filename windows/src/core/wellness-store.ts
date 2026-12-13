// The wellness settings, kept in the browser storage the island and the
// settings window share (they are two windows of one app): the settings form
// writes them, the island reads them and hears the change.

import { DEFAULT_WELLNESS, normalizeConfig, type WellnessConfig } from "./wellness";

export const WELLNESS_STORE_KEY = "coucou.wellness.v1";
export const WELLNESS_CONFIG_KEY = "coucou.wellness.config.v1";

export function loadWellnessConfig(): WellnessConfig {
  try {
    const raw = localStorage.getItem(WELLNESS_CONFIG_KEY);
    return raw ? normalizeConfig(JSON.parse(raw)) : { ...DEFAULT_WELLNESS };
  } catch {
    return { ...DEFAULT_WELLNESS };
  }
}

export function saveWellnessConfig(cfg: WellnessConfig) {
  try {
    localStorage.setItem(WELLNESS_CONFIG_KEY, JSON.stringify(normalizeConfig(cfg)));
  } catch {
    /* storage is a nicety */
  }
}
