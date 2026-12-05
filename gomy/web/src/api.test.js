import { afterEach, describe, expect, it, vi } from "vitest";
import {
  errorMessage, planQuery, planTrip, searchPlaces,
  MSG_NETWORK, MSG_SERVER, MSG_SEARCH, MSG_SAME,
} from "./api.js";
import { DEFAULT_PREFS } from "./prefs.js";

const from = { name: "APU", lat: 3.0557071, lon: 101.7009925 };
const to = { name: "KLCC", lat: 3.1573751, lon: 101.7123797 };

describe("planQuery", () => {
  it("builds the exact params with booleans as true/false", () => {
    const q = new URLSearchParams(planQuery(from, to, DEFAULT_PREFS, false));
    expect(Object.fromEntries(q)).toEqual({
      olat: "3.0557071", olon: "101.7009925", dlat: "3.1573751", dlon: "101.7123797",
      priority: "mix", walk: "some", keep_dry: "true", mobility: "false",
      train: "true", ehail: "true", simulate_rain: "false",
    });
  });
  it("passes rain and prefs through", () => {
    const q = new URLSearchParams(
      planQuery(from, to, { ...DEFAULT_PREFS, keep_dry: false, mobility: true, priority: "budget" }, true),
    );
    expect(q.get("simulate_rain")).toBe("true");
    expect(q.get("keep_dry")).toBe("false");
    expect(q.get("mobility")).toBe("true");
    expect(q.get("priority")).toBe("budget");
  });
});

describe("errorMessage", () => {
  it("maps statuses", () => {
    expect(errorMessage("plan", 500)).toBe(MSG_SERVER);
    expect(errorMessage("plan", 503)).toBe(MSG_SERVER);
    expect(errorMessage("search", 502)).toBe(MSG_SEARCH);
    expect(errorMessage("plan", 422, MSG_SAME)).toBe(MSG_SAME);
    expect(errorMessage("plan", 422, [{ msg: "x" }])).toBe(MSG_SERVER);
  });
});

describe("fetch wrappers", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status, body) =>
    vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

  it("maps a network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed")));
    await expect(planTrip(from, to, DEFAULT_PREFS)).rejects.toThrow(MSG_NETWORK);
    await expect(searchPlaces("apu")).rejects.toThrow(MSG_NETWORK);
  });
  it("maps search 502 and plan 500/422", async () => {
    vi.stubGlobal("fetch", reply(502, {}));
    await expect(searchPlaces("apu")).rejects.toThrow(MSG_SEARCH);
    vi.stubGlobal("fetch", reply(500, {}));
    await expect(planTrip(from, to, DEFAULT_PREFS)).rejects.toThrow(MSG_SERVER);
    vi.stubGlobal("fetch", reply(422, { detail: MSG_SAME }));
    await expect(planTrip(from, to, DEFAULT_PREFS)).rejects.toThrow(MSG_SAME);
  });
  it("returns json and encodes the search query", async () => {
    const f = reply(200, [{ name: "A" }]);
    vi.stubGlobal("fetch", f);
    expect(await searchPlaces("kl sentral")).toEqual([{ name: "A" }]);
    expect(f.mock.calls[0][0]).toBe("/api/search?q=kl%20sentral");
  });
});
