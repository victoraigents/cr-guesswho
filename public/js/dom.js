const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

class Raw {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

/** Marks a string as already-safe HTML. */
export function raw(value) {
  return new Raw(value);
}

function toHtml(value) {
  if (value instanceof Raw) return value.value;
  if (Array.isArray(value)) return value.map(toHtml).join('');
  if (value === false || value === null || value === undefined) return '';
  return escapeHtml(value);
}

/** Tagged template that escapes interpolated values. */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((value, i) => { out += toHtml(value) + strings[i + 1]; });
  return new Raw(out);
}

export function vibrate(pattern = 10) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}
