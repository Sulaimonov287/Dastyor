// Мои жалобы и споры
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePageTitle } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { softSpring } from "../../components/motion";
import { Alert, Button, Empty, SkeletonList, StatusPill } from "../../components/ui";
import { api } from "../../lib/api";
import { COMPLAINT_STATUSES } from "../../lib/constants";
import { fmtDate } from "../../lib/format";
import { printComplaintReport } from "../../lib/report";
import { SosBox } from "./modals";

export default function Complaints() {
  usePageTitle("Мои жалобы");
  const { toast } = useFeedback();
  const [list, setList] = useState(null);
  useEffect(() => { api("/api/complaints").then(setList).catch((e) => { toast(e.message, { type: "error" }); setList([]); }); }, []);
  const print = (id) => printComplaintReport(id).catch((e) => toast(e.message, { type: "error" }));

  return (
    <>
      <div className="welcome"><div><h2>Жалобы и споры</h2><p>Если вас обманули — администратор разберётся. Для милиции можно распечатать заявление.</p></div></div>
      <SosBox />
      {list === null ? <SkeletonList count={2} /> : list.length === 0 ? <Empty icon="shield" title="Жалоб нет" text="Надеемся, так и будет!" /> : (
        <div className="task-list">
          {list.map((c, i) => {
            const [label, tone] = COMPLAINT_STATUSES[c.status] || [c.status, "open"];
            return (
              <motion.div key={c.id} className="card" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: i * 0.05 }}>
                <div className="task-head"><h3>№{c.id} · {c.task_title || "Без просьбы"}</h3><StatusPill label={label} tone={tone} /></div>
                <div className="meta">
                  <span><Icon name="calendar" size="sm" />{fmtDate(c.created_at)}</span>
                  {c.against_name && <span><Icon name="user" size="sm" />На: {c.against_name}</span>}
                </div>
                <p className="desc">{c.description}</p>
                {c.admin_note && <Alert type="info" icon="shield"><b>Ответ администратора:</b> {c.admin_note}</Alert>}
                <Button size="sm" variant="light" icon="list" onClick={() => print(c.id)}>Заявление для милиции</Button>
              </motion.div>
            );
          })}
        </div>
      )}
    </>
  );
}
