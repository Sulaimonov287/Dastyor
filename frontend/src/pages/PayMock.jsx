// Тестовая страница «банка» для оплаты картой (пока нет настоящего эквайринга)
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Logo from "../components/Logo";
import { Alert, Button, Field, InputIcon, Tile } from "../components/ui";
import { api, auth } from "../lib/api";

export default function PayMock() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  const [result, setResult] = useState(null); // { text, error }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Оплата — Dastyor";
    if (!auth.token()) { navigate("/login", { replace: true }); return; }
    api(`/api/payments/${id}`).then((x) => {
      setP(x);
      if (x.status !== "pending") setResult({ text: "Этот платёж уже обработан" });
    }).catch((e) => setResult({ text: e.message, error: true }));
  }, [id]);

  const pay = async () => {
    setBusy(true);
    try {
      await api(`/api/payments/${id}/mock-complete`, { method: "POST" });
      setResult({ text: "Оплата прошла!", sub: "Деньги хранятся в сейфе на сайте — помощник получит их, когда вы подтвердите выполнение." });
    } catch (e) { setResult({ text: e.message, error: true }); }
    finally { setBusy(false); }
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20, gap: 20, alignContent: "center" }}>
      <Logo />
      <motion.div className="card" layout style={{ width: "min(480px,100%)", padding: 32 }}
        initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 220, damping: 24 }}>
        <AnimatePresence mode="wait">
          {result ? (
            <motion.div key="res" className="center" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
              <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.1 }}
                style={{ display: "grid", placeItems: "center" }}>
                <Tile icon={result.error ? "alert" : "check"} color={result.error ? "rose" : "green"} size="lg" />
              </motion.div>
              <h2 style={{ marginTop: 18 }}>{result.text}</h2>
              {result.sub && <p className="muted">{result.sub}</p>}
              <Button size="lg" block to="/app" style={{ marginTop: 12 }}>Вернуться в Dastyor</Button>
            </motion.div>
          ) : (
            <motion.div key="form" exit={{ opacity: 0, scale: 0.97 }}>
              <Alert type="info" icon="info">Тестовая оплата — деньги не списываются. Позже здесь будет страница банка.</Alert>
              <div style={{ display: "flex", gap: 14, alignItems: "center", margin: "8px 0 18px" }}>
                <Tile icon="card" color="blue" size="lg" /><h2 style={{ margin: 0 }}>Оплата картой</h2>
              </div>
              <p className="muted">
                {p ? <>«{p.task_title}»{p.helper_name && ` — помощник ${p.helper_name}`}. Деньги будут храниться на сайте до выполнения.</> : "Загрузка…"}
              </p>
              <div className="amount" style={{ marginBottom: 22 }}>{p && `${(+p.amount).toFixed(0)} ${p.currency}`}</div>
              <Field label="Номер карты"><InputIcon icon="card" defaultValue="4242 4242 4242 4242" inputMode="numeric" /></Field>
              <div className="form-row">
                <Field label="Срок действия"><input className="input" defaultValue="12/30" /></Field>
                <Field label="CVV"><input className="input" defaultValue="123" type="password" /></Field>
              </div>
              <Button size="lg" block icon="lock" onClick={pay} loading={busy} disabled={!p}>Оплатить</Button>
              <Button variant="ghost" block to="/app" style={{ marginTop: 10 }}>Отмена</Button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </main>
  );
}
