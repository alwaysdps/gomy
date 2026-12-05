export const KV_BOUNDS = { latMin: 2.5, latMax: 3.6, lonMin: 101.2, lonMax: 102.0 };

export const MSG_OUTSIDE = "Gomy only covers the Klang Valley for now. Choose two places there.";

export function inKlangValley(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= KV_BOUNDS.latMin &&
    lat <= KV_BOUNDS.latMax &&
    lon >= KV_BOUNDS.lonMin &&
    lon <= KV_BOUNDS.lonMax
  );
}

const APU = { name: "APU", lat: 3.0557071, lon: 101.7009925 };
const KLCC = { name: "KLCC", lat: 3.1573751, lon: 101.7123797 };
const SENTRAL = { name: "KL Sentral", lat: 3.1341106, lon: 101.6865153 };
const BUKIT_BINTANG = { name: "Bukit Bintang", lat: 3.149154, lon: 101.7129531 };
const UM = { name: "Universiti Malaya", lat: 3.1257602, lon: 101.6558796 };

export const DEMO_TRIPS = [
  { label: "APU to KLCC", from: APU, to: KLCC },
  { label: "KL Sentral to Bukit Bintang", from: SENTRAL, to: BUKIT_BINTANG },
  { label: "UM to Bukit Bintang", from: UM, to: BUKIT_BINTANG },
];
