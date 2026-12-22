// Каркас кабинета: меню, верхняя панель, переходы между страницами, общее состояние
import { AnimatePresence, motion } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate, useOutlet } from "react-router-dom";
import { api, auth } from "../lib/api";
import { NOTE_ICONS, ROLES } from "../lib/constants";
import * as RT from "../lib/realtime";
import CallLayer from "./CallLayer";
import { useFeedback } from "./feedback";
import Icon from "./Icon";
import Logo from "./Logo";
import { pageVariants, spring } from "./motion";
import { Avatar, Badge, Button, FontToggle, Verified } from "./ui";

const SessionCtx = createContext(null);
/** me, setMe, refreshMe, meta, setTitle, unread, setUnread, openChatId, setOpenChatId, startCall, go */
export const useSession = () => useContext(SessionCtx);

/** Устанавливает заголовок страницы в верхней панели */
export function usePageTitle(title) {
  const { setTitle } = useSession();
  useEffect(() => { setTitle(title); document.title = `${title} — Dastyor`; }, [title]);
}

export default function AppShell({ area }) {
  const navigate = useNavigate();
  const location = useLocation();
  const outlet = useOutlet();
  const { toast } = useFeedback();
  const [me, setMeState] = useState(auth.user());
  const [meta, setMeta] = useState({ currency: "TJS", emergency: { police: "102", unified: "112" } });
  const [title, setTitle] = useState("");
  const [unread, setUnread] = useState({ chats: 0, notes: 0 });
  const [connected, setConnected] = useState(true);
  const [openChatId, setOpenChatId] = useState(null);
  const callRef = useRef(null);
  const openChatRef = useRef(null);
  openChatRef.current = openChatId;

  const base = area === "admin" ? "/admin" : "/app";
  const wrongArea = !auth.token() || !me || (area === "admin") !== (me.role === "admin");

  useEffect(() => { if (wrongArea) navigate(me && auth.token() ? (me.role === "admin" ? "/admin" : "/app") : "/login", { replace: true }); }, [wrongArea]);

  const setMe = (u) => { setMeState(u); auth.save(null, u); };
  const refreshMe = useCallback(async () => { const u = await api("/api/auth/me"); setMe(u); return u; }, []);

  useEffect(() => {
    if (wrongArea) return;
    api("/api/meta").then(setMeta).catch(() => {});
    refreshMe().catch(() => {});
    Promise.all([api("/api/notifications?limit=1"), api("/api/chats")]).then(([n, c]) =>
      setUnread({ notes: n.unread, chats: c.reduce((s, x) => s + +x.unread, 0) })).catch(() => {});
    RT.connect();
    RT.refreshPush();
    const offs = [RT.on("_open", () => setConnected(true)), RT.on("_close", () => setConnected(false))];
    return () => offs.forEach((f) => f());
  }, [wrongArea]);

  /** Куда вести по клику на уведомление */
  const noteTarget = useCallback((n) => {
    if (area === "admin") {
      if (n.kind.startsWith("complaint")) return "/admin/complaints";
      if (n.kind.startsWith("payout")) return "/admin/payouts";
      return "/admin";
    }
    if (n.kind.startsWith("complaint.")) return "/app/complaints";
    if (n.kind.startsWith("payout.") || (me?.role === "helper" && n.kind === "payment.released")) return "/app/wallet";
    if (n.data?.conversation_id) return `/app/chats/${n.data.conversation_id}`;
    if (n.kind === "task.new") return "/app?tab=open";
    if (n.data?.task_id) return me?.role === "helper" ? "/app?tab=assigned" : "/app";
    if (n.kind === "account.verified") return "/app/profile";
    return "/app/notifications";
  }, [area, me?.role]);

  RT.useRealtime("notification", (e) => {
    const n = e.notification;
    setUnread((u) => ({ ...u, notes: u.notes + 1 }));
    toast(n.body || "", { title: n.title, icon: (NOTE_ICONS[n.kind] || ["bell"])[0], onClick: () => navigate(noteTarget(n)) });
    if (n.kind === "account.verified") refreshMe().catch(() => {});
  });
  RT.useRealtime("chat.message", (e) => {
    const m = e.message;
    if (m.sender_id === me?.id || openChatRef.current === m.conversation_id) return;
    setUnread((u) => ({ ...u, chats: u.chats + 1 }));
    toast(m.body.slice(0, 120), { title: e.sender.full_name, icon: "chat", onClick: () => navigate(`${base}/chats/${m.conversation_id}`) });
  });

  if (wrongArea) return null;

  const NAV = area === "admin"
    ? [
        { to: "/admin", icon: "chart", label: "Обзор", end: true },
        { to: "/admin/users", icon: "users", label: "Пользователи", short: "Люди" },
        { to: "/admin/tasks", icon: "list", label: "Просьбы" },
        { to: "/admin/complaints", icon: "alert", label: "Жалобы" },
        { to: "/admin/payments", icon: "card", label: "Платежи" },
        { to: "/admin/payouts", icon: "cash", label: "Выплаты" },
      ]
    : [
        { to: "/app", icon: "home", label: "Главная", end: true, also: ["/app/new"] },
        { to: "/app/helpers", icon: "star", label: "Помощники", roles: ["needy", "relative"] },
        { to: "/app/relatives", icon: "users", label: "Близкие", roles: ["relative"] },
        { to: "/app/wallet", icon: "cash", label: "Кошелёк", roles: ["helper"] },
        { to: "/app/chats", icon: "chat", label: "Сообщения", short: "Чаты", badge: "chats" },
        { to: "/app/notifications", icon: "bell", label: "Уведомления", badge: "notes" },
        { to: "/app/profile", icon: "user", label: "Профиль" },
      ].filter((n) => !n.roles || n.roles.includes(me.role));

  const isActive = (n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)) || n.also?.includes(location.pathname);
  const pageKey = location.pathname.split("/").slice(0, 3).join("/");
  const ctx = {
    me, setMe, refreshMe, meta, setTitle, unread, setUnread, openChatId, setOpenChatId, base,
    startCall: (peer) => callRef.current?.start(peer),
  };

  return (
    <SessionCtx.Provider value={ctx}>
      <div className="app-shell">
        <aside className="app-side">
          <Logo />
          {area === "admin" && <div className="nav-label">Управление</div>}
          <nav>
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={`nav-item ${isActive(n) ? "active" : ""}`}>
                {isActive(n) && <motion.span layoutId="side-pill" className="nav-pill" transition={spring} />}
                <Icon name={n.icon} /><span>{n.label}</span>{n.badge && <Badge count={unread[n.badge]} />}
              </NavLink>
            ))}
          </nav>
          <div className="side-user">
            <Avatar name={me.full_name} path={me.avatar_path} />
            <div className="txt"><b>{me.full_name} {me.is_verified && <Verified />}</b><span>{ROLES[me.role].title}</span></div>
            <Button variant="ghost" icon="logout" onClick={auth.logout} title="Выйти" aria-label="Выйти" />
          </div>
        </aside>

        <div className="app-main">
          <header className="app-top">
            <AnimatePresence mode="wait">
              <motion.h1 key={title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                {title}
              </motion.h1>
            </AnimatePresence>
            <span className="spacer" />
            <AnimatePresence>
              {!connected && (
                <motion.span className="conn" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                  <Icon name="wifioff" size="sm" />Нет связи…
                </motion.span>
              )}
            </AnimatePresence>
            <FontToggle />
            {area === "app" && <NavLink to="/app/profile" aria-label="Профиль"><Avatar name={me.full_name} path={me.avatar_path} size="sm" /></NavLink>}
          </header>
          <main className="app-content" style={area === "admin" ? { maxWidth: 1320 } : undefined}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={pageKey} className="page" variants={pageVariants} initial="initial" animate="enter" exit="exit">
                {outlet}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      <nav className="bottom-nav" style={{ "--n": NAV.length }}>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={isActive(n) ? "active" : ""}>
            {isActive(n) && <motion.span layoutId="bottom-dot" className="nav-dot" transition={spring} />}
            <motion.span animate={{ y: isActive(n) ? -2 : 0, scale: isActive(n) ? 1.1 : 1 }} transition={spring} style={{ display: "grid" }}>
              <Icon name={n.icon} />
            </motion.span>
            <span className="lbl">{n.short || n.label}</span>
            {n.badge && <Badge count={unread[n.badge]} />}
          </NavLink>
        ))}
      </nav>

      <CallLayer ref={callRef} />
    </SessionCtx.Provider>
  );
}
