import { useEffect, useRef } from "react";

// Remembers the settings each chart was made with, so Undo/Redo (which swap the chart) bring those settings back too.
// A chart seen for the first time records the current settings; a chart seen before restores its own.
export function useSettingsHistory<P extends object, S>(pattern: P | null, settings: S, restore: (settings: S) => void) {
  const seen = useRef(new WeakMap<P, S>());
  useEffect(() => {
    if (!pattern) return;
    const known = seen.current.get(pattern);
    if (known === undefined) seen.current.set(pattern, settings);
    else restore(known);
    // Only a chart change looks up or records settings; a settings change alone waits for the chart it produces.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pattern]);
}
