import { useState } from "react";

export function DialControl({
  id,
  label,
  unit,
  value,
  progress,
  onChange,
  onStep,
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
              onChange={(event) => {
                const nextValue = event.target.value;
                setEditingValue(nextValue);
                if (nextValue !== "") onChange(nextValue);
              }}
              onBlur={() => {
                if (editingValue === "") onChange("");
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
        <button
          className="step-button"
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          onClick={() => onStep(-1)}
        >
          −
        </button>
        <button
          className="step-button"
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          onClick={() => onStep(1)}
        >
          +
        </button>
      </div>
    </div>
  );
}
