// Регистрация в 3 шага: роль → данные → паспорт и селфи с паспортом
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Icon from "../components/Icon";
import { Item, Stagger } from "../components/motion";
import { Alert, Button, Choice, Field, InputIcon, Stepper, Tile, UploadTile } from "../components/ui";
import { api, auth } from "../lib/api";
import { CITIES } from "../lib/constants";
import AuthLayout from "./AuthLayout";

const DOCS_REQUIRED = ["helper", "relative"];
const ROLE_OPTIONS = [
  { id: "needy", icon: "lifebuoy", color: "amber", title: "Мне нужна помощь", sub: "Для себя: продукты, лекарства, уборка" },
  { id: "helper", icon: "heart", color: "green", title: "Я хочу помогать", sub: "Школьник, студент, сосед, волонтёр" },
  { id: "relative", icon: "users", color: "blue", title: "Заказываю помощь для родных", sub: "Для мамы, папы, бабушки, дедушки" },
];
const ADDR_HINT = {
  needy: "Его увидит только помощник, который возьмёт вашу просьбу",
  helper: "Ваш адрес видит только администратор",
  relative: "Ваш адрес. Адрес родных вы добавите в кабинете",
};

const PassportIllu = () => (
  <svg className="illu" viewBox="0 0 120 86" fill="none" stroke="#0e7a5a" strokeWidth="3" strokeLinecap="round"><rect x="6" y="8" width="108" height="70" rx="9" fill="#ebf6f1" /><circle cx="36" cy="38" r="12" /><path d="M20 64c3-9 9-13 16-13s13 4 16 13M66 30h36M66 43h28M66 56h32" /></svg>
);
const SelfieIllu = () => (
  <svg className="illu" viewBox="0 0 120 86" fill="none" stroke="#0e7a5a" strokeWidth="3" strokeLinecap="round"><circle cx="44" cy="30" r="15" fill="#ebf6f1" /><path d="M14 86c3-18 15-27 30-27s27 9 30 27" /><rect x="74" y="22" width="40" height="28" rx="4" fill="#fef5e6" stroke="#dc9020" /><circle cx="86" cy="35" r="5" stroke="#dc9020" /><path d="M96 32h12M96 40h8" stroke="#dc9020" /><path d="M72 58c4-4 6-6 8-8" /></svg>
);

const slide = {
  enter: (dir) => ({ opacity: 0, x: dir > 0 ? 60 : -60 }),
  center: { opacity: 1, x: 0, transition: { type: "spring", stiffness: 260, damping: 28 } },
  exit: (dir) => ({ opacity: 0, x: dir > 0 ? -60 : 60, transition: { duration: 0.18 } }),
};

