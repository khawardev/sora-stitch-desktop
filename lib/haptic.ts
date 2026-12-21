const isTouchDevice = typeof window !== "undefined" ? window.matchMedia("(pointer: coarse)").matches : false;

/** Haptic tap on touch devices: Vibration API on Android, the checkbox-switch trick on iOS. (ncdai/haptic) */
export function haptic(pattern: number | number[] = 50) {
  try {
    if (!isTouchDevice) return;
    if ("vibrate" in navigator) { navigator.vibrate(pattern); return; }
    const label = document.createElement("label");
    label.ariaHidden = "true";
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    label.appendChild(input);
    try { document.head.appendChild(label); label.click(); } finally { document.head.removeChild(label); }
  } catch { /* haptics are a nicety */ }
}
