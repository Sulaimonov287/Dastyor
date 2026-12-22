// Модальные окна кабинета: оплата, отзыв, жалоба, близкий человек, профиль помощника
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { Item, Stagger, spring } from "../../components/motion";
import { Alert, Avatar, Button, Choice, Field, LevelBadge, Modal, Stars, Tile, Verified } from "../../components/ui";
import { api } from "../../lib/api";
import { CATEGORIES } from "../../lib/constants";
import { fmtDate } from "../../lib/format";
import { printComplaintReport } from "../../lib/report";

/** Открыть (или создать) чат с человеком */
export function useOpenChat() {
  const navigate = useNavigate();
  const { toast } = useFeedback();
  return async (userId, taskId) => {
    try {
      const conv = await api("/api/chats", { method: "POST", body: { user_id: userId, task_id: taskId || null } });
      navigate(`/app/chats/${conv.id}`);
    } catch (e) { toast(e.message, { type: "error" }); }
  };
}

/** Красная плашка «Вам угрожает опасность? Звоните в милицию» */
export function SosBox() {
  const { meta } = useSession();
  const police = meta.emergency?.police || "102", unified = meta.emergency?.unified || "112";
  return (
    <motion.div className="sos" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
      <motion.span animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 1.6, repeat: Infinity }} style={{ display: "grid" }}>
        <Tile icon="alert" color="rose" />
      </motion.span>
      <div><b>Вам угрожает опасность?</b>Сразу звоните в милицию</div>
      <div className="nums"><a href={`tel:${police}`}><Icon name="call" size="sm" /> {police}</a><a href={`tel:${unified}`}>{unified}</a></div>
    </motion.div>
  );
}

// ---------- Оплата ----------
export function PayModal({ task, onClose, onDone }) {
  const { meta } = useSession();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(null);
  const t = task;
  const cashOk = t && ["assigned", "done"].includes(t.status) && t.helper_id;

  const pay = async (method) => {
    setBusy(method);
    try {
      const r = await api("/api/payments", { method: "POST", body: { task_id: t.id, method } });
      if (r.redirect_url) { window.location.href = r.redirect_url; return; }
      onClose();
      toast("Помощник получит уведомление и подтвердит получение.", { type: "ok", title: "Оплата наличными отмечена" });
      onDone?.();
    } catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(null); }
  };

  return (
    <Modal open={!!t} onClose={onClose}>
      {t && (
        <>
          <Tile icon="lock" color="green" size="lg" />
          <h2 style={{ marginTop: 16 }}>Оплата помощи</h2>
          <p className="muted">«{t.title}»{t.helper_name && <> · помощник <b>{t.helper_name}</b></>}</p>
          <motion.div className="amount" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring}>
            {(+t.reward).toFixed(0)} {meta.currency}
          </motion.div>
          <div className="pay-options">
            <Choice check={false} onClick={() => pay("card")} disabled={!!busy}>
              <Tile icon="card" color="blue" size="lg" /><b>Картой — безопасно</b><span className="sub">{busy === "card" ? "Переходим к оплате…" : "Деньги хранятся на сайте до выполнения"}</span>
            </Choice>
            <Choice check={false} onClick={() => pay("cash")} disabled={!cashOk || !!busy} style={cashOk ? undefined : { opacity: 0.5 }}>
              <Tile icon="cash" color="green" size="lg" /><b>Наличными</b><span className="sub">{cashOk ? "Я отдал(а) деньги в руки" : "Когда помощник придёт"}</span>
            </Choice>
          </div>
          <p className="section-title" style={{ marginTop: 6 }}>Как работает безопасная оплата</p>
          <Stagger className="safe-explain" delay={0.15} gap={0.12}>
            <Item><Tile icon="card" color="blue" />Вы платите картой</Item>
            <Item><Tile icon="lock" color="green" />Деньги ждут в сейфе на сайте</Item>
            <Item><Tile icon="check" color="amber" />Вы подтверждаете — помощник получает</Item>
          </Stagger>
          <p className="small muted">Если работа не выполнена — откройте спор, и деньги будут заморожены до решения администратора. При отмене просьбы деньги вернутся.</p>
          {meta.payment_provider === "mock" && <Alert type="info" icon="info">Тестовый режим: настоящие деньги не списываются.</Alert>}
        </>
      )}
    </Modal>
  );
}