export default function Register() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const pre = params.get("role");
  const [role, setRole] = useState(ROLE_OPTIONS.some((r) => r.id === pre) ? pre : null);
  const [step, setStep] = useState(ROLE_OPTIONS.some((r) => r.id === pre) ? 1 : 0);
  const [dir, setDir] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ full_name: "", phone: "", password: "", city: "", birth_date: "", address: "", about: "", passport_number: "" });
  const [files, setFiles] = useState({ passport_photo: null, passport_selfie: null, avatar: null });
  const avatarUrl = useMemo(() => (files.avatar ? URL.createObjectURL(files.avatar) : null), [files.avatar]);
  useEffect(() => () => avatarUrl && URL.revokeObjectURL(avatarUrl), [avatarUrl]);

  useEffect(() => { document.title = "Регистрация — Dastyor"; }, []);

  const docsRequired = DOCS_REQUIRED.includes(role);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const go = (n) => { setDir(n > step ? 1 : -1); setStep(n); setError(""); scrollTo({ top: 0, behavior: "smooth" }); };
  const fail = (msg) => { setError(msg); scrollTo({ top: 0, behavior: "smooth" }); };

  const pickRole = (r) => { setRole(r); setTimeout(() => go(1), 220); };

  const toDocs = () => {
    if (f.full_name.trim().length < 2) return fail("Напишите ваше имя и фамилию");
    if (f.phone.replace(/\D/g, "").length < 8) return fail("Проверьте номер телефона");
    if (f.password.length < 6) return fail("Пароль должен быть не короче 6 символов");
    if (f.city.trim().length < 2) return fail("Укажите город");
    if (role === "needy" && f.address.trim().length < 3) return fail("Укажите адрес, куда придёт помощник");
    go(2);
  };

  const submit = async (skipDocs = false) => {
    if (docsRequired && (!files.passport_photo || !files.passport_selfie)) return fail("Загрузите фото паспорта и селфи с паспортом рядом с лицом");
    const fd = new FormData();
    fd.append("role", role);
    for (const k of ["full_name", "phone", "password", "city", "address", "passport_number", "about"]) fd.append(k, f[k].trim());
    if (f.birth_date) fd.append("birth_date", f.birth_date);
    if (files.avatar) fd.append("avatar", files.avatar);
    if (!skipDocs) {
      if (files.passport_photo) fd.append("passport_photo", files.passport_photo);
      if (files.passport_selfie) fd.append("passport_selfie", files.passport_selfie);
    }
    setBusy(true);
    try {
      const r = await api("/api/auth/register", { method: "POST", form: fd });
      auth.save(r.token, r.user);
      navigate("/app");
    } catch (ex) {
      if (/номер|телефон/i.test(ex.message)) go(1);
      fail(ex.message);
    } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="Добро пожаловать в Dastyor" text="Регистрация займёт пару минут. Мы зададим только самые нужные вопросы."
      points={[["user", "1. Кто вы"], ["edit", "2. Ваши данные"], ["idcard", "3. Подтверждение личности"]]}>
      <Stepper steps={["Кто вы", "Данные", "Документы"]} current={step} />
      <AnimatePresence>{error && <Alert type="error" icon="alert">{error}</Alert>}</AnimatePresence>

      <div style={{ position: "relative" }}>
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.section key={step} custom={dir} variants={slide} initial="enter" animate="center" exit="exit">
            {step === 0 && (
              <>
                <h1>Кто вы?</h1>
                <p className="muted" style={{ marginBottom: 24 }}>Нажмите на подходящий вариант.</p>
                <Stagger className="choice-grid">
                  {ROLE_OPTIONS.map((r) => (
                    <Item key={r.id}>
                      <Choice selected={role === r.id} onClick={() => pickRole(r.id)} style={{ width: "100%" }}>
                        <Tile icon={r.icon} color={r.color} size="lg" />
                        <span><b>{r.title}</b><span className="sub">{r.sub}</span></span>
                      </Choice>
                    </Item>
                  ))}
                </Stagger>
              </>
            )}

            {step === 1 && (
              <form onSubmit={(e) => { e.preventDefault(); toDocs(); }}>
                <h1>Ваши данные</h1>
                <p className="muted" style={{ marginBottom: 24 }}>Поля со звёздочкой <span className="req">*</span> обязательны.</p>
                <Field label="Имя и фамилия" required htmlFor="full_name">
                  <InputIcon icon="user" id="full_name" autoComplete="name" placeholder="Мадина Каримова" value={f.full_name} onChange={set("full_name")} autoFocus />
                </Field>
                <Field label="Номер телефона" required htmlFor="phone" hint="По этому номеру вы будете входить на сайт">
                  <InputIcon icon="call" id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+992 90 123 45 67" value={f.phone} onChange={set("phone")} />
                </Field>
                <Field label="Придумайте пароль" required htmlFor="password" hint="Не меньше 6 символов. Запишите его, чтобы не забыть.">
                  <InputIcon icon="lock" id="password" type="password" autoComplete="new-password" value={f.password} onChange={set("password")} />
                </Field>
                <div className="form-row">
                  <Field label="Город" required htmlFor="city">
                    <input className="input" id="city" list="cities" placeholder="Душанбе" value={f.city} onChange={set("city")} />
                    <datalist id="cities">{CITIES.map((c) => <option key={c}>{c}</option>)}</datalist>
                  </Field>
                  <Field label="Дата рождения" htmlFor="birth_date">
                    <input className="input" id="birth_date" type="date" value={f.birth_date} onChange={set("birth_date")} />
                  </Field>
                </div>
                <Field label="Адрес" required={role === "needy"} htmlFor="address" hint={ADDR_HINT[role]}>
                  <InputIcon icon="pin" id="address" autoComplete="street-address" placeholder="Улица, дом, квартира" value={f.address} onChange={set("address")} />
                </Field>
                {role === "helper" && (
                  <Field label="Пара слов о себе" htmlFor="about">
                    <textarea className="input" id="about" placeholder="Например: студентка медколледжа, свободна по вечерам" value={f.about} onChange={set("about")} />
                  </Field>
                )}
                <div style={{ display: "flex", gap: 10 }}>
                  <Button variant="light" size="lg" icon="left" onClick={() => go(0)} aria-label="Назад" />
                  <Button type="submit" size="lg" style={{ flex: 1 }} iconRight="right">Дальше</Button>
                </div>
              </form>
            )}

            {step === 2 && (
              <form onSubmit={(e) => { e.preventDefault(); submit(false); }}>
                <h1>Подтверждение личности</h1>
                <p className="muted">
                  {docsRequired
                    ? "Это обязательно. Так мы защищаем пожилых людей: администратор сверит ваше лицо с фото в паспорте."
                    : "Это необязательно, но помощникам будет спокойнее. Можно добавить позже в профиле."}
                </p>
                <div className="upload-grid">
                  <UploadTile title="1. Фото паспорта" sub="Страница с вашей фотографией" illustration={<PassportIllu />}
                    button={{ icon: "upload", label: "Выбрать фото" }} file={files.passport_photo}
                    onFile={(x) => setFiles((s) => ({ ...s, passport_photo: x }))} />
                  <UploadTile title="2. Селфи с паспортом" sub="Держите паспорт рядом с лицом" illustration={<SelfieIllu />}
                    button={{ icon: "camera", label: "Сделать селфи" }} capture="user" file={files.passport_selfie}
                    onFile={(x) => setFiles((s) => ({ ...s, passport_selfie: x }))} />
                </div>
                <Stagger className="tips" delay={0.2}>
                  <Item><Icon name="check" />Лицо и фото в паспорте должны быть хорошо видны</Item>
                  <Item><Icon name="check" />Снимайте при хорошем свете, без бликов</Item>
                  <Item><Icon name="lock" />Документы видит только администратор — больше никто</Item>
                </Stagger>
                <Field label="Серия и номер паспорта" htmlFor="passport_number">
                  <InputIcon icon="idcard" id="passport_number" placeholder="Например: А 1234567" value={f.passport_number} onChange={set("passport_number")} />
                </Field>
                <div className="field">
                  <span className="label">Фото для профиля</span>
                  <motion.label className="avatar-pick" whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}>
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFiles((s) => ({ ...s, avatar: e.target.files[0] || null }))} />
                    <span className="ph">
                      <AnimatePresence mode="wait">
                        {avatarUrl
                          ? <motion.img key={avatarUrl} src={avatarUrl} alt="" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} />
                          : <Icon name="user" size="lg" />}
                      </AnimatePresence>
                    </span>
                    <span><b>Добавить фото</b><br /><span className="muted small">Так вас быстрее узнают. Необязательно.</span></span>
                  </motion.label>
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <Button variant="light" size="lg" icon="left" onClick={() => go(1)} aria-label="Назад" />
                  <Button type="submit" size="lg" style={{ flex: 1 }} loading={busy} iconRight="check">Зарегистрироваться</Button>
                </div>
                {!docsRequired && (
                  <Button variant="ghost" block style={{ marginTop: 10 }} onClick={() => submit(true)} disabled={busy}>
                    Пропустить — добавлю документы позже
                  </Button>
                )}
              </form>
            )}
          </motion.section>
        </AnimatePresence>
      </div>

      <p className="center muted" style={{ marginTop: 24 }}>Уже есть аккаунт? <Link to="/login"><b>Войти</b></Link></p>
    </AuthLayout>
  );
}
