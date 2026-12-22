// Админ: все пользователи, их данные и документы (паспорт + селфи)
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { Avatar, Button, Drawer, InputIcon, StatusPill, Verified } from "../../components/ui";
import { api } from "../../lib/api";
import { PAY_STATUSES, ROLES, TASK_STATUSES } from "../../lib/constants";
import { fmtDate, money } from "../../lib/format";

const ROLE_CHIPS = [["", "Все", "grid"], ["helper", "Помощники", "heart"], ["needy", "Нуждающиеся", "lifebuoy"], ["relative", "Родственники", "users"], ["admin", "Админы", "shield"]];

export const RoleTag = ({ role }) => {
  const x = ROLES[role] || { title: role, icon: "user" };
  return <span className="price"><Icon name={x.icon} size="sm" />{x.title}</span>;
};

/** Фото документа: грузится с токеном, по клику открывается на весь экран */
function DocImage({ userId, kind, has, icon, title }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!has) return;
    let u;
    api(`/api/admin/users/${userId}/documents/${kind}`, { raw: true })
      .then((r) => r.blob()).then((b) => { u = URL.createObjectURL(b); setUrl(u); })
      .catch(() => setFailed(true));
    return () => u && URL.revokeObjectURL(u);
  }, [userId, kind, has]);

  return (
    <div className="doc">
      <div className="doc-label"><Icon name={icon} size="sm" />{title}</div>
      {!has || failed ? <div className="none">Не загружено</div>
        : !url ? <div className="skeleton" style={{ height: 180 }} />
          : <motion.img src={url} alt="" onClick={() => setZoom(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ cursor: "zoom-in" }} />}
      {createPortal(
        <AnimatePresence>
          {zoom && (
            <motion.div className="lightbox" onClick={() => setZoom(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.img src={url} alt="" initial={{ scale: 0.9 }} animate={{ scale: 1 }} />
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

function UserDrawer({ id, onClose, onChanged }) {
  const { meta } = useSession();
  const { toast, confirm } = useFeedback();
  const [x, setX] = useState(null);
  const [busy, setBusy] = useState(null);
  const load = () => api(`/api/admin/users/${id}`).then(setX).catch((e) => { toast(e.message, { type: "error" }); onClose(); });
  useEffect(() => { setX(null); if (id) load(); }, [id]);

  const patch = async (key, body) => {
    setBusy(key);
    try { await api(`/api/admin/users/${id}`, { method: "PATCH", body }); toast("Изменения сохранены", { type: "ok" }); await load(); onChanged(); }
    catch (e) { toast(e.message, { type: "error" }); }
    finally { setBusy(null); }
  };
  const changeRole = async (role) => {
    if (await confirm({ title: "Сменить роль пользователя?", text: `Новая роль: ${ROLES[role].title}`, ok: "Сменить" })) patch("role", { role });
  };
  const cur = meta.currency;

  return (
    <Drawer open={!!id} onClose={onClose}>
      {!x ? (
        <div style={{ padding: 24, display: "grid", gap: 14 }}>
          <div className="skeleton" style={{ height: 50 }} /><div className="skeleton" style={{ height: 200 }} /><div className="skeleton" style={{ height: 260 }} />
        </div>
      ) : (
        <>
          <div className="drawer-head">
            <Avatar name={x.full_name} path={x.avatar_path} online={!!x.online} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: "1.1rem" }}>{x.full_name} {x.is_verified && <Verified />}</b>
              <div className="small muted">ID {x.id} · {ROLES[x.role]?.title || x.role}{x.online && " · в сети"}</div>
            </div>
            <Button variant="ghost" icon="x" onClick={onClose} aria-label="Закрыть" />
          </div>
          <motion.div className="drawer-body" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <div className="toolbar">
              {x.is_verified
                ? <Button size="sm" variant="light" icon="undo" loading={busy === "v"} onClick={() => patch("v", { is_verified: false })}>Снять проверку</Button>
                : <Button size="sm" icon="shield" loading={busy === "v"} onClick={() => patch("v", { is_verified: true })}>Подтвердить личность</Button>}
              {x.is_blocked
                ? <Button size="sm" variant="light" icon="check" loading={busy === "b"} onClick={() => patch("b", { is_blocked: false })}>Разблокировать</Button>
                : <Button size="sm" variant="danger" icon="ban" loading={busy === "b"} onClick={() => patch("b", { is_blocked: true })}>Заблокировать</Button>}
              <select className="input" style={{ maxWidth: 210, minHeight: 42 }} value={x.role} onChange={(e) => changeRole(e.target.value)}>
                {Object.keys(ROLES).map((r) => <option key={r} value={r}>Роль: {ROLES[r].title}</option>)}
              </select>
            </div>

            <p className="section-title">Документы — сверьте лицо</p>
            <div className="doc-grid">
              <DocImage userId={x.id} kind="passport" has={x.has_passport_photo} icon="idcard" title="Фото паспорта" />
              <DocImage userId={x.id} kind="selfie" has={x.has_passport_selfie} icon="selfie" title="Селфи с паспортом" />
            </div>

            <p className="section-title">Личные данные</p>
            <dl className="dl">
              <dt>Телефон</dt><dd><a href={`tel:${x.phone}`}>{x.phone}</a></dd>
              <dt>E-mail</dt><dd>{x.email || "—"}</dd>
              <dt>Дата рождения</dt><dd>{x.birth_date ? fmtDate(x.birth_date, false) : "—"}</dd>
              <dt>Город</dt><dd>{x.city || "—"}</dd>
              <dt>Адрес</dt><dd>{x.address || "—"}</dd>
              <dt>Паспорт №</dt><dd>{x.passport_number || "—"}</dd>
              <dt>О себе</dt><dd>{x.about || "—"}</dd>
              <dt>Регистрация</dt><dd>{fmtDate(x.created_at)}</dd>
              <dt>Последний вход</dt><dd>{x.last_seen_at ? fmtDate(x.last_seen_at) : "—"}</dd>
              <dt>Пуш-уведомления</dt><dd>{x.push_devices ? `включены на ${x.push_devices} устр.` : "выключены"}</dd>
            </dl>

            {x.relatives.length > 0 && (
              <>
                <p className="section-title">Близкие</p>
                {x.relatives.map((r) => (
                  <div key={r.id} className="card" style={{ padding: 14, marginBottom: 10 }}>
                    <b>{r.full_name}</b> <span className="muted">{r.relation}</span>
                    <div className="small muted">{r.city}{r.city && ", "}{r.address} {r.phone && `· ${r.phone}`}</div>
                    {r.notes && <div className="small">{r.notes}</div>}
                  </div>
                ))}
              </>
            )}

            <p className="section-title" style={{ marginTop: 22 }}>Просьбы ({x.tasks.length})</p>
            {x.tasks.length ? (
              <div className="table-wrap" style={{ marginBottom: 22 }}><table><tbody>
                {x.tasks.map((t) => (
                  <tr key={`${t.id}-${t.as_role}`}><td className="muted">#{t.id}</td><td>{t.title}</td><td className="small muted">{t.as_role === "author" ? "автор" : "помощник"}</td>
                    <td><StatusPill status={t.status} label={TASK_STATUSES[t.status]} /></td></tr>
                ))}
              </tbody></table></div>
            ) : <p className="muted">Нет</p>}

            <p className="section-title">Платежи ({x.payments.length})</p>
            {x.payments.length ? (
              <div className="table-wrap"><table><tbody>
                {x.payments.map((p) => {
                  const [label, tone] = PAY_STATUSES[p.status] || [p.status, "open"];
                  return (
                    <tr key={`${p.id}-${p.as_role}`}><td className="muted">#{p.id}</td><td><b>{money(p.amount, cur)}</b></td>
                      <td><Icon name={p.method === "card" ? "card" : "cash"} size="sm" /></td>
                      <td className="small muted">{p.as_role === "payer" ? "платил" : "получал"}</td>
                      <td><StatusPill label={label} tone={tone} /></td></tr>
                  );
                })}
              </tbody></table></div>
            ) : <p className="muted">Нет</p>}
          </motion.div>
        </>
      )}
    </Drawer>
  );
}

export default function Users() {
  usePageTitle("Пользователи");
  const { toast } = useFeedback();
  const [params, setParams] = useSearchParams();
  const role = params.get("role") || "";
  const verified = params.get("verified") || "";
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const [openId, setOpenId] = useState(null);

  const setParam = (k, v) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }); };

  const load = () => {
    const p = new URLSearchParams({ limit: 200 });
    if (role) p.set("role", role);
    if (q.trim()) p.set("q", q.trim());
    if (verified) p.set("verified", verified);
    return api("/api/admin/users?" + p).then(setData).catch((e) => toast(e.message, { type: "error" }));
  };
  useEffect(() => { const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [role, verified, q]);

  const docs = (x) => {
    const n = (x.has_passport_photo ? 1 : 0) + (x.has_passport_selfie ? 1 : 0);
    return n === 2 ? <span className="price" style={{ color: "var(--brand)" }}><Icon name="check" size="sm" />Паспорт + селфи</span>
      : n === 1 ? <span className="price" style={{ color: "#a5600a" }}><Icon name="alert" size="sm" />Не полностью</span> : <span className="muted">—</span>;
  };

  return (
    <>
      <div className="toolbar">
        <InputIcon icon="search" placeholder="Имя, телефон, город, паспорт…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ maxWidth: 220 }} value={verified} onChange={(e) => setParam("verified", e.target.value)}>
          <option value="">Любой статус</option><option value="false">Не проверены</option><option value="true">Проверены</option>
        </select>
      </div>
      <div className="chips" style={{ marginBottom: 18 }}>
        {ROLE_CHIPS.map(([r, t, ic]) => (
          <motion.button key={r} className={`chip ${role === r ? "active" : ""}`} onClick={() => setParam("role", r)} whileTap={{ scale: 0.94 }} layout>
            <Icon name={ic} size="sm" />{t}
          </motion.button>
        ))}
      </div>
      {!data ? <div className="skeleton" style={{ height: 300 }} /> : (
        <>
          <p className="muted small">Найдено: <b>{data.total}</b></p>
          <div className="table-wrap"><table>
            <thead><tr><th>Пользователь</th><th>Роль</th><th>Телефон</th><th>Город / адрес</th><th>Документы</th><th>Статус</th><th>Регистрация</th></tr></thead>
            <tbody>
              {data.items.length === 0 && <tr><td colSpan={7} className="center muted">Никого не найдено</td></tr>}
              {data.items.map((x, i) => (
                <motion.tr key={x.id} className="clickable" onClick={() => setOpenId(x.id)}
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 15) * 0.02 }}>
                  <td><div className="user-cell"><Avatar name={x.full_name} path={x.avatar_path} size="sm" online={!!x.online} />
                    <div><b>{x.full_name}</b><span className="small muted">ID {x.id}</span></div></div></td>
                  <td><RoleTag role={x.role} /></td>
                  <td><a href={`tel:${x.phone}`} onClick={(e) => e.stopPropagation()}>{x.phone}</a></td>
                  <td>{x.city}<div className="small muted">{x.address}</div></td>
                  <td>{docs(x)}</td>
                  <td>{x.is_blocked ? <StatusPill label="Заблокирован" tone="cancelled" /> : x.is_verified ? <StatusPill label="Проверен" tone="done" /> : <StatusPill label="Не проверен" tone="open" />}</td>
                  <td className="small">{fmtDate(x.created_at, false)}</td>
                </motion.tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}
      <UserDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} />
    </>
  );
}