// ---------- Отзыв ----------
const CAPTIONS = ["Нажмите на звёзды", "Очень плохо", "Плохо", "Нормально", "Хорошо", "Отлично!"];

export function ReviewModal({ task, onClose, onDone }) {
  const { toast } = useFeedback();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRating(0); setHover(0); setText(""); }, [task?.id]);
  const shown = hover || rating;

  const send = async () => {
    setBusy(true);
    try {
      await api(`/api/tasks/${task.id}/review`, { method: "POST", body: { rating, text: text.trim() || null } });
      onClose(); toast("Спасибо за отзыв!", { type: "ok" }); onDone?.();
    } catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={!!task} onClose={onClose}>
      {task && (
        <>
          <h2>Как всё прошло?</h2>
          <p className="muted">Оцените помощника <b>{task.helper_name}</b>. Ваш отзыв поможет другим выбрать надёжного помощника.</p>
          <div className="star-pick" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((k) => (
              <motion.button key={k} type="button" className={k <= shown ? "on" : ""} aria-label={`${k} из 5`}
                onMouseEnter={() => setHover(k)} onClick={() => setRating(k)}
                whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.85 }}
                animate={k <= rating ? { rotate: [0, -12, 12, 0], transition: { delay: k * 0.05 } } : { rotate: 0 }}>
                <Icon name="star" />
              </motion.button>
            ))}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={shown} className="star-caption" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}>
              {CAPTIONS[shown]}
            </motion.div>
          </AnimatePresence>
          <Field label="Отзыв (необязательно)" htmlFor="revText">
            <textarea className="input" id="revText" maxLength={2000} placeholder="Что понравилось? Пришёл вовремя, вежливый…" value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Button size="lg" block icon="check" disabled={!rating} loading={busy} onClick={send}>Отправить отзыв</Button>
        </>
      )}
    </Modal>
  );
}

