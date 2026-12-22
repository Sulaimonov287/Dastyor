// Главная кабинета: просьбы (для помощника — новые и мои задания)
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { softSpring } from "../../components/motion";
import { Alert, Button, Empty, LevelBadge, Segmented, SkeletonList, Stars, StatusPill, Tile, Verified } from "../../components/ui";
import { api } from "../../lib/api";
import { CATEGORIES } from "../../lib/constants";
import { firstName, fmtDate, greeting } from "../../lib/format";
import { useRealtime } from "../../lib/realtime";
import { ComplaintModal, HelperModal, PayModal, ReviewModal, useOpenChat } from "./modals";

const PAID = ["held", "released", "disputed", "paid", "confirmed"];
const needsPayment = (t) => +t.reward > 0 && t.helper_id && !PAID.includes(t.payment_status);
const isActive = (t) => ["open", "assigned"].includes(t.status) ||
  (t.status === "done" && (needsPayment(t) || ["held", "disputed"].includes(t.payment_status) || (t.helper_id && !t.my_review_rating)));

function EscrowBox({ t, isHelper, currency }) {
  if (!(+t.reward > 0)) return null;
  const sum = `${(+t.reward).toFixed(0)} ${currency}`;
  const box = {
    held: ["held", "lock", isHelper
      ? `Оплата гарантирована: ${sum} уже на сайте. Деньги поступят вам после того, как заказчик подтвердит выполнение.`
      : `${sum} хранятся на сайте в сейфе. Помощник получит их только после того, как вы подтвердите выполнение.`],
    disputed: ["disputed", "alert", `Открыт спор. ${sum} заморожены до решения администратора.`],
    released: ["released", "check", `${sum} переданы помощнику.`],
    paid: ["info", "cash", "Наличные переданы — ждём подтверждения помощника."],
    confirmed: ["released", "check", "Оплата наличными получена."],
    refunded: ["released", "undo", "Деньги возвращены заказчику."],
  }[t.payment_status];
  if (!box) return null;
  return (
    <motion.div className={`escrow escrow-${box[0]}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
      {box[0] === "held"
        ? <motion.span animate={{ rotate: [0, -10, 10, 0] }} transition={{ duration: 0.6, repeat: Infinity, repeatDelay: 4 }} style={{ display: "grid" }}><Icon name={box[1]} /></motion.span>
        : <Icon name={box[1]} />}
      <span>{box[2]}</span>
    </motion.div>
  );
}

function TaskCard({ t, i = 0, me, currency, onAct, busy }) {
  const cat = CATEGORIES[t.category] || CATEGORIES.other;
  const isHelper = me.role === "helper";
  const mineAuthor = t.author_id === me.id, mineHelper = t.helper_id === me.id;
  const paid = +t.reward > 0;
  const acts = [];
  const a = (act, label, icon, variant = "light") => acts.push({ act, label, icon, variant });

  if (isHelper) {
    if (t.status === "open") { a("ask", "Задать вопрос", "chat"); a("take", "Я помогу", "heart", "primary"); }
    if (mineHelper && t.status === "assigned") { a("release", "Отказаться", "undo", "ghost"); a("chat", "Чат", "chat"); a("call", "Видеозвонок", "video"); a("done", "Выполнено", "check", "primary"); }
    if (mineHelper && t.status === "done") {
      a("chat", "Чат", "chat");
      if (t.payment_status === "paid" && t.payment_used_method === "cash") a("confirmCash", "Деньги получены", "cash", "accent");
    }
  } else if (mineAuthor) {
    if (["open", "assigned"].includes(t.status)) a("cancel", "Отменить", "x", "ghost");
    if (t.status === "open") a("findHelper", "Выбрать помощника", "star");
    if (t.status === "assigned") { a("call", "Видеозвонок", "video"); a("chat", "Написать", "chat"); }
    if (t.status === "done") a("chat", "Чат", "chat");
    if (paid && !PAID.includes(t.payment_status) && t.status !== "cancelled") a("pay", "Оплатить", "card", "accent");
    if (t.payment_status === "held" && ["assigned", "done"].includes(t.status)) a("releaseMoney", "Работа выполнена — перевести деньги", "check", "primary");
    if (t.status === "done" && t.helper_id && !t.my_review_rating) a("review", "Оставить отзыв", "star", t.payment_status === "held" ? "light" : "primary");
  }
  const canComplain = (mineAuthor || mineHelper) && t.helper_id && ["assigned", "done"].includes(t.status);
  const card = (t.payment_used_method || t.payment_method) === "card";

  return (
    <motion.article layout className={`task s-${t.status}`}
      initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { ...softSpring, delay: Math.min(i, 6) * 0.05 } }} exit={{ opacity: 0, x: -40, scale: 0.96 }}
      transition={softSpring}>
      <Tile icon={cat.icon} color={cat.color} size="lg" />
      <div style={{ minWidth: 0 }}>
        <div className="task-head"><h3>{t.title}</h3><StatusPill status={t.status} /></div>
        <div className="meta">
          <span>{cat.title}</span>
          {t.city && <span><Icon name="pin" size="sm" />{t.city}</span>}
          <span><Icon name="calendar" size="sm" />{t.scheduled_at ? fmtDate(t.scheduled_at) : "Как можно скорее"}</span>
          {isHelper && <span><Icon name="user" size="sm" />{t.author_name}</span>}
          {t.relative_name && <span><Icon name="users" size="sm" />Для: {t.relative_name}{t.relative_relation && ` (${t.relative_relation})`}</span>}
        </div>
        {!isHelper && t.helper_name && (
          <div className="meta" style={{ marginTop: -4 }}>
            <button className="link-btn helper-mini" onClick={() => onAct("helperProfile", t)} style={{ color: "inherit" }}>
              <Icon name="heart" size="sm" /><b style={{ color: "var(--ink)" }}>{t.helper_name}</b>{t.helper_verified && <Verified />}
              <LevelBadge level={t.helper_level} />
              {t.helper_reviews_count > 0 && <><Stars value={t.helper_rating} /> {(+t.helper_rating).toFixed(1)}</>}
            </button>
          </div>
        )}
        {t.description && <p className="desc">{t.description}</p>}
        {t.address ? (
          <motion.div className="private-box" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <span><Icon name="home" size="sm" />{t.address}</span>
            {t.contact_phone && <span><Icon name="call" size="sm" /><a href={`tel:${t.contact_phone}`}>{t.contact_phone}</a></span>}
          </motion.div>
        ) : isHelper && t.status === "open" && (
          <div className="private-box muted"><span><Icon name="eyeoff" size="sm" />Точный адрес откроется, когда вы возьмёте просьбу</span></div>
        )}
        <EscrowBox t={t} isHelper={isHelper} currency={currency} />
        {t.my_review_rating && <div className="meta">Ваша оценка: <Stars value={t.my_review_rating} /></div>}
        <div className="task-foot">
          {paid
            ? <span className="price"><Icon name={card ? "card" : "cash"} size="sm" /><b>{(+t.reward).toFixed(0)} {currency}</b> {card ? "картой" : "наличными"}</span>
            : <span className="price"><Icon name="heart" size="sm" />Бесплатно · волонтёрская помощь</span>}
          {acts.length > 0 && (
            <div className="actions">
              {acts.map((x) => (
                <Button key={x.act} size="sm" variant={x.variant} icon={x.icon} loading={busy === `${x.act}:${t.id}`} onClick={() => onAct(x.act, t)}>{x.label}</Button>
              ))}
            </div>
          )}
        </div>
        {canComplain && (
          <div style={{ marginTop: 10, textAlign: "right" }}>
            <button className="link-btn" onClick={() => onAct("complain", t)}><Icon name="alert" size="sm" />Пожаловаться / открыть спор</button>
          </div>
        )}
      </div>
    </motion.article>
  );
}

export default function Home() {
  usePageTitle("Главная");
  const { me, meta, startCall } = useSession();
  const { toast, confirm } = useFeedback();
  const navigate = useNavigate();
  const openChat = useOpenChat();
  const isHelper = me.role === "helper";
  const [params, setParams] = useSearchParams();
  const tabs = isHelper
    ? [{ id: "open", label: "Новые просьбы", icon: "grid" }, { id: "assigned", label: "Мои задания", icon: "list" }]
    : [{ id: "active", label: "Активные", icon: "clock" }, { id: "history", label: "Завершённые", icon: "check" }];
  const tab = tabs.some((x) => x.id === params.get("tab")) ? params.get("tab") : tabs[0].id;
  const setTab = (id) => setParams({ tab: id }, { replace: true });

  const [allCities, setAllCities] = useState(false);
  const [tasks, setTasks] = useState(null);
  const [busy, setBusy] = useState(null);
  const [modal, setModal] = useState({});
  const currency = meta.currency;

  const load = useCallback(async () => {
    let list;
    if (isHelper) {
      const q = tab === "open" ? `scope=open${allCities || !me.city ? "" : "&city=" + encodeURIComponent(me.city)}` : "scope=assigned";
      list = await api("/api/tasks?" + q);
    } else {
      list = (await api("/api/tasks?scope=mine")).filter((t) => (tab === "active" ? isActive(t) : !isActive(t)));
    }
    setTasks(list);
  }, [tab, allCities, me.city, isHelper]);

  useEffect(() => { setTasks(null); load().catch((e) => { toast(e.message, { type: "error" }); setTasks([]); }); }, [load]);
  useRealtime("notification", (e) => {
    const k = e.notification.kind;
    if (k.startsWith("task.") || k.startsWith("payment.") || k.startsWith("review.")) load().catch(() => {});
  });

  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast(e.message, { type: "error" }); } finally { setBusy(null); }
  };

  const onAct = async (act, t) => {
    const id = t.id;
    const otherId = isHelper ? t.author_id : t.helper_id;
    const otherName = isHelper ? t.author_name : t.helper_name;
    const key = `${act}:${id}`;
    switch (act) {
      case "take":
        if (!(await confirm({ title: "Вы точно поможете?", text: `«${t.title}»`, ok: "Да, помогу", icon: "heart" }))) return;
        return run(key, async () => {
          await api(`/api/tasks/${id}/take`, { method: "POST" });
          toast("Адрес и телефон теперь видны во вкладке «Мои задания».", { type: "ok", title: "Просьба ваша!" });
          setTab("assigned");
        });
      case "ask": return openChat(t.author_id, id);
      case "chat": return openChat(otherId, id);
      case "call": return startCall({ id: otherId, full_name: otherName });
      case "done":
        if (!(await confirm({ title: "Вы всё выполнили?", text: "Заказчик получит уведомление.", ok: "Да, выполнено", icon: "check" }))) return;
        return run(key, async () => {
          await api(`/api/tasks/${id}/done`, { method: "POST" });
          toast(t.payment_status === "held" ? "Заказчик проверит работу и переведёт деньги из сейфа." : "Спасибо за доброе дело!", { type: "ok", title: "Отмечено как выполненное" });
          await load();
        });
      case "release":
        if (!(await confirm({ title: "Отказаться от просьбы?", text: "Её смогут взять другие помощники.", ok: "Отказаться", danger: true }))) return;
        return run(key, async () => { await api(`/api/tasks/${id}/release`, { method: "POST" }); await load(); });
      case "cancel":
        if (!(await confirm({ title: "Отменить просьбу?", text: t.payment_status === "held" ? "Деньги из сейфа вернутся вам на карту." : "", ok: "Отменить", cancel: "Не отменять", danger: true }))) return;
        return run(key, async () => { await api(`/api/tasks/${id}/cancel`, { method: "POST" }); toast("Просьба отменена", { type: "ok" }); await load(); });
      case "confirmCash":
        return run(key, async () => { await api(`/api/payments/${t.payment_id}/confirm-cash`, { method: "POST" }); toast("Оплата подтверждена", { type: "ok" }); await load(); });
      case "releaseMoney":
        if (!(await confirm({ title: "Помощник всё сделал?", text: `${(+t.reward).toFixed(0)} ${currency} будут переведены помощнику ${t.helper_name}.\nОтменить это будет нельзя.`, ok: "Да, перевести", icon: "cash" }))) return;
        return run(key, async () => {
          await api(`/api/payments/${t.payment_id}/release`, { method: "POST" });
          toast("Деньги переданы помощнику. Пожалуйста, оставьте отзыв.", { type: "ok", title: "Спасибо!" });
          await load();
          setModal({ review: { ...t, status: "done" } });
        });
      case "pay": return setModal({ pay: t });
      case "review": return setModal({ review: t });
      case "complain": return setModal({ complain: t });
      case "helperProfile": return setModal({ helper: t.helper_id });
      case "findHelper": return navigate("/app/helpers");
    }
  };

  let verifyNote = null;
  if (!me.is_verified && (isHelper || !me.has_passport_photo)) {
    verifyNote = me.has_passport_photo && me.has_passport_selfie
      ? <Alert type="info" icon="clock">Ваши документы на проверке у администратора. После проверки появится значок «Проверен».</Alert>
      : <Alert type="warn" icon="idcard">Загрузите фото паспорта и селфи с паспортом в <Link to="/app/profile">профиле</Link>, чтобы получить значок «Проверен».{isHelper && meta.require_verified_helpers && " Брать просьбы можно только после проверки."}</Alert>;
  }

  const empty = isHelper
    ? tab === "open" ? <Empty icon="sun" title="Новых просьб пока нет" text="Мы пришлём уведомление, как только кто-то попросит о помощи." />
      : <Empty icon="list" title="Вы ещё не взяли ни одной просьбы" text="Откройте «Новые просьбы» и выберите, кому помочь." />
    : tab === "active" ? <Empty icon="heart" title="Активных просьб нет" text="Нажмите зелёную кнопку выше, чтобы попросить помощь." />
      : <Empty icon="check" title="Здесь появятся выполненные просьбы" />;

  return (
    <>
      <motion.div className="welcome" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <div>
          <h2>{greeting()}, {firstName(me.full_name)}! <motion.span style={{ display: "inline-block", originX: 0.7, originY: 0.7 }} animate={{ rotate: [0, 18, -8, 18, 0] }} transition={{ duration: 1.4, delay: 0.5 }}>👋</motion.span></h2>
          <p>{isHelper ? "Спасибо, что помогаете людям рядом с вами." : "Чем мы можем помочь сегодня?"}</p>
        </div>
      </motion.div>
      {verifyNote}
      {!isHelper && (
        <motion.button className="big-action" onClick={() => navigate("/app/new")}
          initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.08 }}
          whileHover={{ y: -3, scale: 1.01 }} whileTap={{ scale: 0.98 }}>
          <motion.span className="plus" animate={{ rotate: [0, 90, 90, 0] }} transition={{ duration: 1.2, delay: 0.8, repeat: Infinity, repeatDelay: 6 }}><Icon name="plus" /></motion.span>
          <span><b>Попросить помощь</b><small>{me.role === "relative" ? "Для мамы, папы, бабушки, дедушки" : "Продукты, лекарства, уборка, прогулка"}</small></span>
          <span className="arrow"><Icon name="right" size="lg" /></span>
        </motion.button>
      )}
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap" }}>
        <Segmented options={tabs} value={tab} onChange={setTab} id="home-tabs" />
        <AnimatePresence>
          {isHelper && tab === "open" && (
            <motion.label className="toggle-line" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
              <input type="checkbox" checked={allCities} onChange={(e) => setAllCities(e.target.checked)} /> Все города
            </motion.label>
          )}
        </AnimatePresence>
      </div>

      {tasks === null ? <SkeletonList /> : (
        <motion.div className="task-list" layout>
          <AnimatePresence>
            {tasks.length === 0
              ? <motion.div key="empty" exit={{ opacity: 0 }}>{empty}</motion.div>
              : tasks.map((t, i) => <TaskCard key={t.id} i={i} t={t} me={me} currency={currency} onAct={onAct} busy={busy} />)}
          </AnimatePresence>
        </motion.div>
      )}

      <PayModal task={modal.pay} onClose={() => setModal({})} onDone={load} />
      <ReviewModal task={modal.review} onClose={() => setModal({})} onDone={load} />
      <ComplaintModal task={modal.complain} onClose={() => setModal({})} onDone={load} />
      <HelperModal helperId={modal.helper} onClose={() => setModal({})} />
    </>
  );
}
