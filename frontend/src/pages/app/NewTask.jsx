// Новая просьба: (для кого) → что нужно → детали
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { Item, Stagger } from "../../components/motion";
import { Alert, Avatar, Button, Choice, Field, InputIcon, Stepper, Tile } from "../../components/ui";
import { api } from "../../lib/api";
import { CATEGORIES } from "../../lib/constants";
import { RelativeModal } from "./modals";

const slide = {
  enter: (dir) => ({ opacity: 0, x: dir > 0 ? 50 : -50 }),
  center: { opacity: 1, x: 0, transition: { type: "spring", stiffness: 260, damping: 28 } },
  exit: (dir) => ({ opacity: 0, x: dir > 0 ? -50 : 50, transition: { duration: 0.16 } }),
};

export default function NewTask() {
  usePageTitle("Попросить помощь");
  const { me, meta } = useSession();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const isRelative = me.role === "relative";
  const steps = isRelative ? ["who", "cat", "details"] : ["cat", "details"];
  const NAMES = { who: "Для кого", cat: "Что нужно", details: "Детали" };
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const [relatives, setRelatives] = useState(isRelative ? null : []);
  const [rel, setRel] = useState(null);
  const [category, setCategory] = useState(null);
  const [relModal, setRelModal] = useState(false);
  const [paid, setPaid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({});

  const loadRel = () => api("/api/relatives").then(setRelatives).catch((e) => toast(e.message, { type: "error" }));
  useEffect(() => { if (isRelative) loadRel(); }, []);

  if (me.role === "helper") return <Navigate to="/app" replace />;

  const go = (n) => { setDir(n > i ? 1 : -1); setI(n); scrollTo({ top: 0, behavior: "smooth" }); };
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const pickCat = (id) => {
    setCategory(id);
    setF({ title: "", desc: "", when: "", city: rel?.city || me.city || "", addr: rel?.address || me.address || "", phone: rel?.phone || me.phone || "", reward: "", method: "cash" });
    setTimeout(() => go(i + 1), 180);
  };

  const submit = async (e) => {
    e.preventDefault();
    const reward = paid ? +f.reward || 0 : 0;
    if (f.title.trim().length < 3) return toast("Напишите коротко, что нужно сделать", { type: "error" });
    if (paid && reward <= 0) return toast("Укажите сумму оплаты", { type: "error" });
    setBusy(true);
    try {
      await api("/api/tasks", { method: "POST", body: {
        category, relative_id: rel?.id || null,
        title: f.title.trim(), description: f.desc.trim() || null,
        city: f.city.trim() || null, address: f.addr.trim(),
        contact_phone: f.phone.trim() || null,
        scheduled_at: f.when ? new Date(f.when).toISOString() : null,
        reward, payment_method: paid ? f.method : "cash",
      } });
      toast("Мы сообщили помощникам рядом. Вам придёт уведомление, когда кто-то откликнется.", { type: "ok", title: "Просьба отправлена" });
      navigate("/app?tab=active");
    } catch (ex) { toast(ex.message, { type: "error" }); setBusy(false); }
  };

  const s = steps[i];
  const cat = category && CATEGORIES[category];

  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <Stepper steps={steps.map((x) => NAMES[x])} current={i} />
      <AnimatePresence mode="wait" custom={dir} initial={false}>
        <motion.div key={s} custom={dir} variants={slide} initial="enter" animate="center" exit="exit">
          {s === "who" && (
            <>
              <h2>Кому нужна помощь?</h2>
              {relatives === null ? <div className="skeleton" style={{ height: 80 }} /> : relatives.length ? (
                <Stagger className="choice-grid">
                  {relatives.map((r) => (
                    <Item key={r.id}>
                      <Choice selected={rel?.id === r.id} onClick={() => { setRel(r); setTimeout(() => go(1), 180); }} style={{ width: "100%" }}>
                        <Avatar name={r.full_name} />
                        <span><b>{r.full_name}</b><span className="sub">{r.relation}{r.relation && " · "}{r.city}{r.city && ", "}{r.address}</span></span>
                      </Choice>
                    </Item>
                  ))}
                </Stagger>
              ) : <Alert type="info" icon="info">Сначала добавьте близкого человека — маму, папу, бабушку…</Alert>}
              <Button variant="outline" block icon="plus" style={{ marginTop: 14 }} onClick={() => setRelModal(true)}>Добавить близкого</Button>
            </>
          )}

          {s === "cat" && (
            <>
              <h2>С чем нужна помощь?</h2>
              <p className="muted">Нажмите на подходящий вариант.</p>
              <Stagger className="cat-pick" gap={0.04}>
                {Object.entries(CATEGORIES).map(([id, c]) => (
                  <Item key={id}>
                    <Choice check={false} selected={category === id} onClick={() => pickCat(id)} style={{ width: "100%", height: "100%" }}>
                      <Tile icon={c.icon} color={c.color} size="lg" /><b>{c.title}</b>
                    </Choice>
                  </Item>
                ))}
              </Stagger>
              {i > 0 && <Button variant="light" icon="left" style={{ marginTop: 18 }} onClick={() => go(i - 1)}>Назад</Button>}
            </>
          )}

          {s === "details" && cat && (
            <form onSubmit={submit}>
              <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 22 }}>
                <motion.span initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 15 }}>
                  <Tile icon={cat.icon} color={cat.color} size="lg" />
                </motion.span>
                <div><h2 style={{ margin: 0 }}>{cat.title}</h2>{rel && <span className="muted">Для: <b>{rel.full_name}</b></span>}</div>
              </div>
              <Field label="Что нужно сделать?" required htmlFor="t_title">
                <input className="input" id="t_title" required minLength={3} maxLength={150} placeholder={cat.example} value={f.title} onChange={set("title")} autoFocus />
              </Field>
              <Field label="Подробности" htmlFor="t_desc">
                <textarea className="input" id="t_desc" placeholder="Что купить, сколько, номер подъезда, этаж…" value={f.desc} onChange={set("desc")} />
              </Field>
              <div className="form-row">
                <Field label="Когда?" htmlFor="t_when" hint="Не заполняйте, если «как можно скорее»">
                  <input className="input" id="t_when" type="datetime-local" value={f.when} onChange={set("when")} />
                </Field>
                <Field label="Город" htmlFor="t_city"><input className="input" id="t_city" value={f.city} onChange={set("city")} /></Field>
              </div>
              <Field label="Адрес, куда прийти" required htmlFor="t_addr"
                hint={<><Icon name="eyeoff" size="sm" /> Адрес увидит только помощник, который возьмёт просьбу</>}>
                <InputIcon icon="pin" id="t_addr" required value={f.addr} onChange={set("addr")} />
              </Field>
              <Field label="Телефон для связи" htmlFor="t_phone">
                <InputIcon icon="call" id="t_phone" type="tel" value={f.phone} onChange={set("phone")} />
              </Field>
              <div className="field">
                <span className="label">Оплата помощнику</span>
                <div className="pay-options" style={{ margin: "6px 0" }}>
                  <Choice check={false} selected={!paid} onClick={() => setPaid(false)}><Tile icon="heart" color="green" size="lg" /><b>Бесплатно</b><span className="sub">Помощь волонтёра</span></Choice>
                  <Choice check={false} selected={paid} onClick={() => setPaid(true)}><Tile icon="cash" color="amber" size="lg" /><b>С оплатой</b><span className="sub">Я заплачу помощнику</span></Choice>
                </div>
              </div>
              <AnimatePresence initial={false}>
                {paid && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: "hidden" }}>
                    <div className="form-row">
                      <Field label={`Сумма, ${meta.currency}`} htmlFor="t_reward">
                        <input className="input" id="t_reward" type="number" min="1" step="1" inputMode="numeric" placeholder="50" value={f.reward} onChange={set("reward")} />
                      </Field>
                      <Field label="Как заплатите?" htmlFor="t_method">
                        <select className="input" id="t_method" value={f.method} onChange={set("method")}>
                          <option value="cash">Наличными</option><option value="card">Картой (через сейф)</option>
                        </select>
                      </Field>
                    </div>
                    {f.method === "card" && <Alert type="info" icon="lock">Деньги будут храниться на сайте и перейдут помощнику только после вашего подтверждения.</Alert>}
                  </motion.div>
                )}
              </AnimatePresence>
              <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                <Button variant="light" size="lg" icon="left" onClick={() => go(i - 1)} aria-label="Назад" />
                <Button type="submit" size="lg" style={{ flex: 1 }} iconRight="send" loading={busy}>Отправить просьбу</Button>
              </div>
            </form>
          )}
        </motion.div>
      </AnimatePresence>
      <RelativeModal open={relModal} onClose={() => setRelModal(false)} onSaved={loadRel} />
    </div>
  );
}
