/* Shared app state and formatting helpers. Every screen reads state from here. */
window.NF = window.NF || {};

NF.core = (() => {
  const MIN_ENTRIES = 5;
  const ILLUSTRATIVE_SCORE = 72;

  const state = {
    user: null,
    transactions: [],
    products: [],
    messages: [],
    consent: {
      shared: false,
      withdrawn: false,
      choices: [false, false, false, false],
      audit: []
    },
    periodDays: 30,
    toastTimer: null
  };

  function icon(name, className = "icon") {
    return `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }

  function money(amount) {
    return `K${Math.round(amount).toLocaleString("en-ZM")}`;
  }

  function axisMoney(amount) {
    if (amount < 1000) return `K${Math.round(amount)}`;
    const thousands = amount / 1000;
    return `K${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2800);
  }

  function initials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  function dayGreeting(now = new Date()) {
    const hour = now.getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  }

  function formatTime(date = new Date()) {
    return new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
  }

  function formatShortDate(input) {
    const date = input ? new Date(input) : new Date();
    if (Number.isNaN(date.getTime())) return String(input || "Today");
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(date);
  }

  function formatRelativeDate(input, now = new Date()) {
    if (!input) return "Today";
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return String(input);
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startItem = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const diffDays = Math.round((startToday - startItem) / 86400000);
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(date);
  }

  function loadUser(user) {
    state.user = user || null;
    const data = state.user ? NF.db.loadData(state.user.id) : NF.db.blankData();
    state.transactions = data.transactions;
    state.products = data.products;
    state.messages = data.messages;
    state.consent = data.consent;
  }

  function persist() {
    if (!state.user) return true;
    const saved = NF.db.saveData(state.user.id, {
      transactions: state.transactions,
      products: state.products,
      messages: state.messages,
      consent: state.consent
    });
    if (!saved) {
      showToast("Browser storage is full. Older items may not persist after reload.");
    }
    return saved;
  }

  function csvCell(value) {
    const text = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  function exportCsv() {
    if (!state.transactions.length) {
      showToast("No transactions to export yet.");
      return false;
    }
    const header = ["Date", "Type", "Category", "Description", "Detail", "Amount (ZMW)"];
    const rows = state.transactions.map((item) => [
      item.createdAt || item.date || "",
      item.type,
      item.category,
      item.name,
      item.detail,
      item.type === "expense" ? -item.amount : item.amount
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ndalama-flow-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Cash-flow CSV downloaded.");
    return true;
  }

  return {
    MIN_ENTRIES,
    ILLUSTRATIVE_SCORE,
    state,
    icon,
    money,
    axisMoney,
    escapeHtml,
    showToast,
    initials,
    dayGreeting,
    formatTime,
    formatShortDate,
    formatRelativeDate,
    loadUser,
    persist,
    exportCsv
  };
})();
