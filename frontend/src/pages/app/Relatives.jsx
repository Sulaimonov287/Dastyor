// Мои близкие (для роли «родственник»)
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { softSpring } from "../../components/motion";
import { Avatar, Button, Empty, SkeletonList } from "../../components/ui";
import { api } from "../../lib/api";
import { RelativeModal } from "./modals";

export default function Relatives() {
  usePageTitle("Мои близкие");
  const { me } = useSession();
  const { toast, confirm } = useFeedback();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(undefined); // undefined — закрыто, null — новый, объект — изменить

  const load = () => api("/api/relatives").then(setList).catch((e) => toast(e.message, { type: "error" }));
  useEffect(() => { load(); }, []);
  if (me.role !== "relative") return <Navigate to="/app" replace />;

  const remove = async (r) => {
    if (!(await confirm({ title: "Удалить из списка?", text: r.full_name, ok: "Удалить", danger: true }))) return;
    try { await api(`/api/relatives/${r.id}`, { method: "DELETE" }); setList((l) => l.filter((x) => x.id !== r.id)); }
    catch (e) { toast(e.message, { type: "error" }); }
  };

  return (
    <>
      <div className="welcome"><div><h2>Мои близкие</h2><p>Люди, для которых вы заказываете помощь.</p></div></div>
      <motion.button className="big-action" onClick={() => setEdit(null)} whileHover={{ y: -3, scale: 1.01 }} whileTap={{ scale: 0.98 }}>
        <span className="plus"><Icon name="plus" /></span>
        <span><b>Добавить близкого</b><small>Маму, папу, бабушку, дедушку</small></span>
        <span className="arrow"><Icon name="right" size="lg" /></span>
      </motion.button>
      <div className="task-list" style={{ marginTop: 20 }}>
        {list === null ? <SkeletonList count={2} /> : list.length === 0
          ? <Empty icon="users" color="blue" title="Пока никого нет" text="Добавьте близкого, чтобы заказать для него помощь." />
          : (
            <AnimatePresence>
              {list.map((r, i) => (
                <motion.div key={r.id} layout className="card" style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}
                  initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { ...softSpring, delay: i * 0.05 } }} exit={{ opacity: 0, x: -60 }}>
                  <Avatar name={r.full_name} size="lg" />
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <h3 style={{ margin: "0 0 4px" }}>{r.full_name} {r.relation && <span className="muted" style={{ fontWeight: 600 }}>· {r.relation}</span>}</h3>
                    <div className="meta" style={{ margin: 0 }}>
                      <span><Icon name="pin" size="sm" />{r.city}{r.city && ", "}{r.address}</span>
                      {r.phone && <span><Icon name="call" size="sm" />{r.phone}</span>}
                    </div>
                    {r.notes && <div className="small muted" style={{ marginTop: 6 }}>{r.notes}</div>}
                  </div>
                  <div className="actions" style={{ display: "flex", gap: 8 }}>
                    <Button size="sm" variant="light" icon="edit" onClick={() => setEdit(r)}>Изменить</Button>
                    <Button size="sm" variant="ghost" icon="trash" onClick={() => remove(r)} aria-label="Удалить" />
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
      </div>
      <RelativeModal open={edit !== undefined} relative={edit} onClose={() => setEdit(undefined)} onSaved={load} />
    </>
  );
}
