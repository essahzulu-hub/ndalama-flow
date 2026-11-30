/* Records: totals plus everything derived from them — dashboard, weekly chart,
   expense categories, dynamic illustrative readiness, activity and officer summary. */
window.NF = window.NF || {};

NF.records = (() => {
  const core = NF.core;
  const state = core.state;
  const { icon, money, axisMoney, escapeHtml } = core;
  let showAllTransactions = false;

  function activeTransactions(days = state.periodDays) {
    if (!days) return state.transactions;
    const cutoff = Date.now() - days * 86400000;
    return state.transactions.filter((item) => {
      if (!item.createdAt) return true;
      const ms = new Date(item.createdAt).getTime();
      return Number.isNaN(ms) || ms >= cutoff;
    });
  }

  function totals(list = activeTransactions()) {
    const income = list.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expenses = list.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
    return { income, expenses, profit: income - expenses, count: list.length };
  }

  function expenseCategories(list = activeTransactions()) {
    const buckets = new Map();
    list.filter((item) => item.type === "expense").forEach((item) => {
      buckets.set(item.category, (buckets.get(item.category) || 0) + item.amount);
    });
    return [...buckets.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  }

  function weeklyBuckets(list = state.transactions, now = new Date()) {
    const buckets = [
      { label: "Week 1", income: 0, expenses: 0 },
      { label: "Week 2", income: 0, expenses: 0 },
      { label: "Week 3", income: 0, expenses: 0 },
      { label: "This week", income: 0, expenses: 0 }
    ];
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    list.forEach((item) => {
      let bucketIndex = 3;
      if (item.createdAt) {
        const dt = new Date(item.createdAt);
        if (!Number.isNaN(dt.getTime())) {
          const startItem = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
          const daysAgo = Math.max(0, Math.floor((startToday - startItem) / 86400000));
          if (daysAgo >= 28) return;
          bucketIndex = 3 - Math.min(3, Math.floor(daysAgo / 7));
        }
      }
      if (item.type === "income") buckets[bucketIndex].income += item.amount;
      else buckets[bucketIndex].expenses += item.amount;
    });
    return buckets;
  }

  function readinessSnapshot(list = state.transactions) {
    const entries = list.length;
    const ready = entries >= core.MIN_ENTRIES;
    const values = totals(list);
    const activeDays = new Set(list.map((item) => (item.createdAt ? item.createdAt.slice(0, 10) : item.date || "today"))).size;
    if (!ready) {
      return {
        ready: false,
        entries,
        score: 0,
        status: "Not enough records",
        title: "Just getting started",
        loanAmount: 0,
        monthlyRepayment: 0,
        activeDays,
        values
      };
    }

    let score = 38;
    if (values.income > 0) score += 14;
    if (values.profit > 0) score += 18;
    else if (values.profit === 0) score += 6;
    if (values.income > 0 && values.profit / values.income >= 0.25) score += 8;
    score += Math.min(10, Math.floor((entries - core.MIN_ENTRIES) / 2) + 2);
    score += Math.min(8, Math.max(0, activeDays - 1) * 2);
    score = Math.max(28, Math.min(92, score));

    const baseLoan = values.profit > 0
      ? Math.max(3000, Math.min(25000, Math.round((values.income * 1.4) / 1000) * 1000))
      : 3000;
    const monthlyRepayment = Math.round((baseLoan / 12) * 1.08 / 50) * 50;

    return {
      ready: true,
      entries,
      score,
      status: score >= 70 ? "Building well" : (score >= 50 ? "Almost ready" : "Needs attention"),
      title: score >= 70 ? "A promising start" : (score >= 50 ? "Getting clearer" : "Watch your expenses"),
      loanAmount: baseLoan,
      monthlyRepayment,
      activeDays,
      values
    };
  }

  function refresh() {
    const filtered = activeTransactions();
    const values = totals(filtered);
    const allValues = totals(state.transactions);
    [["mini-income", values.income], ["dash-income", values.income], ["officer-income", allValues.income],
      ["mini-expenses", values.expenses], ["dash-expenses", values.expenses], ["officer-expenses", allValues.expenses],
      ["mini-profit", values.profit], ["dash-profit", values.profit], ["officer-profit", allValues.profit]
    ].forEach(([id, amount]) => {
      const element = document.getElementById(id);
      if (element) element.textContent = money(amount);
    });
    renderDashboard(filtered, values);
    renderReadiness();
    renderTransactions();
    renderOfficerTransactions();
    renderOfficerSummary(allValues);
    renderOfficerChart();
  }

  function renderDashboard(filtered, values) {
    const entries = filtered.length;
    const categories = expenseCategories(filtered);
    const incomeNote = document.getElementById("dash-income-note");
    const expenseNote = document.getElementById("dash-expense-note");
    if (incomeNote) {
      incomeNote.innerHTML = entries
        ? `<span class="muted-text">${entries} recorded ${entries === 1 ? "entry" : "entries"}</span>`
        : `<span class="muted-text">Nothing recorded yet</span>`;
    }
    if (expenseNote) {
      expenseNote.innerHTML = categories.length
        ? `<span class="muted-text">Across ${categories.length} ${categories.length === 1 ? "category" : "categories"}</span>`
        : `<span class="muted-text">Nothing recorded yet</span>`;
    }
    document.querySelectorAll(".sparkline").forEach((spark) => spark.classList.toggle("hidden", !entries));
    const meter = document.getElementById("profit-meter-fill");
    if (meter) meter.style.width = `${values.income > 0 ? Math.max(0, Math.min(100, (values.profit / values.income) * 100)) : 0}%`;
    renderChart(filtered);
    renderCategories(categories);
  }

  function niceMax(buckets) {
    const peak = Math.max(1, ...buckets.flatMap((bucket) => [bucket.income, bucket.expenses]));
    const step = Math.ceil(peak / 4 / 50) * 50;
    return Math.max(200, step * 4);
  }

  function renderChart(filtered) {
    const buckets = weeklyBuckets(filtered);
    const hasEntries = buckets.some((b) => b.income > 0 || b.expenses > 0);
    const top = niceMax(buckets);
    const labels = document.querySelectorAll(".chart-wrap .y-axis span");
    [top, top * 0.75, top * 0.5, top * 0.25].forEach((value, index) => {
      if (labels[index]) labels[index].textContent = axisMoney(value);
    });
    const groups = document.querySelectorAll("#bar-groups .bar-group");
    groups.forEach((group, index) => {
      const bucket = buckets[index] || { income: 0, expenses: 0 };
      const incomeBar = group.querySelector(".income-bar");
      const expenseBar = group.querySelector(".expense-bar");
      if (incomeBar) incomeBar.style.height = `${bucket.income ? Math.max(6, Math.min(100, (bucket.income / top) * 100)) : 0}%`;
      if (expenseBar) expenseBar.style.height = `${bucket.expenses ? Math.max(6, Math.min(100, (bucket.expenses / top) * 100)) : 0}%`;
    });
    document.querySelector("#bar-groups")?.classList.toggle("is-empty", !hasEntries);
    document.querySelector("#chart-empty")?.classList.toggle("hidden", hasEntries);
  }

  function renderCategories(categories) {
    const list = document.getElementById("category-list");
    if (!list) return;
    if (!categories.length) {
      list.innerHTML = `<p class="empty-note">Nothing recorded yet. Add an expense in chat to see where your money goes.</p>`;
      return;
    }
    const peak = Math.max(...categories.map((item) => item.amount));
    const tints = ["category-transport", "category-stock", "category-rent", "category-other"];
    const glyphs = { Transport: "swap", Rent: "lock", "Stock & supplies": "store", "Utilities & airtime": "spark" };
    list.innerHTML = categories.map((item, index) => `
      <div class="category-row">
        <span class="category-icon ${tints[index % tints.length]}">${icon(glyphs[item.name] || "out")}</span>
        <span class="category-name">${escapeHtml(item.name)}</span>
        <div class="category-progress"><i style="width:${Math.round((item.amount / peak) * 100)}%"></i></div>
        <strong>${money(item.amount)}</strong>
      </div>`).join("");
  }

  function renderFactors(snap) {
    const container = document.getElementById("factor-rows");
    if (!container) return;
    if (!snap.ready) {
      container.innerHTML = "";
      return;
    }
    const positiveProfit = snap.values.profit > 0;
    const hasSales = snap.values.income > 0;
    const multiDay = snap.activeDays >= 3;
    const rows = [
      {
        ok: hasSales,
        iconName: "in",
        title: "Recorded sales",
        detail: hasSales ? `Sales total ${money(snap.values.income)} across your records.` : "No sales recorded yet—only expenses appear.",
        status: hasSales ? "Helps" : "Missing"
      },
      {
        ok: positiveProfit,
        iconName: positiveProfit ? "check" : "alert",
        title: "Money left after expenses",
        detail: positiveProfit
          ? `Net cash flow is +${money(snap.values.profit)} after recorded expenses.`
          : `Recorded expenses exceed or match income (${money(snap.values.profit)}).`,
        status: positiveProfit ? "Helps" : "Watch"
      },
      {
        ok: multiDay,
        iconName: multiDay ? "check" : "alert",
        title: "Length of records",
        detail: `${snap.entries} entries across ${snap.activeDays} ${snap.activeDays === 1 ? "day" : "days"}. Longer histories give a clearer picture.`,
        status: multiDay ? "Growing" : "More needed"
      },
      {
        ok: false,
        iconName: "info",
        title: "Transactions not verified",
        detail: "Chat and catalogue entries are self-reported on this device.",
        status: "More needed"
      }
    ];
    container.innerHTML = rows.map((row) => `
      <div class="factor-row factor-live">
        <span class="factor-icon ${row.ok ? "factor-positive" : "factor-caution"}">${icon(row.iconName)}</span>
        <div><strong>${escapeHtml(row.title)}</strong><p>${escapeHtml(row.detail)}</p></div>
        <span class="factor-status ${row.ok ? "positive-text" : "caution-text"}">${escapeHtml(row.status)}</span>
      </div>`).join("");
  }

  function renderReadiness() {
    const snap = readinessSnapshot();
    const ringColor = snap.score >= 50 ? "var(--green)" : "var(--amber)";
    const ring = snap.ready ? `conic-gradient(${ringColor} 0 ${snap.score}%, #eaf1ed ${snap.score}% 100%)` : "conic-gradient(#dfe7e2 0 100%)";
    ["ready-ring", "aside-ring"].forEach((id) => {
      const element = document.getElementById(id);
      if (element) element.style.background = ring;
    });
    document.getElementById("ready-score").textContent = snap.ready ? snap.score : "--";
    document.getElementById("aside-score").textContent = snap.ready ? snap.score : "--";
    document.getElementById("ready-progress").style.width = `${snap.score}%`;
    document.getElementById("aside-progress").style.width = `${snap.score}%`;
    document.getElementById("ready-status").textContent = snap.status;
    document.getElementById("aside-status").textContent = snap.status;
    document.getElementById("ready-title").textContent = snap.title;
    document.getElementById("ready-copy").textContent = snap.ready
      ? (snap.values.profit > 0
        ? "Your recorded entries show positive net cash flow. A longer record can make this picture more useful."
        : "Your recorded expenses currently match or exceed sales. Keep tracking both sides to get a clearer picture.")
      : `Nothing recorded yet. Add at least ${core.MIN_ENTRIES} sales and expenses to see an illustrative cash-flow profile.`;
    document.getElementById("aside-copy").textContent = snap.ready
      ? "Your records are building a clearer picture of your business."
      : snap.entries
        ? `${core.MIN_ENTRIES - snap.entries} more ${core.MIN_ENTRIES - snap.entries === 1 ? "entry" : "entries"} and this picture becomes available.`
        : "Nothing recorded yet. Add a sale or expense to start building your picture.";

    const estimateBox = document.getElementById("estimate-box");
    estimateBox.classList.toggle("hidden", !snap.ready);
    const estimateHeadline = document.getElementById("estimate-headline");
    if (estimateHeadline && snap.ready) {
      estimateHeadline.innerHTML = `${money(snap.loanAmount)} <small>loan · about ${money(snap.monthlyRepayment)} / month</small>`;
    }
    renderFactors(snap);
    document.getElementById("factor-empty")?.classList.toggle("hidden", snap.ready);
    const disclaimer = document.querySelector(".factor-disclaimer");
    if (disclaimer) disclaimer.classList.toggle("hidden", !snap.ready);
  }

  function transactionMarkup(item, allowDelete) {
    const displayDate = core.formatRelativeDate(item.createdAt || item.date);
    return `
      <div class="transaction-line">
        <span class="category-icon ${item.type === "income" ? "category-stock" : "category-transport"}">${icon(item.type === "income" ? "in" : "out")}</span>
        <div><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.detail)}</small></div>
        <time>${escapeHtml(displayDate)}</time>
        <strong class="amount ${item.type === "income" ? "positive-text" : ""}">${item.type === "income" ? "+" : "−"}${money(item.amount)}</strong>
        ${allowDelete ? `<button class="transaction-remove" type="button" data-delete-tx="${escapeHtml(item.id)}" aria-label="Delete ${escapeHtml(item.name)}" title="Delete entry">${icon("close")}</button>` : ""}
      </div>`;
  }

  function renderTransactions() {
    const list = document.querySelector("#transaction-list");
    if (!list) return;
    const filtered = activeTransactions();
    if (!filtered.length) {
      list.innerHTML = `<p class="empty-note">Nothing recorded yet. Add a sale or expense in chat and it will appear here.</p>`;
      return;
    }
    const visible = showAllTransactions ? filtered : filtered.slice(0, 6);
    const toggleMarkup = filtered.length > 6
      ? `<button class="text-link tx-toggle" type="button" id="toggle-all-tx">${showAllTransactions ? "Show fewer" : `Show all (${filtered.length})`}</button>`
      : "";
    list.innerHTML = visible.map((item) => transactionMarkup(item, true)).join("") + toggleMarkup;
  }

  function renderOfficerTransactions() {
    const list = document.querySelector("#officer-transaction-list");
    if (!list) return;
    if (!state.transactions.length) {
      list.innerHTML = `<p class="empty-note">No transactions have been recorded yet.</p>`;
      return;
    }
    list.innerHTML = state.transactions.slice(0, 6).map((item) => transactionMarkup(item, false)).join("");
  }

  function renderOfficerSummary(values) {
    const copy = document.getElementById("officer-copy");
    if (!copy) return;
    if (!state.transactions.length) {
      copy.textContent = "No entries have been recorded yet, so there is nothing to review.";
      return;
    }
    copy.textContent = values.profit >= 0
      ? `Recorded entries show ${money(values.income)} in and ${money(values.expenses)} out (+${money(values.profit)}). Entries are self-reported and not verified, and no recommendation or lending decision is made here.`
      : `Recorded expenses (${money(values.expenses)}) are higher than recorded income (${money(values.income)}). Entries are self-reported and not verified, and no recommendation or lending decision is made here.`;
  }

  function renderOfficerChart() {
    const chart = document.getElementById("officer-chart");
    if (!chart) return;
    if (!state.transactions.length) {
      chart.innerHTML = `<div class="section-header"><div><h2>Weekly cash flow</h2><p>No weekly history available</p></div></div><p class="empty-note">Bank statements are not connected. Only entries recorded in this browser appear here.</p>`;
      return;
    }
    const buckets = weeklyBuckets(state.transactions);
    const peak = Math.max(1, ...buckets.flatMap((b) => [b.income, b.expenses]));
    const barsHtml = buckets.flatMap((b) => [
      `<span style="height:${Math.max(4, Math.round((b.income / peak) * 100))}%" title="${escapeHtml(b.label)} income: ${money(b.income)}"></span>`,
      `<span style="height:${Math.max(4, Math.round((b.expenses / peak) * 100))}%" title="${escapeHtml(b.label)} expenses: ${money(b.expenses)}"></span>`
    ]).join("");
    const labelsHtml = buckets.map((b) => `<span>${escapeHtml(b.label)}</span>`).join("");
    chart.innerHTML = `<div class="section-header"><div><h2>Weekly cash flow</h2><p>Self-reported income (crimson) &amp; expenses (grey)</p></div></div><div class="officer-bars">${barsHtml}</div><div class="officer-months">${labelsHtml}</div>`;
  }

  function deleteTransaction(id) {
    const target = state.transactions.find((item) => item.id === id);
    if (!target) return;
    state.transactions = state.transactions.filter((item) => item.id !== id);
    if (target.productId && NF.products?.adjustSold) {
      NF.products.adjustSold(target.productId, -(target.units || 1), -target.amount);
    }
    state.messages = state.messages.map((msg) => (
      msg.transactionId === id ? { ...msg, transactionId: null } : msg
    ));
    core.persist();
    NF.chat?.renderSaved?.();
    refresh();
    core.showToast("Transaction deleted.");
  }

  function init() {
    document.querySelector("#transaction-list")?.addEventListener("click", (event) => {
      const del = event.target.closest("[data-delete-tx]");
      if (del) {
        deleteTransaction(del.dataset.deleteTx);
        return;
      }
      if (event.target.closest("#toggle-all-tx")) {
        showAllTransactions = !showAllTransactions;
        renderTransactions();
      }
    });
  }

  return {
    totals,
    expenseCategories,
    weeklyBuckets,
    readinessSnapshot,
    refresh,
    init,
    renderTransactions,
    renderOfficerTransactions,
    renderOfficerSummary
  };
})();
