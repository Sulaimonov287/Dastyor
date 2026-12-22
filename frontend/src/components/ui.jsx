// Базовые элементы интерфейса
import { AnimatePresence, motion } from "framer-motion";
import { forwardRef, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { LEVEL_ICONS, TASK_STATUSES } from "../lib/constants";
import { initials } from "../lib/format";
import Icon from "./Icon";
import { spring } from "./motion";

// ---------- Кнопка: пружинит при наведении/нажатии и пускает «волну» ----------
function addRipple(e) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height);
  const s = document.createElement("span");
  s.className = "ripple";
  s.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  el.appendChild(s);
  setTimeout(() => s.remove(), 650);
}

const MotionLink = motion.create ? motion.create(Link) : motion(Link);

export const Button = forwardRef(function Button(
  { variant = "primary", size, block, icon, iconRight, loading, to, href, className = "", children, onPointerDown, disabled, ...rest },
  ref,
) {
  const cls = ["btn", variant !== "primary" && `btn-${variant}`, size && `btn-${size}`, block && "btn-block",
    !children && icon && "btn-icon", className].filter(Boolean).join(" ");
  const anim = disabled || loading ? {} : { whileHover: { y: -1.5 }, whileTap: { scale: 0.96, y: 0 }, transition: spring };
  const content = (
    <>
      {loading ? <span className="spinner" /> : icon && <Icon name={icon} />}
      {children}
      {iconRight && !loading && <Icon name={iconRight} />}
    </>
  );
  const common = { ref, className: cls, onPointerDown: (e) => { addRipple(e); onPointerDown?.(e); }, ...anim, ...rest };
  if (to) return <MotionLink to={to} {...common}>{content}</MotionLink>;
  if (href) return <motion.a href={href} {...common}>{content}</motion.a>;
  return <motion.button type="button" disabled={disabled || loading} {...common}>{content}</motion.button>;
});

// ---------- Мелкие элементы ----------
export const Tile = ({ icon, color = "green", size, className = "" }) => (
  <span className={`tile t-${color} ${size === "lg" ? "tile-lg" : ""} ${className}`}><Icon name={icon} /></span>
);

const AV_COLORS = ["#0e7a5a", "#2e6fd0", "#c2524a", "#7650d6", "#b5791a", "#12868f"];
export function Avatar({ name, path, size, online }) {
  const cls = `avatar ${size || ""}`;
  const sum = [...(name || "")].reduce((s, c) => s + c.charCodeAt(0), 0);
  const img = path
    ? <img className={cls} src={`/media/${path}`} alt="" />
    : <div className={cls} style={{ background: AV_COLORS[sum % AV_COLORS.length] }}>{initials(name)}</div>;
  if (online === undefined) return img;
  return (
    <div className="av-wrap">
      {img}
      <AnimatePresence>{online && <motion.span className="online-dot" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} />}</AnimatePresence>
    </div>
  );
}

export const Verified = () => <span className="verified" title="Личность проверена"><Icon name="check" /></span>;

export function Stars({ value }) {
  const r = Math.round(+value || 0);
  return (
    <span className="stars" aria-label={`Оценка ${value || 0} из 5`}>
      {[1, 2, 3, 4, 5].map((k) => <Icon key={k} name="star" className={k <= r ? "" : "off"} />)}
    </span>
  );
}

export const LevelBadge = ({ level }) =>
  level ? <span className={`level level-${level.key}`}><Icon name={LEVEL_ICONS[level.key] || "sun"} />{level.title}</span> : null;

export const RatingInline = ({ rating, count }) =>
  count ? (
    <span className="rating-inline"><Stars value={rating} /> {(+rating).toFixed(1)} <span className="muted" style={{ fontWeight: 600 }}>({count})</span></span>
  ) : <span className="muted small">Пока нет отзывов</span>;

export const StatusPill = ({ status, label, tone }) => (
  <motion.span layout className={`status status-${tone || status}`}>{label || TASK_STATUSES[status]}</motion.span>
);

export function Badge({ count }) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.span key="b" className="badge" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring}>
          <motion.span key={count} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>{count > 99 ? "99+" : count}</motion.span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

export const Alert = ({ type = "info", icon = "info", children, style }) => (
  <motion.div className={`alert alert-${type}`} style={style} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
    <Icon name={icon} /><span>{children}</span>
  </motion.div>
);

export const Empty = ({ icon, title, text, color = "green" }) => (
  <motion.div className="empty" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3 }}>
    <motion.div initial={{ y: 6 }} animate={{ y: [0, -5, 0] }} transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}>
      <Tile icon={icon} color={color} size="lg" />
    </motion.div>
    <b>{title}</b>{text}
  </motion.div>
);

/** Мерцающие заготовки вместо «Загрузка…» */
export function SkeletonList({ count = 3 }) {
  return (
    <div className="task-list">
      {Array.from({ length: count }, (_, i) => (
        <motion.div key={i} className="sk-card" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.08 }}>
          <div className="skeleton" style={{ width: 60, height: 60, borderRadius: 18 }} />
          <div style={{ display: "grid", gap: 10 }}>
            <div className="skeleton" style={{ height: 18, width: "55%" }} />
            <div className="skeleton" style={{ height: 12, width: "80%" }} />
            <div className="skeleton" style={{ height: 12, width: "40%" }} />
          </div>
        </motion.div>
      ))}
    </div>
  );
}

