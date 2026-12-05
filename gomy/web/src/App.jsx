import { useEffect, useRef, useState } from "react";
import Preferences from "./Preferences.jsx";
import { loadPrefs, savePrefs, priorityLabel } from "./prefs.js";

export default function App() {
  const [initial] = useState(() => loadPrefs());
  const [prefs, setPrefs] = useState(initial);
  const [editing, setEditing] = useState(initial === null);
  const headerBtn = useRef(null);
  const wasEditing = useRef(editing);

  // After the dialog closes, put focus on the header button (it may not exist
  // yet at mount on the first visit, so Preferences cannot do this alone).
  useEffect(() => {
    if (wasEditing.current && !editing) headerBtn.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const visible = prefs ? `Priority: ${priorityLabel(prefs.priority)}` : "";

  function save(next) {
    savePrefs(next);
    setPrefs(next);
    setEditing(false);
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
          {/* Tasks 8-10: place fields, demo trips, options and steps go here. */}
          <p className="placeholder">Your trip planner will appear here.</p>
        </section>
        <div className="map-region" id="map" role="region" aria-label="Map">
          {/* Task 8: Leaflet map mounts here. */}
        </div>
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
