export const PREFS_KEY = "gomy.prefs.v1";

export const DEFAULT_PREFS = {
  priority: "mix",
  walk: "some",
  keep_dry: true,
  mobility: false,
  train: true,
  ehail: true,
};

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw == null) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    return { ...DEFAULT_PREFS, ...data };
  } catch {
    return null;
  }
}

export function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable: prefs last for this visit only */
  }
}

const LABELS = { budget: "Save money", fastest: "Get there fast", mix: "A mix" };

export function priorityLabel(p) {
  return LABELS[p] || LABELS.mix;
}
