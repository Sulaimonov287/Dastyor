// Профиль: фото, документы (паспорт + селфи), данные, безопасность
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { usePageTitle, useSession } from "../../components/AppShell";
import { useFeedback } from "../../components/feedback";
import Icon from "../../components/Icon";
import { Item, Stagger } from "../../components/motion";
import { Alert, Avatar, Button, Field, Tile, Verified } from "../../components/ui";
import { api, auth } from "../../lib/api";
import { ROLES } from "../../lib/constants";

const FIELDS = ["full_name", "city", "birth_date", "address", "email", "passport_number", "about"];

function DocTile({ icon, title, sub, has, capture, onFile, busy }) {
  return (
    <motion.label className={`upload ${has ? "has" : ""}`} style={{ minHeight: 170 }} whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }}>
      <input type="file" accept="image/jpeg,image/png,image/webp" capture={capture} onChange={(e) => { onFile(e.target.files[0]); e.target.value = ""; }} />
      <motion.span key={has ? "y" : "n"} initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14 }}>
        <Tile icon={busy ? "clock" : has ? "check" : icon} color={has ? "green" : "slate"} size="lg" />
      </motion.span>
      <b>{title}</b>
      <span className="sub">{busy ? "Загружаем…" : has ? "Загружено · нажмите, чтобы заменить" : sub}</span>
    </motion.label>
  );
}

export default function Profile() {
  usePageTitle("Профиль");
  const { me, setMe, refreshMe, meta } = useSession();
  const { toast } = useFeedback();
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, me[k] || ""])));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(null);

  useEffect(() => { refreshMe().then((u) => setF(Object.fromEntries(FIELDS.map((k) => [k, u[k] || ""])))).catch(() => {}); }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const role = ROLES[me.role];

  const upload = async (kind, url, file) => {
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    setUploading(kind);
    try { setMe(await api(url, { method: "POST", form: fd })); toast("Фото загружено", { type: "ok" }); }
    catch (e) { toast(e.message, { type: "error" }); }
    finally { setUploading(null); }
  };

  const save = async (e) => {
    e.preventDefault();
    if (!f.full_name.trim()) return toast("Имя не может быть пустым", { type: "error" });
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() === "" ? null : v.trim()]));
    setSaving(true);
    try { setMe(await api("/api/users/me", { method: "PATCH", body })); toast("Изменения сохранены", { type: "ok" }); }
    catch (ex) { toast(ex.message, { type: "error" }); }
    finally { setSaving(false); }
  };

  const police = meta.emergency?.police || "102";

  return (
    <Stagger gap={0.07}>
      <Item className="card" style={{ display: "flex", gap: 22, alignItems: "center", flexWrap: "wrap" }}>
        <motion.label style={{ cursor: "pointer", position: "relative" }} title="Сменить фото" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
          <Avatar name={me.full_name} path={me.avatar_path} size="lg" />
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload("avatar", "/api/users/me/avatar", e.target.files[0])} />
          <span className="tile t-green" style={{ position: "absolute", right: -4, bottom: -4, width: 34, height: 34, borderRadius: "50%", border: "3px solid #fff" }}>
            <Icon name={uploading === "avatar" ? "clock" : "camera"} size="sm" />
          </span>
        </motion.label>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h2 style={{ margin: 0 }}>{me.full_name} {me.is_verified && <Verified />}</h2>
          <div className="meta" style={{ margin: "6px 0 0" }}>
            <span><Icon name={role.icon} size="sm" />{role.title}</span>
            <span><Icon name="call" size="sm" />{me.phone}</span>
            {me.city && <span><Icon name="pin" size="sm" />{me.city}</span>}
          </div>
        </div>
      </Item>

      <Item className="card">
        <div className="card-title"><Tile icon="idcard" color="blue" /><div><h3>Подтверждение личности</h3><span className="muted small">Документы видит только администратор</span></div></div>
        {me.is_verified ? <Alert type="ok" icon="shield">Личность подтверждена администратором</Alert>
          : me.has_passport_photo && me.has_passport_selfie ? <Alert type="info" icon="clock">Документы загружены и ждут проверки администратором</Alert>
            : <Alert type="warn" icon="alert">Загрузите оба фото, чтобы получить значок «Проверен»</Alert>}
        <div className="upload-grid">
          <DocTile icon="idcard" title="Фото паспорта" sub="Страница с фотографией" has={me.has_passport_photo} busy={uploading === "passport"}
            onFile={(x) => upload("passport", "/api/users/me/passport", x)} />
          <DocTile icon="selfie" title="Селфи с паспортом" sub="Паспорт рядом с лицом" has={me.has_passport_selfie} capture="user" busy={uploading === "selfie"}
            onFile={(x) => upload("selfie", "/api/users/me/passport-selfie", x)} />
        </div>
      </Item>

      <Item as="form" className="card" onSubmit={save}>
        <div className="card-title"><Tile icon="edit" color="green" /><h3>Мои данные</h3></div>
        <Field label="Имя и фамилия"><input className="input" required value={f.full_name} onChange={set("full_name")} /></Field>
        <div className="form-row">
          <Field label="Город"><input className="input" value={f.city} onChange={set("city")} /></Field>
          <Field label="Дата рождения"><input className="input" type="date" value={f.birth_date} onChange={set("birth_date")} /></Field>
        </div>
        <Field label="Адрес"><input className="input" value={f.address} onChange={set("address")} /></Field>
        <div className="form-row">
          <Field label="E-mail"><input className="input" type="email" value={f.email} onChange={set("email")} /></Field>
          <Field label="Серия и номер паспорта"><input className="input" value={f.passport_number} onChange={set("passport_number")} /></Field>
        </div>
        <Field label="О себе"><textarea className="input" value={f.about} onChange={set("about")} /></Field>
        <Button type="submit" size="lg" icon="check" loading={saving}>Сохранить изменения</Button>
      </Item>

      <Item className="card">
        <div className="card-title"><Tile icon="shield" color="rose" /><div><h3>Безопасность</h3><span className="muted small">Если вас обманули или вам угрожают</span></div></div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Button variant="light" icon="alert" to="/app/complaints">Мои жалобы и споры</Button>
          <Button variant="danger" icon="call" href={`tel:${police}`}>Милиция {police}</Button>
        </div>
      </Item>

      <Item className="card"><Button variant="light" block icon="logout" onClick={auth.logout}>Выйти из аккаунта</Button></Item>
    </Stagger>
  );
}
