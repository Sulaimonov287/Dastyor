// Админ: заявки помощников на вывод денег
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import { Alert, Button, Field, Modal, StatusPill, Tile } from "../../components/ui";
import { api } from "../../lib/api";
import { fmtDate, money } from "../../lib/format";

const PO = { pending: ["Ждёт перевода", "open"], paid: ["Отправлено", "done"], rejected: ["Отклонено", "cancelled"] };

export default function Payouts() {
  usePageTitle("Выплаты помощникам");
  const { meta } = useSession();
  const { toast, confirm } = useFeedback();
  const [list, setList] = useState(null);
  const [reject, setReject] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(null);

  const load = () => api("/api/admin/payouts").then(setList).catch((e) => toast(e.message, { type: "error" }));
  useEffect(() => { load(); }, []);

  const update = async (p, status, admin_note = null) => {
    setBusy(`${status}:${p.id}`);
    try { await api(`/api/admin/payouts/${p.id}`, { method: "PATCH", body: { status, admin_note } }); toast("Сохранено", { type: "ok" }); setReject(null); load(); }
    catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(null); }
  };
  const markPaid = async (p) => {
    if (await confirm({ title: "Деньги отправлены?", text: `${money(p.amount, meta.currency)} → ${p.destination}`, ok: "Да, отправлено", icon: "cash" })) update(p, "paid");
  };

  if (!list) return <div className="skeleton" style={{ height: 300 }} />;
  return (
    <>
      <Alert type="info" icon="info">Переведите деньги на указанную карту или кошелёк, затем нажмите «Отправлено». При отклонении деньги вернутся на баланс помощника.</Alert>
      <div className="table-wrap"><table>
        <thead><tr><th>#</th><th>Помощник</th><th>Сумма</th><th>Куда</th><th>Статус</th><th>Дата</th><th></th></tr></thead>
        <tbody>
          {list.length === 0 && <tr><td colSpan={7} className="center muted">Заявок нет</td></tr>}
          {list.map((p, i) => (
            <motion.tr key={p.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 15) * 0.02 }}>
              <td className="muted"><span className="m-only">Заявка </span>#{p.id}</td>
              <td><b>{p.full_name}</b><div className="small muted">{p.phone}</div></td>
              <td><b>{money(p.amount, meta.currency)}</b></td>
              <td>{p.destination}</td>
              <td><StatusPill label={PO[p.status][0]} tone={PO[p.status][1]} /></td>
              <td className="small">{fmtDate(p.created_at)}</td>
              <td>{p.status === "pending" ? (
                <div style={{ display: "flex", gap: 6 }}>
                  <Button size="sm" loading={busy === `paid:${p.id}`} onClick={() => markPaid(p)}>Отправлено</Button>
                  <Button size="sm" variant="ghost" onClick={() => { setReason(""); setReject(p); }}>Отклонить</Button>
                </div>
              ) : p.admin_note}</td>
            </motion.tr>
          ))}
        </tbody>
      </table></div>

      <Modal open={!!reject} onClose={() => setReject(null)} width={460}>
        {reject && (
          <>
            <Tile icon="x" color="rose" size="lg" />
            <h2 style={{ marginTop: 16 }}>Отклонить заявку №{reject.id}</h2>
            <p className="muted">{reject.full_name} · {money(reject.amount, meta.currency)}. Деньги вернутся на баланс помощника.</p>
            <Field label="Причина (увидит помощник)">
              <textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Например: неверный номер карты" autoFocus />
            </Field>
            <Button variant="danger" size="lg" block loading={busy === `rejected:${reject.id}`} onClick={() => update(reject, "rejected", reason.trim() || null)}>Отклонить</Button>
          </>
        )}
      </Modal>
    </>
  );
}
