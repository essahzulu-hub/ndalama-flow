/* Chat: local parser, persisted conversation, assistant replies, and undo.
   Each recorded entry is written to the signed-in account's records. */
window.NF = window.NF || {};

NF.chat = (() => {
  const core = NF.core;
  const state = core.state;
  const { icon, money, escapeHtml } = core;
  const MAX_MESSAGES = 80;

  let thread = null;
  let input = null;

  function cardMarkup(card) {
    const label = card.label || (card.type === "income" ? "Sale" : "Expense");
    const dateLabel = core.formatRelativeDate(card.createdAt || card.date);
    return `<div class="transaction-icon">${icon(card.type === "income" ? "in" : "out")}</div><div><strong>${escapeHtml(label)} · ${escapeHtml(card.category)}</strong><span>${escapeHtml(dateLabel)} · ${card.type === "income" ? "Income" : "Expense"}</span></div><strong class="transaction-amount">${card.type === "income" ? "+" : "−"}${money(card.amount)}</strong><button class="undo-link" type="button" data-undo="${escapeHtml(card.id)}">Undo</button>`;
  }

  function renderMessage(entry, scroll = true) {
    if (!thread) return;
    const row = document.createElement("div");
    row.className = `message-row ${entry.role === "user" ? "user-row" : "assistant-row"}`;
    row.dataset.messageId = entry.id;
    if (entry.role === "assistant") {
      const avatar = document.createElement("div");
      avatar.className = "assistant-avatar small";
      avatar.innerHTML = `n<span>${icon("spark")}</span>`;
      row.append(avatar);
    }
    const content = document.createElement("div");
    content.className = "message-content";
    const bubble = document.createElement("div");
    bubble.className = `bubble ${entry.role === "user" ? "user-bubble" : "assistant-bubble"}`;
    bubble.textContent = entry.text;
    content.append(bubble);

    if (entry.transactionId) {
      const card = state.transactions.find((item) => item.id === entry.transactionId);
      if (card) {
        const cardElement = document.createElement("div");
        cardElement.className = "transaction-card";
        cardElement.dataset.transactionId = card.id;
        cardElement.innerHTML = cardMarkup(card);
        content.append(cardElement);
      }
    }

    const time = document.createElement("span");
    time.className = "message-time";
    time.textContent = entry.time || core.formatTime();
    content.append(time);
    row.append(content);
    thread.append(row);
    if (scroll) thread.scrollTop = thread.scrollHeight;
  }

  function appendMessage(text, role, card) {
    const entry = {
      id: `m_${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`,
      role,
      text,
      time: core.formatTime(),
      transactionId: card ? card.id : null
    };
    state.messages.push(entry);
    if (state.messages.length > MAX_MESSAGES) {
      state.messages = state.messages.slice(-MAX_MESSAGES);
    }
    core.persist();
    renderMessage(entry, true);
  }

  function extractAmount(message) {
    const eachMatch = message.match(/\b(\d+)\s+(?:[a-z]+\s+){0,4}?(?:for|at|@)\s*(?:k|zmw)?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:each|per\b)/i)
      || message.match(/\b(\d+)\s*(?:[a-z]+\s+){0,3}?(?:at|@|x|×)\s*(?:k|zmw)?\s*([\d,]+(?:\.\d{1,2})?)\b/i);
    if (eachMatch) {
      const units = Number(eachMatch[1]);
      const unitPrice = Number(eachMatch[2].replaceAll(",", ""));
      const total = units * unitPrice;
      if (Number.isFinite(total) && total > 0 && total <= 10000000) {
        return { amount: total, units };
      }
    }

    const currencyMatches = [...message.matchAll(/(?:k|zmw)\s*([\d,]+(?:\.\d{1,2})?)/gi)];
    if (currencyMatches.length) {
      const amount = Number(currencyMatches[currencyMatches.length - 1][1].replaceAll(",", ""));
      if (Number.isFinite(amount) && amount > 0 && amount <= 10000000) {
        return { amount, units: 1 };
      }
    }

    const plainMatches = [...message.matchAll(/\b([\d,]+(?:\.\d{1,2})?)\b/g)];
    if (plainMatches.length) {
      const amount = Number(plainMatches[plainMatches.length - 1][1].replaceAll(",", ""));
      if (Number.isFinite(amount) && amount > 0 && amount <= 10000000) {
        return { amount, units: 1 };
      }
    }
    return null;
  }

  function detectCategory(lowered) {
    if (/\b(charcoal|bag|bags)\b/i.test(lowered)) return "Charcoal";
    if (/\b(vegetable|vegetables|tomato|tomatoes|onion|onions|cabbage|rape|greens)\b/i.test(lowered)) return "Vegetables";
    if (/\b(grocery|groceries|mealie|maize|sugar|oil|bread|rice|flour|food)\b/i.test(lowered)) return "Groceries & food";
    if (/\b(transport|taxi|bus|fuel|petrol|diesel|minibus)\b/i.test(lowered)) return "Transport";
    if (/\b(rent|stall|shop\s+fee|market\s+fee)\b/i.test(lowered)) return "Rent";
    if (/\b(airtime|data|bundle|electricity|zesco|water|utility|utilities)\b/i.test(lowered)) return "Utilities & airtime";
    if (/\b(stock|supplies|supply|wholesale|crates|bought|materials)\b/i.test(lowered)) return "Stock & supplies";
    if (/\b(repair|hair|salon|tailor|delivery|service|cleaning|charging)\b/i.test(lowered)) return "Services";
    return "General";
  }

  function matchProduct(lowered) {
    const candidates = (state.products || [])
      .filter((item) => item && item.name && lowered.includes(item.name.toLowerCase()))
      .sort((a, b) => b.name.length - a.name.length);
    return candidates[0] || null;
  }

  function classify(message) {
    const text = String(message || "").trim();
    const lowered = text.toLowerCase();
    const parsed = extractAmount(text);
    if (!parsed) return null;

    const isIncomeVerb = /\b(sold|sell|sale|sales|earned|earn|received|income|revenue|(?:client|customer|buyer)\s+paid)\b/i.test(lowered);
    const isExpenseVerb = /\b(paid|pay|bought|buy|spent|spend|cost|expense|expenses|transport|rent|purchase|purchased|bill|bills|fee|fees|fuel|airtime|electricity|water|zesco|stock|supplies)\b/i.test(lowered);
    const type = isIncomeVerb ? "income" : (isExpenseVerb ? "expense" : "income");

    let category = detectCategory(lowered);
    const matchedProduct = type === "income" ? matchProduct(lowered) : null;
    if (matchedProduct && category === "General") {
      category = matchedProduct.type || "Product";
    }

    const label = type === "income" ? "Sale" : "Expense";
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const nowIso = new Date().toISOString();

    return {
      id,
      type,
      category,
      amount: parsed.amount,
      units: parsed.units,
      productId: matchedProduct ? matchedProduct.id : null,
      label,
      name: matchedProduct ? matchedProduct.name : `${category} ${type === "income" ? "sales" : "expense"}`,
      detail: matchedProduct
        ? `Matched catalogue item (${parsed.units} unit${parsed.units === 1 ? "" : "s"})`
        : (type === "income" ? "Sale recorded in chat" : "Expense recorded in chat"),
      date: "Today",
      createdAt: nowIso
    };
  }

  function respond(message) {
    const lowered = message.toLowerCase();
    if (/loan|chances|afford|borrow/.test(lowered)) {
      const entries = state.transactions.length;
      if (entries < core.MIN_ENTRIES) {
        appendMessage(`You have ${entries} of ${core.MIN_ENTRIES} entries needed for an illustrative profile. Keep recording sales and expenses — nothing here is a real credit score or lending decision.`, "assistant");
      } else {
        const readiness = NF.records.readinessSnapshot();
        appendMessage(`Your profile is still building. Its ${readiness.score}/100 score and example ${core.money(readiness.monthlyRepayment)} monthly repayment are illustrative only—not a real credit score, loan offer, or approval. An Absa loan officer would make any real decision.`, "assistant");
      }
      NF.app.navigate("readiness");
      return;
    }
    if (/tip|improve|record|help/.test(lowered) && !/\d/.test(lowered)) {
      appendMessage("Keep recording sales and expenses regularly, and check that each entry is right. This assistant uses self-reported data, so it cannot verify transactions or predict a real loan decision.", "assistant");
      return;
    }
    const transaction = classify(message);
    if (!transaction) {
      appendMessage("I couldn’t find an amount in that message. Try something like “Sold vegetables for K180” or “Paid K250 for transport.”", "assistant");
      return;
    }
    state.transactions.unshift(transaction);
    if (transaction.productId && NF.products?.adjustSold) {
      NF.products.adjustSold(transaction.productId, transaction.units || 1, transaction.amount);
    }
    core.persist();
    appendMessage(`Got it! I’ve recorded that ${transaction.type === "income" ? "sale" : "expense"} for you. Please check that the details are right.`, "assistant", transaction);
    NF.records.refresh();
  }

  function renderSaved() {
    if (!thread) return;
    thread.querySelectorAll(".message-row[data-message-id]").forEach((node) => node.remove());
    state.messages.forEach((entry) => renderMessage(entry, false));
    thread.scrollTop = thread.scrollHeight;
  }

  function clearHistory() {
    if (!state.messages.length) {
      core.showToast("Chat history is already clear.");
      return;
    }
    if (!window.confirm("Clear saved chat messages? Your recorded transactions will be kept.")) return;
    state.messages = [];
    core.persist();
    renderSaved();
    core.showToast("Chat messages cleared. Your records are untouched.");
  }

  function init() {
    thread = document.querySelector("#chat-thread");
    input = document.querySelector("#message-input");
    const form = document.querySelector("#message-form");
    if (!thread || !input || !form) return;

    renderSaved();

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const message = input.value.trim();
      if (!message) return;
      appendMessage(message, "user");
      input.value = "";
      window.setTimeout(() => respond(message), 200);
    });

    document.querySelectorAll("[data-prompt]").forEach((button) => {
      button.addEventListener("click", () => {
        const prompt = button.dataset.prompt;
        if (prompt === "Add a sale") {
          input.value = "";
          input.placeholder = "For example: Sold vegetables for K180";
          input.focus();
        } else if (prompt === "Add an expense") {
          input.value = "";
          input.placeholder = "For example: Paid K250 for transport";
          input.focus();
        } else {
          input.value = prompt;
          form.requestSubmit();
        }
      });
    });

    document.querySelector(".chat-menu")?.addEventListener("click", clearHistory);

    thread.addEventListener("click", (event) => {
      const undoButton = event.target.closest("[data-undo]");
      if (!undoButton) return;
      const transactionId = undoButton.dataset.undo;
      const removed = state.transactions.find((item) => item.id === transactionId);
      if (!removed) return;
      state.transactions = state.transactions.filter((item) => item.id !== transactionId);
      if (removed.productId && NF.products?.adjustSold) {
        NF.products.adjustSold(removed.productId, -(removed.units || 1), -removed.amount);
      }
      state.messages = state.messages.map((msg) => (
        msg.transactionId === transactionId
          ? { ...msg, transactionId: null, text: `${msg.text} (Entry undone)` }
          : msg
      ));
      core.persist();
      const row = undoButton.closest(".message-row");
      if (row) {
        row.querySelector(".transaction-card")?.remove();
        const bubble = row.querySelector(".assistant-bubble");
        if (bubble) bubble.textContent = `${bubble.textContent} (Entry undone)`;
      }
      NF.records.refresh();
      core.showToast("That entry was removed from your records.");
    });
  }

  return { init, appendMessage, classify, renderSaved, clearHistory };
})();
