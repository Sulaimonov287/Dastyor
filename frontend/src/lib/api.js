// Работа с сервером: токен входа и запросы к API
const TOKEN_KEY = "dastyor_token";
const USER_KEY = "dastyor_user";

export const auth = {
  token: () => localStorage.getItem(TOKEN_KEY),
  user: () => {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || "null"); }
    catch { localStorage.removeItem(USER_KEY); return null; }
  },
  save(token, user) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    window.location.href = "/login";
  },
};

export const homeFor = (u) => (u?.role === "admin" ? "/admin" : "/app");

const FIELD_NAMES = {
  full_name: "имя", phone: "телефон", password: "пароль (не короче 6 символов)", city: "город",
  address: "адрес", title: "что нужно сделать", birth_date: "дата рождения", reward: "оплата",
  description: "описание (минимум 10 символов)", destination: "куда перевести", amount: "сумма",
};

/** api("/api/tasks", { method, body, form, raw }) — бросает Error с понятным текстом */
export async function api(path, { method = "GET", body, form, raw } = {}) {
  const headers = {};
  const token = auth.token();
  if (token) headers.Authorization = "Bearer " + token;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(path, { method, headers, body: payload });
  if (res.status === 401 && token) { auth.logout(); throw new Error("Сессия истекла"); }
  if (raw) {
    if (!res.ok) throw new Error("Ошибка " + res.status);
    return res;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let msg = data.detail || "Что-то пошло не так. Попробуйте ещё раз.";
    if (Array.isArray(msg)) msg = "Проверьте поля: " + msg.map((e) => FIELD_NAMES[e.loc?.at(-1)] || e.loc?.at(-1)).join(", ");
    throw new Error(msg);
  }
  return data;
}
