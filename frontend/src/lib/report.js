// Печатное заявление в милицию по жалобе (открывается в новом окне)
import { api } from "./api";
import { PAY_STATUSES } from "./constants";
import { fmtDate } from "./format";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function printComplaintReport(id) {
  const w = window.open("", "_blank");
  if (!w) throw new Error("Разрешите всплывающие окна, чтобы распечатать заявление");
  w.document.write("<p style='font-family:sans-serif'>Загрузка…</p>");
  try {
    const r = await api(`/api/complaints/${id}/report`);
    const c = r.complaint, a = r.applicant, b = r.against, t = r.task;
    const row = (k, v) => (v ? `<tr><th>${k}</th><td>${esc(v)}</td></tr>` : "");
    w.document.open();
    w.document.write(`<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Заявление №${c.id}</title>
      <style>body{font-family:Arial,sans-serif;max-width:780px;margin:30px auto;color:#111;line-height:1.5;padding:0 20px}
      h1{font-size:22px;text-align:center}h2{font-size:16px;margin-top:26px;border-bottom:1px solid #999;padding-bottom:4px}
      table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:5px 8px;vertical-align:top;border-bottom:1px solid #ddd}
      th{width:200px;color:#444}.msg{font-size:13px;margin:4px 0}.sign{margin-top:50px;display:flex;justify-content:space-between}
      .note{background:#f3f3f3;padding:10px;font-size:13px}@media print{button{display:none}}</style></head><body>
      <button onclick="print()" style="float:right;padding:10px 18px">Печать</button>
      <p>Начальнику отдела милиции ______________________</p>
      <h1>ЗАЯВЛЕНИЕ</h1>
      <p>Прошу принять меры в отношении лица, указанного ниже, в связи с: <b>${esc(c.reason_title.toLowerCase())}</b>.
      Сведения выгружены с платформы Dastyor (жалоба №${c.id} от ${fmtDate(c.created_at)}).</p>
      <h2>Заявитель</h2><table>${row("ФИО", a.full_name)}${row("Телефон", a.phone)}${row("Город", a.city)}${row("Адрес", a.address)}</table>
      ${b ? `<h2>Лицо, на которое подана жалоба</h2><table>${row("ФИО (по данным платформы)", b.full_name)}${row("Телефон", b.phone)}${row("Город", b.city)}${row("ID на платформе", String(b.id))}</table>
      <p class="note">Паспортные данные этого лица хранятся у администрации платформы Dastyor и предоставляются по официальному запросу органов внутренних дел.</p>` : ""}
      <h2>Обстоятельства</h2><p>${esc(c.description).replace(/\n/g, "<br>")}</p>
      ${t ? `<h2>Заказ на платформе</h2><table>${row("Номер", "№" + t.id)}${row("Что нужно было сделать", t.title)}${row("Описание", t.description)}${row("Адрес", (t.city ? t.city + ", " : "") + t.address)}${row("Создан", fmtDate(t.created_at))}${row("Сумма", +t.reward > 0 ? t.reward : "бесплатно")}</table>` : ""}
      ${r.payments.length ? `<h2>Платежи</h2><table>${r.payments.map((p) => row(fmtDate(p.created_at), `${p.amount} ${p.currency}, ${p.method === "card" ? "картой" : "наличными"} — ${(PAY_STATUSES[p.status] || [p.status])[0]}`)).join("")}</table>` : ""}
      ${r.messages.length ? `<h2>Переписка на платформе (последние ${r.messages.length} сообщ.)</h2>${r.messages.map((m) => `<div class="msg"><b>${fmtDate(m.created_at)} · ${esc(m.sender)}:</b> ${esc(m.body)}</div>`).join("")}` : ""}
      <div class="sign"><span>Дата: ____________</span><span>Подпись: ____________ / ${esc(a.full_name)} /</span></div>
      </body></html>`);
    w.document.close();
  } catch (e) {
    w.close();
    throw e;
  }
}
