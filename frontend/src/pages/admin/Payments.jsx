// Админ: все платежи
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { StatusPill } from "../../components/ui";
import { api } from "../../lib/api";
import { PAY_STATUSES } from "../../lib/constants";
import { fmtDate, money } from "../../lib/format";

export default function Payments() {
  usePageTitle("Платежи");
  const { meta } = useSession();
  const { toast } = useFeedback();
  const [list, setList] = useState(null);
  useEffect(() => { api("/api/admin/payments?limit=300").then(setList).catch((e) => toast(e.message, { type: "error" })); }, []);
  if (!list) return <div className="skeleton" style={{ height: 300 }} />;

  return (
    <div className="table-wrap"><table>
      <thead><tr><th>#</th><th>Просьба</th><th>Кто платит</th><th>Кому</th><th>Сумма</th><th>Способ</th><th>Статус</th><th>Дата</th></tr></thead>
      <tbody>
        {list.length === 0 && <tr><td colSpan={8} className="center muted">Пока пусто</td></tr>}
        {list.map((p, i) => {
          const [label, tone] = PAY_STATUSES[p.status] || [p.status, "open"];
          return (
            <motion.tr key={p.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 15) * 0.02 }}>
              <td className="muted"><span className="m-only">Платёж </span>#{p.id}</td><td>{p.task_title}</td><td>{p.payer_name}</td><td>{p.payee_name || "—"}</td>
              <td><b>{money(p.amount, meta.currency)}</b></td>
              <td><span className="price"><Icon name={p.method === "card" ? "card" : "cash"} size="sm" />{p.method === "card" ? "Карта" : "Наличные"}</span></td>
              <td><StatusPill label={label} tone={tone} /></td>
              <td className="small">{fmtDate(p.created_at)}</td>
            </motion.tr>
          );
        })}
      </tbody>
    </table></div>
  );
}
