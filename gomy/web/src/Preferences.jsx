import { useEffect, useRef, useState } from "react";
import { DEFAULT_PREFS } from "./prefs.js";

const QUESTIONS = [
  {
    key: "priority",
    label: "What matters most?",
    choices: [
      ["budget", "Save money"],
      ["fastest", "Get there fast"],
      ["mix", "A mix"],
    ],
  },
  {
    key: "walk",
    label: "How far will you walk?",
    choices: [
      ["little", "Up to 500 m"],
      ["some", "Up to 1.2 km"],
      ["lots", "Up to 2.5 km"],
    ],
  },
  {
    key: "keep_dry",
    label: "Rain",
    choices: [
      [true, "Keep me dry"],
      [false, "I don't mind"],
    ],
  },
  {
    key: "mobility",
    label: "Wheelchair, stroller, heavy bags",
    choices: [
      [false, "No"],
      [true, "Yes"],
    ],
    note: "Yes caps walking at 300 m. Stairs, lifts and kerbs are not checked yet.",
  },
];

const FOCUSABLE = "button:not([disabled]), [href], input, select, textarea";

export default function Preferences({ initial, onSave, onCancel, returnFocusTo }) {
  const [draft, setDraft] = useState(initial || DEFAULT_PREFS);
  const root = useRef(null);
  const title = useRef(null);

  useEffect(() => {
    title.current?.focus();
    const back = returnFocusTo?.current;
    return () => back?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onKeyDown(e) {
    if (e.key === "Escape" && onCancel) {
      e.preventDefault();
      onCancel();
      return;
    }
    if (e.key !== "Tab") return;
    const items = [...root.current.querySelectorAll(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === title.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <div className="prefs-backdrop">
      <div
        ref={root}
        className="prefs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prefs-title"
        onKeyDown={onKeyDown}
      >
        <div className="prefs-inner">
          <h2 id="prefs-title" className="prefs-title" tabIndex={-1} ref={title}>
            How do you like to travel?
          </h2>
          <p className="prefs-note">Gomy remembers this. You can change it any time.</p>

          {QUESTIONS.map((q) => (
            <fieldset className="question" key={q.key}>
              <legend>{q.label}</legend>
              <div className="chips">
                {q.choices.map(([value, text]) => (
                  <button
                    type="button"
                    key={text}
                    className="chip"
                    aria-pressed={draft[q.key] === value}
                    onClick={() => set(q.key, value)}
                  >
                    {text}
                  </button>
                ))}
              </div>
              {q.note && <p className="hint">{q.note}</p>}
            </fieldset>
          ))}

          <fieldset className="question">
            <legend>Transport</legend>
            <div className="chips">
              <button
                type="button"
                className="chip"
                aria-pressed={draft.train}
                onClick={() => set("train", !draft.train)}
              >
                Train
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={draft.ehail}
                onClick={() => set("ehail", !draft.ehail)}
              >
                Grab / Bolt
              </button>
            </div>
            <p className="hint">Walking is always allowed</p>
          </fieldset>

          <div className="prefs-actions">
            <button type="button" className="btn-main" onClick={() => onSave(draft)}>
              Show routes
            </button>
            {onCancel && (
              <button type="button" className="btn-ghost" onClick={onCancel}>
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
