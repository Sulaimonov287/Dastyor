// Реальное время: один WebSocket на вкладку (чат, уведомления, звонки) + Web Push на телефон
import { useEffect, useRef } from "react";
import { api, auth } from "./api";

const handlers = new Map(); // type -> Set(fn)
const queue = [];
let ws = null;
let retry = 0;
let stopped = false;

function emit(type, data) {
  (handlers.get(type) || []).forEach((fn) => {
    try { fn(data); } catch (e) { console.error(e); }
  });
}

/** Подписка на событие. Возвращает функцию отписки. */
export function on(type, fn) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(fn);
  return () => handlers.get(type).delete(fn);
}

/** React-хук: подписка на событие, пока компонент на экране */
export function useRealtime(type, fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => on(type, (d) => ref.current(d)), [type]);
}

export function connect() {
  if (!auth.token() || (ws && ws.readyState <= 1)) return;
  stopped = false;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws?token=${encodeURIComponent(auth.token())}`);
  ws.onopen = () => {
    retry = 0;
    emit("_open");
    queue.splice(0).forEach((m) => ws.send(m));
  };
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === "account.blocked") { alert("Ваш аккаунт заблокирован администратором."); auth.logout(); return; }
    emit(m.type, m);
  };
  ws.onclose = () => {
    emit("_close");
    if (stopped) return;
    retry++;
    if (retry === 3) api("/api/auth/me").catch(() => {}); // если токен истёк — api() разлогинит
    setTimeout(connect, Math.min(15000, 800 * 2 ** retry));
  };
}

export function disconnect() { stopped = true; ws?.close(); }

export function send(obj) {
  const s = JSON.stringify(obj);
  if (ws?.readyState === WebSocket.OPEN) ws.send(s);
  else queue.push(s);
}

export const isOpen = () => ws?.readyState === WebSocket.OPEN;

setInterval(() => { if (isOpen()) ws.send('{"type":"ping"}'); }, 25000);

// ---------- Web Push ----------
function b64ToBytes(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function pushState() {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const meta = await api("/api/push/public-key");
  if (!meta.enabled) return "disabled";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = reg && (await reg.pushManager.getSubscription());
  return sub && Notification.permission === "granted" ? "on" : "off";
}

export async function enablePush() {
  if (!pushSupported()) throw new Error("Этот браузер не умеет показывать уведомления. На iPhone сначала добавьте сайт на экран «Домой».");
  const meta = await api("/api/push/public-key");
  if (!meta.enabled) throw new Error("Уведомления на телефон пока не настроены администратором сайта.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Вы не разрешили уведомления. Разрешите их в настройках браузера.");
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(meta.public_key) });
  await api("/api/push/subscribe", { method: "POST", body: sub.toJSON() });
}

export async function refreshPush() {
  try { if (pushSupported() && Notification.permission === "granted") await enablePush(); } catch (e) { console.warn(e); }
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
