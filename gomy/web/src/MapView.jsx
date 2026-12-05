import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { hexColor, isPutrajaya } from "./format.js";

const KL_CENTRE = [3.139, 101.6869];

// Layer groups are kept in refs so later tasks can add route layers (Task 9,
// via an `option` prop) and report markers (Task 10) without recreating the map.
export default function MapView({ from, to, picking, onPick, option }) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const pinLayer = useRef(null);
  const routeLayer = useRef(null);
  const reportLayer = useRef(null);
  const pickRef = useRef({ picking, onPick });
  pickRef.current = { picking, onPick };

  useEffect(() => {
    const map = L.map(elRef.current, { zoomControl: true, attributionControl: true }).setView(KL_CENTRE, 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);
    routeLayer.current = L.layerGroup().addTo(map);
    pinLayer.current = L.layerGroup().addTo(map);
    reportLayer.current = L.layerGroup().addTo(map);
    map.on("click", (e) => {
      const { picking: p, onPick: cb } = pickRef.current;
      if (p && cb) cb({ lat: e.latlng.lat, lon: e.latlng.lng });
    });
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(elRef.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      pinLayer.current = routeLayer.current = reportLayer.current = null;
    };
  }, []);

  useEffect(() => {
    elRef.current?.classList.toggle("is-picking", !!picking);
  }, [picking]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = pinLayer.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const pts = [];
    if (from) {
      L.circleMarker([from.lat, from.lon], {
        radius: 9, weight: 4, color: "#13213c", fillColor: "#ffffff", fillOpacity: 1, interactive: false,
      })
        .bindTooltip("Start", { permanent: true, direction: "top", offset: [0, -8] })
        .addTo(layer);
      pts.push([from.lat, from.lon]);
    }
    if (to) {
      L.circleMarker([to.lat, to.lon], {
        radius: 9, weight: 3, color: "#ffffff", fillColor: "#13213c", fillOpacity: 1, interactive: false,
      })
        .bindTooltip("End", { permanent: true, direction: "top", offset: [0, -8] })
        .addTo(layer);
      pts.push([to.lat, to.lon]);
    }
    if (pts.length === 2) map.fitBounds(pts, { padding: [48, 48], maxZoom: 15 });
    else if (pts.length === 1) map.setView(pts[0], Math.max(map.getZoom(), 14));
  }, [from, to]);

  // Draw the selected option. Order: covered glow, then casings, then lines, so the glow sits underneath.
  useEffect(() => {
    const map = mapRef.current;
    const layer = routeLayer.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!option) return;
    const glow = [];
    const casings = [];
    const lines = [];
    const pts = [];
    const ok = (p) => Array.isArray(p) && p.length > 1;
    for (const leg of option.legs ?? []) {
      if (leg.mode === "walk") {
        for (const cp of leg.covered_paths ?? []) {
          if (ok(cp)) glow.push(L.polyline(cp, { color: "#2bb3a0", weight: 14, opacity: 0.55, lineCap: "round", interactive: false }));
        }
        if (ok(leg.path)) {
          lines.push(L.polyline(leg.path, { color: "#1d4ed8", weight: 5, dashArray: "1 9", lineCap: "round", interactive: false }));
          pts.push(...leg.path);
        }
      } else if (leg.mode === "ehail") {
        if (ok(leg.path)) {
          casings.push(L.polyline(leg.path, { color: "#ffffff", weight: 9, interactive: false }));
          lines.push(L.polyline(leg.path, { color: "#13213c", weight: 5, interactive: false }));
          pts.push(...leg.path);
        }
      } else if (leg.mode === "train") {
        for (const seg of leg.segments ?? []) {
          if (!ok(seg.path)) continue;
          const dark = isPutrajaya(seg.color, seg.line);
          casings.push(L.polyline(seg.path, { color: dark ? "#13213c" : "#ffffff", weight: dark ? 11 : 10, interactive: false }));
          lines.push(L.polyline(seg.path, { color: hexColor(seg.color), weight: 6, interactive: false }));
          pts.push(...seg.path);
        }
      }
    }
    [...glow, ...casings, ...lines].forEach((l) => l.addTo(layer));
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 16 });
  }, [option]);

  return <div ref={elRef} className="map-region" id="map" role="region" aria-label="Map" />;
}
