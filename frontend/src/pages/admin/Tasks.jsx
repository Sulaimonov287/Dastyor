// Админ: все просьбы
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { InputIcon, Segmented, StatusPill, Tile } from "../../components/ui";
import { api } from "../../lib/api";
import { CATEGORIES } from "../../lib/constants";
import { fmtDate, money } from "../../lib/format";

const FILTERS = [
  { id: "all", label: "Все" }, { id: "open", label: "Ищут" }, { id: "assigned", label: "В работе" },
  { id: "done", label: "Выполнено" }, { id: "cancelled", label: "Отменено" },
];

export default function Tasks() {
  usePageTitle("Все просьбы");
  const { meta } = useSession();
  const { toast } = useFeedback();
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  useEffect(() => { api("/api/admin/tasks?limit=300").then(setList).catch((e) => toast(e.message, { type: "error" })); }, []);

  const s = q.trim().toLowerCase();
  const shown = (list || []).filter((t) => (filter === "all" || t.status === filter) &&
    (!s || [t.title, t.author_name, t.helper_name, t.city, t.address, t.relative_name].some((v) => v && v.toLowerCase().includes(s))));

  return (
    <>
      <div className="toolbar">
        <InputIcon icon="search" placeholder="Поиск: название, имя, адрес…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div style={{ marginBottom: 14 }}><Segmented options={FILTERS} value={filter} onChange={setFilter} id="adm-tasks" /></div>
      {!list ? <div className="skeleton" style={{ height: 300 }} /> : (
        <div className="table-wrap"><table>
          <thead><tr><th>Просьба</th><th>Автор</th><th>Для кого</th><th>Помощник</th><th>Адрес</th><th>Оплата</th><th>Статус</th><th>Создана</th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={8} className="center muted">Пусто</td></tr>}
            {shown.map((t, i) => {
              const c = CATEGORIES[t.category] || CATEGORIES.other;
              return (
                <motion.tr key={t.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 15) * 0.02 }}>
                  <td><div className="user-cell"><Tile icon={c.icon} color={c.color} /><div><b>{t.title}</b><span className="small muted">#{t.id} · {c.title}</span></div></div></td>
                  <td>{t.author_name}<div className="small muted">{t.author_phone}</div></td>
                  <td>{t.relative_name || "—"}</td>
                  <td>{t.helper_name || "—"}<div className="small muted">{t.helper_phone}</div></td>
                  <td>{t.city}<div className="small muted">{t.address}</div></td>
                  <td>{+t.reward > 0
                    ? <span className="price"><Icon name={t.payment_method === "card" ? "card" : "cash"} size="sm" />{money(t.reward, meta.currency)}</span>
                    : <span className="muted">бесплатно</span>}</td>
                  <td><StatusPill status={t.status} /></td>
                  <td className="small">{fmtDate(t.created_at)}</td>
                </motion.tr>
              );
            })}
          </tbody>
        </table></div>
      )}
    </>
  );
}
