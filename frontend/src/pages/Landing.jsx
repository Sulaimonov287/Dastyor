// Главная страница сайта (для гостей)
import { AnimatePresence, motion, useScroll, useSpring, useTransform } from "framer-motion";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Icon from "../components/Icon";
import Logo from "../components/Logo";
import { CountUp, Item, Reveal, Stagger, softSpring } from "../components/motion";
import { Button, FontToggle, Tile } from "../components/ui";
import { auth, homeFor } from "../lib/api";
import { CATEGORIES } from "../lib/constants";

const ROLE_LINKS = [
  { role: "needy", icon: "lifebuoy", color: "amber", title: "Мне нужна помощь", sub: "Продукты, лекарства, уборка, прогулка" },
  { role: "helper", icon: "heart", color: "green", title: "Я хочу помогать", sub: "Школьники, студенты, соседи, волонтёры" },
  { role: "relative", icon: "users", color: "blue", title: "Помощь для моих родных", sub: "Если вы далеко от родителей, бабушки, дедушки" },
];

const FAQ = [
  ["Это бесплатно?", "Да, пользоваться Dastyor бесплатно. Вы сами решаете, будет помощь бесплатной (волонтёрской) или с оплатой помощнику."],
  ["Как помощники проходят проверку?", "При регистрации помощник загружает фото паспорта и селфи, где он держит паспорт рядом с лицом. Администратор сверяет их и ставит значок «Проверен»."],
  ["Можно заказать помощь для мамы, если я живу в другой стране?", "Да. Зарегистрируйтесь как родственник, добавьте маму и её адрес — и заказывайте помощь. Уведомления будут приходить вам на телефон, оплатить можно картой."],
  ["Как работает оплата? А если меня обманут?", "Деньги картой хранятся на сайте в «сейфе», пока вы не подтвердите, что работа выполнена. Если что-то пошло не так — откройте спор: деньги заморозятся, администратор разберётся, а для милиции можно распечатать готовое заявление."],
  ["Как выбрать надёжного помощника?", "У каждого помощника есть рейтинг, отзывы и уровень: «Новичок», «Надёжный», «Опытный», «Лучший». Чем больше выполненных просьб и хороших оценок — тем выше уровень."],
  ["Мне трудно читать мелкий текст", "Нажмите кнопку «A+» вверху страницы — весь текст станет крупнее. Сайт это запомнит."],
];

function FaqItem({ q, a, open, onToggle }) {
  return (
    <motion.div className="faq-item" layout transition={softSpring}>
      <button className="faq-q" onClick={onToggle} aria-expanded={open}>
        {q}
        <motion.span animate={{ rotate: open ? 45 : 0, color: open ? "var(--brand)" : "var(--muted)" }} transition={softSpring} style={{ display: "grid" }}>
          <Icon name="plus" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="faq-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}>
            <p>{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** Телефон с «живым» экраном: карточки появляются по очереди, приходит сообщение */
function PhoneMock() {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 600], [0, -60]);
  return (
    <motion.div className="device-wrap" aria-hidden="true" style={{ y }}>
      <motion.div className="float-badge fb-1" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0, y: [0, -8, 0] }}
        transition={{ opacity: { delay: 0.9 }, x: { delay: 0.9, ...softSpring }, y: { duration: 4, repeat: Infinity, ease: "easeInOut" } }}>
        <Tile icon="shield" color="green" />
        <div><b>Паспорт проверен</b><span className="muted">Помощник Фаридун</span></div>
      </motion.div>

      <motion.div className="device" initial={{ opacity: 0, y: 60, rotate: 4 }} animate={{ opacity: 1, y: 0, rotate: 2 }} transition={{ type: "spring", stiffness: 120, damping: 18, delay: 0.2 }}>
        <Stagger className="screen" delay={0.6} gap={0.25}>
          <div className="s-top"><b>Здравствуйте, Бибихон</b><span className="avatar sm" style={{ background: "#b5791a" }}>Б</span></div>
          <Item className="s-cta"><Tile icon="plus" color="white" />Попросить помощь</Item>
          <Item className="s-card">
            <div className="s-row"><Tile icon="cart" color="amber" /><div style={{ flex: 1 }}><b>Купить хлеб и молоко</b><div className="muted">Сегодня, 17:00</div></div></div>
            <div style={{ marginTop: 10 }}><span className="status status-assigned">Помощник назначен</span></div>
          </Item>
          <Item className="s-card">
            <div className="s-row"><Tile icon="pill" color="rose" /><div style={{ flex: 1 }}><b>Лекарство от давления</b><div className="muted">Завтра утром</div></div></div>
            <div style={{ marginTop: 10 }}><span className="status status-open">Ищем помощника</span></div>
          </Item>
          <Item className="bubble">Здравствуйте! Буду через 20 минут 🙂</Item>
          <Item className="bubble me">Спасибо, сынок! Жду</Item>
          <Item className="s-card s-row" style={{ marginTop: "auto" }}>
            <Tile icon="video" color="green" /><div><b>Видеозвонок</b><div className="muted">Фаридун · помощник</div></div>
          </Item>
        </Stagger>
      </motion.div>

      <motion.div className="float-badge fb-2" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0, y: [0, 8, 0] }}
        transition={{ opacity: { delay: 1.3 }, x: { delay: 1.3, ...softSpring }, y: { duration: 5, repeat: Infinity, ease: "easeInOut" } }}>
        <Tile icon="bell" color="blue" />
        <div><b>Помощь оказана</b><span className="muted">Уведомление сыну в Москве</span></div>
      </motion.div>
    </motion.div>
  );
}

