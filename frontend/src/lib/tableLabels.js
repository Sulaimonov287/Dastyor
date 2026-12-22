// На телефоне строки таблиц показываются карточками: «Заголовок: значение».
// Здесь каждой ячейке проставляется data-label из заголовка её колонки.
function label(root) {
  root.querySelectorAll("table").forEach((table) => {
    const heads = [...table.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    if (!heads.length) return;
    table.classList.add("has-head");
    table.querySelectorAll("tbody tr").forEach((tr) => {
      [...tr.children].forEach((td, i) => {
        if (td.colSpan > 1) return;
        if (heads[i] && td.dataset.label !== heads[i]) td.dataset.label = heads[i];
      });
    });
  });
}

export function startTableLabels() {
  let queued = false;
  const run = () => { queued = false; label(document); };
  new MutationObserver(() => {
    if (!queued) { queued = true; requestAnimationFrame(run); }
  }).observe(document.body, { childList: true, subtree: true });
  run();
}
