// Форматирование дат и денег
export function fmtDate(iso, withTime = true) {
  if (!iso) return "";
  const d = new Date(iso);
  const opts = { day: "numeric", month: "long" };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
  if (withTime) Object.assign(opts, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleString("ru-RU", opts);
}

export const fmtTime = (iso) => new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export const money = (v, currency = "TJS") => `${(+v || 0).toLocaleString("ru-RU")} ${currency}`;

export const initials = (name) =>
  (name || "?").split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

export const firstName = (name) => (name || "").split(" ")[0];

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер";
}