// ---------- Жалоба / спор ----------
export function ComplaintModal({ task, onClose, onDone }) {
  const { me } = useSession();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const [reasons, setReasons] = useState([]);
  const [reason, setReason] = useState(null);
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);

  useEffect(() => {
    if (!task) return;
    setReason(null); setDesc(""); setCreated(null);
    api("/api/complaints/reasons").then(setReasons).catch(() => {});
  }, [task?.id]);

  const isHelper = me.role === "helper";
  const other = task && (isHelper ? task.author_name : task.helper_name);

  const send = async () => {
    if (!reason) return toast("Выберите, что случилось", { type: "error" });
    setBusy(true);
    try {
      const c = await api("/api/complaints", { method: "POST", body: { task_id: task.id, reason, description: desc.trim() } });
      setCreated(c); onDone?.();
    } catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(false); }
  };
  const print = (id) => printComplaintReport(id).catch((e) => toast(e.message, { type: "error" }));

  return (
    <Modal open={!!task} onClose={onClose}>
      {task && (
        <AnimatePresence mode="wait">
          {created ? (
            <motion.div key="ok" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
              <motion.div className="center" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 14 }}
                style={{ display: "grid", placeItems: "center" }}>
                <Tile icon="shield" color="green" size="lg" />
              </motion.div>
              <h2 className="center" style={{ marginTop: 16 }}>Жалоба №{created.id} принята</h2>
              <p className="center muted">Администратор разберётся и свяжется с вами. Если вас обманули, вы можете обратиться в милицию — мы подготовили заявление со всеми данными по делу.</p>
              <Button size="lg" block icon="list" onClick={() => print(created.id)}>Распечатать заявление для милиции</Button>
              <Button variant="light" block style={{ marginTop: 10 }} onClick={() => { onClose(); navigate("/app/complaints"); }}>Мои жалобы</Button>
            </motion.div>
          ) : (
            <motion.div key="form" exit={{ opacity: 0, x: -30 }}>
              <h2>Пожаловаться</h2>
              <p className="muted">Просьба «{task.title}»{other && <> · {isHelper ? "заказчик" : "помощник"} <b>{other}</b></>}</p>
              <SosBox />
              {task.payment_status === "held" && (
                <div className="escrow escrow-held"><Icon name="lock" /><span>Деньги в сейфе будут заморожены, пока администратор разбирается.</span></div>
              )}
              <span className="label">Что случилось?</span>
              <Stagger className="choice-grid" style={{ marginBottom: 16 }} gap={0.04}>
                {reasons.map((r) => (
                  <Item key={r.id}>
                    <Choice selected={reason === r.id} onClick={() => setReason(r.id)} style={{ padding: "12px 16px", width: "100%" }}><b>{r.title}</b></Choice>
                  </Item>
                ))}
              </Stagger>
              <Field label="Опишите подробно" htmlFor="cDesc" hint="Минимум 10 символов. Администратор увидит переписку в чате и данные обеих сторон.">
                <textarea className="input" id="cDesc" maxLength={5000} placeholder="Что произошло, когда, сколько денег…" value={desc} onChange={(e) => setDesc(e.target.value)} />
              </Field>
              <Button variant="danger" size="lg" block icon="send" loading={busy} onClick={send}>Отправить жалобу</Button>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </Modal>
  );
}

// ---------- Близкий человек ----------
const REL_FIELDS = ["full_name", "relation", "phone", "city", "birth_date", "address", "notes"];

export function RelativeModal({ open, relative, onClose, onSaved }) {
  const { me } = useSession();
  const { toast } = useFeedback();
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setF(Object.fromEntries(REL_FIELDS.map((k) => [k, relative?.[k] || (k === "city" ? me.city || "" : "")])));
  }, [open, relative]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() === "" ? null : v.trim()]));
    setBusy(true);
    try {
      await api(relative ? `/api/relatives/${relative.id}` : "/api/relatives", { method: relative ? "PUT" : "POST", body });
      onClose(); toast("Сохранено", { type: "ok" }); onSaved?.();
    } catch (ex) { toast(ex.message, { type: "error" }); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose}>
      <h2>{relative ? "Изменить данные" : "Добавить близкого"}</h2>
      <form onSubmit={save}>
        <Field label="Имя и фамилия" required><input className="input" required value={f.full_name || ""} onChange={set("full_name")} autoFocus /></Field>
        <div className="form-row">
          <Field label="Кем приходится">
            <input className="input" list="relList" placeholder="Мама" value={f.relation || ""} onChange={set("relation")} />
            <datalist id="relList">{["Мама", "Папа", "Бабушка", "Дедушка", "Тётя", "Дядя"].map((x) => <option key={x}>{x}</option>)}</datalist>
          </Field>
          <Field label="Телефон"><input className="input" type="tel" value={f.phone || ""} onChange={set("phone")} /></Field>
        </div>
        <div className="form-row">
          <Field label="Город"><input className="input" value={f.city || ""} onChange={set("city")} /></Field>
          <Field label="Дата рождения"><input className="input" type="date" value={f.birth_date || ""} onChange={set("birth_date")} /></Field>
        </div>
        <Field label="Адрес" required><input className="input" required value={f.address || ""} onChange={set("address")} /></Field>
        <Field label="Важно знать помощнику">
          <textarea className="input" placeholder="Плохо слышит, звонить в домофон дважды…" value={f.notes || ""} onChange={set("notes")} />
        </Field>
        <Button type="submit" size="lg" block icon="check" loading={busy}>Сохранить</Button>
      </form>
    </Modal>
  );
}

