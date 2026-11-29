// Small UI kit shared by the module screens (office.js, marketing.js, settings.js). Plain DOM, no framework.
(function () {
  'use strict';
  const A = window.IchibanAdmin; if (!A) return;
  const css = document.createElement('style');
  css.textContent = `
  .k-wrap { display:grid; grid-template-columns:minmax(0,1fr); gap:0.9rem; } .k-wrap > * { min-width:0; } /* wide tables scroll inside their card, never the page */
  .k-h { font-size:1.15rem; font-weight:700; margin-bottom:0.5rem; }
  .k-sub { color:var(--dim); font-size:0.92rem; margin-bottom:0.7rem; }
  .k-form { display:grid; gap:0.7rem; }
  .k-form label { display:grid; gap:0.25rem; font-size:0.9rem; color:var(--dim); }
  .k-form input, .k-form select, .k-form textarea { font:inherit; padding:0.6rem 0.75rem; border-radius:10px; border:1px solid var(--line); background:var(--bg); color:var(--ink); width:100%; }
  .k-form textarea { min-height:6rem; resize:vertical; }
  .k-row { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:0.7rem; align-items:end; }
  .k-check { display:flex !important; align-items:center; gap:0.55rem; color:var(--ink) !important; font-size:1rem !important; }
  .k-check input { width:1.25rem; height:1.25rem; flex:none; }
  .k-btn { padding:0.75rem 1.1rem; border-radius:11px; border:none; background:var(--aka); color:#fff; font:inherit; font-weight:700; cursor:pointer; }
  .k-btn.ghost { background:none; border:1px solid var(--line); color:var(--ink); }
  .k-btn.ok { background:var(--ok); } .k-btn.gold { background:var(--gold); color:#241d0c; }
  .k-btn.sm { padding:0.4rem 0.7rem; font-size:0.88rem; border-radius:9px; }
  .k-btn:disabled { opacity:0.5; }
  .k-msg { min-height:1.3em; font-size:0.92rem; } .k-msg.err { color:#ff8f8f; } .k-msg.ok { color:var(--ok); }
  .k-table { width:100%; border-collapse:collapse; font-size:0.93rem; }
  .k-table th { text-align:left; color:var(--faint); font-size:0.72rem; text-transform:uppercase; letter-spacing:0.12em; padding:0.35rem 0.5rem; border-bottom:1px solid var(--line); }
  .k-table td { padding:0.5rem; border-bottom:1px solid var(--line); vertical-align:middle; }
  .k-table td.num, .k-table th.num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .k-scroll { overflow-x:auto; }
  .k-stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:0.7rem; }
  .k-stat { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:0.8rem 0.9rem; }
  .k-stat b { display:block; font-size:1.45rem; } .k-stat span { color:var(--dim); font-size:0.82rem; }
  .k-bar { display:grid; grid-template-columns:minmax(70px,9rem) 1fr auto; gap:0.6rem; align-items:center; font-size:0.9rem; margin:0.22rem 0; }
  .k-bar i { display:block; height:0.85rem; border-radius:4px; background:var(--aka); min-width:2px; }
  .k-pill { display:inline-block; font-size:0.74rem; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; padding:0.15rem 0.6rem; border-radius:99px; border:1px solid var(--line); color:var(--dim); }
  .k-pill.ok { color:var(--ok); border-color:var(--ok); } .k-pill.warn { color:var(--gold); border-color:var(--gold); } .k-pill.bad { color:#ff8f8f; border-color:#ff8f8f; }
  .k-seg { display:flex; gap:0.35rem; flex-wrap:wrap; margin-bottom:0.2rem; }
  .k-seg button { padding:0.45rem 0.85rem; border-radius:99px; border:1px solid var(--line); background:none; color:var(--dim); font:inherit; font-weight:600; font-size:0.9rem; }
  .k-seg button.active { background:var(--ink); color:var(--bg); border-color:var(--ink); }
  .k-muted { color:var(--faint); } .k-right { text-align:right; }
  `;
  document.head.appendChild(css);
  const esc = A.esc;
  A.kit = {
    // el('div', { class: 'card' }, 'html string') -> element
    el(tag, attrs, html) { const e = document.createElement(tag); for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; },
    card(html) { return `<div class="card">${html}</div>`; },
    kr(n) { return (Math.round(Number(n) || 0)).toLocaleString('sv-SE') + ' kr'; },
    date(iso) { return iso ? new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString(A.locale, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; },
    dateTime(iso) { return iso ? new Date(iso).toLocaleString(A.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; },
    today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
    // values of every [name] field inside a form/container; checkboxes -> boolean
    values(root) { const o = {}; root.querySelectorAll('[name]').forEach((f) => { o[f.name] = f.type === 'checkbox' ? f.checked : f.value; }); return o; },
    msg(el, text, ok) { if (!el) return; el.textContent = text || ''; el.className = 'k-msg ' + (text ? (ok ? 'ok' : 'err') : ''); },
    // horizontal bars: rows = [{ label, value, text? }]
    bars(rows) { const max = Math.max(1, ...rows.map((r) => r.value)); return rows.map((r) => `<div class="k-bar"><span>${esc(r.label)}</span><i style="width:${Math.max(1, Math.round(r.value / max * 100))}%"></i><span class="k-muted">${esc(r.text != null ? r.text : r.value)}</span></div>`).join(''); },
    // segmented control: seg(container, [{ id, label }], current, onPick)
    seg(host, items, current, onPick) { host.className = 'k-seg'; host.innerHTML = items.map((i) => `<button type="button" data-seg="${esc(i.id)}" class="${i.id === current ? 'active' : ''}">${esc(i.label)}</button>`).join(''); host.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => onPick(b.dataset.seg))); },
    download(filename, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  };
})();
