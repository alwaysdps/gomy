import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_PREFS, loadPrefs, savePrefs, priorityLabel, PREFS_KEY } from "./prefs.js";

function installStorage() {
  const data = new Map();
  globalThis.localStorage = {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
  };
}

describe("prefs", () => {
  beforeEach(installStorage);

  it("has the documented defaults", () => {
    expect(DEFAULT_PREFS).toEqual({
      priority: "mix", walk: "some", keep_dry: true, mobility: false, train: true, ehail: true,
    });
  });

  it("returns null when nothing is saved", () => {
    expect(loadPrefs()).toBeNull();
  });

  it("round-trips saved prefs", () => {
    const p = { ...DEFAULT_PREFS, priority: "budget", walk: "little", train: false };
    savePrefs(p);
    expect(localStorage.getItem("gomy.prefs.v1")).not.toBeNull();
    expect(loadPrefs()).toEqual(p);
  });

  it("returns null for corrupt data", () => {
    localStorage.setItem(PREFS_KEY, "{not json");
    expect(loadPrefs()).toBeNull();
    localStorage.setItem(PREFS_KEY, "42");
    expect(loadPrefs()).toBeNull();
    localStorage.setItem(PREFS_KEY, "null");
    expect(loadPrefs()).toBeNull();
  });

  it("merges defaults into partial data", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ priority: "fastest" }));
    expect(loadPrefs()).toEqual({ ...DEFAULT_PREFS, priority: "fastest" });
  });

  it("labels priorities", () => {
    expect(priorityLabel("budget")).toBe("Save money");
    expect(priorityLabel("fastest")).toBe("Get there fast");
    expect(priorityLabel("mix")).toBe("A mix");
    expect(priorityLabel("zzz")).toBe("A mix");
  });
});