// ---------- Формы ----------
export const Field = ({ label, hint, required, children, htmlFor }) => (
  <div className="field">
    {label && <label htmlFor={htmlFor}>{label} {required && <span className="req">*</span>}</label>}
    {children}
    {hint && <div className="hint">{hint}</div>}
  </div>
);

export const InputIcon = forwardRef(function InputIcon({ icon, ...props }, ref) {
  return <div className="input-icon"><Icon name={icon} /><input ref={ref} className="input" {...props} /></div>;
});

/** Большая кнопка-вариант (выбор роли, категории, способа оплаты) */
export function Choice({ selected, onClick, children, className = "", disabled, check = true, style }) {
  return (
    <motion.button
      type="button"
      className={`choice ${selected ? "selected" : ""} ${className}`}
      onClick={onClick}
      disabled={disabled}
      style={style}
      whileHover={disabled ? {} : { y: -2 }}
      whileTap={disabled ? {} : { scale: 0.98 }}
      transition={spring}
    >
      {children}
      {check && (
        <span className="check">
          <AnimatePresence>{selected && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring} style={{ display: "grid" }}><Icon name="check" /></motion.span>}</AnimatePresence>
        </span>
      )}
    </motion.button>
  );
}

/** Переключатель вкладок со скользящей подложкой */
export function Segmented({ options, value, onChange, id = "seg" }) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? "active" : ""} onClick={() => onChange(o.id)}>
          {value === o.id && <motion.span layoutId={id} className="seg-pill" transition={spring} />}
          {o.icon && <Icon name={o.icon} size="sm" />}{o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ steps, current }) {
  return (
    <div className="stepper">
      {steps.map((name, i) => (
        <span key={name} style={{ display: "contents" }}>
          {i > 0 && (
            <span className="bar" style={{ position: "relative", overflow: "hidden" }}>
              <motion.span style={{ position: "absolute", inset: 0, background: "var(--brand)", transformOrigin: "0 50%" }}
                animate={{ scaleX: i <= current ? 1 : 0 }} transition={{ duration: 0.4 }} />
            </span>
          )}
          <span className={`st ${i === current ? "on" : i < current ? "done" : ""}`}>
            <motion.span animate={{ scale: i === current ? 1.12 : 1 }} transition={spring}>
              {i < current ? <Icon name="check" size="sm" /> : i + 1}
            </motion.span>
            <b>{name}</b>
          </span>
        </span>
      ))}
    </div>
  );
}

// ---------- Модальное окно и боковая панель ----------
export function Modal({ open, onClose, children, width }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open, onClose]);
  useLockScroll(open);
  // Портал: окно рисуется в <body>, поверх меню и анимированных страниц
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="modal-bg" style={{ animation: "none" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
          <motion.div className="modal" style={{ animation: "none", width: width ? `min(${width}px, 100%)` : undefined }}
            {...(isPhone()
              ? { initial: { y: "100%" }, animate: { y: 0 }, exit: { y: "100%" }, transition: { type: "spring", stiffness: 420, damping: 40 } }
              : { initial: { opacity: 0, y: 30, scale: 0.96 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 20, scale: 0.97 },
                  transition: { type: "spring", stiffness: 380, damping: 32 } })}>
            <Button variant="ghost" icon="x" className="close" onClick={onClose} aria-label="Закрыть" />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** true, пока экран уже заданной ширины (следит за поворотом телефона) */
export function useMedia(query) {
  const get = () => typeof window !== "undefined" && window.matchMedia(query).matches;
  const [ok, setOk] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setOk(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return ok;
}

/** Узкий экран телефона: окна выезжают снизу */
const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 560px)").matches;

/** Пока открыто окно, страница под ним не прокручивается (важно на iPhone) */
export function useLockScroll(locked) {
  useEffect(() => {
    if (!locked) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [locked]);
}

export function Drawer({ open, onClose, children }) {
  useLockScroll(open);
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="bg" className="modal-bg" style={{ animation: "none" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside key="dr" className="drawer" style={{ animation: "none" }} initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}>
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** Кнопка «A+» — крупный шрифт */
export function FontToggle() {
  const toggle = () => localStorage.setItem("dastyor_big", document.documentElement.classList.toggle("big") ? "1" : "0");
  return <motion.button className="font-toggle" onClick={toggle} whileTap={{ scale: 0.9 }} title="Крупный шрифт" aria-label="Крупный шрифт">A+</motion.button>;
}

/** Плитка для загрузки фото с превью */
export function UploadTile({ title, sub, illustration, button, accept = "image/jpeg,image/png,image/webp", capture, file, onFile, minHeight }) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  return (
    <motion.label className={`upload ${file ? "has" : ""}`} style={{ minHeight }} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }}>
      <input type="file" accept={accept} capture={capture} onChange={(e) => onFile(e.target.files[0] || null)} />
      <AnimatePresence mode="wait">
        {file ? (
          <motion.div key="pv" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ width: "100%" }}>
            <img className="preview" src={url} alt="" />
            <span className="done-tag"><Icon name="check" size="sm" />Загружено</span>
          </motion.div>
        ) : (
          <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            {illustration}
            <b>{title}</b>
            <span className="sub">{sub}</span>
            {button && <span className="btn btn-light btn-sm"><Icon name={button.icon} />{button.label}</span>}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.label>
  );
}
