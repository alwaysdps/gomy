export const MSG_NETWORK = "Can't reach the route server. Check that it is running.";
export const MSG_SERVER = "The route server had a problem. Try again.";
export const MSG_SEARCH = "Search did not answer. Pick the place on the map.";
export const MSG_SAME = "Start and end are the same place.";

export function planQuery(from, to, prefs, simulateRain = false) {
  const p = new URLSearchParams({
    olat: String(from.lat),
    olon: String(from.lon),
    dlat: String(to.lat),
    dlon: String(to.lon),
    priority: prefs.priority,
    walk: prefs.walk,
    keep_dry: String(!!prefs.keep_dry),
    mobility: String(!!prefs.mobility),
    train: String(!!prefs.train),
    ehail: String(!!prefs.ehail),
    simulate_rain: String(!!simulateRain),
  });
  return p.toString();
}

// Pure: turn a failed response into a UI message. kind is "plan" or "search".
export function errorMessage(kind, status, detail) {
  if (kind === "search" && status >= 500) return MSG_SEARCH;
  if (status >= 500) return MSG_SERVER;
  if (status === 422 && typeof detail === "string" && detail) return detail;
  return MSG_SERVER;
}

async function getJson(kind, url, signal) {
  let res;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw new Error(MSG_NETWORK);
  }
  if (!res.ok) {
    let detail;
    try {
      detail = (await res.json())?.detail;
    } catch {
      /* no body */
    }
    throw new Error(errorMessage(kind, res.status, detail));
  }
  try {
    return await res.json();
  } catch {
    throw new Error(kind === "search" ? MSG_SEARCH : MSG_SERVER);
  }
}

export function searchPlaces(q, signal) {
  return getJson("search", `/api/search?q=${encodeURIComponent(q)}`, signal);
}

export function planTrip(from, to, prefs, simulateRain = false, signal) {
  return getJson("plan", `/api/plan?${planQuery(from, to, prefs, simulateRain)}`, signal);
}
