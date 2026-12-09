/**
 * Computes the logical calendar date (`YYYY-MM-DD`) given a wall-clock Date
 * and a day-boundary cutoff hour (default 04:00).
 *
 * Activity logged between 00:00 and (cutoffHour - 1):59 belongs to the
 * previous logical day so late-night check-ins don't break today's record.
 */
export function getLogicalDate(date: Date, cutoffHour = 4): string {
  const shifted = new Date(date.getTime());
  if (shifted.getHours() < cutoffHour) {
    shifted.setDate(shifted.getDate() - 1);
  }
  const year = shifted.getFullYear();
  const month = String(shifted.getMonth() + 1).padStart(2, "0");
  const day = String(shifted.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
