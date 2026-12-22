// Всплывающие уведомления (toast) и окно подтверждения (confirm)
import { AnimatePresence, motion } from "framer-motion";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Button, Modal, Tile } from "./ui";

const Ctx = createContext(null);
export const useFeedback = () => useContext(Ctx);

export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const resolver = useRef(null);
  const seq = useRef(0);

  /** toast("Текст", { type: "ok"|"error", title, icon, onClick }) */
  const toast = useCallback((text, opts = {}) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, text, ...opts }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.duration || 5500);
  }, []);

  /** await confirm({ title, text, ok, danger }) -> true/false */
  const confirm = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve;
    setDialog(typeof opts === "string" ? { title: opts } : opts);
  }), []);

  const close = (value) => { resolver.current?.(value); setDialog(null); };

  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}
      <div className="toasts">
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const color = { error: "rose", ok: "green" }[t.type] || "blue";
            const icon = t.icon || { error: "alert", ok: "check" }[t.type] || "bell";
            return (
              <motion.div key={t.id} layout className="toast" style={{ animation: "none" }}
                initial={{ opacity: 0, x: 60, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 60, scale: 0.95 }}
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
                onClick={() => { setToasts((x) => x.filter((y) => y.id !== t.id)); t.onClick?.(); }}>
                <Tile icon={icon} color={color} />
                <div>{t.title && <b>{t.title}</b>}{t.text}</div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      <Modal open={!!dialog} onClose={() => close(false)} width={440}>
        {dialog && (
          <>
            <Tile icon={dialog.icon || (dialog.danger ? "alert" : "info")} color={dialog.danger ? "rose" : "green"} size="lg" />
            <h2 style={{ marginTop: 16 }}>{dialog.title}</h2>
            {dialog.text && <p className="muted" style={{ whiteSpace: "pre-line" }}>{dialog.text}</p>}
            <div className="confirm-actions">
              <Button variant="light" onClick={() => close(false)}>{dialog.cancel || "Нет"}</Button>
              <Button variant={dialog.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>{dialog.ok || "Да"}</Button>
            </div>
          </>
        )}
      </Modal>
    </Ctx.Provider>
  );
}
