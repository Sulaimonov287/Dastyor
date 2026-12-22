import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, Field, InputIcon } from "../components/ui";
import { api, auth, homeFor } from "../lib/api";
import AuthLayout from "./AuthLayout";

export default function Login() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);

  useEffect(() => {
    document.title = "Вход — Dastyor";
    if (auth.token() && auth.user()) navigate(homeFor(auth.user()), { replace: true });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await api("/api/auth/login", { method: "POST", body: { phone, password } });
      auth.save(r.token, r.user);
      navigate(homeFor(r.user));
    } catch (ex) {
      setError(ex.message); setShake((s) => s + 1);
    } finally { setBusy(false); }
  };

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
        <Button type="submit" size="lg" block loading={busy} iconRight="right">Войти</Button>
        <p className="center muted" style={{ marginTop: 24 }}>Ещё нет аккаунта? <Link to="/register"><b>Зарегистрироваться</b></Link></p>
      </motion.form>
    </AuthLayout>
  );
}
