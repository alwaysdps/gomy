import { useRef, useState } from "react";
import Preferences from "./Preferences.jsx";
import { loadPrefs, savePrefs, priorityLabel } from "./prefs.js";

export default function App() {
  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [editing, setEditing] = useState(() => loadPrefs() === null);
  const headerBtn = useRef(null);

  function save(next) {
    savePrefs(next);
    setPrefs(next);
    setEditing(false);
  }

  return (
    <>
      <header className="app-header">
        <h1 className="brand">Gomy</h1>
        {prefs && (
          <button
            type="button"
            ref={headerBtn}
            className="btn-small"
            aria-label="Change travel preferences"
            onClick={() => setEditing(true)}
          >
            Priority: {priorityLabel(prefs.priority)}
          </button>
        )}
      </header>

      <main className="layout">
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
