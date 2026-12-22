// Кошелёк помощника: баланс, сейф, вывод денег, история
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { CountUp, Item, Stagger } from "../../components/motion";
import { Alert, Button, Field, InputIcon, SkeletonList, StatusPill, Tile } from "../../components/ui";
import { api } from "../../lib/api";
import { PAY_STATUSES, PAYOUT_STATUSES } from "../../lib/constants";
import { fmtDate, money } from "../../lib/format";

export default function Wallet() {
  usePageTitle("Кошелёк");
  const { me } = useSession();
  const { toast } = useFeedback();
  const [w, setW] = useState(null);
  const [amount, setAmount] = useState("");
  const [dest, setDest] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api("/api/wallet").then((x) => { setW(x); setAmount(Math.floor(+x.available) || ""); }).catch((e) => toast(e.message, { type: "error" }));
  useEffect(() => { if (me.role === "helper") load(); }, []);
  if (me.role !== "helper") return <Navigate to="/app" replace />;
  if (!w) return <SkeletonList count={2} />;

  const cur = w.currency;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/wallet/payouts", { method: "POST", body: { amount: +amount, destination: dest.trim() } });
      toast("Заявка отправлена администратору", { type: "ok" }); setDest(""); load();
    } catch (ex) { toast(ex.message, { type: "error" }); }
    finally { setBusy(false); }
  };

  return (
    <Stagger gap={0.08}>
      <Item className="wallet-hero">
        <div><span>Доступно для вывода</span><b><CountUp value={+w.available} /> {cur}</b></div>
        <div className="sub"><span>В сейфе (ждёт подтверждения)</span><b><CountUp value={+w.held} /> {cur}</b></div>
        <div className="sub"><span>Получено наличными</span><b><CountUp value={+w.cash_received} /> {cur}</b></div>
      </Item>
      <Item><Alert type="info" icon="lock" style={{ marginTop: 16 }}>Деньги за просьбу хранятся на сайте, пока заказчик не подтвердит выполнение. Потом они появляются здесь, и их можно вывести на карту.</Alert></Item>

      <Item as="form" className="card" onSubmit={submit}>
        <div className="card-title"><Tile icon="cash" color="green" /><h3>Вывести деньги</h3></div>
        <div className="form-row">
          <Field label={`Сумма, ${cur}`}><input className="input" type="number" min="1" step="1" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Номер карты или кошелька"><InputIcon icon="card" inputMode="numeric" placeholder="Номер карты или телефон кошелька" value={dest} onChange={(e) => setDest(e.target.value)} /></Field>
        </div>
        <Button type="submit" size="lg" icon="send" disabled={!(+w.available > 0)} loading={busy}>Отправить заявку</Button>
        <p className="small muted" style={{ marginTop: 10 }}>Администратор переведёт деньги вручную и пришлёт уведомление.</p>
      </Item>

      {w.payouts.length > 0 && (
        <Item className="card">
          <div className="card-title"><Tile icon="list" color="slate" /><h3>Заявки на вывод</h3></div>
          <div className="table-wrap"><table><tbody>
            {w.payouts.map((p, i) => (
              <motion.tr key={p.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
                <td>{fmtDate(p.created_at)}</td><td><b>{money(p.amount, cur)}</b></td><td className="muted">{p.destination}</td>
                <td><StatusPill label={PAYOUT_STATUSES[p.status][0]} tone={PAYOUT_STATUSES[p.status][1]} /></td>
              </motion.tr>
            ))}
          </tbody></table></div>
        </Item>
      )}

      <Item className="card">
        <div className="card-title"><Tile icon="chart" color="blue" /><h3>История</h3></div>
        {w.history.length ? (
          <div className="table-wrap"><table><tbody>
            {w.history.map((p, i) => (
              <motion.tr key={p.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
                <td>{p.task_title}</td><td><b>{money(p.amount, cur)}</b></td>
                <td><Icon name={p.method === "card" ? "card" : "cash"} size="sm" /></td>
                <td className="small">{PAY_STATUSES[p.status]?.[0] || p.status}</td>
                <td className="small muted">{fmtDate(p.updated_at)}</td>
              </motion.tr>
            ))}
          </tbody></table></div>
        ) : <p className="muted">Пока пусто. Здесь появятся оплаты за ваши добрые дела.</p>}
      </Item>
    </Stagger>
  );
}
