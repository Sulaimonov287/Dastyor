// Админ: жалобы и споры — решение по замороженным деньгам, статус, заявление для милиции
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { softSpring } from "../../components/motion";
import { Button, Empty, SkeletonList, StatusPill } from "../../components/ui";
import { api } from "../../lib/api";
import { COMPLAINT_REASONS, COMPLAINT_STATUSES } from "../../lib/constants";
import { fmtDate, money } from "../../lib/format";
import { printComplaintReport } from "../../lib/report";

function ComplaintCard({ c, i, currency, onSaved }) {
  const { toast, confirm } = useFeedback();
  const [note, setNote] = useState(c.admin_note || "");
  const [busy, setBusy] = useState(null);
  const [label, tone] = COMPLAINT_STATUSES[c.status] || [c.status, "open"];

  const act = async (key, body) => {
    if (body.payment_action) {
      const ok = await confirm(body.payment_action === "release"
        ? { title: "Отдать деньги помощнику?", text: `${money(c.disputed_amount, currency)} перейдут помощнику.`, ok: "Отдать", icon: "cash" }
        : { title: "Вернуть деньги заказчику?", text: `${money(c.disputed_amount, currency)} вернутся заказчику.`, ok: "Вернуть", icon: "undo" });
      if (!ok) return;
      body.status = "resolved";
    }
    setBusy(key);
    try { await api(`/api/admin/complaints/${c.id}`, { method: "PATCH", body: { admin_note: note.trim() || null, ...body } }); toast("Сохранено", { type: "ok" }); onSaved(); }
    catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(null); }
  };

  return (
    <motion.div layout className="card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { ...softSpring, delay: Math.min(i, 8) * 0.05 } }}>
      <div className="task-head"><h3>№{c.id} · {COMPLAINT_REASONS[c.reason] || c.reason}</h3><StatusPill label={label} tone={tone} /></div>
      <div className="meta">
        <span><Icon name="calendar" size="sm" />{fmtDate(c.created_at)}</span>
        <span><Icon name="user" size="sm" />От: <b style={{ color: "var(--ink)" }}>{c.author_name}</b>&nbsp;{c.author_phone}</span>
        {c.against_name && <span><Icon name="alert" size="sm" />На: <b style={{ color: "var(--ink)" }}>{c.against_name}</b>&nbsp;{c.against_phone}</span>}
        {c.task_title && <span><Icon name="list" size="sm" />{c.task_title}</span>}
      </div>
      <p className="desc">{c.description}</p>
      <AnimatePresence>
        {c.disputed_payment_id && (
          <motion.div className="escrow escrow-disputed" exit={{ opacity: 0, height: 0 }}>
            <Icon name="lock" /><span>Заморожено {money(c.disputed_amount, currency)}. Решите, кому отдать деньги.</span>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="field">
        <textarea className="input" placeholder="Комментарий для заявителя (увидит в уведомлении)" style={{ minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="toolbar" style={{ margin: 0 }}>
        {c.disputed_payment_id && (
          <>
            <Button size="sm" icon="check" loading={busy === "rel"} onClick={() => act("rel", { payment_action: "release" })}>Отдать деньги помощнику</Button>
            <Button size="sm" variant="accent" icon="undo" loading={busy === "ref"} onClick={() => act("ref", { payment_action: "refund" })}>Вернуть заказчику</Button>
          </>
        )}
        <Button size="sm" variant="light" loading={busy === "in_review"} onClick={() => act("in_review", { status: "in_review" })}>На рассмотрении</Button>
        <Button size="sm" variant="light" icon="check" loading={busy === "resolved"} onClick={() => act("resolved", { status: "resolved" })}>Решена</Button>
        <Button size="sm" variant="danger" icon="shield" loading={busy === "police"} onClick={() => act("police", { status: "police" })}>Передана в милицию</Button>
        <Button size="sm" variant="ghost" icon="list" onClick={() => printComplaintReport(c.id).catch((e) => toast(e.message, { type: "error" }))}>Заявление</Button>
      </div>
    </motion.div>
  );
}

export default function Complaints() {
  usePageTitle("Жалобы и споры");
  const { meta } = useSession();
  const { toast } = useFeedback();
  const [list, setList] = useState(null);
  const load = () => api("/api/admin/complaints").then(setList).catch((e) => toast(e.message, { type: "error" }));
  useEffect(() => { load(); }, []);

  if (!list) return <SkeletonList count={2} />;
  if (!list.length) return <Empty icon="shield" title="Жалоб нет" />;
  return <div className="task-list">{list.map((c, i) => <ComplaintCard key={c.id} c={c} i={i} currency={meta.currency} onSaved={load} />)}</div>;
}
