// Сообщения: список чатов + переписка в реальном времени
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { Alert, Avatar, Badge, Button, Empty, useLockScroll, useMedia, Verified } from "../../components/ui";
import { api } from "../../lib/api";
import { fmtTime } from "../../lib/format";
import * as RT from "../../lib/realtime";

export default function Chats() {
  usePageTitle("Сообщения");
  const { id: idParam } = useParams();
  const openId = idParam ? +idParam : null;
  const navigate = useNavigate();
  const { me, setOpenChatId, setUnread, startCall, base } = useSession();
  const { toast } = useFeedback();
  const [chats, setChats] = useState(null);
  const [msgs, setMsgs] = useState(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const boxRef = useRef(null);
  const taRef = useRef(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef(null);

  const current = chats?.find((c) => c.id === openId) || null;
  // На телефоне открытый чат — на весь экран, как в мессенджере
  const phone = useMedia("(max-width: 900px)");
  const full = phone && !!openId;
  useLockScroll(full);
  useVisibleViewport(full);

  const loadChats = () => api("/api/chats").then(setChats).catch((e) => { toast(e.message, { type: "error" }); setChats([]); });
  useEffect(() => { loadChats(); }, []);

  // Открыли чат: грузим сообщения, отмечаем прочитанным
  useEffect(() => {
    setOpenChatId(openId);
    setMsgs(null); setTyping(false); setText("");
    if (!openId) return () => setOpenChatId(null);
    api(`/api/chats/${openId}/messages`).then(setMsgs).catch((e) => { toast(e.message, { type: "error" }); setMsgs([]); });
    RT.send({ type: "chat.read", conversation_id: openId });
    if (chats && !chats.some((c) => c.id === openId)) loadChats();
    return () => setOpenChatId(null);
  }, [openId]);

  // Сбрасываем счётчик непрочитанных у открытого чата
  useEffect(() => {
    if (!current?.unread) return;
    const n = +current.unread;
    setUnread((u) => ({ ...u, chats: Math.max(0, u.chats - n) }));
    setChats((l) => l.map((c) => (c.id === current.id ? { ...c, unread: 0 } : c)));
  }, [current?.id, current?.unread]);

  useEffect(() => {
    const b = boxRef.current;
    if (b) b.scrollTo({ top: b.scrollHeight, behavior: "smooth" });
  }, [msgs?.length, typing]);

  RT.useRealtime("chat.message", (e) => {
    const m = e.message;
    const inOpen = m.conversation_id === openId;
    if (inOpen) {
      setMsgs((list) => {
        if (!list) return list;
        if (e.client_id && list.some((x) => x.client_id === e.client_id)) return list.map((x) => (x.client_id === e.client_id ? m : x));
        if (list.some((x) => x.id === m.id)) return list;
        return [...list, m];
      });
      setTyping(false);
      if (m.sender_id !== me.id && document.visibilityState === "visible") RT.send({ type: "chat.read", conversation_id: m.conversation_id });
    }
    setChats((l) => {
      if (!l) return l;
      const c = l.find((x) => x.id === m.conversation_id);
      if (!c) { loadChats(); return l; }
      const upd = { ...c, last_body: m.body, last_sender_id: m.sender_id, unread: !inOpen && m.sender_id !== me.id ? +c.unread + 1 : c.unread };
      return [upd, ...l.filter((x) => x !== c)];
    });
  });
  RT.useRealtime("chat.typing", (e) => {
    if (e.conversation_id !== openId) return;
    setTyping(true);
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => setTyping(false), 3500);
  });
  RT.useRealtime("chat.read", (e) => {
    if (e.conversation_id !== openId) return;
    setMsgs((l) => l && l.map((m) => (m.sender_id === me.id && !m.read_at && !m.pending ? { ...m, read_at: new Date().toISOString() } : m)));
  });
  RT.useRealtime("presence", (e) => {
    setChats((l) => l && l.map((c) => (c.other_id === e.user_id ? { ...c, other_online: e.online } : c)));
  });

  const send = (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || !openId) return;
    const cid = "c" + Date.now();
    setMsgs((l) => [...(l || []), { id: cid, client_id: cid, pending: true, sender_id: me.id, body, created_at: new Date().toISOString() }]);
    RT.send({ type: "chat.send", conversation_id: openId, body, client_id: cid });
    setText(""); taRef.current?.focus();
  };
  const onInput = (e) => {
    setText(e.target.value);
    if (Date.now() - lastTyping.current > 2500) { RT.send({ type: "chat.typing", conversation_id: openId }); lastTyping.current = Date.now(); }
  };

  const view = (
    <div className={`chat-layout ${openId ? "open" : ""} ${full ? "full" : ""}`}>
      <div className="chat-list">
        <div className="chat-list-head">Все чаты</div>
        {chats === null ? (
          <div style={{ padding: 14, display: "grid", gap: 10 }}>{[0, 1, 2].map((k) => <div key={k} className="skeleton" style={{ height: 56 }} />)}</div>
        ) : chats.length === 0 ? (
          <div style={{ padding: 20 }} className="muted small">Чаты появятся, когда помощник возьмёт вашу просьбу.</div>
        ) : (
          <motion.div layout>
            {chats.map((c) => (
              <motion.div layout key={c.id} className={`chat-item ${c.id === openId ? "active" : ""}`} onClick={() => navigate(`${base}/chats/${c.id}`)}
                whileHover={{ x: 3 }} transition={{ type: "spring", stiffness: 400, damping: 30 }}>
                <Avatar name={c.other_name} path={c.other_avatar} online={!!c.other_online} />
                <div className="txt">
                  <b>{c.other_name} {c.other_verified && <Verified />}</b>
                  <span>{c.last_body ? (c.last_sender_id === me.id ? "Вы: " : "") + c.last_body : "Нет сообщений"}</span>
                </div>
                <Badge count={+c.unread} />
              </motion.div>
            ))}
          </motion.div>
        )}
      </div>

      <div className="chat-pane">
        {!openId ? (
          <div style={{ margin: "auto", padding: 20 }}><Empty icon="chat" title="Выберите собеседника" text="Здесь появится переписка." /></div>
        ) : chats && !current ? (
          <div style={{ margin: 20 }}><Alert type="error" icon="alert">Чат не найден</Alert></div>
        ) : (
          <>
            <div className="chat-head">
              <Button variant="ghost" icon="left" onClick={() => navigate(`${base}/chats`)} aria-label="Назад" />
              {current && <Avatar name={current.other_name} path={current.other_avatar} online={!!current.other_online} />}
              <div className="who">
                <b>{current?.other_name} {current?.other_verified && <Verified />}</b>
                <AnimatePresence mode="wait">
                  <motion.span key={typing ? "t" : current?.other_online ? "on" : "off"} className="small muted" style={{ display: "block", color: typing ? "var(--brand)" : undefined }}
                    initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
                    {typing ? <>печатает<span className="typing-dots"><span /><span /><span /></span></> : current?.other_online ? "в сети" : "не в сети"}
                  </motion.span>
                </AnimatePresence>
              </div>
              {current && (
                <Button size="sm" icon="video" onClick={() => startCall({ id: current.other_id, full_name: current.other_name })}>
                  <span className="lbl">Видеозвонок</span>
                </Button>
              )}
            </div>
            <div className="chat-msgs" ref={boxRef}>
              {msgs === null ? (
                <div style={{ display: "grid", gap: 10 }}>
                  <div className="skeleton" style={{ height: 40, width: "50%" }} />
                  <div className="skeleton" style={{ height: 40, width: "40%", justifySelf: "end" }} />
                </div>
              ) : msgs.length === 0 ? (
                <div className="muted small center" style={{ margin: "auto" }}>Напишите первое сообщение</div>
              ) : (
                <AnimatePresence initial={false}>
                  {msgs.map((m) => {
                    const mine = m.sender_id === me.id;
                    return (
                      <motion.div key={m.client_id || m.id} layout="position" className={`msg ${mine ? "mine" : ""}`} style={{ animation: "none" }}
                        initial={{ opacity: 0, y: 14, scale: 0.92, x: mine ? 20 : -20 }} animate={{ opacity: m.pending ? 0.7 : 1, y: 0, scale: 1, x: 0 }}
                        transition={{ type: "spring", stiffness: 420, damping: 30 }}>
                        {m.body}
                        <time>{fmtTime(m.created_at)}{mine && (m.pending ? " ·" : m.read_at ? " ✓✓" : " ✓")}</time>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>
            <form className="chat-input" onSubmit={send}>
              <textarea ref={taRef} className="input" rows={1} placeholder="Напишите сообщение…" maxLength={4000} value={text} onChange={onInput}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
              <motion.span animate={{ scale: text.trim() ? 1 : 0.9, opacity: text.trim() ? 1 : 0.6 }} style={{ display: "grid" }}>
                <Button type="submit" icon="send" aria-label="Отправить" />
              </motion.span>
            </form>
          </>
        )}
      </div>
    </div>
  );
  return full ? createPortal(view, document.body) : view;
}

/** Видимая часть экрана в CSS-переменных: в Safari её меняют панели браузера и клавиатура */
function useVisibleViewport(on) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    const vv = window.visualViewport;
    const upd = () => {
      root.style.setProperty("--vvh", `${vv ? vv.height : window.innerHeight}px`);
      root.style.setProperty("--vvt", `${vv ? vv.offsetTop : 0}px`);
    };
    upd();
    vv?.addEventListener("resize", upd); vv?.addEventListener("scroll", upd);
    window.addEventListener("resize", upd);
    return () => {
      vv?.removeEventListener("resize", upd); vv?.removeEventListener("scroll", upd);
      window.removeEventListener("resize", upd);
      root.style.removeProperty("--vvh"); root.style.removeProperty("--vvt");
    };
  }, [on]);
}
