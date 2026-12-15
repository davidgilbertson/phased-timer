import { useEffect, useRef } from "react";

export function RepeatButton({ onClick, ...props }) {
  const timeout = useRef(null);

  function stop() {
    clearTimeout(timeout.current);
  }

  useEffect(() => {
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("blur", stop);
      stop();
    };
  }, []);

  function start(event) {
    if (!event.isPrimary || event.button !== 0) return;
    // Touch captures the pointer by default, preventing pointerleave on slide-off.
    event.target.releasePointerCapture(event.pointerId);
    const button = event.currentTarget;
    // Commit typed edits without forcing a keyboard focus ring on touch.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    queueMicrotask(() => button.click());

    function repeat() {
      if (button.disabled) return;
      // Use the latest render's click handler as the value changes.
      button.click();
      timeout.current = setTimeout(repeat, 150);
    }
    timeout.current = setTimeout(repeat, 400);
  }

  return (
    <button
      {...props}
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => {
        // Pointer presses already stepped. Keyboard and scripted clicks have detail 0.
        if (event.detail === 0) onClick();
      }}
    />
  );
}
