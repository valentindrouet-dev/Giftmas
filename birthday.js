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

// Date tapée « JJ/MM/AAAA » (barres facultatives) → « AAAA-MM-JJ », vide → null, sinon erreur
export function parseBirth(text, today = new Date()) {
  const digits = String(text ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const m = digits.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (!m) throw new Error('Date de naissance : tape JJ/MM/AAAA');
  const [, d, mo, y] = m.map(Number);
  const date = new Date(y, mo - 1, d);
  if (date.getMonth() !== mo - 1 || date.getDate() !== d || y < 1900 || date > today) throw new Error('Date de naissance invalide');
  return `${y}-${m[2]}-${m[1]}`;
}

// Saisie en cours : ajoute les barres au fil de la frappe (2512 → 25/12)
export const maskBirth = (text) => String(text).replace(/\D/g, '').slice(0, 8).replace(/^(\d{2})(\d{1,2})?(\d{1,4})?$/, (_, a, b, c) => [a, b, c].filter(Boolean).join('/'));
