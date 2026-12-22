// Каталог помощников: рейтинг, уровень, отзывы
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { softSpring } from "../../components/motion";
import { Avatar, Button, Empty, InputIcon, LevelBadge, RatingInline, Verified } from "../../components/ui";
import { api } from "../../lib/api";
import { HelperModal, useOpenChat } from "./modals";

const LEVELS = [["newbie", "Новичок"], ["trusted", "Надёжный"], ["expert", "Опытный"], ["top", "Лучший"]];

export default function Helpers() {
  usePageTitle("Помощники");
  const { me } = useSession();
  const { toast } = useFeedback();
  const openChat = useOpenChat();
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  const [list, setList] = useState(null);
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const p = new URLSearchParams();
      if (!all && me.city) p.set("city", me.city);
      if (q.trim()) p.set("q", q.trim());
      api("/api/helpers?" + p).then(setList).catch((e) => { toast(e.message, { type: "error" }); setList([]); });
    }, q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [q, all]);

  return (
    <>
      <div className="welcome"><div><h2>Помощники рядом</h2><p>Смотрите рейтинг, отзывы и уровень — и выбирайте, к кому обратиться.</p></div></div>
      <div className="toolbar">
        <InputIcon icon="search" placeholder="Поиск по имени или описанию" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="toggle-line"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Все города</label>
      </div>
      <div className="chips" style={{ marginBottom: 18 }}>
        {LEVELS.map(([k, t]) => <LevelBadge key={k} level={{ key: k, title: t }} />)}
        <span className="muted small" style={{ alignSelf: "center" }}>— уровень зависит от числа выполненных просьб и оценок</span>
      </div>

      {list === null ? (
        <div className="helper-grid">{[0, 1, 2].map((k) => <div key={k} className="skeleton" style={{ height: 230, borderRadius: 22 }} />)}</div>
      ) : list.length === 0 ? (
        <Empty icon="users" title="Помощников не найдено" text={all ? "" : "Попробуйте отметить «Все города»."} />
      ) : (
        <motion.div className="helper-grid" layout>
          <AnimatePresence>
            {list.map((h, i) => (
              <motion.div key={h.id} layout className="helper-card"
                initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { ...softSpring, delay: Math.min(i, 8) * 0.05 } }}
                exit={{ opacity: 0, scale: 0.95 }}>
                <div className="top">
                  <Avatar name={h.full_name} path={h.avatar_path} size="lg" />
                  <div style={{ minWidth: 0 }}>
                    <b style={{ fontSize: "1.08rem" }}>{h.full_name}</b> {h.is_verified && <Verified />}
                    <div style={{ margin: "4px 0" }}><LevelBadge level={h.level} /></div>
                    <RatingInline rating={h.rating} count={h.reviews_count} />
                  </div>
                </div>
                {h.about && <p className="about">{h.about}</p>}
                <div className="facts">
                  <span><Icon name="check" size="sm" />{h.done_count} выполнено</span>
                  {h.city && <span><Icon name="pin" size="sm" />{h.city}</span>}
                  <span><Icon name={h.is_verified ? "shield" : "clock"} size="sm" />{h.is_verified ? "Личность проверена" : "Не проверен"}</span>
                </div>
                <div className="btns">
                  <Button size="sm" variant="light" icon="user" onClick={() => setProfile(h.id)}>Профиль и отзывы</Button>
                  <Button size="sm" icon="chat" onClick={() => openChat(h.id)}>Написать</Button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      )}
      <HelperModal helperId={profile} onClose={() => setProfile(null)} />
    </>
  );
}
