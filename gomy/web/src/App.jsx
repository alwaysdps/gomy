import { useEffect, useRef, useState } from "react";
import Preferences from "./Preferences.jsx";
import MapView from "./MapView.jsx";
import PlaceField from "./PlaceField.jsx";
import { loadPrefs, savePrefs, priorityLabel, DEFAULT_PREFS } from "./prefs.js";
import { planTrip } from "./api.js";
import { DEMO_TRIPS, inKlangValley, MSG_OUTSIDE } from "./geo.js";

export default function App() {
  const [initial] = useState(() => loadPrefs());
  const [prefs, setPrefs] = useState(initial);
  const [editing, setEditing] = useState(initial === null);
  const headerBtn = useRef(null);
  const wasEditing = useRef(editing);

  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [picking, setPicking] = useState(null);
  const [pickMsg, setPickMsg] = useState({ field: null, text: "" });
  const [rain, setRain] = useState(false);
  const [plan, setPlan] = useState({ status: "idle", result: null, error: null });
  const requestId = useRef(0);

  // After the dialog closes, put focus on the header button (it may not exist
  // yet at mount on the first visit, so Preferences cannot do this alone).
  useEffect(() => {
    if (wasEditing.current && !editing) headerBtn.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  // Plan whenever both places (or prefs, or the rain demo) change; ignore stale replies.
  useEffect(() => {
    const id = ++requestId.current;
    if (!from || !to) {
      setPlan({ status: "idle", result: null, error: null });
      return;
    }
    setPlan({ status: "loading", result: null, error: null });
    const ctrl = new AbortController();
    planTrip(from, to, prefs ?? DEFAULT_PREFS, rain, ctrl.signal)
      .then((result) => {
        if (id === requestId.current) setPlan({ status: "done", result, error: null });
      })
      .catch((e) => {
        if (e?.name === "AbortError") return;
        if (id === requestId.current) setPlan({ status: "error", result: null, error: e.message });
      });
    return () => ctrl.abort();
  }, [from, to, prefs, rain]);

  const visible = prefs ? `Priority: ${priorityLabel(prefs.priority)}` : "";

  function save(next) {
    savePrefs(next);
    setPrefs(next);
    setEditing(false);
  }

  function setPlace(field, place) {
    (field === "from" ? setFrom : setTo)(place);
    setPicking(null);
    setPickMsg({ field: null, text: "" });
  }

  function onPick({ lat, lon }) {
    const field = picking;
    if (!inKlangValley(lat, lon)) {
      setPickMsg({ field, text: MSG_OUTSIDE });
      setPicking(null);
      return;
    }
    setPlace(field, { name: "Pinned on map", lat, lon });
  }

  function togglePicking(field) {
    setPickMsg({ field: null, text: "" });
    setPicking((p) => (p === field ? null : field));
  }

  return (
    <>
      <header className="app-header" inert={editing} aria-hidden={editing || undefined}>
        <h1 className="brand">Gomy</h1>
        {prefs && (
          <button
            type="button"
            ref={headerBtn}
            className="btn-small"
            aria-label={`${visible}. Change travel preferences`}
            onClick={() => setEditing(true)}
          >
            {visible}
          </button>
        )}
      </header>

      <main className="layout" inert={editing} aria-hidden={editing || undefined}>
        <section className="panel" aria-label="Plan your trip">
          <PlaceField
            label="From"
            value={from}
            onChange={(p) => setPlace("from", p)}
            picking={picking === "from"}
            onTogglePicking={() => togglePicking("from")}
            showLocation
            externalMessage={pickMsg.field === "from" ? pickMsg.text : ""}
          />
          <button
            type="button"
            className="btn-field swap"
            disabled={!from && !to}
            onClick={() => {
              setFrom(to);
              setTo(from);
              setPicking(null);
            }}
          >
            Swap
          </button>
          <PlaceField
            label="To"
            value={to}
            onChange={(p) => setPlace("to", p)}
            picking={picking === "to"}
            onTogglePicking={() => togglePicking("to")}
            externalMessage={pickMsg.field === "to" ? pickMsg.text : ""}
          />

          {(!from || !to) && (
            <div className="demo">
              <p className="demo-title">Or try a trip:</p>
              <div className="chips">
                {DEMO_TRIPS.map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setFrom(t.from);
                      setTo(t.to);
                      setPicking(null);
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            role="switch"
            aria-checked={rain}
            className="switch"
            onClick={() => setRain((r) => !r)}
          >
            <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
            <span>Pretend it's raining (demo)</span>
            <span className="switch-state">{rain ? "On" : "Off"}</span>
          </button>

          {/* Task 9 renders the options here. */}
          <div role="status" className="plan-status">
            {plan.status === "loading" && <p className="hint">Finding routes. A new trip can take about 10 seconds.</p>}
            {plan.status === "done" && <p className="hint">Routes found: {plan.result?.options?.length ?? 0}.</p>}
          </div>
          {plan.status === "error" && <p className="field-error" role="alert">{plan.error}</p>}
        </section>
        <MapView from={from} to={to} picking={picking} onPick={onPick} />
      </main>

      {editing && (
        <Preferences
          initial={prefs}
          onSave={save}
          onCancel={prefs ? () => setEditing(false) : null}
          returnFocusTo={headerBtn}
        />
      )}
    </>
  );
}
