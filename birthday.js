// Anniversaires : prochaine date, jours restants, âge atteint. Le 29 février est fêté le 28 les années non bissextiles.
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function nextBirthday(iso, today = new Date()) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const on = (yy) => new Date(yy, m - 1, m === 2 && d === 29 && !leap(yy) ? 28 : d);
  let date = on(t.getFullYear());
  if (date < t) date = on(t.getFullYear() + 1);
  return { date, days: Math.round((date - t) / 864e5), age: date.getFullYear() - y }; // round : changements d'heure
}

// Âge exact aujourd'hui
export function ageOn(iso, today = new Date()) {
  const n = nextBirthday(iso, today);
  return n && (n.days === 0 ? n.age : n.age - 1);
}
