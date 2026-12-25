// Calendar dates use local civil time. Parsing ISO strings as instants can shift the day.
export function calendarDate(now = new Date()) {
  return [
    String(now.getFullYear()).padStart(4, "0"),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

export function validBirthday(value: string, today = calendarDate()) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000") ||
    value > today
  )
    return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function ageInYears(birth: string, today = calendarDate()) {
  if (!validBirthday(birth, today)) return null;
  return (
    Number(today.slice(0, 4)) -
    Number(birth.slice(0, 4)) -
    Number(today.slice(5) < birth.slice(5))
  );
}
