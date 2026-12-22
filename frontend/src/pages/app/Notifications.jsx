// Уведомления + включение пуш-уведомлений на телефон
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import { softSpring } from "../../components/motion";
import { Alert, Button, Empty, SkeletonList, Tile } from "../../components/ui";
import { api } from "../../lib/api";
import { NOTE_ICONS } from "../../lib/constants";
import { fmtDate } from "../../lib/format";
import * as RT from "../../lib/realtime";

export function noteTargetFor(n, role) {
  if (n.kind.startsWith("complaint.")) return "/app/complaints";
  if (n.kind.startsWith("payout.") || (role === "helper" && n.kind === "payment.released")) return "/app/wallet";
  if (n.kind === "task.invite" || n.kind === "task.new") return "/app?tab=open";
  if (n.data?.conversation_id) return `/app/chats/${n.data.conversation_id}`;
  if (n.data?.task_id) return role === "helper" ? "/app?tab=assigned" : "/app";
  if (n.kind === "account.verified") return "/app/profile";
  return "/app/notifications";
}

export default function Notifications() {
  usePageTitle("Уведомления");
  const { me, setUnread } = useSession();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [push, setPush] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api("/api/notifications").then(setData).catch((e) => toast(e.message, { type: "error" }));
  useEffect(() => { load(); RT.pushState().then(setPush).catch(() => setPush("unsupported")); }, []);
  RT.useRealtime("notification", (e) => setData((d) => d && { ...d, unread: d.unread + 1, items: [e.notification, ...d.items] }));

  const enable = async () => {
    setBusy(true);
    try { await RT.enablePush(); toast("Теперь уведомления будут приходить на это устройство.", { type: "ok", title: "Уведомления включены" }); setPush(await RT.pushState()); }
    catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(false); }
  };
  const readAll = async () => {
    await api("/api/notifications/read-all", { method: "POST" }).catch(() => {});
    setUnread((u) => ({ ...u, notes: 0 }));
    setData((d) => ({ ...d, unread: 0, items: d.items.map((n) => ({ ...n, is_read: true })) }));
  };
  const open = async (n) => {
    if (!n.is_read) {
      await api(`/api/notifications/${n.id}/read`, { method: "POST" }).catch(() => {});
      setUnread((u) => ({ ...u, notes: Math.max(0, u.notes - 1) }));
    }
    navigate(noteTargetFor(n, me.role));
  };

  return (
    <>
      <AnimatePresence mode="wait">
        {push === "off" && (
          <motion.div key="off" className="card push-banner" style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap", background: "var(--accent-50)", borderColor: "#f6e0b8" }}
            initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
            <motion.span animate={{ rotate: [0, -15, 15, -10, 10, 0] }} transition={{ duration: 0.8, repeat: Infinity, repeatDelay: 3 }} style={{ display: "grid" }}>
              <Tile icon="bell" color="amber" size="lg" />
            </motion.span>
            <div style={{ flex: 1, minWidth: 220 }}>
              <h3 style={{ margin: "0 0 4px" }}>Уведомления на телефон</h3>
              <span className="muted">Узнавайте о новых просьбах, сообщениях и звонках, даже когда сайт закрыт.</span>
            </div>
            <Button variant="accent" icon="bell" loading={busy} onClick={enable}>Включить</Button>
          </motion.div>
        )}
        {push === "on" && <Alert key="on" type="ok" icon="check">Уведомления на этом устройстве включены</Alert>}
        {push === "denied" && <Alert key="den" type="warn" icon="alert">Уведомления запрещены в настройках браузера. Разрешите их для этого сайта.</Alert>}
        {push === "unsupported" && <Alert key="un" type="info" icon="info">На iPhone: нажмите «Поделиться» → «На экран Домой», откройте Dastyor с экрана и включите уведомления здесь.</Alert>}
      </AnimatePresence>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "24px 0 14px" }}>
        <span className="section-title" style={{ margin: 0 }}>Последние</span>
        <AnimatePresence>{data?.unread > 0 && <Button size="sm" variant="light" icon="check" onClick={readAll}>Прочитать все</Button>}</AnimatePresence>
      </div>

      {data === null ? <SkeletonList /> : data.items.length === 0 ? <Empty icon="bell" title="Уведомлений пока нет" /> : (
        <div className="task-list">
          <AnimatePresence initial={false}>
            {data.items.map((n, i) => {
              const [ic, col] = NOTE_ICONS[n.kind] || ["bell", "blue"];
              return (
                <motion.div key={n.id} layout className="card" onClick={() => open(n)}
                  style={{ display: "flex", gap: 16, cursor: "pointer", padding: 18, ...(n.is_read ? {} : { borderColor: "var(--brand-100)", background: "#fbfdfc" }) }}
                  initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0, transition: { ...softSpring, delay: Math.min(i, 8) * 0.03 } }}
                  whileTap={{ scale: 0.99 }}>
                  <Tile icon={ic} color={col} />
                  <div style={{ flex: 1 }}>
                    <b>{n.title}</b>
                    <div style={{ color: "var(--ink-2)" }}>{n.body}</div>
                    <div className="small muted" style={{ marginTop: 4 }}>{fmtDate(n.created_at)}</div>
                  </div>
                  <AnimatePresence>
                    {!n.is_read && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
                      style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--brand)", flex: "none", marginTop: 6 }} />}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </>
  );
}
