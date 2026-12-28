const WAT_MS = 3600_000; // Nigeria is UTC+1 all year, with no clock changes

/** The day (1 = Monday ... 7 = Sunday) and "HH:MM" in Nigeria, whatever clock the server runs on. */
export function nigeriaNow(date) {
  const local = new Date(date.getTime() + WAT_MS);
  return { day: local.getUTCDay() || 7, time: local.toISOString().slice(11, 16) };
}

export function isOpenAt(availability, { day, time }) {
  if (!availability) return false;
  return availability.is24Hours
    || (availability.hours ?? []).some((h) => h.day === day && h.open <= time && h.close > time);
}