export default function Landing() {
  const user = auth.token() && auth.user();
  const [stats, setStats] = useState({});
  const [faqOpen, setFaqOpen] = useState(0);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 30 });

  useEffect(() => {
    document.title = "Dastyor — помощь рядом с домом";
    fetch("/api/public/stats").then((r) => r.json()).then(setStats).catch(() => {});
  }, []);

  return (
    <>
      <motion.div className="progress-top" style={{ scaleX: progress }} />
      <motion.header className="site-header" initial={{ y: -80 }} animate={{ y: 0 }} transition={softSpring}>
        <div className="container">
          <Logo />
          <nav className="site-nav">
            <a href="#how">Как это работает</a><a href="#roles">Для кого</a><a href="#safety">Безопасность</a><a href="#faq">Вопросы</a>
          </nav>
          <div className="header-actions">
            <FontToggle />
            {user ? (
              <Button size="sm" to={homeFor(user)} iconRight="right">Мой кабинет</Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" className="hide-sm" to="/login">Войти</Button>
                <Button size="sm" to="/register">Регистрация</Button>
              </>
            )}
          </div>
        </div>
      </motion.header>

      <section className="hero">
        <motion.span className="hero-blob" style={{ width: 380, height: 380, background: "#bfe6d4", top: -80, left: -120 }}
          animate={{ x: [0, 40, 0], y: [0, 30, 0] }} transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }} />
        <motion.span className="hero-blob" style={{ width: 320, height: 320, background: "#fde3b5", bottom: -60, right: "30%" }}
          animate={{ x: [0, -30, 0], y: [0, -40, 0] }} transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }} />
        <div className="container">
          <Stagger gap={0.1}>
            <Item as="span" className="pill"><span className="dot"><Icon name="heart" size="sm" /></span>Соседи помогают соседям</Item>
            <Item as="h1">Помощь рядом —<br /><span className="hl">просто попросите</span></Item>
            <Item as="p" className="lead">Dastyor соединяет пожилых людей и всех, кому сейчас трудно, с проверенными помощниками поблизости: школьниками, студентами и соседями.</Item>
            <div className="role-pick">
              {ROLE_LINKS.map((r) => (
                <Item key={r.role} whileHover={{ x: 4 }} transition={softSpring}>
                  <Link className="role-link" to={`/register?role=${r.role}`}>
                    <Tile icon={r.icon} color={r.color} size="lg" />
                    <span><b>{r.title}</b><span className="sub">{r.sub}</span></span>
                    <span className="go"><Icon name="right" /></span>
                  </Link>
                </Item>
              ))}
            </div>
            <Item className="hero-note">
              <span><Icon name="shield" />Проверка паспорта</span>
              <span><Icon name="lock" />Безопасная оплата</span>
              <span><Icon name="video" />Чат и видеозвонок</span>
            </Item>
          </Stagger>
          <PhoneMock />
        </div>
      </section>

      <section className="stats-band">
        <div className="container">
          <Reveal className="stat"><b><CountUp value={stats.helpers} /></b><span>помощников</span></Reveal>
          <Reveal className="stat" delay={0.1}><b><CountUp value={stats.done} /></b><span>добрых дел</span></Reveal>
          <Reveal className="stat" delay={0.2}><b><CountUp value={stats.cities} /></b><span>городов</span></Reveal>
          <Reveal className="stat" delay={0.3}><b>24/7</b><span>можно оставить просьбу</span></Reveal>
        </div>
      </section>

      <section className="section section-white" id="how">
        <div className="container">
          <Reveal className="section-head center">
            <span className="kicker">Как это работает</span>
            <h2>Три простых шага</h2>
            <p>Разберётся каждый — даже если вы впервые пользуетесь сайтом.</p>
          </Reveal>
          <div className="steps">
            {[
              ["edit", "amber", "Расскажите, что нужно", "Нажмите большую кнопку и выберите картинку: продукты, лекарства, уборка или прогулка."],
              ["bell", "blue", "Помощник откликнется", "Вам придёт уведомление на телефон. Напишите в чат или позвоните по видео прямо на сайте."],
              ["check", "green", "Готово", "Помощник всё сделает. Деньги картой ждут в «сейфе» и уходят помощнику только после вашего подтверждения."],
            ].map(([ic, col, h, p], i) => (
              <Reveal key={h} className="step" delay={i * 0.12}>
                <span className="num">0{i + 1}</span><Tile icon={ic} color={col} size="lg" /><h3>{h}</h3><p>{p}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <Reveal className="section-head"><span className="kicker">С чем помогаем</span><h2>Повседневные дела, которые трудно делать в одиночку</h2></Reveal>
          <div className="cat-grid">
            {Object.values(CATEGORIES).map((c, i) => (
              <Reveal key={c.title} className="cat-card" delay={i * 0.05} y={16}><Tile icon={c.icon} color={c.color} />{c.title}</Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-white" id="roles">
        <div className="container">
          <Reveal className="section-head center"><span className="kicker">Для кого</span><h2>Выберите, кто вы</h2><p>Сайт покажет только то, что нужно именно вам — ничего лишнего.</p></Reveal>
          <div className="role-cards">
            {[
              { cls: "", icon: "lifebuoy", color: "amber", h: "Тем, кому нужна помощь", li: ["Пожилым и одиноким людям", "Людям с ограниченными возможностями", "Всем, кому сейчас трудно"], btn: ["accent", "/register?role=needy", "Попросить помощь"] },
              { cls: "featured", icon: "heart", color: "white", h: "Помощникам", li: ["Школьникам, студентам и соседям", "Рейтинг, отзывы и уровень мастерства", "Оплата гарантирована — деньги уже в сейфе"], btn: ["white", "/register?role=helper", "Стать помощником"] },
              { cls: "", icon: "users", color: "blue", h: "Родственникам", li: ["Живёте в другом городе или стране", "Закажите помощь для родителей онлайн", "Получайте уведомления и платите картой"], btn: ["light", "/register?role=relative", "Помочь родным"] },
            ].map((r, i) => (
              <Reveal key={r.h} className={`role-card ${r.cls}`} delay={i * 0.12}>
                <Tile icon={r.icon} color={r.color} size="lg" />
                <h3>{r.h}</h3>
                <ul>{r.li.map((x) => <li key={x}><Icon name="check" />{x}</li>)}</ul>
                <Button variant={r.btn[0]} block to={r.btn[1]}>{r.btn[2]}</Button>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section" id="safety">
        <div className="container split">
          <div>
            <Reveal><span className="kicker">Безопасность</span><h2>Вы знаете, кто придёт к вам домой</h2>
              <p className="muted" style={{ fontSize: "1.1rem", marginBottom: 32 }}>Каждый помощник проходит проверку личности, а ваши данные видит только тот, кому они действительно нужны.</p>
            </Reveal>
            <div className="feature-list">
              {[
                ["idcard", "green", "Паспорт и селфи с паспортом", "Администратор сверяет фото паспорта и лицо человека. Проверенные помощники отмечены значком."],
                ["lock", "blue", "Деньги в сейфе", "Помощник получает оплату только после того, как вы подтвердите, что всё сделано."],
                ["eyeoff", "amber", "Адрес скрыт", "Точный адрес и телефон видит только помощник, который взял вашу просьбу."],
                ["alert", "rose", "Споры и милиция", "Если вас обманули — откройте спор. Деньги заморозятся, а заявление для милиции можно распечатать."],
              ].map(([ic, col, h, p], i) => (
                <Reveal key={h} className="feature" delay={i * 0.1} y={16}><Tile icon={ic} color={col} /><div><h3>{h}</h3><p>{p}</p></div></Reveal>
              ))}
            </div>
          </div>
          <Reveal className="verify-visual" aria-hidden="true" delay={0.15}>
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              <span className="avatar" style={{ background: "#0e7a5a" }}>ФР</span>
              <div><b>Фаридун Рахимов</b><div className="muted small">Студент · помощник · Душанбе</div></div>
              <motion.span className="status status-done" style={{ marginLeft: "auto" }}
                initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ ...softSpring, delay: 0.9 }}>Проверен</motion.span>
            </div>
            <div className="docs">
              <div className="doc-mock"><div>
                <svg viewBox="0 0 120 80" fill="none" stroke="#9aa59f" strokeWidth="3"><rect x="4" y="6" width="112" height="68" rx="8" /><circle cx="34" cy="36" r="12" /><path d="M18 62c3-9 9-13 16-13s13 4 16 13M64 28h40M64 40h30M64 52h36" /></svg>
                Разворот паспорта</div></div>
              <div className="doc-mock"><div>
                <svg viewBox="0 0 120 80" fill="none" stroke="#9aa59f" strokeWidth="3"><circle cx="42" cy="30" r="14" /><path d="M16 78c3-16 14-24 26-24s23 8 26 24" /><rect x="72" y="22" width="40" height="28" rx="4" /><circle cx="84" cy="34" r="5" /><path d="M94 32h12M94 40h8" /></svg>
                Селфи с паспортом</div></div>
            </div>
            <motion.div className="check-row" initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.6 }}>
              <Icon name="shield" />Лицо совпадает с фото в паспорте
            </motion.div>
          </Reveal>
        </div>
      </section>

      <section className="section section-white" id="faq">
        <div className="container">
          <Reveal className="section-head center"><span className="kicker">Вопросы</span><h2>Частые вопросы</h2></Reveal>
          <div className="faq">
            {FAQ.map(([q, a], i) => (
              <Reveal key={q} delay={i * 0.05} y={12}>
                <FaqItem q={q} a={a} open={faqOpen === i} onToggle={() => setFaqOpen(faqOpen === i ? -1 : i)} />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section-tight">
        <div className="container">
          <Reveal className="cta-band">
            <div><h2>Начните прямо сейчас</h2><p>Регистрация занимает пару минут. Нужен только номер телефона.</p></div>
            <div className="actions">
              <Button variant="accent" size="lg" to="/register">Зарегистрироваться</Button>
              <Button variant="white" size="lg" to="/login">Войти</Button>
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div><Logo light /><p style={{ marginTop: 14, maxWidth: "22em" }}>Добрые дела рядом с домом. Соединяем тех, кому нужна помощь, с теми, кто готов помочь.</p></div>
            <div><h4>Пользователям</h4><Link to="/register?role=needy">Попросить помощь</Link><Link to="/register?role=helper">Стать помощником</Link><Link to="/register?role=relative">Помощь родным</Link></div>
            <div><h4>О сервисе</h4><a href="#how">Как это работает</a><a href="#safety">Безопасность</a><a href="#faq">Вопросы</a></div>
            <div><h4>Аккаунт</h4><Link to="/login">Войти</Link><Link to="/register">Регистрация</Link></div>
          </div>
          <div className="footer-bottom"><span>© {new Date().getFullYear()} Dastyor</span><span>Сделано с заботой о старших</span></div>
        </div>
      </footer>
    </>
  );
}
