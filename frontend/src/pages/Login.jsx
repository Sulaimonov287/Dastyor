import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Icon from "../components/Icon";
import { Alert, Avatar, Button, Field, InputIcon, Verified } from "../components/ui";
import { ROLES } from "../lib/constants";
import { api, auth, homeFor } from "../lib/api";
import AuthLayout from "./AuthLayout";

export default function Login() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const [demo, setDemo] = useState(null);

  useEffect(() => {
    document.title = "Вход — Dastyor";
    if (auth.token() && auth.user()) navigate(homeFor(auth.user()), { replace: true });
    api("/api/auth/demo-accounts").then((d) => d.enabled && setDemo(d)).catch(() => {});
  }, []);

  const signIn = async (ph, pw, who = true) => {
    setBusy(who); setError("");
    try {
      const r = await api("/api/auth/login", { method: "POST", body: { phone: ph, password: pw } });
      auth.save(r.token, r.user);
      navigate(homeFor(r.user));
    } catch (ex) {
      setError(ex.message); setShake((s) => s + 1);
    } finally { setBusy(false); }
  };
  const submit = (e) => { e.preventDefault(); signIn(phone, password); };

  return (
    <AuthLayout title="С возвращением!" text="Ваши просьбы, сообщения и уведомления ждут вас."
      points={[["chat", "Чат и видеозвонки с помощником"], ["bell", "Уведомления прямо на телефон"], ["lock", "Безопасная оплата через сейф"]]}>
      <motion.form onSubmit={submit} key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}} transition={{ duration: 0.4 }}>
        <h1>Вход</h1>
        <p className="muted" style={{ marginBottom: 28 }}>Введите номер телефона и пароль, которые вы указали при регистрации.</p>
        <AnimatePresence>{error && <Alert type="error" icon="alert">{error}</Alert>}</AnimatePresence>
        <Field label="Номер телефона" htmlFor="phone">
          <InputIcon icon="call" id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+992 90 123 45 67" required
            value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
        </Field>
        <Field label="Пароль" htmlFor="password">
          <InputIcon icon="lock" id="password" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" block loading={busy === true} disabled={!!busy} iconRight="right">Войти</Button>
        <p className="center muted" style={{ marginTop: 24 }}>Ещё нет аккаунта? <Link to="/register"><b>Зарегистрироваться</b></Link></p>
      </motion.form>
      {demo && <DemoAccounts demo={demo} busy={busy} onPick={(a) => signIn(a.phone, demo.password, a.phone)} />}
    </AuthLayout>
  );
}

const DEMO_GROUPS = [["needy", "Нужна помощь"], ["relative", "Родственники"], ["helper", "Помощники"]];

/** Тестовые аккаунты: нажали на человека — и вы уже в его кабинете */
function DemoAccounts({ demo, busy, onPick }) {
  return (
    <motion.section className="demo-box" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
      <div className="demo-head">
        <Icon name="users" />
        <div>
          <b>Тестовые аккаунты</b>
          <span>Нажмите на человека, чтобы войти. Пароль у всех: <code>{demo.password}</code></span>
        </div>
      </div>
      {DEMO_GROUPS.map(([role, title]) => {
        const list = demo.accounts.filter((a) => a.role === role);
        if (!list.length) return null;
        return (
          <div key={role} className="demo-group">
            <p className="demo-title">{title}</p>
            {list.map((a) => (
              <motion.button type="button" key={a.phone} className="demo-acc" disabled={!!busy}
                whileTap={{ scale: 0.98 }} onClick={() => onPick(a)}>
                <Avatar name={a.full_name} />
                <span className="txt">
                  <b>{a.full_name} {a.is_verified && <Verified />}</b>
                  <small>{ROLES[a.role]?.title} · {a.city}</small>
                  <span className="hint">{a.hint}</span>
                </span>
                {busy === a.phone ? <span className="spinner" /> : <Icon name="right" />}
              </motion.button>
            ))}
          </div>
        );
      })}
    </motion.section>
  );
}
