const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const minutesPerDay = 24 * 60;

export function isActivityTime(value) {
  return typeof value === 'string' && clockTime.test(value);
}

export function activityDuration(startTime, endTime) {
  if (!isActivityTime(startTime) || !isActivityTime(endTime)) return null;
  const toMinutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return (toMinutes(endTime) - toMinutes(startTime) + minutesPerDay) % minutesPerDay;
}

export function formatActivityDuration(minutes) {
  if (minutes == null) return '';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!hours) return `${remainder} menit`;
  return remainder ? `${hours} jam ${remainder} menit` : `${hours} jam`;
}
