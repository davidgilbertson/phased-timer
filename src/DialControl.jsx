import { RepeatButton } from "./RepeatButton.jsx";
import { useState } from "react";

export function DialControl({
  id,
  label,
  unit,
  value,
  progress,
  onChange,
  min = 1,
  zeroIsInfinity = false,
}) {
  const [editingValue, setEditingValue] = useState(null);

  return (
    <div className="dial-control">
      <div className="dial" id={id} style={{ "--progress": progress }}>
        <div className="inner">
          <label htmlFor={`${id}Input`}>{label}</label>
          <div className="value-wrap">
            <input
              id={`${id}Input`}
              className={zeroIsInfinity && value === 0 ? "infinite-value" : ""}
              type="number"
              min={min}
              step="1"
              value={editingValue ?? value}
              inputMode="numeric"
              aria-label={zeroIsInfinity ? "Reps (0 means unlimited)" : undefined}
              onChange={(event) => setEditingValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
              onBlur={() => {
                if (editingValue !== null) onChange(editingValue);
                setEditingValue(null);
              }}
            />
            {zeroIsInfinity && value === 0 && (
              <span className="infinity-symbol" aria-hidden="true">
                ∞
              </span>
            )}
          </div>
          <span className="field-unit">{unit}</span>
        </div>
      </div>
      <div className="buttons">
        <RepeatButton
          className="step-button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          onClick={() => onChange(value - 1)}
        >
          −
        </RepeatButton>
        <RepeatButton
          className="step-button"
          aria-label={`Increase ${label.toLowerCase()}`}
          onClick={() => onChange(value + 1)}
        >
          +
        </RepeatButton>
      </div>
    </div>
  );
}
