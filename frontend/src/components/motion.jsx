// Готовые анимации, чтобы не писать их в каждом компоненте
import { animate, motion, useInView, useMotionValue, useTransform } from "framer-motion";
import { useEffect, useRef } from "react";

export const spring = { type: "spring", stiffness: 420, damping: 30 };
export const softSpring = { type: "spring", stiffness: 260, damping: 26 };

/** Переход между страницами: лёгкий подъём и проявление */
export const pageVariants = {
  initial: { opacity: 0, y: 14 },
  enter: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.2, 0.8, 0.2, 1] } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.18 } },
};

/** Контейнер, дети которого появляются по очереди */
export function Stagger({ children, className, delay = 0, gap = 0.06, as = "div", ...rest }) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } }}
      {...rest}
    >
      {children}
    </Comp>
  );
}

export const itemVariants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: softSpring },
};

/** Элемент внутри <Stagger> */
export function Item({ children, className, as = "div", ...rest }) {
  const Comp = motion[as];
  return <Comp className={className} variants={itemVariants} {...rest}>{children}</Comp>;
}

/** Появление при прокрутке до элемента */
export function Reveal({ children, className, delay = 0, y = 24, as = "div", ...rest }) {
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.6, delay, ease: [0.2, 0.8, 0.2, 1] }}
      {...rest}
    >
      {children}
    </Comp>
  );
}

/** Число, которое «набегает» от 0 до значения, когда видно на экране */
export function CountUp({ value, duration = 1.4 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) => Math.round(v).toLocaleString("ru-RU"));
  useEffect(() => {
    if (!inView || value == null || isNaN(+value)) return;
    const controls = animate(mv, +value, { duration, ease: [0.2, 0.8, 0.2, 1] });
    return controls.stop;
  }, [inView, value]);
  if (value == null || isNaN(+value)) return <span ref={ref}>{value ?? "—"}</span>;
  return <motion.span ref={ref}>{rounded}</motion.span>;
}
