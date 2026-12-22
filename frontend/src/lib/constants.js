// Справочники: роли, виды помощи, статусы
export const ROLES = {
  helper: { title: "Помощник", icon: "heart", color: "green" },
  needy: { title: "Нужна помощь", icon: "lifebuoy", color: "amber" },
  relative: { title: "Родственник", icon: "users", color: "blue" },
  admin: { title: "Администратор", icon: "shield", color: "slate" },
};

export const CATEGORIES = {
  shopping: { title: "Продукты", icon: "cart", color: "amber", example: "Купить хлеб, молоко и фрукты" },
  medicine: { title: "Лекарства", icon: "pill", color: "rose", example: "Купить лекарства по рецепту" },
  cleaning: { title: "Уборка", icon: "sparkles", color: "blue", example: "Помыть полы и окна" },
  escort: { title: "Прогулка и сопровождение", icon: "walk", color: "green", example: "Проводить до поликлиники" },
  tech: { title: "Помощь с телефоном", icon: "phone", color: "violet", example: "Настроить телефон и WhatsApp" },
  repair: { title: "Мелкий ремонт", icon: "wrench", color: "slate", example: "Поменять лампочку и починить кран" },
  other: { title: "Другое", icon: "dots", color: "teal", example: "Опишите, что нужно" },
};

export const TASK_STATUSES = {
  open: "Ищем помощника",
  assigned: "Помощник назначен",
  done: "Выполнено",
  cancelled: "Отменено",
};

// [название, класс цвета статуса]
export const PAY_STATUSES = {
  pending: ["Ждём оплату", "open"],
  held: ["В сейфе", "assigned"],
  released: ["Передано помощнику", "done"],
  refunded: ["Возвращено", "cancelled"],
  disputed: ["Заморожено (спор)", "open"],
  paid: ["Наличные переданы", "assigned"],
  confirmed: ["Получено", "done"],
  failed: ["Ошибка", "cancelled"],
  cancelled: ["Отменено", "cancelled"],
};

export const COMPLAINT_STATUSES = {
  open: ["Новая", "open"],
  in_review: ["На рассмотрении", "assigned"],
  resolved: ["Решена", "done"],
  police: ["Передана в милицию", "cancelled"],
};

export const COMPLAINT_REASONS = {
  not_done: "Работа не выполнена",
  not_paid: "Мне не заплатили",
  fraud: "Обман / мошенничество",
  behavior: "Грубость или угрозы",
  damage: "Порча или кража вещей",
  other: "Другое",
};

export const PAYOUT_STATUSES = {
  pending: ["В обработке", "open"],
  paid: ["Отправлено", "done"],
  rejected: ["Отклонено", "cancelled"],
};

export const LEVEL_ICONS = { newbie: "sun", trusted: "check", expert: "shield", top: "star" };

export const NOTE_ICONS = {
  "task.new": ["plus", "amber"], "task.taken": ["heart", "green"], "task.done": ["check", "green"],
  "task.cancelled": ["x", "slate"], "task.released": ["undo", "slate"], "task.invite": ["heart", "green"],
  "payment.cash": ["cash", "green"], "payment.card": ["card", "blue"], "payment.confirmed": ["check", "green"],
  "payment.held": ["lock", "green"], "payment.released": ["cash", "green"], "payment.refunded": ["undo", "blue"],
  "payment.disputed": ["alert", "rose"], "review.new": ["star", "amber"], "call.missed": ["call", "rose"],
  "account.verified": ["shield", "green"], "complaint.status": ["shield", "blue"], "complaint.new": ["alert", "rose"],
  "payout.paid": ["cash", "green"], "payout.rejected": ["x", "rose"], "payout.new": ["cash", "amber"],
};

export const CITIES = ["Душанбе", "Худжанд", "Бохтар", "Куляб", "Истаравшан", "Турсунзаде", "Хорог"];
