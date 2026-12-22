// Общий макет страниц входа и регистрации: зелёная панель слева + форма
import { motion } from "framer-motion";
import Logo from "../components/Logo";
import { Item, Stagger } from "../components/motion";
import { Button, FontToggle, Tile } from "../components/ui";

export default function AuthLayout({ title, text, points, children }) {
  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <Logo light />
        <Stagger delay={0.15} gap={0.1}>
          <Item as="h2">{title}</Item>
          <Item as="p">{text}</Item>
          <div className="points">
            {points.map(([ic, label]) => (
              <Item key={label} whileHover={{ x: 6 }}><Tile icon={ic} color="white" />{label}</Item>
            ))}
          </div>
        </Stagger>
      </aside>
      <main className="auth-main">
        <div className="top">
          <Button variant="ghost" size="sm" icon="left" to="/">На главную</Button>
          <FontToggle />
        </div>
        <motion.div className="auth-box" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 200, damping: 24 }}>
          {children}
        </motion.div>
      </main>
    </div>
  );
}
