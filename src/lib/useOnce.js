import { useRef } from "react";

// One at a time: a second press (Enter held down, a double tap) while the first is still being
// answered does nothing. A button can be switched off; the Enter key can't, and it sent everything twice.
export function useOnce() {
  const busy = useRef(false);
  return async (work) => {
    if (busy.current) return undefined;
    busy.current = true;
    try { return await work(); } finally { busy.current = false; }
  };
}
