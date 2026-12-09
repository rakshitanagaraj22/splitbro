(() => {
  const CAT_ICONS = {
    general: "🧾",
    food: "🍜",
    groceries: "🛒",
    home: "🏠",
    utilities: "⚡",
    travel: "✈️",
    transportation: "🚆",
    entertainment: "🎟️",
    life: "🩺",
    payment: "💸"
  };

  const state = {
    token: localStorage.getItem("splitbro_token") || "",
    data: null,
    staticMode: null, // null = auto-detect, true = GitHub Pages browser engine, false = Java 21 backend
    view: "dashboard", // dashboard, activity, search, charts, defaults, currencies, calculators, settings, group:<id>, friend:<id>
    offline: false,
    outbox: JSON.parse(localStorage.getItem("splitbro_outbox") || "[]"),
    drawer: {
      open: false,
      editingId: null,
      tab: "details",
      splitType: "equal",
      participants: [],
      paidBy: {},
      weights: {},
      items: [],
      receiptImageData: "",
      tax: 0,
      tip: 0
    },
    searchFilters: {
      q: "", groupId: "", friendId: "", category: "", splitType: "",
      currency: "", from: "", to: "", min: "", max: "", onlyReceipts: false, includeDeleted: false
    },
    searchResults: null,
    analyticsGroupId: "",
    analyticsCurrency: "",
    analyticsData: null
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function toast(msg, isError = false) {
    const stack = $("#toast-stack");
    const el = document.createElement("div");
    el.className = "toast" + (isError ? " error" : "");
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function initials(name) {
    return String(name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase();
  }

  function userById(id) {
    return (state.data?.users || []).find(u => u.id === id) || { id, name: "Unknown", avatarColor: "#64748b" };
  }

  function groupById(id) {
    return (state.data?.groups || []).find(g => g.id === id) || null;
  }

  function curSymbol(code) {
    const c = (state.data?.currencies || []).find(x => x.code === code);
    return c ? c.symbol : (code || "$");
  }

  function fmtMoney(amount, code) {
    const sym = curSymbol(code);
    const val = Number(amount || 0);
    const sign = val < 0 ? "-" : "";
    return `${sign}${sym}${Math.abs(val).toFixed(2)}`;
  }

  async function detectBackend() {
    if (state.staticMode !== null) return state.staticMode;
    if (location.protocol === "file:" || location.hostname.endsWith("github.io")) {
      state.staticMode = true;
      return true;
    }
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      const ct = res.headers.get("content-type") || "";
      if (res.ok && ct.includes("application/json")) {
        const j = await res.json();
        state.staticMode = !(j && j.ok);
        return state.staticMode;
      }
    } catch (_) {}
    state.staticMode = true;
    return true;
  }

  async function api(path, opts = {}) {
    await detectBackend();
    if (state.staticMode && window.SplitStaticEngine) {
      const headers = Object.assign({}, opts.headers || {});
      if (state.token) headers["X-Auth-Token"] = state.token;
      return window.SplitStaticEngine.request(path, Object.assign({}, opts, { headers }));
    }
    const headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
    if (state.token) headers["X-Auth-Token"] = state.token;
    const res = await fetch(path, Object.assign({}, opts, { headers }));
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j.error) msg = j.error;
      } catch (_) {}
      throw new Error(msg);
    }
    const ct = res.headers.get("content-type") || "";
    return ct.includes("application/json") ? res.json() : res.text();
  }

  async function downloadCsv(groupId = "") {
    const qs = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
    const csv = await api(`/api/export.csv${qs}`);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = groupId ? `group-${groupId}.csv` : "splitbro-expenses.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function bootstrap() {
    if (state.offline) {
      const cached = localStorage.getItem("splitbro_cache");
      if (cached) {
        state.data = JSON.parse(cached);
        renderAll();
        return;
      }
    }
    try {
      const data = await api("/api/bootstrap");
      state.data = data;
      localStorage.setItem("splitbro_cache", JSON.stringify(data));
      applyUserPrefs();
      renderAll();
    } catch (err) {
      const cached = localStorage.getItem("splitbro_cache");
      if (cached) {
        state.data = JSON.parse(cached);
        state.offline = true;
        renderAll();
        toast("Server unreachable — loaded offline cache", true);
      } else {
        toast("Failed to load data: " + err.message, true);
      }
    }
  }

  function applyUserPrefs() {
    const u = state.data.currentUser;
    document.documentElement.setAttribute("data-theme", u.theme || "dark");
    $("#quick-lang-select").value = u.language || "en";
    applyI18n(u.language || "en");
  }

  function applyI18n(lang) {
    $$("[data-i18n]").forEach(el => {
      el.textContent = window.t(el.getAttribute("data-i18n"), lang);
    });
  }

  function renderAll() {
    if (!state.data) return;
    renderSidebar();
    renderTopbar();
    renderMainView();
  }

  function renderTopbar() {
    const pill = $("#btn-toggle-offline");
    const label = $("#sync-label");
    if (state.offline) {
      pill.classList.remove("online");
      pill.classList.add("offline");
      label.textContent = `Offline (${state.outbox.length} queued)`;
    } else {
      pill.classList.add("online");
      pill.classList.remove("offline");
      label.textContent = state.staticMode ? "GitHub Pages · Local Storage" : "Java 21 · Cloud Synced";
    }
  }

  function renderSidebar() {
    const u = state.data.currentUser;
    $("#sidebar-user-avatar").textContent = initials(u.name);
    $("#sidebar-user-avatar").style.background = u.avatarColor || "#10b981";
    $("#sidebar-user-name").textContent = u.name;
    $("#sidebar-user-currency").textContent = `${u.defaultCurrency} · Unlimited`;

    // Highlight nav items
    $$(".nav-item").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.view === state.view);
    });

    // Groups
    const gWrap = $("#sidebar-groups");
    const groups = (state.data.groups || []).filter(g => !g.deleted);
    gWrap.innerHTML = groups.map(g => {
      const myBal = (g.netBalances || {})[u.id] || 0;
      const cls = myBal > 0.01 ? "pos" : (myBal < -0.01 ? "neg" : "muted");
      const balTxt = Math.abs(myBal) < 0.01 ? "settled" : fmtMoney(myBal, u.defaultCurrency);
      const active = state.view === `group:${g.id}` ? "active" : "";
      const icon = g.type === "trip" ? "✈️" : g.type === "home" ? "🏠" : g.type === "couple" ? "❤️" : "👥";
      return `
        <button class="entity-item ${active}" data-nav="group:${g.id}">
          <span>${icon}</span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(g.name)}</span>
          <span class="entity-bal ${cls}">${balTxt}</span>
        </button>
      `;
    }).join("") || `<div class="muted" style="padding:4px 10px;font-size:12px;">No active groups</div>`;

    // Friends
    const fWrap = $("#sidebar-friends");
    const friendBals = new Map((state.data.summary?.friendBalances || []).map(f => [f.friendId, f.balance]));
    fWrap.innerHTML = (state.data.friendIds || []).map(fid => {
      const f = userById(fid);
      const bal = friendBals.get(fid) || 0;
      const cls = bal > 0.01 ? "pos" : (bal < -0.01 ? "neg" : "muted");
      const balTxt = Math.abs(bal) < 0.01 ? "settled" : fmtMoney(bal, u.defaultCurrency);
      const active = state.view === `friend:${fid}` ? "active" : "";
      return `
        <button class="entity-item ${active}" data-nav="friend:${fid}">
          <span class="avatar sm" style="background:${f.avatarColor || "#6366f1"}">${initials(f.name)}</span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(f.name)}</span>
          <span class="entity-bal ${cls}">${balTxt}</span>
        </button>
      `;
    }).join("") || `<div class="muted" style="padding:4px 10px;font-size:12px;">Add a friend to split</div>`;

    $$("[data-nav]").forEach(btn => {
      btn.onclick = () => switchView(btn.dataset.nav);
    });
  }

  function switchView(view) {
    state.view = view;
    $("#sidebar").classList.remove("open");
    renderSidebar();
    renderMainView();
  }

  function setHeader(title, subtitle) {
    $("#page-title").textContent = title;
    $("#page-subtitle").textContent = subtitle;
  }

  function renderMainView() {
    const root = $("#main-view");
    const u = state.data.currentUser;
    const lang = u.language || "en";

    if (state.view === "dashboard") {
      setHeader(window.t("nav_dashboard", lang), "Real-time balances, simplified debts & recent splits");
      renderDashboard(root);
    } else if (state.view === "activity") {
      setHeader(window.t("nav_activity", lang), "Chronological audit trail across groups & friends");
      renderActivity(root);
    } else if (state.view === "search") {
      setHeader(window.t("nav_search", lang), "Full-text & multi-facet search across expenses, items & notes");
      renderSearchView(root);
    } else if (state.view === "charts") {
      setHeader(window.t("nav_charts", lang), "Visual spending breakdown, monthly trends & member contributions");
      renderChartsView(root);
    } else if (state.view === "defaults") {
      setHeader(window.t("nav_defaults", lang), "Saved split templates that auto-apply in Add Expense");
      renderDefaultsView(root);
    } else if (state.view === "currencies") {
      setHeader(window.t("nav_currencies", lang), "100+ world currencies · live conversion & custom FX rates");
      renderCurrenciesView(root);
    } else if (state.view === "calculators") {
      setHeader(window.t("nav_calculators", lang), "Splitwise fairness calculators for rent, travel & dining");
      renderCalculatorsView(root);
    } else if (state.view === "settings") {
      setHeader("Account & Settings", "Profile, language, currency, CSV export & offline sync");
      renderSettingsView(root);
    } else if (state.view.startsWith("group:")) {
      renderGroupView(root, state.view.slice(6));
    } else if (state.view.startsWith("friend:")) {
      renderFriendView(root, state.view.slice(7));
    }
  }

  function renderDashboard(root) {
    const u = state.data.currentUser;
    const cur = u.defaultCurrency;
    const sum = state.data.summary;
    const lang = u.language || "en";

    const owesList = (sum.friendBalances || []).filter(f => f.balance < -0.01);
    const owedList = (sum.friendBalances || []).filter(f => f.balance > 0.01);
    const activeExpenses = (state.data.expenses || []).filter(e => !e.deleted).slice(0, 12);

    const netCls = sum.totalBalance >= 0 ? "pos" : "neg";

    root.innerHTML = `
      <div class="kpi-grid">
        <div class="card">
          <div class="kpi-label">${window.t("kpi_total", lang)}</div>
          <div class="kpi-value ${netCls}">${sum.totalBalance >= 0 ? "+" : ""}${fmtMoney(sum.totalBalance, cur)}</div>
          <div class="kpi-foot">Converted to ${cur} · Unlimited Pro active</div>
        </div>
        <div class="card">
          <div class="kpi-label">${window.t("kpi_owe", lang)}</div>
          <div class="kpi-value neg">${fmtMoney(sum.youOwe, cur)}</div>
          <div class="kpi-foot">${owesList.length} friend(s) to settle</div>
        </div>
        <div class="card">
          <div class="kpi-label">${window.t("kpi_owed", lang)}</div>
          <div class="kpi-value pos">${fmtMoney(sum.youAreOwed, cur)}</div>
          <div class="kpi-foot">${owedList.length} friend(s) owe you</div>
        </div>
      </div>

      <div class="two-col">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">${window.t("you_owe_title", lang)}</h2>
            <span class="tag">${owesList.length}</span>
          </div>
          <div class="stack">
            ${owesList.map(f => {
              const friend = userById(f.friendId);
              return `
                <div class="balance-row">
                  <div class="balance-left">
                    <div class="avatar sm" style="background:${friend.avatarColor}">${initials(friend.name)}</div>
                    <div>
                      <div style="font-weight:600">${escapeHtml(friend.name)}</div>
                      <div class="muted" style="font-size:12px">You owe <strong class="neg">${fmtMoney(Math.abs(f.balance), cur)}</strong></div>
                    </div>
                  </div>
                  <div class="balance-actions">
                    <button class="btn btn-xs btn-primary" data-settle="${friend.id}:${Math.abs(f.balance)}">Settle Up</button>
                  </div>
                </div>
              `;
            }).join("") || `<div class="muted">You owe nothing right now 🎉</div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">${window.t("owed_to_you_title", lang)}</h2>
            <span class="tag">${owedList.length}</span>
          </div>
          <div class="stack">
            ${owedList.map(f => {
              const friend = userById(f.friendId);
              return `
                <div class="balance-row">
                  <div class="balance-left">
                    <div class="avatar sm" style="background:${friend.avatarColor}">${initials(friend.name)}</div>
                    <div>
                      <div style="font-weight:600">${escapeHtml(friend.name)}</div>
                      <div class="muted" style="font-size:12px">Owes you <strong class="pos">${fmtMoney(f.balance, cur)}</strong></div>
                    </div>
                  </div>
                  <div class="balance-actions">
                    <button class="btn btn-xs btn-outline" data-remind="${escapeHtml(friend.name)}:${fmtMoney(f.balance, cur)}">Remind</button>
                    <button class="btn btn-xs btn-secondary" data-settle-reverse="${friend.id}:${f.balance}">Record Paid</button>
                  </div>
                </div>
              `;
            }).join("") || `<div class="muted">Nobody owes you money yet.</div>`}
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:20px;">
        <div class="card-head">
          <h2 class="card-title">Simplified Network Plan (Minimum Transfers)</h2>
          <span class="tag pro">SMART DEBT GRAPH</span>
        </div>
        <div class="stack">
          ${(sum.simplifiedDebts || []).map(d => {
            const from = userById(d.fromUserId);
            const to = userById(d.toUserId);
            return `
              <div class="balance-row">
                <div><strong>${escapeHtml(from.name)}</strong> → pays → <strong>${escapeHtml(to.name)}</strong></div>
                <div style="display:flex;align-items:center;gap:10px;">
                  <strong>${fmtMoney(d.amount, d.currencyCode)}</strong>
                  <button class="btn btn-xs btn-primary" data-settle-edge="${from.id}:${to.id}:${d.amount}">Settle</button>
                </div>
              </div>
            `;
          }).join("") || `<div class="muted">All balances across every group are settled!</div>`}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">${window.t("recent_expenses", lang)}</h2>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-xs btn-outline" id="dash-run-recurring">↻ Run Due Recurring</button>
            <button class="btn btn-xs btn-secondary" id="dash-export-csv">⬇ Export CSV</button>
          </div>
        </div>
        <div class="stack">${renderExpenseRowsHtml(activeExpenses)}</div>
      </div>
    `;

    bindDashboardButtons(root);
  }

  function bindDashboardButtons(root) {
    root.querySelectorAll("[data-settle]").forEach(b => {
      b.onclick = () => {
        const [fid, amt] = b.dataset.settle.split(":");
        openSettleModal({ fromUserId: state.data.currentUser.id, toUserId: fid, amount: Number(amt) });
      };
    });
    root.querySelectorAll("[data-settle-reverse]").forEach(b => {
      b.onclick = () => {
        const [fid, amt] = b.dataset.settleReverse.split(":");
        openSettleModal({ fromUserId: fid, toUserId: state.data.currentUser.id, amount: Number(amt) });
      };
    });
    root.querySelectorAll("[data-settle-edge]").forEach(b => {
      b.onclick = () => {
        const [from, to, amt] = b.dataset.settleEdge.split(":");
        openSettleModal({ fromUserId: from, toUserId: to, amount: Number(amt) });
      };
    });
    root.querySelectorAll("[data-remind]").forEach(b => {
      b.onclick = () => {
        const [name, amt] = b.dataset.remind.split(":");
        toast(`Reminder notification sent to ${name} for ${amt}`);
      };
    });
    const recBtn = root.querySelector("#dash-run-recurring");
    if (recBtn) {
      recBtn.onclick = async () => {
        const res = await api("/api/expenses/recurring/run", { method: "POST", body: "{}" });
        toast(res.createdCount > 0 ? `Created ${res.createdCount} recurring bill(s)` : "No recurring bills due today");
        bootstrap();
      };
    }
    const csvBtn = root.querySelector("#dash-export-csv");
    if (csvBtn) csvBtn.onclick = () => downloadCsv("");
    bindExpenseRowClicks(root);
  }

  function renderExpenseRowsHtml(list) {
    const me = state.data.currentUser.id;
    if (!list.length) return `<div class="muted">No expenses match yet. Click "+ Add Expense" to create one!</div>`;
    return list.map(e => {
      const d = (e.date || "").split("-");
      const mon = d[1] ? ["", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][Number(d[1])] || d[1] : "";
      const day = d[2] || "";
      const icon = CAT_ICONS[e.category] || "🧾";
      const myShare = (e.shares || []).find(s => s.userId === me);
      const net = myShare ? (myShare.paidShare - myShare.owedShare) : 0;
      const payers = (e.shares || []).filter(s => s.paidShare > 0).map(s => userById(s.userId).name.split(" ")[0]).join(", ");
      const grp = e.groupId ? groupById(e.groupId) : null;

      let netLabel = `<span class="muted">not involved</span>`;
      if (myShare) {
        if (net > 0.01) netLabel = `<span class="pos">you lent ${fmtMoney(net, e.currencyCode)}</span>`;
        else if (net < -0.01) netLabel = `<span class="neg">you borrowed ${fmtMoney(-net, e.currencyCode)}</span>`;
        else netLabel = `<span class="muted">settled</span>`;
      }

      return `
        <div class="expense-row ${e.deleted ? "deleted" : ""}" data-expense-id="${e.id}">
          <div class="date-badge">${mon}<strong>${day}</strong></div>
          <div>
            <div class="exp-title">
              <span>${icon}</span>
              <span>${escapeHtml(e.description)}</span>
              ${e.splitType === "itemized" ? `<span class="tag pro">ITEMIZED</span>` : `<span class="tag">${e.splitType}</span>`}
              ${e.isPayment ? `<span class="tag pay">SETTLEMENT</span>` : ""}
              ${e.repeatInterval && e.repeatInterval !== "none" ? `<span class="tag rec">↻ ${e.repeatInterval}</span>` : ""}
              ${e.deleted ? `<span class="tag" style="color:var(--danger)">DELETED</span>` : ""}
            </div>
            <div class="exp-meta">
              Paid by ${escapeHtml(payers || "Unknown")}
              ${grp ? ` · in <strong>${escapeHtml(grp.name)}</strong>` : " · Direct"}
              ${e.comments?.length ? ` · 💬 ${e.comments.length}` : ""}
            </div>
          </div>
          <div class="exp-amounts">
            <div class="exp-total">${fmtMoney(e.cost, e.currencyCode)}</div>
            <div class="exp-your-share">${netLabel}</div>
          </div>
          <div class="muted">›</div>
        </div>
      `;
    }).join("");
  }

  function bindExpenseRowClicks(root) {
    root.querySelectorAll("[data-expense-id]").forEach(row => {
      row.onclick = () => openExpenseDetailModal(row.dataset.expenseId);
    });
  }

  function renderGroupView(root, groupId) {
    const g = groupById(groupId);
    if (!g) {
      switchView("dashboard");
      return;
    }
    const cur = state.data.currentUser.defaultCurrency;
    setHeader(g.name, `${g.type.toUpperCase()} group · ${g.memberIds.length} members · Default currency ${g.defaultCurrency}`);

    const groupExpenses = (state.data.expenses || []).filter(e => e.groupId === g.id && !e.deleted);
    const totalSpend = groupExpenses.filter(e => !e.isPayment).reduce((acc, e) => acc + convertLocal(e.cost, e.currencyCode, cur), 0);
    const myShare = groupExpenses.filter(e => !e.isPayment).reduce((acc, e) => {
      const s = (e.shares || []).find(x => x.userId === state.data.currentUser.id);
      return acc + (s ? convertLocal(s.owedShare, e.currencyCode, cur) : 0);
    }, 0);

    root.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <label class="checkbox-row">
              <input type="checkbox" id="grp-simplify-toggle" ${g.simplifyDebts ? "checked" : ""} />
              <strong>Simplify group debts</strong>
            </label>
            <span class="tag">${g.simplifyDebts ? "Min-cash-flow active" : "Direct pairwise debts"}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-sm btn-primary" id="grp-add-exp">+ Add to Group</button>
            <button class="btn btn-sm btn-secondary" id="grp-edit-btn">Edit Group</button>
            <button class="btn btn-sm btn-outline" id="grp-export-csv">⬇ CSV</button>
            <button class="btn btn-sm btn-danger" id="grp-delete-btn">${g.deleted ? "Restore" : "Delete"}</button>
          </div>
        </div>
        <div class="kpi-grid" style="margin-bottom:12px;">
          <div style="background:var(--surface-2);padding:12px;border-radius:10px;">
            <div class="kpi-label">Total Group Spend</div>
            <div style="font-size:20px;font-weight:800;margin-top:4px;">${fmtMoney(totalSpend, cur)}</div>
          </div>
          <div style="background:var(--surface-2);padding:12px;border-radius:10px;">
            <div class="kpi-label">Your Total Share</div>
            <div style="font-size:20px;font-weight:800;margin-top:4px;">${fmtMoney(myShare, cur)}</div>
          </div>
          <div style="background:var(--surface-2);padding:12px;border-radius:10px;">
            <div class="kpi-label">Members</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;">
              ${g.memberIds.map(mid => {
                const m = userById(mid);
                return `<span class="tag">${escapeHtml(m.name)}</span>`;
              }).join("")}
            </div>
          </div>
        </div>
        <div class="stack">
          ${(g.debts || []).map(d => {
            const from = userById(d.fromUserId);
            const to = userById(d.toUserId);
            return `
              <div class="balance-row">
                <div><strong>${escapeHtml(from.name)}</strong> owes <strong>${escapeHtml(to.name)}</strong></div>
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong>${fmtMoney(d.amount, d.currencyCode)}</strong>
                  <button class="btn btn-xs btn-primary" data-grp-settle="${from.id}:${to.id}:${d.amount}">Settle</button>
                </div>
              </div>
            `;
          }).join("") || `<div class="muted">Everyone in ${escapeHtml(g.name)} is settled up!</div>`}
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h2 class="card-title">Group Expenses (${groupExpenses.length})</h2></div>
        <div class="stack">${renderExpenseRowsHtml(groupExpenses)}</div>
      </div>
    `;

    root.querySelector("#grp-simplify-toggle").onchange = async (ev) => {
      await api(`/api/groups/${g.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: g.name, type: g.type, simplifyDebts: ev.target.checked, defaultCurrency: g.defaultCurrency, memberIds: g.memberIds })
      });
      toast(`Debt simplification ${ev.target.checked ? "enabled" : "disabled"} for ${g.name}`);
      bootstrap();
    };
    root.querySelector("#grp-add-exp").onclick = () => openExpenseDrawer({ groupId: g.id });
    root.querySelector("#grp-edit-btn").onclick = () => openGroupModal(g);
    root.querySelector("#grp-export-csv").onclick = () => downloadCsv(g.id);
    root.querySelector("#grp-delete-btn").onclick = async () => {
      await api(`/api/groups/${g.id}/${g.deleted ? "restore" : "delete"}`, { method: "POST", body: "{}" });
      toast(g.deleted ? "Group restored" : "Group deleted");
      switchView("dashboard");
      bootstrap();
    };
    root.querySelectorAll("[data-grp-settle]").forEach(b => {
      b.onclick = () => {
        const [from, to, amt] = b.dataset.grpSettle.split(":");
        openSettleModal({ fromUserId: from, toUserId: to, amount: Number(amt), groupId: g.id });
      };
    });
    bindExpenseRowClicks(root);
  }

  function renderFriendView(root, friendId) {
    const f = userById(friendId);
    const me = state.data.currentUser;
    setHeader(f.name, `${f.email} · Shared ledger across groups & direct bills`);
    const shared = (state.data.expenses || []).filter(e => !e.deleted && (e.shares || []).some(s => s.userId === friendId));
    const fb = (state.data.summary?.friendBalances || []).find(x => x.friendId === friendId);
    const bal = fb ? fb.balance : 0;

    root.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-head">
          <div class="balance-left">
            <div class="avatar" style="background:${f.avatarColor}">${initials(f.name)}</div>
            <div>
              <div style="font-size:16px;font-weight:700">${escapeHtml(f.name)}</div>
              <div class="${bal >= 0 ? "pos" : "neg"}" style="font-weight:700;">
                ${Math.abs(bal) < 0.01 ? "All settled up" : (bal > 0 ? `Owes you ${fmtMoney(bal, me.defaultCurrency)}` : `You owe ${fmtMoney(-bal, me.defaultCurrency)}`)}
              </div>
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-sm btn-primary" id="fr-add-exp">+ Split with ${escapeHtml(f.name.split(" ")[0])}</button>
            <button class="btn btn-sm btn-outline" id="fr-settle">Settle Up</button>
            <button class="btn btn-sm btn-danger" id="fr-remove">Remove Friend</button>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h2 class="card-title">Shared Expenses (${shared.length})</h2></div>
        <div class="stack">${renderExpenseRowsHtml(shared)}</div>
      </div>
    `;

    root.querySelector("#fr-add-exp").onclick = () => openExpenseDrawer({ friendId });
    root.querySelector("#fr-settle").onclick = () => {
      if (bal < 0) openSettleModal({ fromUserId: me.id, toUserId: friendId, amount: Math.abs(bal) });
      else openSettleModal({ fromUserId: friendId, toUserId: me.id, amount: Math.abs(bal) });
    };
    root.querySelector("#fr-remove").onclick = async () => {
      await api(`/api/friends/${friendId}`, { method: "DELETE" });
      toast(`Removed ${f.name} from friends list`);
      switchView("dashboard");
      bootstrap();
    };
    bindExpenseRowClicks(root);
  }

  function renderActivity(root) {
    const deleted = (state.data.expenses || []).filter(e => e.deleted);
    root.innerHTML = `
      <div class="two-col">
        <div class="card">
          <div class="card-head"><h2 class="card-title">Audit Log</h2></div>
          <div class="stack">
            ${(state.data.activities || []).map(a => {
              const actor = userById(a.actorId);
              return `
                <div class="balance-row">
                  <div class="balance-left">
                    <div class="avatar sm" style="background:${actor.avatarColor}">${initials(actor.name)}</div>
                    <div>
                      <div><strong>${escapeHtml(actor.name)}</strong> — ${escapeHtml(a.summary)}</div>
                      <div class="muted" style="font-size:11.5px;">${escapeHtml(a.createdAt.replace("T", " ").slice(0, 19))}</div>
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">Trash / Deleted Expenses</h2>
            <span class="tag">${deleted.length}</span>
          </div>
          <div class="stack">
            ${deleted.map(e => `
              <div class="balance-row">
                <div>
                  <div style="font-weight:600">${escapeHtml(e.description)}</div>
                  <div class="muted" style="font-size:12px">${e.date} · ${fmtMoney(e.cost, e.currencyCode)}</div>
                </div>
                <button class="btn btn-xs btn-primary" data-restore-exp="${e.id}">Restore</button>
              </div>
            `).join("") || `<div class="muted">No deleted expenses.</div>`}
          </div>
        </div>
      </div>
    `;
    root.querySelectorAll("[data-restore-exp]").forEach(btn => {
      btn.onclick = async () => {
        await api(`/api/expenses/${btn.dataset.restoreExp}/restore`, { method: "POST", body: "{}" });
        toast("Expense restored!");
        bootstrap();
      };
    });
  }

  function renderSearchView(root) {
    const f = state.searchFilters;
    const groups = (state.data.groups || []).filter(g => !g.deleted);
    const friends = (state.data.users || []);
    const currencies = state.data.currencies || [];

    root.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-head">
          <h2 class="card-title">Pro Expense Search</h2>
          <button class="btn btn-sm btn-secondary" id="srch-reset">Reset Filters</button>
        </div>
        <div class="filter-grid">
          <div class="field">
            <label>Keyword (desc, notes, item, comment)</label>
            <input type="text" id="srch-q" value="${escapeHtml(f.q)}" placeholder="e.g. ramen, hotel, wifi..." />
          </div>
          <div class="field">
            <label>Group</label>
            <select id="srch-group">
              <option value="">All groups</option>
              ${groups.map(g => `<option value="${g.id}" ${f.groupId === g.id ? "selected" : ""}>${escapeHtml(g.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Person Involved</label>
            <select id="srch-friend">
              <option value="">Anyone</option>
              ${friends.map(u => `<option value="${u.id}" ${f.friendId === u.id ? "selected" : ""}>${escapeHtml(u.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Category</label>
            <select id="srch-cat">
              <option value="">All categories</option>
              ${Object.keys(CAT_ICONS).map(c => `<option value="${c}" ${f.category === c ? "selected" : ""}>${c}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Split Type</label>
            <select id="srch-split">
              <option value="">All split types</option>
              ${["equal","exact","percent","shares","adjustment","itemized"].map(s => `<option value="${s}" ${f.splitType === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Original Currency</label>
            <select id="srch-cur">
              <option value="">Any currency</option>
              ${currencies.slice(0, 30).map(c => `<option value="${c.code}" ${f.currency === c.code ? "selected" : ""}>${c.code} (${c.symbol})</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Date From</label>
            <input type="date" id="srch-from" value="${escapeHtml(f.from)}" />
          </div>
          <div class="field">
            <label>Date To</label>
            <input type="date" id="srch-to" value="${escapeHtml(f.to)}" />
          </div>
          <div class="field">
            <label>Min Amount (${state.data.currentUser.defaultCurrency})</label>
            <input type="number" id="srch-min" value="${escapeHtml(f.min)}" placeholder="0" />
          </div>
          <div class="field">
            <label>Max Amount (${state.data.currentUser.defaultCurrency})</label>
            <input type="number" id="srch-max" value="${escapeHtml(f.max)}" placeholder="10000" />
          </div>
          <div class="field" style="justify-content:flex-end;">
            <label class="checkbox-row"><input type="checkbox" id="srch-receipts" ${f.onlyReceipts ? "checked" : ""} /> Only receipts / itemized</label>
            <label class="checkbox-row"><input type="checkbox" id="srch-deleted" ${f.includeDeleted ? "checked" : ""} /> Include deleted</label>
          </div>
          <div class="field" style="justify-content:flex-end;">
            <button class="btn btn-primary" id="srch-run">Search Expenses</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">Results</h2>
          <span class="tag pro" id="srch-count">...</span>
        </div>
        <div class="stack" id="srch-results">Searching...</div>
      </div>
    `;

    const runSearch = async () => {
      state.searchFilters = {
        q: $("#srch-q").value,
        groupId: $("#srch-group").value,
        friendId: $("#srch-friend").value,
        category: $("#srch-cat").value,
        splitType: $("#srch-split").value,
        currency: $("#srch-cur").value,
        from: $("#srch-from").value,
        to: $("#srch-to").value,
        min: $("#srch-min").value,
        max: $("#srch-max").value,
        onlyReceipts: $("#srch-receipts").checked,
        includeDeleted: $("#srch-deleted").checked
      };
      const qs = new URLSearchParams();
      Object.entries(state.searchFilters).forEach(([k, v]) => {
        if (v !== "" && v !== false) qs.set(k, String(v));
      });
      const res = await api(`/api/search?${qs.toString()}`);
      $("#srch-count").textContent = `${res.expenses.length} match(es)`;
      $("#srch-results").innerHTML = renderExpenseRowsHtml(res.expenses);
      bindExpenseRowClicks($("#srch-results"));
    };

    $("#srch-run").onclick = runSearch;
    $("#srch-q").onkeydown = (e) => { if (e.key === "Enter") runSearch(); };
    $("#srch-reset").onclick = () => {
      state.searchFilters = { q: "", groupId: "", friendId: "", category: "", splitType: "", currency: "", from: "", to: "", min: "", max: "", onlyReceipts: false, includeDeleted: false };
      renderSearchView(root);
    };
    runSearch();
  }

  async function renderChartsView(root) {
    const groups = (state.data.groups || []).filter(g => !g.deleted);
    const cur = state.analyticsCurrency || state.data.currentUser.defaultCurrency;
    const gid = state.analyticsGroupId || "";

    root.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-head">
          <h2 class="card-title">Analytics Filters</h2>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <select id="ch-group" class="compact-select">
              <option value="">All Groups & Friends</option>
              ${groups.map(g => `<option value="${g.id}" ${gid === g.id ? "selected" : ""}>${escapeHtml(g.name)}</option>`).join("")}
            </select>
            <select id="ch-cur" class="compact-select">
              ${(state.data.currencies || []).slice(0, 25).map(c => `<option value="${c.code}" ${cur === c.code ? "selected" : ""}>${c.code} (${c.symbol})</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="kpi-grid" style="margin-bottom:0;" id="ch-kpis"></div>
      </div>

      <div class="charts-grid">
        <div class="card"><div class="card-head"><h3 class="card-title">Spending by Category</h3></div><div id="ch-donut"></div></div>
        <div class="card"><div class="card-head"><h3 class="card-title">Monthly Trend (Group vs Your Share)</h3></div><div id="ch-monthly"></div></div>
        <div class="card"><div class="card-head"><h3 class="card-title">Spending by Group</h3></div><div id="ch-groups"></div></div>
        <div class="card"><div class="card-head"><h3 class="card-title">Who Paid the Most</h3></div><div id="ch-payers"></div></div>
      </div>
    `;

    $("#ch-group").onchange = (e) => { state.analyticsGroupId = e.target.value; renderChartsView(root); };
    $("#ch-cur").onchange = (e) => { state.analyticsCurrency = e.target.value; renderChartsView(root); };

    const data = await api(`/api/analytics?groupId=${encodeURIComponent(gid)}&currency=${encodeURIComponent(cur)}`);
    const sym = curSymbol(cur);
    $("#ch-kpis").innerHTML = `
      <div style="background:var(--surface-2);padding:12px;border-radius:10px;">
        <div class="kpi-label">Total Volume</div>
        <div style="font-size:22px;font-weight:800;">${fmtMoney(data.grandTotal, cur)}</div>
      </div>
      <div style="background:var(--surface-2);padding:12px;border-radius:10px;">
        <div class="kpi-label">Your Total Share</div>
        <div style="font-size:22px;font-weight:800;color:var(--accent);">${fmtMoney(data.myTotalShare, cur)}</div>
      </div>
      <div style="background:var(--surface-2);padding:12px;border-radius:10px;">
        <div class="kpi-label">Expenses Analyzed</div>
        <div style="font-size:22px;font-weight:800;">${data.expenseCount}</div>
      </div>
    `;

    window.SplitCharts.renderDonut($("#ch-donut"), Object.entries(data.byCategory || {}), sym, cur);
    window.SplitCharts.renderMonthlyBars($("#ch-monthly"), data.byMonthTotal || {}, data.byMonthMyShare || {}, sym);
    window.SplitCharts.renderHorizontalBars($("#ch-groups"), Object.entries(data.byGroup || {}), sym);
    const payerEntries = Object.entries(data.paidByMember || {}).map(([uid, v]) => [userById(uid).name, v]);
    window.SplitCharts.renderHorizontalBars($("#ch-payers"), payerEntries, sym);
  }

  function renderDefaultsView(root) {
    const defs = state.data.defaultSplits || [];
    root.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-head">
          <div>
            <h2 class="card-title">Saved Default Split Presets</h2>
            <div class="muted" style="font-size:12.5px;">Automatically applied whenever you add an expense for that group or friend.</div>
          </div>
          <button class="btn btn-sm btn-primary" id="btn-create-default">+ New Default Split</button>
        </div>
        <div class="stack">
          ${defs.map(d => {
            const targetName = d.targetType === "group" ? (groupById(d.targetId)?.name || d.targetId) : userById(d.targetId).name;
            const summary = Object.entries(d.weights || {}).map(([uid, w]) => `${userById(uid).name.split(" ")[0]}: ${w}${d.splitType === "percent" ? "%" : d.splitType === "shares" ? "x" : ""}`).join(" · ");
            return `
              <div class="balance-row">
                <div>
                  <div style="font-weight:700">${escapeHtml(d.name)} <span class="tag pro">${d.splitType}</span></div>
                  <div class="muted" style="font-size:12px;">Target: ${escapeHtml(targetName)} (${d.targetType}) · ${escapeHtml(summary)}</div>
                </div>
                <button class="btn btn-xs btn-danger" data-del-default="${d.id}">Delete</button>
              </div>
            `;
          }).join("") || `<div class="muted">No default splits saved yet. Save one from the Expense Drawer or click "+ New Default Split".</div>`}
        </div>
      </div>
    `;
    $("#btn-create-default").onclick = openNewDefaultSplitModal;
    root.querySelectorAll("[data-del-default]").forEach(b => {
      b.onclick = async () => {
        await api(`/api/defaults/${b.dataset.delDefault}`, { method: "DELETE" });
        toast("Default split removed");
        bootstrap();
      };
    });
  }

  function renderCurrenciesView(root) {
    const curs = state.data.currencies || [];
    root.innerHTML = `
      <div class="two-col">
        <div class="card">
          <div class="card-head"><h2 class="card-title">Instant Multi-Currency Converter</h2></div>
          <div class="form-grid">
            <div class="field">
              <label>Amount</label>
              <input type="number" id="fx-amt" value="100" step="0.01" />
            </div>
            <div class="field">
              <label>From Currency</label>
              <select id="fx-from">${curs.map(c => `<option value="${c.code}">${c.code} — ${c.name}</option>`).join("")}</select>
            </div>
            <div class="field">
              <label>To Currency</label>
              <select id="fx-to">${curs.map(c => `<option value="${c.code}" ${c.code === "EUR" ? "selected" : ""}>${c.code} — ${c.name}</option>`).join("")}</select>
            </div>
            <div class="field" style="justify-content:flex-end;">
              <div style="font-size:20px;font-weight:800;color:var(--accent);" id="fx-result">€92.00</div>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h2 class="card-title">Customize FX Rate (1 USD =)</h2></div>
          <div class="form-grid">
            <div class="field">
              <label>Currency</label>
              <select id="fx-edit-code">${curs.map(c => `<option value="${c.code}">${c.code} — ${c.name}</option>`).join("")}</select>
            </div>
            <div class="field">
              <label>Rate per 1 USD</label>
              <input type="number" step="0.0001" id="fx-edit-rate" value="1.00" />
            </div>
            <div class="field span-2">
              <button class="btn btn-primary" id="fx-save-rate">Update Exchange Rate</button>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">All Supported World Currencies (${curs.length})</h2>
          <input type="text" id="fx-filter" class="compact-select" placeholder="Filter currency..." />
        </div>
        <div id="fx-list" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;"></div>
      </div>
    `;

    const updateCalc = () => {
      const a = Number($("#fx-amt").value || 0);
      const from = $("#fx-from").value;
      const to = $("#fx-to").value;
      const val = convertLocal(a, from, to);
      $("#fx-result").textContent = fmtMoney(val, to);
    };
    $("#fx-amt").oninput = updateCalc;
    $("#fx-from").onchange = updateCalc;
    $("#fx-to").onchange = updateCalc;
    updateCalc();

    $("#fx-edit-code").onchange = () => {
      const c = curs.find(x => x.code === $("#fx-edit-code").value);
      if (c) $("#fx-edit-rate").value = c.rateFromUsd;
    };
    $("#fx-save-rate").onclick = async () => {
      const code = $("#fx-edit-code").value;
      const rateFromUsd = Number($("#fx-edit-rate").value);
      await api("/api/currencies/rate", { method: "POST", body: JSON.stringify({ code, rateFromUsd }) });
      toast(`Updated 1 USD = ${rateFromUsd} ${code}`);
      bootstrap();
    };

    const drawGrid = () => {
      const q = ($("#fx-filter").value || "").toLowerCase();
      const filtered = curs.filter(c => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
      $("#fx-list").innerHTML = filtered.map(c => `
        <div style="background:var(--surface-2);border:1px solid var(--border);border-radius:9px;padding:10px;">
          <div style="font-weight:700">${c.code} <span class="muted">(${escapeHtml(c.symbol)})</span></div>
          <div class="muted" style="font-size:12px">${escapeHtml(c.name)}</div>
          <div style="font-size:12px;margin-top:4px;">1 USD = <strong>${c.rateFromUsd}</strong></div>
        </div>
      `).join("");
    };
    $("#fx-filter").oninput = drawGrid;
    drawGrid();
  }

  function renderCalculatorsView(root) {
    root.innerHTML = `
      <div class="two-col">
        <div class="card">
          <div class="card-head"><h2 class="card-title">🏠 Rent Split Fairness Calculator</h2></div>
          <div class="form-grid">
            <div class="field span-2"><label>Total Monthly Rent ($)</label><input type="number" id="calc-rent-total" value="3200" /></div>
            <div class="field"><label>Room A Sq Ft + Perks (1-10)</label><input type="number" id="calc-r1" value="8" /></div>
            <div class="field"><label>Room B Sq Ft + Perks (1-10)</label><input type="number" id="calc-r2" value="6" /></div>
            <div class="field"><label>Room C Sq Ft + Perks (1-10)</label><input type="number" id="calc-r3" value="5" /></div>
            <div class="field" style="justify-content:flex-end;">
              <button class="btn btn-primary" id="calc-rent-go">Calculate Fair Shares</button>
            </div>
          </div>
          <div id="calc-rent-out" style="margin-top:14px;"></div>
        </div>

        <div class="card">
          <div class="card-head"><h2 class="card-title">🍽️ Tip, Tax & Guest Calculator</h2></div>
          <div class="form-grid">
            <div class="field"><label>Bill Subtotal</label><input type="number" id="calc-bill" value="140" /></div>
            <div class="field"><label>Tax %</label><input type="number" id="calc-taxp" value="8.5" /></div>
            <div class="field"><label>Tip %</label><input type="number" id="calc-tipp" value="18" /></div>
            <div class="field"><label>Number of People</label><input type="number" id="calc-ppl" value="4" min="1" /></div>
            <div class="field span-2"><button class="btn btn-primary" id="calc-tip-go">Calculate Per Person</button></div>
          </div>
          <div id="calc-tip-out" style="margin-top:14px;"></div>
        </div>
      </div>
    `;

    const runRent = () => {
      const total = Number($("#calc-rent-total").value || 0);
      const weights = [Number($("#calc-r1").value || 0), Number($("#calc-r2").value || 0), Number($("#calc-r3").value || 0)];
      const sum = weights.reduce((a, b) => a + b, 0) || 1;
      const shares = weights.map(w => (total * w) / sum);
      $("#calc-rent-out").innerHTML = `
        <div class="stack">
          ${shares.map((s, idx) => `<div class="balance-row"><span>Room ${String.fromCharCode(65 + idx)}</span><strong>$${s.toFixed(2)} (${((weights[idx]/sum)*100).toFixed(1)}%)</strong></div>`).join("")}
          <button class="btn btn-sm btn-secondary" id="calc-to-exp">Create Rent Expense from Calculation</button>
        </div>
      `;
      $("#calc-to-exp").onclick = () => {
        openExpenseDrawer({});
        $("#exp-desc").value = "Fair Rent Split";
        $("#exp-cost").value = total.toFixed(2);
        $("#exp-category").value = "home";
      };
    };
    $("#calc-rent-go").onclick = runRent;
    runRent();

    const runTip = () => {
      const b = Number($("#calc-bill").value || 0);
      const tx = b * (Number($("#calc-taxp").value || 0) / 100);
      const tp = b * (Number($("#calc-tipp").value || 0) / 100);
      const tot = b + tx + tp;
      const n = Math.max(1, Number($("#calc-ppl").value || 1));
      $("#calc-tip-out").innerHTML = `
        <div class="balance-row"><span>Total with Tax ($${tx.toFixed(2)}) & Tip ($${tp.toFixed(2)})</span><strong>$${tot.toFixed(2)}</strong></div>
        <div class="balance-row" style="margin-top:8px;"><span>Each Person Pays</span><strong class="pos">$${(tot / n).toFixed(2)}</strong></div>
      `;
    };
    $("#calc-tip-go").onclick = runTip;
    runTip();
  }

  function renderSettingsView(root) {
    const u = state.data.currentUser;
    const curs = state.data.currencies || [];
    root.innerHTML = `
      <div class="two-col">
        <div class="card">
          <div class="card-head"><h2 class="card-title">Profile & Preferences</h2></div>
          <div class="form-grid">
            <div class="field span-2"><label>Display Name</label><input type="text" id="set-name" value="${escapeHtml(u.name)}" /></div>
            <div class="field">
              <label>Default Currency</label>
              <select id="set-cur">${curs.map(c => `<option value="${c.code}" ${c.code === u.defaultCurrency ? "selected" : ""}>${c.code} — ${c.name}</option>`).join("")}</select>
            </div>
            <div class="field">
              <label>Language (8 supported)</label>
              <select id="set-lang">
                ${[["en","English"],["es","Español"],["fr","Français"],["de","Deutsch"],["hi","हिन्दी"],["ja","日本語"],["pt","Português"],["zh","中文"]].map(([k,v]) => `<option value="${k}" ${u.language===k?"selected":""}>${v}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label>Theme</label>
              <select id="set-theme">
                <option value="dark" ${u.theme==="dark"?"selected":""}>Dark Fintech</option>
                <option value="light" ${u.theme==="light"?"selected":""}>Light Crisp</option>
              </select>
            </div>
            <div class="field" style="justify-content:flex-end;">
              <button class="btn btn-primary" id="set-save">Save Preferences</button>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h2 class="card-title">Data, Offline Mode & Cloud Sync</h2></div>
          <div class="stack">
            <button class="btn btn-secondary" id="set-export-csv">⬇ Download Full CSV Backup</button>
            <button class="btn btn-outline" id="set-sync-now">☁ Sync Offline Queue (${state.outbox.length} pending)</button>
            <div class="muted" style="font-size:12.5px;">
              SplitBro runs natively on Java 21 + local JSON persistence with zero ads and all Pro features unlocked.
            </div>
          </div>
        </div>
      </div>
    `;

    $("#set-save").onclick = async () => {
      await api("/api/settings", {
        method: "POST",
        body: JSON.stringify({
          name: $("#set-name").value,
          defaultCurrency: $("#set-cur").value,
          language: $("#set-lang").value,
          theme: $("#set-theme").value
        })
      });
      toast("Preferences saved!");
      bootstrap();
    };
    $("#set-export-csv").onclick = () => downloadCsv("");
    $("#set-sync-now").onclick = syncOutbox;
  }

  function convertLocal(amount, fromCode, toCode) {
    if (fromCode === toCode) return amount;
    const curs = state.data?.currencies || [];
    const f = curs.find(c => c.code === fromCode)?.rateFromUsd || 1;
    const t = curs.find(c => c.code === toCode)?.rateFromUsd || 1;
    return (amount / f) * t;
  }

  // ---------- Expense Detail Modal (Comments, Convert Currency, Edit, Delete) ----------
  function openExpenseDetailModal(expenseId) {
    const e = (state.data.expenses || []).find(x => x.id === expenseId);
    if (!e) return;
    const grp = e.groupId ? groupById(e.groupId) : null;
    const curs = state.data.currencies || [];

    openModal(e.description, `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
        <div>
          <div style="font-size:26px;font-weight:800;">${fmtMoney(e.cost, e.currencyCode)}</div>
          <div class="muted" style="font-size:12px;">${e.date} · ${e.category} · ${e.splitType} ${grp ? `· ${escapeHtml(grp.name)}` : ""}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-sm btn-secondary" id="det-edit">Edit</button>
          <button class="btn btn-sm btn-danger" id="det-del">${e.deleted ? "Restore" : "Delete"}</button>
        </div>
      </div>

      <div style="background:var(--surface-2);padding:12px;border-radius:10px;margin-bottom:14px;">
        <div style="font-weight:700;margin-bottom:8px;">Split Breakdown</div>
        <div class="stack">
          ${(e.shares || []).map(s => {
            const u = userById(s.userId);
            return `<div style="display:flex;justify-content:space-between;font-size:13px;">
              <span>${escapeHtml(u.name)}</span>
              <span>Paid <strong>${fmtMoney(s.paidShare, e.currencyCode)}</strong> · Owes <strong>${fmtMoney(s.owedShare, e.currencyCode)}</strong></span>
            </div>`;
          }).join("")}
        </div>
      </div>

      ${e.items?.length ? `
        <div style="background:var(--surface-2);padding:12px;border-radius:10px;margin-bottom:14px;">
          <div style="font-weight:700;margin-bottom:8px;">Itemized Receipt (Tax ${fmtMoney(e.taxAmount, e.currencyCode)} · Tip ${fmtMoney(e.tipAmount, e.currencyCode)})</div>
          <div class="stack">
            ${e.items.map(it => `
              <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                <span>${it.quantity}× ${escapeHtml(it.name)} <span class="muted">(${it.assignedUserIds.map(id => userById(id).name.split(" ")[0]).join(", ")})</span></span>
                <strong>${fmtMoney(it.price * it.quantity, e.currencyCode)}</strong>
              </div>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;">
        <select id="det-conv-cur" class="compact-select" style="flex:1;">
          ${curs.slice(0, 30).map(c => `<option value="${c.code}" ${c.code === state.data.currentUser.defaultCurrency ? "selected" : ""}>Convert to ${c.code} (${c.name})</option>`).join("")}
        </select>
        <button class="btn btn-sm btn-primary" id="det-conv-btn">Convert Currency (Pro)</button>
      </div>

      ${e.notes ? `<div class="muted" style="margin-bottom:12px;font-size:12.5px;">Note: ${escapeHtml(e.notes)}</div>` : ""}

      <div style="border-top:1px solid var(--border);padding-top:12px;">
        <div style="font-weight:700;margin-bottom:8px;">Comments (${(e.comments || []).length})</div>
        <div class="stack" style="margin-bottom:10px;">
          ${(e.comments || []).map(c => `
            <div style="background:var(--surface-2);padding:8px 10px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;">
              <div><strong>${escapeHtml(userById(c.userId).name)}:</strong> ${escapeHtml(c.content)}</div>
              <button class="btn btn-xs btn-outline" data-del-cmt="${c.id}">✕</button>
            </div>
          `).join("") || `<div class="muted" style="font-size:12px;">No comments yet.</div>`}
        </div>
        <div style="display:flex;gap:8px;">
          <input type="text" id="det-cmt-input" placeholder="Add a comment..." style="flex:1;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--text);" />
          <button class="btn btn-sm btn-primary" id="det-cmt-send">Send</button>
        </div>
      </div>
    `);

    $("#det-edit").onclick = () => {
      closeModal();
      openExpenseDrawer({ editExpense: e });
    };
    $("#det-del").onclick = async () => {
      await api(`/api/expenses/${e.id}/${e.deleted ? "restore" : "delete"}`, { method: "POST", body: "{}" });
      toast(e.deleted ? "Expense restored" : "Expense deleted");
      closeModal();
      bootstrap();
    };
    $("#det-conv-btn").onclick = async () => {
      const targetCurrency = $("#det-conv-cur").value;
      await api(`/api/expenses/${e.id}/convert`, { method: "POST", body: JSON.stringify({ targetCurrency }) });
      toast(`Converted expense to ${targetCurrency}`);
      closeModal();
      bootstrap();
    };
    $("#det-cmt-send").onclick = async () => {
      const content = $("#det-cmt-input").value.trim();
      if (!content) return;
      if (state.offline) {
        queueOfflineOp("add_comment", { expenseId: e.id, content });
        closeModal();
        return;
      }
      await api(`/api/expenses/${e.id}/comments`, { method: "POST", body: JSON.stringify({ content }) });
      await bootstrap();
      openExpenseDetailModal(e.id);
    };
    $$("[data-del-cmt]").forEach(btn => {
      btn.onclick = async () => {
        await api(`/api/expenses/${e.id}/comments/${btn.dataset.delCmt}`, { method: "DELETE" });
        await bootstrap();
        openExpenseDetailModal(e.id);
      };
    });
  }

  // ---------- Expense Drawer (Standard Splits + Receipt Scanner + Itemization) ----------
  function openExpenseDrawer(opts = {}) {
    const d = state.drawer;
    const me = state.data.currentUser;
    const curs = state.data.currencies || [];
    const groups = (state.data.groups || []).filter(g => !g.deleted);

    $("#exp-currency").innerHTML = curs.map(c => `<option value="${c.code}">${c.code} (${c.symbol}) — ${c.name}</option>`).join("");
    $("#exp-group").innerHTML = `<option value="">No group (Direct with friends)</option>` +
      groups.map(g => `<option value="${g.id}">${escapeHtml(g.name)}</option>`).join("");

    d.open = true;
    d.receiptImageData = "";

    if (opts.editExpense) {
      const e = opts.editExpense;
      d.editingId = e.id;
      $("#drawer-title").textContent = "Edit Expense";
      $("#exp-desc").value = e.description;
      $("#exp-cost").value = e.cost;
      $("#exp-currency").value = e.currencyCode;
      $("#exp-group").value = e.groupId || "";
      $("#exp-category").value = e.category;
      $("#exp-date").value = e.date;
      $("#exp-repeat").value = e.repeatInterval || "none";
      $("#exp-notes").value = e.notes || "";
      $("#receipt-raw-text").value = e.receiptText || "";
      d.splitType = e.splitType || "equal";
      d.participants = (e.shares || []).map(s => s.userId);
      d.paidBy = {};
      d.weights = {};
      (e.shares || []).forEach(s => {
        d.paidBy[s.userId] = s.paidShare;
        d.weights[s.userId] = s.inputWeight || s.owedShare;
      });
      d.items = (e.items || []).map(it => Object.assign({}, it));
      d.tax = e.taxAmount || 0;
      d.tip = e.tipAmount || 0;
    } else {
      d.editingId = null;
      $("#drawer-title").textContent = "Add Expense (Unlimited Pro)";
      $("#exp-desc").value = "";
      $("#exp-cost").value = "";
      $("#exp-group").value = opts.groupId || "";
      const grp = opts.groupId ? groupById(opts.groupId) : null;
      $("#exp-currency").value = grp ? grp.defaultCurrency : me.defaultCurrency;
      $("#exp-category").value = "general";
      $("#exp-date").value = new Date().toISOString().slice(0, 10);
      $("#exp-repeat").value = "none";
      $("#exp-notes").value = "";
      $("#receipt-raw-text").value = "";
      d.splitType = "equal";
      d.participants = grp ? [...grp.memberIds] : (opts.friendId ? [me.id, opts.friendId] : [me.id, ...(state.data.friendIds || []).slice(0, 1)]);
      d.paidBy = { [me.id]: 0 };
      d.weights = {};
      d.items = [
        { id: "it_new_1", name: "Shared Dish", quantity: 1, price: 24.00, assignedUserIds: [...d.participants] }
      ];
      d.tax = 0;
      d.tip = 0;
    }

    $("#itemize-tax").value = d.tax;
    $("#itemize-tip").value = d.tip;
    $("#exp-save-as-default").checked = false;
    $("#exp-default-name").classList.add("hidden");

    switchExpenseTab(opts.openItemize ? "itemize" : "details");
    if (opts.openItemize) selectSplitMode("itemized");
    else selectSplitMode(d.splitType);

    renderParticipantChips();
    checkAndShowDefaultSplitBanner();
    renderSplitRows();
    renderItemizeItems();

    $("#expense-backdrop").classList.remove("hidden");
    $("#expense-drawer").classList.remove("hidden");
  }

  function closeExpenseDrawer() {
    state.drawer.open = false;
    $("#expense-backdrop").classList.add("hidden");
    $("#expense-drawer").classList.add("hidden");
  }

  function switchExpenseTab(tab) {
    state.drawer.tab = tab;
    $$("[data-exp-tab]").forEach(b => b.classList.toggle("active", b.dataset.expTab === tab));
    $("#exp-tab-details").classList.toggle("hidden", tab !== "details");
    $("#exp-tab-splits").classList.toggle("hidden", tab !== "splits");
    $("#exp-tab-itemize").classList.toggle("hidden", tab !== "itemize");
    if (tab === "splits") renderSplitRows();
    if (tab === "itemize") renderItemizeItems();
  }

  function selectSplitMode(mode) {
    state.drawer.splitType = mode;
    $$("#split-mode-segmented button").forEach(b => b.classList.toggle("active", b.dataset.split === mode));
    $$("#quick-split-mode-chips [data-qsplit]").forEach(b => b.classList.toggle("selected", b.dataset.qsplit === mode));
    const header = $("#split-weight-col-header");
    header.textContent = mode === "equal" ? "Equal" : mode === "exact" ? "Exact $" : mode === "percent" ? "Percentage %" : mode === "shares" ? "Shares" : mode === "adjustment" ? "+/- Adj" : "Items Sub";
    const pctBar = $("#percent-helper-bar");
    if (pctBar) pctBar.classList.toggle("hidden", mode !== "percent");
    if (mode === "percent") {
      const parts = state.drawer.participants;
      const missing = parts.some(uid => state.drawer.weights[uid] == null);
      if (missing && parts.length) {
        const even = Number((100 / parts.length).toFixed(2));
        let acc = 0;
        parts.forEach((uid, idx) => {
          const val = idx === parts.length - 1 ? Number((100 - acc).toFixed(2)) : even;
          state.drawer.weights[uid] = val;
          acc += val;
        });
      }
    }
    renderSplitRows();
  }

  function renderParticipantChips() {
    const allUsers = state.data.users || [];
    $("#exp-participants-chips").innerHTML = allUsers.map(u => {
      const sel = state.drawer.participants.includes(u.id);
      return `<button type="button" class="chip ${sel ? "selected" : ""}" data-part="${u.id}">
        <span class="avatar sm" style="background:${u.avatarColor}">${initials(u.name)}</span>
        <span>${escapeHtml(u.name)}</span>
      </button>`;
    }).join("");

    $$("[data-part]").forEach(btn => {
      btn.onclick = () => {
        const uid = btn.dataset.part;
        const list = state.drawer.participants;
        if (list.includes(uid)) {
          if (list.length <= 1) return;
          state.drawer.participants = list.filter(x => x !== uid);
        } else {
          state.drawer.participants.push(uid);
        }
        renderParticipantChips();
        renderSplitRows();
        renderItemizeItems();
        checkAndShowDefaultSplitBanner();
      };
    });
  }

  function checkAndShowDefaultSplitBanner() {
    const gid = $("#exp-group").value;
    const defs = state.data.defaultSplits || [];
    let match = null;
    if (gid) {
      match = defs.find(d => d.targetType === "group" && d.targetId === gid);
    } else if (state.drawer.participants.length === 2) {
      const other = state.drawer.participants.find(id => id !== state.data.currentUser.id);
      if (other) match = defs.find(d => d.targetType === "friend" && d.targetId === other);
    }
    const banner = $("#default-split-banner");
    if (match) {
      banner.classList.remove("hidden");
      $("#default-split-banner-text").textContent = `Saved Default Split available: "${match.name}" (${match.splitType})`;
      $("#btn-apply-default-split").onclick = () => {
        state.drawer.weights = Object.assign({}, match.weights);
        selectSplitMode(match.splitType);
        switchExpenseTab("splits");
        toast(`Applied "${match.name}"`);
      };
    } else {
      banner.classList.add("hidden");
    }
  }

  function computePreviewShares() {
    const d = state.drawer;
    const parts = d.participants;
    const total = Number($("#exp-cost").value || 0);
    const n = parts.length || 1;
    const me = state.data.currentUser.id;

    // Ensure at least one payer defaults to total if all paid are 0
    let paidSum = parts.reduce((acc, uid) => acc + Number(d.paidBy[uid] || 0), 0);
    const effectivePaid = {};
    parts.forEach(uid => effectivePaid[uid] = Number(d.paidBy[uid] || 0));
    if (paidSum === 0 && total > 0) {
      const firstPayer = parts.includes(me) ? me : parts[0];
      effectivePaid[firstPayer] = total;
    }

    const owed = {};
    let validation = "";

    if (d.splitType === "itemized") {
      const sub = {};
      parts.forEach(u => sub[u] = 0);
      let itemsSum = 0;
      d.items.forEach(it => {
        const line = Number(it.price || 0) * Math.max(1, Number(it.quantity || 1));
        itemsSum += line;
        const assignees = it.assignedUserIds?.length ? it.assignedUserIds.filter(u => parts.includes(u)) : parts;
        const per = assignees.length ? line / assignees.length : 0;
        assignees.forEach(u => sub[u] = (sub[u] || 0) + per);
      });
      const extras = Number(d.tax || 0) + Number(d.tip || 0);
      parts.forEach(u => {
        const shareExtra = itemsSum > 0 ? extras * (sub[u] / itemsSum) : extras / n;
        owed[u] = sub[u] + shareExtra;
      });
      const grand = itemsSum + extras;
      $("#exp-cost").value = grand.toFixed(2);
      if (paidSum === 0 && grand > 0) {
        const firstPayer = parts.includes(me) ? me : parts[0];
        effectivePaid[firstPayer] = grand;
      }
      validation = `Itemized total: ${grand.toFixed(2)} (Tax + Tip distributed proportionally)`;
    } else if (d.splitType === "equal") {
      parts.forEach(u => owed[u] = total / n);
      validation = `Split equally across ${n} people`;
    } else if (d.splitType === "exact") {
      let s = 0;
      parts.forEach(u => { owed[u] = Number(d.weights[u] || 0); s += owed[u]; });
      const diff = total - s;
      validation = Math.abs(diff) < 0.02 ? "Exact amounts match total ✓" : `Remaining to assign: ${diff.toFixed(2)}`;
    } else if (d.splitType === "percent") {
      let pctSum = 0;
      parts.forEach(u => {
        const w = d.weights[u] != null ? Number(d.weights[u]) : (100 / n);
        pctSum += w;
        owed[u] = (total * w) / 100;
      });
      validation = Math.abs(pctSum - 100) < 0.1 ? "Percentages equal 100% ✓" : `Percentages sum to ${pctSum.toFixed(1)}% (must be 100%)`;
    } else if (d.splitType === "shares") {
      let shSum = 0;
      parts.forEach(u => shSum += (d.weights[u] != null ? Number(d.weights[u]) : 1));
      parts.forEach(u => {
        const w = d.weights[u] != null ? Number(d.weights[u]) : 1;
        owed[u] = shSum > 0 ? (total * w) / shSum : 0;
      });
      validation = `Total shares: ${shSum.toFixed(2)}`;
    } else if (d.splitType === "adjustment") {
      let adjSum = 0;
      parts.forEach(u => adjSum += Number(d.weights[u] || 0));
      const base = (total - adjSum) / n;
      parts.forEach(u => owed[u] = base + Number(d.weights[u] || 0));
      validation = base >= 0 ? `Base equal split ${base.toFixed(2)} + adjustments` : "Adjustments exceed total!";
    }

    return { effectivePaid, owed, validation };
  }

  function renderSplitRows() {
    const d = state.drawer;
    const cur = $("#exp-currency").value || "USD";
    const { effectivePaid, owed, validation } = computePreviewShares();
    const tbody = $("#split-rows-body");

    tbody.innerHTML = d.participants.map(uid => {
      const u = userById(uid);
      const paidVal = effectivePaid[uid] || 0;
      const owedVal = owed[uid] || 0;
      const net = paidVal - owedVal;
      const defWeight = d.splitType === "percent" ? (100 / d.participants.length).toFixed(1) : d.splitType === "shares" ? "1" : "0";
      const weightVal = d.weights[uid] != null ? d.weights[uid] : defWeight;
      const disabledWeight = (d.splitType === "equal" || d.splitType === "itemized") ? "disabled" : "";
      const weightInputHtml = d.splitType === "percent"
        ? `<div class="pct-cell"><input type="range" class="pct-slider" min="0" max="100" step="0.5" data-weight-slider="${uid}" value="${weightVal}" /><input type="number" step="0.1" min="0" max="100" data-weight="${uid}" value="${weightVal}" style="width:68px;" /></div>`
        : `<input type="number" step="0.01" data-weight="${uid}" value="${weightVal}" ${disabledWeight} />`;
      return `
        <tr>
          <td><strong>${escapeHtml(u.name)}</strong></td>
          <td><input type="number" step="0.01" min="0" data-paid="${uid}" value="${paidVal.toFixed(2)}" /></td>
          <td>${weightInputHtml}</td>
          <td>${fmtMoney(owedVal, cur)}</td>
          <td class="${net >= 0 ? "pos" : "neg"}">${net >= 0 ? "+" : ""}${fmtMoney(net, cur)}</td>
        </tr>
      `;
    }).join("");

    $("#split-validation-msg").textContent = validation;
    $("#exp-live-preview").textContent = validation;
    renderPercentTrack();

    $$("[data-paid]").forEach(inp => {
      inp.oninput = () => {
        state.drawer.paidBy[inp.dataset.paid] = Number(inp.value || 0);
        updateSplitPreviewOnly();
      };
    });
    const handleWeightChange = (uid, rawVal) => {
      const val = Math.max(0, Number(rawVal || 0));
      state.drawer.weights[uid] = val;
      if (state.drawer.splitType === "percent" && state.drawer.participants.length === 2) {
        const other = state.drawer.participants.find(x => x !== uid);
        if (other && val <= 100) {
          state.drawer.weights[other] = Number((100 - val).toFixed(2));
          const otherInp = document.querySelector(`[data-weight="${other}"]`);
          const otherSl = document.querySelector(`[data-weight-slider="${other}"]`);
          if (otherInp) otherInp.value = state.drawer.weights[other];
          if (otherSl) otherSl.value = state.drawer.weights[other];
        }
      }
      updateSplitPreviewOnly();
    };
    $$("[data-weight]").forEach(inp => {
      inp.oninput = () => {
        const uid = inp.dataset.weight;
        const sl = document.querySelector(`[data-weight-slider="${uid}"]`);
        if (sl) sl.value = inp.value;
        handleWeightChange(uid, inp.value);
      };
    });
    $$("[data-weight-slider]").forEach(sl => {
      sl.oninput = () => {
        const uid = sl.dataset.weightSlider;
        const inp = document.querySelector(`[data-weight="${uid}"]`);
        if (inp) inp.value = sl.value;
        handleWeightChange(uid, sl.value);
      };
    });
  }

  function renderPercentTrack() {
    const track = $("#percent-track");
    if (!track || state.drawer.splitType !== "percent") return;
    const colors = ["#10b981", "#6366f1", "#f59e0b", "#ec4899", "#06b6d4"];
    const parts = state.drawer.participants;
    track.innerHTML = parts.map((uid, i) => {
      const w = Math.max(0, Math.min(100, Number(state.drawer.weights[uid] ?? (100 / parts.length))));
      return `<div class="percent-seg" title="${escapeHtml(userById(uid).name)}: ${w.toFixed(1)}%" style="width:${w}%;background:${colors[i % colors.length]};"></div>`;
    }).join("");
  }

  function updateSplitPreviewOnly() {
    const cur = $("#exp-currency").value || "USD";
    const { effectivePaid, owed, validation } = computePreviewShares();
    $("#split-validation-msg").textContent = validation;
    $("#exp-live-preview").textContent = validation;
    renderPercentTrack();
    const rows = $$("#split-rows-body tr");
    state.drawer.participants.forEach((uid, i) => {
      if (!rows[i]) return;
      const net = (effectivePaid[uid] || 0) - (owed[uid] || 0);
      rows[i].children[3].textContent = fmtMoney(owed[uid] || 0, cur);
      rows[i].children[4].textContent = `${net >= 0 ? "+" : ""}${fmtMoney(net, cur)}`;
      rows[i].children[4].className = net >= 0 ? "pos" : "neg";
    });
  }

  function renderItemizeItems() {
    const d = state.drawer;
    const cur = $("#exp-currency").value || "USD";
    const list = $("#itemize-items-list");
    list.innerHTML = d.items.map((it, idx) => `
      <div class="itemize-row">
        <div class="itemize-row-top">
          <input type="text" data-it-name="${idx}" value="${escapeHtml(it.name)}" placeholder="Item name" />
          <input type="number" min="1" data-it-qty="${idx}" value="${it.quantity || 1}" title="Qty" />
          <input type="number" step="0.01" min="0" data-it-price="${idx}" value="${Number(it.price || 0).toFixed(2)}" title="Unit price" />
          <button type="button" class="btn btn-xs btn-danger" data-it-del="${idx}">✕</button>
        </div>
        <div class="chip-grid">
          ${d.participants.map(uid => {
            const u = userById(uid);
            const active = (it.assignedUserIds || []).includes(uid);
            return `<button type="button" class="chip ${active ? "selected" : ""}" data-it-assign="${idx}:${uid}">${escapeHtml(u.name.split(" ")[0])}</button>`;
          }).join("")}
        </div>
      </div>
    `).join("");

    $$("[data-it-name]").forEach(inp => inp.oninput = () => { d.items[inp.dataset.itName].name = inp.value; });
    $$("[data-it-qty]").forEach(inp => inp.oninput = () => { d.items[inp.dataset.itQty].quantity = Math.max(1, Number(inp.value || 1)); refreshItemizeSummary(cur); });
    $$("[data-it-price]").forEach(inp => inp.oninput = () => { d.items[inp.dataset.itPrice].price = Number(inp.value || 0); refreshItemizeSummary(cur); });
    $$("[data-it-del]").forEach(btn => btn.onclick = () => { d.items.splice(Number(btn.dataset.itDel), 1); renderItemizeItems(); });
    $$("[data-it-assign]").forEach(btn => {
      btn.onclick = () => {
        const [idx, uid] = btn.dataset.itAssign.split(":");
        const item = d.items[Number(idx)];
        item.assignedUserIds = item.assignedUserIds || [];
        if (item.assignedUserIds.includes(uid)) item.assignedUserIds = item.assignedUserIds.filter(x => x !== uid);
        else item.assignedUserIds.push(uid);
        renderItemizeItems();
      };
    });
    refreshItemizeSummary(cur);
  }

  function refreshItemizeSummary(cur) {
    const d = state.drawer;
    d.tax = Number($("#itemize-tax").value || 0);
    d.tip = Number($("#itemize-tip").value || 0);
    if (d.splitType === "itemized") {
      const { owed } = computePreviewShares();
      $("#itemize-live-summary").innerHTML = d.participants.map(uid =>
        `<div>${escapeHtml(userById(uid).name)}: <strong>${fmtMoney(owed[uid] || 0, cur)}</strong></div>`
      ).join("");
    } else {
      const sub = d.items.reduce((a, it) => a + (Number(it.price || 0) * Number(it.quantity || 1)), 0);
      $("#itemize-live-summary").innerHTML = `Items subtotal: <strong>${fmtMoney(sub, cur)}</strong> · Tax + Tip: <strong>${fmtMoney(d.tax + d.tip, cur)}</strong><br/><span class="muted">Switch Split Method to "Itemized" (auto-enabled when scanning).</span>`;
    }
  }

  async function saveExpenseFromDrawer() {
    const d = state.drawer;
    const desc = $("#exp-desc").value.trim();
    if (!desc) {
      toast("Please enter a description", true);
      switchExpenseTab("details");
      return;
    }
    const { effectivePaid } = computePreviewShares();
    const shares = d.participants.map(uid => ({
      userId: uid,
      paidShare: Number((effectivePaid[uid] || 0).toFixed(2)),
      inputWeight: d.weights[uid] != null ? Number(d.weights[uid]) : (d.splitType === "percent" ? 100 / d.participants.length : d.splitType === "shares" ? 1 : 0)
    }));

    const payload = {
      groupId: $("#exp-group").value,
      description: desc,
      cost: Number($("#exp-cost").value || 0),
      currencyCode: $("#exp-currency").value,
      category: $("#exp-category").value,
      date: $("#exp-date").value,
      splitType: d.splitType,
      repeatInterval: $("#exp-repeat").value,
      notes: $("#exp-notes").value,
      receiptText: $("#receipt-raw-text").value,
      receiptImageData: d.receiptImageData || "",
      taxAmount: Number($("#itemize-tax").value || 0),
      tipAmount: Number($("#itemize-tip").value || 0),
      shares,
      items: d.items
    };

    if (state.offline) {
      queueOfflineOp("create_expense", payload);
      closeExpenseDrawer();
      return;
    }

    try {
      if (d.editingId) {
        await api(`/api/expenses/${d.editingId}`, { method: "PUT", body: JSON.stringify(payload) });
        toast("Expense updated!");
      } else {
        await api("/api/expenses", { method: "POST", body: JSON.stringify(payload) });
        toast("Expense saved!");
      }

      if ($("#exp-save-as-default").checked && d.splitType !== "itemized") {
        const gid = $("#exp-group").value;
        const targetType = gid ? "group" : "friend";
        const targetId = gid || d.participants.find(id => id !== state.data.currentUser.id) || "";
        if (targetId) {
          const weightsMap = {};
          shares.forEach(s => weightsMap[s.userId] = s.inputWeight);
          await api("/api/defaults", {
            method: "POST",
            body: JSON.stringify({
              targetType,
              targetId,
              name: $("#exp-default-name").value.trim() || `${d.splitType} preset`,
              splitType: d.splitType,
              weights: weightsMap
            })
          });
          toast("Default split preset saved!");
        }
      }

      closeExpenseDrawer();
      await bootstrap();
    } catch (err) {
      toast(err.message, true);
    }
  }

  function queueOfflineOp(kind, payload) {
    state.outbox.push({ kind, payload, queuedAt: new Date().toISOString() });
    localStorage.setItem("splitbro_outbox", JSON.stringify(state.outbox));
    renderTopbar();
    toast("Saved offline — will sync to Java backend when back online");
  }

  async function syncOutbox() {
    if (!state.outbox.length) {
      toast("Everything is already synced!");
      return;
    }
    const res = await api("/api/sync", { method: "POST", body: JSON.stringify({ operations: state.outbox }) });
    state.outbox = [];
    localStorage.setItem("splitbro_outbox", "[]");
    state.data = res.bootstrap;
    toast(`Synced ${res.applied} offline change(s) to server!`);
    renderAll();
  }

  // ---------- Modals ----------
  function openModal(title, html) {
    $("#modal-title").textContent = title;
    $("#modal-body").innerHTML = html;
    $("#modal-backdrop").classList.remove("hidden");
  }
  function closeModal() {
    $("#modal-backdrop").classList.add("hidden");
  }

  function openSettleModal(prefill = {}) {
    const users = state.data.users || [];
    const me = state.data.currentUser;
    const curs = state.data.currencies || [];
    openModal("Settle Up & Payment Integrations", `
      <div class="form-grid">
        <div class="field">
          <label>Payer (Who is paying)</label>
          <select id="stl-from">${users.map(u => `<option value="${u.id}" ${(prefill.fromUserId || me.id) === u.id ? "selected" : ""}>${escapeHtml(u.name)}</option>`).join("")}</select>
        </div>
        <div class="field">
          <label>Recipient (Who receives)</label>
          <select id="stl-to">${users.map(u => `<option value="${u.id}" ${prefill.toUserId === u.id ? "selected" : ""}>${escapeHtml(u.name)}</option>`).join("")}</select>
        </div>
        <div class="field">
          <label>Amount</label>
          <input type="number" step="0.01" id="stl-amt" value="${prefill.amount ? Number(prefill.amount).toFixed(2) : ""}" placeholder="0.00" />
        </div>
        <div class="field">
          <label>Currency</label>
          <select id="stl-cur">${curs.slice(0, 30).map(c => `<option value="${c.code}" ${c.code === me.defaultCurrency ? "selected" : ""}>${c.code} (${c.symbol})</option>`).join("")}</select>
        </div>
        <div class="field">
          <label>Payment Method</label>
          <select id="stl-method">
            <option value="cash">Cash</option>
            <option value="venmo">Venmo</option>
            <option value="paypal">PayPal</option>
            <option value="upi">UPI / Instant</option>
            <option value="bank">Bank Transfer / Zelle</option>
          </select>
        </div>
        <div class="field">
          <label>Reference / Memo</label>
          <input type="text" id="stl-notes" placeholder="Optional txn ID" />
        </div>
        <div class="field span-2">
          <button class="btn btn-primary" id="stl-submit">Record Payment</button>
        </div>
      </div>
    `);
    $("#stl-submit").onclick = async () => {
      try {
        await api("/api/settle", {
          method: "POST",
          body: JSON.stringify({
            fromUserId: $("#stl-from").value,
            toUserId: $("#stl-to").value,
            amount: Number($("#stl-amt").value || 0),
            currencyCode: $("#stl-cur").value,
            paymentMethod: $("#stl-method").value,
            groupId: prefill.groupId || "",
            notes: $("#stl-notes").value
          })
        });
        toast("Payment recorded!");
        closeModal();
        bootstrap();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  function openGroupModal(existing = null) {
    const users = state.data.users || [];
    const curs = state.data.currencies || [];
    const selectedMembers = new Set(existing ? existing.memberIds : [state.data.currentUser.id]);
    openModal(existing ? "Edit Group" : "Create Group", `
      <div class="form-grid">
        <div class="field span-2"><label>Group Name</label><input type="text" id="gm-name" value="${escapeHtml(existing?.name || "")}" placeholder="e.g., Goa Beach Trip" /></div>
        <div class="field">
          <label>Group Type</label>
          <select id="gm-type">
            ${["trip","home","couple","event","other"].map(t => `<option value="${t}" ${(existing?.type || "trip") === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Default Currency</label>
          <select id="gm-cur">${curs.slice(0, 30).map(c => `<option value="${c.code}" ${(existing?.defaultCurrency || state.data.currentUser.defaultCurrency) === c.code ? "selected" : ""}>${c.code}</option>`).join("")}</select>
        </div>
        <div class="field span-2">
          <label>Members</label>
          <div class="chip-grid">
            ${users.map(u => `<button type="button" class="chip ${selectedMembers.has(u.id) ? "selected" : ""}" data-gm-mem="${u.id}">${escapeHtml(u.name)}</button>`).join("")}
          </div>
        </div>
        <div class="field span-2">
          <label class="checkbox-row"><input type="checkbox" id="gm-simp" ${existing ? (existing.simplifyDebts ? "checked" : "") : "checked"} /> Simplify group debts</label>
        </div>
        <div class="field span-2"><button class="btn btn-primary" id="gm-save">${existing ? "Save Changes" : "Create Group"}</button></div>
      </div>
    `);
    $$("[data-gm-mem]").forEach(btn => {
      btn.onclick = () => {
        const id = btn.dataset.gmMem;
        if (selectedMembers.has(id) && id !== state.data.currentUser.id) selectedMembers.delete(id);
        else selectedMembers.add(id);
        btn.classList.toggle("selected", selectedMembers.has(id));
      };
    });
    $("#gm-save").onclick = async () => {
      try {
        const body = {
          name: $("#gm-name").value,
          type: $("#gm-type").value,
          defaultCurrency: $("#gm-cur").value,
          simplifyDebts: $("#gm-simp").checked,
          memberIds: Array.from(selectedMembers)
        };
        if (existing) await api(`/api/groups/${existing.id}`, { method: "PUT", body: JSON.stringify(body) });
        else await api("/api/groups", { method: "POST", body: JSON.stringify(body) });
        toast(existing ? "Group updated!" : "Group created!");
        closeModal();
        bootstrap();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  function openFriendModal() {
    openModal("Add Friend", `
      <div class="form-grid">
        <div class="field span-2"><label>Name</label><input type="text" id="fm-name" placeholder="e.g., Elena Vance" /></div>
        <div class="field span-2"><label>Email</label><input type="email" id="fm-email" placeholder="elena@example.com" /></div>
        <div class="field span-2"><button class="btn btn-primary" id="fm-save">Add Friend</button></div>
      </div>
    `);
    $("#fm-save").onclick = async () => {
      try {
        await api("/api/friends", { method: "POST", body: JSON.stringify({ name: $("#fm-name").value, email: $("#fm-email").value }) });
        toast("Friend added!");
        closeModal();
        bootstrap();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  function openNewDefaultSplitModal() {
    const groups = (state.data.groups || []).filter(g => !g.deleted);
    const friends = (state.data.friendIds || []).map(userById);
    openModal("Save Default Split Preset", `
      <div class="form-grid">
        <div class="field span-2"><label>Preset Name</label><input type="text" id="ds-name" placeholder="e.g., 70 / 30 Partner Split" /></div>
        <div class="field">
          <label>Target</label>
          <select id="ds-target">
            ${groups.map(g => `<option value="group:${g.id}">Group: ${escapeHtml(g.name)}</option>`).join("")}
            ${friends.map(f => `<option value="friend:${f.id}">Friend: ${escapeHtml(f.name)}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label>Split Mode</label>
          <select id="ds-mode">
            <option value="percent">Percent (%)</option>
            <option value="shares">Shares (1x, 2x)</option>
            <option value="equal">Equal</option>
          </select>
        </div>
        <div class="field span-2" id="ds-weights-box"></div>
        <div class="field span-2"><button class="btn btn-primary" id="ds-save">Save Preset</button></div>
      </div>
    `);
    const renderWeights = () => {
      const [type, id] = $("#ds-target").value.split(":");
      const members = type === "group" ? (groupById(id)?.memberIds || []) : [state.data.currentUser.id, id];
      $("#ds-weights-box").innerHTML = `<label>Weights per Member</label>` + members.map(uid => `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;">
          <span>${escapeHtml(userById(uid).name)}</span>
          <input type="number" step="0.1" data-ds-w="${uid}" value="${$("#ds-mode").value === "percent" ? (100 / members.length).toFixed(1) : "1"}" style="width:90px;background:var(--surface-2);border:1px solid var(--border);border-radius:7px;padding:6px;color:var(--text);" />
        </div>
      `).join("");
    };
    $("#ds-target").onchange = renderWeights;
    $("#ds-mode").onchange = renderWeights;
    renderWeights();
    $("#ds-save").onclick = async () => {
      const [targetType, targetId] = $("#ds-target").value.split(":");
      const weights = {};
      $$("[data-ds-w]").forEach(inp => weights[inp.dataset.dsW] = Number(inp.value || 0));
      await api("/api/defaults", {
        method: "POST",
        body: JSON.stringify({ targetType, targetId, name: $("#ds-name").value || "Custom Preset", splitType: $("#ds-mode").value, weights })
      });
      toast("Default split saved!");
      closeModal();
      bootstrap();
    };
  }

  function openAuthModal() {
    const users = state.data.users || [];
    openModal("Switch Account / Login / Sign Up", `
      <div style="margin-bottom:16px;">
        <div class="mini-label">INSTANT DEMO PROFILE SWITCHER (Test any user's perspective)</div>
        <div class="chip-grid">
          ${users.map(u => `
            <button class="chip ${u.id === state.data.currentUser.id ? "selected" : ""}" data-switch-u="${u.id}">
              <span class="avatar sm" style="background:${u.avatarColor}">${initials(u.name)}</span>
              ${escapeHtml(u.name)}
            </button>
          `).join("")}
        </div>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:14px;">
        <div class="mini-label">LOG IN OR CREATE NEW ACCOUNT</div>
        <div class="form-grid">
          <div class="field"><label>Name (Sign up only)</label><input type="text" id="auth-name" placeholder="Your Name" /></div>
          <div class="field"><label>Email</label><input type="email" id="auth-email" placeholder="alex@splitbro.app" /></div>
          <div class="field span-2"><label>Password</label><input type="password" id="auth-pass" placeholder="demo1234" /></div>
          <div class="field"><button class="btn btn-primary" id="auth-login">Log In</button></div>
          <div class="field"><button class="btn btn-secondary" id="auth-signup">Create Account</button></div>
        </div>
      </div>
    `);
    $$("[data-switch-u]").forEach(b => {
      b.onclick = async () => {
        const res = await api("/api/auth/switch", { method: "POST", body: JSON.stringify({ userId: b.dataset.switchU }) });
        state.token = res.token;
        localStorage.setItem("splitbro_token", res.token);
        toast(`Switched to ${res.user.name}`);
        closeModal();
        bootstrap();
      };
    });
    $("#auth-login").onclick = async () => {
      try {
        const res = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email: $("#auth-email").value, password: $("#auth-pass").value }) });
        state.token = res.token;
        localStorage.setItem("splitbro_token", res.token);
        toast(`Welcome back, ${res.user.name}`);
        closeModal();
        bootstrap();
      } catch (err) { toast(err.message, true); }
    };
    $("#auth-signup").onclick = async () => {
      try {
        const res = await api("/api/auth/signup", { method: "POST", body: JSON.stringify({ name: $("#auth-name").value, email: $("#auth-email").value, password: $("#auth-pass").value }) });
        state.token = res.token;
        localStorage.setItem("splitbro_token", res.token);
        toast(`Account created for ${res.user.name}!`);
        closeModal();
        bootstrap();
      } catch (err) { toast(err.message, true); }
    };
  }

  // ---------- Event Wiring ----------
  function bindGlobalEvents() {
    $$(".nav-item").forEach(btn => {
      btn.onclick = () => switchView(btn.dataset.view);
    });
    $("#btn-add-expense").onclick = () => openExpenseDrawer({});
    $("#btn-scan-receipt").onclick = () => openExpenseDrawer({ openItemize: true });
    $("#btn-open-settle").onclick = () => openSettleModal({});
    $("#btn-new-group").onclick = () => openGroupModal(null);
    $("#btn-new-friend").onclick = openFriendModal;
    $("#btn-open-auth").onclick = openAuthModal;
    $("#btn-open-settings").onclick = () => switchView("settings");
    $("#btn-close-modal").onclick = closeModal;
    $("#btn-close-expense").onclick = closeExpenseDrawer;
    $("#btn-cancel-expense").onclick = closeExpenseDrawer;
    $("#expense-backdrop").onclick = closeExpenseDrawer;
    $("#btn-save-expense").onclick = saveExpenseFromDrawer;

    $("#open-sidebar-btn").onclick = () => $("#sidebar").classList.add("open");
    $("#close-sidebar-btn").onclick = () => $("#sidebar").classList.remove("open");

    $("#btn-theme-toggle").onclick = async () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      await api("/api/settings", { method: "POST", body: JSON.stringify({ theme: next }) });
      bootstrap();
    };

    $("#quick-lang-select").onchange = async (e) => {
      await api("/api/settings", { method: "POST", body: JSON.stringify({ language: e.target.value }) });
      bootstrap();
    };

    $("#btn-toggle-offline").onclick = async () => {
      state.offline = !state.offline;
      renderTopbar();
      if (!state.offline && state.outbox.length > 0) {
        await syncOutbox();
      } else {
        toast(state.offline ? "Offline mode enabled — edits queue locally" : "Back online with Cloud Sync");
      }
    };

    // Global Search Ctrl+K
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        $("#global-search-input").focus();
      }
    });
    $("#global-search-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        state.searchFilters.q = e.target.value;
        switchView("search");
      }
    });

    // Drawer tabs & split modes
    $$("[data-exp-tab]").forEach(btn => btn.onclick = () => switchExpenseTab(btn.dataset.expTab));
    $$("#split-mode-segmented button").forEach(btn => btn.onclick = () => selectSplitMode(btn.dataset.split));
    $$("#quick-split-mode-chips [data-qsplit]").forEach(btn => {
      btn.onclick = () => {
        const mode = btn.dataset.qsplit;
        selectSplitMode(mode);
        switchExpenseTab(mode === "itemized" ? "itemize" : "splits");
      };
    });
    $$("[data-pct-preset]").forEach(btn => {
      btn.onclick = () => {
        const vals = btn.dataset.pctPreset.split(",").map(Number);
        const parts = state.drawer.participants;
        parts.forEach((uid, idx) => {
          state.drawer.weights[uid] = idx < vals.length ? vals[idx] : 0;
        });
        renderSplitRows();
      };
    });
    $("#btn-pct-equal").onclick = () => {
      const parts = state.drawer.participants;
      const even = Number((100 / parts.length).toFixed(2));
      let acc = 0;
      parts.forEach((uid, i) => {
        const v = i === parts.length - 1 ? Number((100 - acc).toFixed(2)) : even;
        state.drawer.weights[uid] = v;
        acc += v;
      });
      renderSplitRows();
    };
    $("#btn-pct-normalize").onclick = () => {
      const parts = state.drawer.participants;
      const sum = parts.reduce((a, u) => a + Math.max(0, Number(state.drawer.weights[u] || 0)), 0);
      if (sum <= 0) {
        $("#btn-pct-equal").click();
        return;
      }
      let acc = 0;
      parts.forEach((uid, i) => {
        const raw = (Math.max(0, Number(state.drawer.weights[uid] || 0)) / sum) * 100;
        const v = i === parts.length - 1 ? Number((100 - acc).toFixed(2)) : Number(raw.toFixed(2));
        state.drawer.weights[uid] = v;
        acc += v;
      });
      renderSplitRows();
      toast("Normalized percentages to 100%");
    };
    $("#exp-cost").oninput = () => updateSplitPreviewOnly();
    $("#exp-currency").onchange = () => { renderSplitRows(); renderItemizeItems(); };
    $("#exp-group").onchange = () => {
      const grp = groupById($("#exp-group").value);
      if (grp) {
        state.drawer.participants = [...grp.memberIds];
        $("#exp-currency").value = grp.defaultCurrency;
        renderParticipantChips();
      }
      checkAndShowDefaultSplitBanner();
      renderSplitRows();
      renderItemizeItems();
    };
    $("#exp-save-as-default").onchange = (e) => {
      $("#exp-default-name").classList.toggle("hidden", !e.target.checked);
    };

    // Receipt & Itemize controls
    $("#btn-add-line-item").onclick = () => {
      state.drawer.items.push({
        id: "it_" + Date.now(),
        name: "New Item",
        quantity: 1,
        price: 12.00,
        assignedUserIds: [...state.drawer.participants]
      });
      selectSplitMode("itemized");
      renderItemizeItems();
    };
    $("#itemize-tax").oninput = () => refreshItemizeSummary($("#exp-currency").value);
    $("#itemize-tip").oninput = () => refreshItemizeSummary($("#exp-currency").value);
    $$("[data-tip-pct]").forEach(btn => {
      btn.onclick = () => {
        const sub = state.drawer.items.reduce((a, it) => a + (Number(it.price || 0) * Number(it.quantity || 1)), 0);
        const pct = Number(btn.dataset.tipPct);
        $("#itemize-tip").value = ((sub * pct) / 100).toFixed(2);
        refreshItemizeSummary($("#exp-currency").value);
      };
    });
    $("#sample-receipt-select").onchange = (e) => {
      if (!e.target.value) return;
      $("#receipt-raw-text").value = window.SplitReceipt.getSample(e.target.value);
      $("#receipt-image-preview-wrap").classList.add("hidden");
    };
    $("#receipt-file-input").onchange = (e) => {
      window.SplitReceipt.handleFileUpload(e.target.files[0], ({ imageData, text }) => {
        state.drawer.receiptImageData = imageData;
        if (imageData) {
          $("#receipt-image-preview").src = imageData;
          $("#receipt-image-preview-wrap").classList.remove("hidden");
        } else {
          $("#receipt-image-preview-wrap").classList.add("hidden");
        }
        $("#receipt-raw-text").value = text;
        toast("Receipt loaded — click Auto-Scan Text to extract items!");
      });
    };
    $("#btn-run-receipt-scan").onclick = async () => {
      try {
        const parsed = await api("/api/receipts/scan", {
          method: "POST",
          body: JSON.stringify({
            receiptText: $("#receipt-raw-text").value,
            currencyCode: $("#exp-currency").value
          })
        });
        $("#exp-desc").value = parsed.merchant || "Scanned Receipt";
        $("#exp-date").value = parsed.date || $("#exp-date").value;
        $("#exp-currency").value = parsed.currencyCode || $("#exp-currency").value;
        $("#itemize-tax").value = Number(parsed.tax || 0).toFixed(2);
        $("#itemize-tip").value = Number(parsed.tip || 0).toFixed(2);
        state.drawer.items = (parsed.items || []).map(it => ({
          id: it.id,
          name: it.name,
          quantity: it.quantity || 1,
          price: it.price || 0,
          assignedUserIds: [...state.drawer.participants]
        }));
        selectSplitMode("itemized");
        renderItemizeItems();
        toast(`Scanned ${state.drawer.items.length} line item(s) from ${parsed.merchant}!`);
      } catch (err) {
        toast("Scan failed: " + err.message, true);
      }
    };
  }

  bindGlobalEvents();
  bootstrap();
})();
