const clamp = value => Math.min(1, Math.max(0, value));

/** Time remains local to the session. A manual change moves the sun by the
 * shortest arc, including transitions across midnight. */
export function createClock(settings) {
  let displayed = settings.fixedLight ? 12 : settings.hour;

  return dt => {
    const advance = settings.cycle && !settings.fixedLight ? dt * 24 / (60 * settings.cycleMinutes) : 0;
    if (advance) settings.hour = (settings.hour + advance) % 24;
    displayed = (displayed + advance) % 24;
    const target = settings.fixedLight ? 12 : settings.hour;
    const forward = (target - displayed + 24) % 24;
    const delta = forward <= 12 ? forward : forward - 24;
    // Keep twilight visible even when switching directly from noon to midnight.
    const step = Math.min(2.75 * dt, Math.abs(delta) * (1 - Math.exp(-dt * 1.5)));
    displayed = (displayed + Math.sign(delta) * step + 24) % 24;
    const angle = (displayed - 12) * Math.PI / 12;
    const height = Math.cos(angle);
    const twilight = clamp((height + 0.16) / 0.43);
    return {
      hour: displayed,
      daylight: twilight * twilight * (3 - 2 * twilight),
      dusk: clamp(1 - Math.abs(height - 0.04) * 2.6),
      sunX: -Math.sin(angle), sunY: height * 0.8, sunZ: height * 0.6,
    };
  };
}