// ---------- Профиль помощника с отзывами ----------
export function HelperModal({ helperId, onClose }) {
  const { me } = useSession();
  const { toast } = useFeedback();
  const openChat = useOpenChat();
  const [h, setH] = useState(null);
  const [mine, setMine] = useState([]);
  const [taskId, setTaskId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!helperId) { setH(null); return; }
    Promise.all([
      api(`/api/helpers/${helperId}`),
      me.role === "helper" ? Promise.resolve([]) : api("/api/tasks?scope=mine").then((l) => l.filter((t) => t.status === "open")),
    ]).then(([hh, m]) => { setH(hh); setMine(m); setTaskId(m[0]?.id || ""); })
      .catch((e) => { toast(e.message, { type: "error" }); onClose(); });
  }, [helperId]);

  const invite = async () => {
    setBusy(true);
    try {
      await api(`/api/tasks/${taskId}/invite`, { method: "POST", body: { helper_id: h.id } });
      onClose(); toast(`${h.full_name} получит уведомление о вашей просьбе.`, { type: "ok", title: "Приглашение отправлено" });
    } catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(false); }
  };

  const total = h?.reviews_count || 0;
  return (
    <Modal open={!!helperId} onClose={onClose} width={620}>
      {!h ? (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="skeleton" style={{ height: 72, width: "60%" }} />
          <div className="skeleton" style={{ height: 90 }} />
          <div className="skeleton" style={{ height: 140 }} />
        </div>
      ) : (
        <Stagger gap={0.05}>
          <Item style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 16 }}>
            <Avatar name={h.full_name} path={h.avatar_path} size="lg" />
            <div>
              <h2 style={{ margin: 0 }}>{h.full_name} {h.is_verified && <Verified />}</h2>
              <div style={{ marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <LevelBadge level={h.level} />
                {h.city && <span className="muted small"><Icon name="pin" size="sm" /> {h.city}</span>}
              </div>
            </div>
          </Item>
          {h.about && <Item as="p">{h.about}</Item>}
          <Item className="kpis" style={{ gridTemplateColumns: "repeat(3,1fr)", marginBottom: 18 }}>
            <div className="kpi" style={{ display: "block" }}><b>{total ? (+h.rating).toFixed(1) : "—"}</b><span>рейтинг</span></div>
            <div className="kpi" style={{ display: "block" }}><b>{h.done_count}</b><span>выполнено</span></div>
            <div className="kpi" style={{ display: "block" }}><b>{total}</b><span>отзывов</span></div>
          </Item>
          {total > 0 && (
            <Item className="dist" style={{ marginBottom: 18 }}>
              {[5, 4, 3, 2, 1].map((k, i) => {
                const n = h.distribution[k] || 0;
                return (
                  <div className="dist-row" key={k}>
                    <span>{k} ★</span>
                    <div className="dist-bar">
                      <motion.span initial={{ width: 0 }} animate={{ width: `${(n / total) * 100}%` }} transition={{ duration: 0.7, delay: 0.2 + i * 0.07, ease: [0.2, 0.8, 0.2, 1] }} />
                    </div>
                    <span>{n}</span>
                  </div>
                );
              })}
            </Item>
          )}
          <Item className="hm-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <Button icon="chat" onClick={() => { onClose(); openChat(h.id); }}>Написать</Button>
            {mine.length > 0 && (
              <>
                <select className="input" style={{ flex: 1, minWidth: 180, minHeight: 52 }} value={taskId} onChange={(e) => setTaskId(e.target.value)}>
                  {mine.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
                <Button variant="accent" icon="send" loading={busy} onClick={invite}>Предложить просьбу</Button>
              </>
            )}
          </Item>
          <Item as="p" className="section-title" style={{ marginTop: 20 }}>Отзывы</Item>
          {h.reviews.length ? h.reviews.map((r) => (
            <Item className="review" key={r.id || r.created_at}>
              <div className="review-head"><b>{r.author_name}</b><Stars value={r.rating} /></div>
              {r.text && <div>{r.text}</div>}
              <div className="small muted">{CATEGORIES[r.category]?.title || ""} · {fmtDate(r.created_at, false)}</div>
            </Item>
          )) : <Item as="p" className="muted">Пока нет отзывов — станьте первым, кто оценит этого помощника.</Item>}
        </Stagger>
      )}
    </Modal>
  );
}
