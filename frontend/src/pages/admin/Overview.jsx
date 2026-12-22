// Админ: обзор с цифрами
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import { CountUp, Item, Stagger } from "../../components/motion";
import { Alert, Tile } from "../../components/ui";
import { api } from "../../lib/api";
import { money } from "../../lib/format";

function Kpi({ icon, color, value, label, to, isMoney, currency }) {
  const inner = (
    <>
      <Tile icon={icon} color={color} size="lg" />
      <div><b>{isMoney ? <><CountUp value={+value || 0} /> {currency}</> : <CountUp value={value} />}</b><span>{label}</span></div>
    </>
  );
  return (
    <Item whileHover={{ y: -4 }} whileTap={{ scale: 0.98 }}>
      {to ? <Link className="kpi" to={to}>{inner}</Link> : <div className="kpi">{inner}</div>}
    </Item>
  );
}

export default function Overview() {
  usePageTitle("Обзор");
  const { meta } = useSession();
  const { toast } = useFeedback();
  const [s, setS] = useState(null);
  useEffect(() => { api("/api/admin/stats").then(setS).catch((e) => toast(e.message, { type: "error" })); }, []);
  if (!s) return <div className="kpis">{[0, 1, 2, 3].map((k) => <div key={k} className="skeleton" style={{ height: 96, borderRadius: 18 }} />)}</div>;

  const cur = meta.currency;
  const total = Object.values(s.users).reduce((a, b) => a + b, 0);
  return (
    <>
      {s.open_complaints > 0 && <Alert type="error" icon="alert">Открытых жалоб: <b>{s.open_complaints}</b>. <Link to="/admin/complaints">Разобрать</Link></Alert>}
      {s.pending_payouts > 0 && <Alert type="info" icon="cash">Заявок на вывод: <b>{s.pending_payouts}</b> на {money(s.pending_payouts_sum, cur)}. <Link to="/admin/payouts">Обработать</Link></Alert>}
      {s.pending_verification > 0 && <Alert type="warn" icon="idcard">Ждут проверки документов: <b>{s.pending_verification}</b>. <Link to="/admin/users?verified=false">Проверить сейчас</Link></Alert>}

      <motion.p className="section-title" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>Пользователи</motion.p>
      <Stagger className="kpis">
        <Kpi icon="users" color="slate" value={total} label="Всего" to="/admin/users" />
        <Kpi icon="heart" color="green" value={s.users.helper || 0} label="Помощников" to="/admin/users?role=helper" />
        <Kpi icon="lifebuoy" color="amber" value={s.users.needy || 0} label="Нуждаются в помощи" to="/admin/users?role=needy" />
        <Kpi icon="users" color="blue" value={s.users.relative || 0} label="Родственников" to="/admin/users?role=relative" />
        <Kpi icon="sun" color="teal" value={s.online} label="Сейчас онлайн" />
      </Stagger>
      <p className="section-title">Просьбы</p>
      <Stagger className="kpis" delay={0.15}>
        <Kpi icon="clock" color="amber" value={s.tasks.open || 0} label="Ищут помощника" to="/admin/tasks" />
        <Kpi icon="walk" color="blue" value={s.tasks.assigned || 0} label="В работе" to="/admin/tasks" />
        <Kpi icon="check" color="green" value={s.tasks.done || 0} label="Выполнено" to="/admin/tasks" />
        <Kpi icon="x" color="slate" value={s.tasks.cancelled || 0} label="Отменено" to="/admin/tasks" />
      </Stagger>
      <p className="section-title">Деньги</p>
      <Stagger className="kpis" delay={0.3}>
        <Kpi icon="lock" color="green" value={s.escrow_held} isMoney currency={cur} label="Сейчас в сейфе" to="/admin/payments" />
        <Kpi icon="alert" color="rose" value={s.escrow_disputed} isMoney currency={cur} label="Заморожено (споры)" to="/admin/complaints" />
        <Kpi icon="card" color="violet" value={s.payments.card?.total} isMoney currency={cur} label={`Картой · ${s.payments.card?.count || 0}`} to="/admin/payments" />
        <Kpi icon="cash" color="amber" value={s.payments.cash?.total} isMoney currency={cur} label={`Наличными · ${s.payments.cash?.count || 0}`} to="/admin/payments" />
      </Stagger>
    </>
  );
}
