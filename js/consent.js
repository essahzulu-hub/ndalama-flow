/* Consent and the officer preview. Consent state and audit trail persist per account;
   withdrawing locks the preview and disables the officer actions. */
window.NF = window.NF || {};

NF.consent = (() => {
  const core = NF.core;
  const state = core.state;
  const { icon, escapeHtml } = core;

  let dialog = null;

  function applicantName() {
    return state.user ? state.user.username : "the applicant";
  }

  function recordAudit(text) {
    const entry = { text, time: core.formatShortDate(new Date()) };
    state.consent.audit.unshift(entry);
    if (state.consent.audit.length > 10) {
      state.consent.audit = state.consent.audit.slice(0, 10);
    }
    core.persist();
    renderAudit();
  }

  function renderAudit() {
    const entryEl = document.querySelector("#audit-entry");
    const timeEl = document.querySelector("#audit-time");
    if (!entryEl) return;
    const latest = state.consent.audit[0];
    if (latest) {
      entryEl.textContent = latest.text;
      if (timeEl) timeEl.textContent = latest.time;
    } else {
      entryEl.textContent = state.transactions.length
        ? `Profile active — ${state.transactions.length} recorded ${state.transactions.length === 1 ? "entry" : "entries"}`
        : "Profile created — no entries recorded";
      if (timeEl) timeEl.textContent = core.formatShortDate(state.user?.createdAt || new Date());
    }
  }

  function syncCheckboxes() {
    const toggles = [...document.querySelectorAll(".consent-toggle")];
    toggles.forEach((toggle, index) => {
      toggle.checked = Boolean(state.consent.choices[index]);
    });
  }

  function update() {
    const banner = document.querySelector("#officer-banner");
    if (!banner) return;
    const toggles = [...document.querySelectorAll(".consent-toggle")];
    const consentChoices = toggles.map((toggle) => toggle.checked);
    state.consent.choices = consentChoices;
    const shared = state.consent.shared;
    const withdrawn = state.consent.withdrawn;

    if (shared) {
      banner.innerHTML = `<span class="banner-icon">${icon("check")}</span><div><strong>Sample profile shared by ${escapeHtml(applicantName())}</strong><p>Consent confirmed on this device. No data was sent to Absa or any external service.</p></div><span class="status-pill">Consent active</span>`;
    } else {
      banner.innerHTML = `<span class="banner-icon">${icon(withdrawn ? "undo" : "info")}</span><div><strong>${withdrawn ? "Access withdrawn" : "Nothing has been shared yet"}</strong><p>${withdrawn ? "All consent toggles are off. The officer preview is locked." : "The applicant must choose and confirm what to share before it appears here."}</p></div><button class="button button-outline" type="button" data-screen="consent">Go to consent</button>`;
      banner.querySelector("[data-screen]")?.addEventListener("click", () => NF.app.navigate("consent"));
    }

    document.querySelectorAll(".officer-grid").forEach((element) => {
      element.style.display = shared ? "" : "none";
      element.setAttribute("aria-disabled", String(!shared));
    });
    document.querySelector("#officer-cashflow").hidden = !consentChoices[0];
    document.querySelector("#officer-chart").hidden = !consentChoices[0];
    document.querySelector("#officer-transactions").classList.toggle("hidden", !consentChoices[1]);
    document.querySelector("#officer-profile").hidden = !consentChoices[2] && !consentChoices[3];
    document.querySelector("#officer-profile .section-header").hidden = !consentChoices[2];
    document.querySelector("#officer-profile .recommendation-copy").hidden = !consentChoices[2];
    document.querySelector("#officer-quality").hidden = !consentChoices[3];
    document.querySelectorAll(".decision-actions button").forEach((button) => {
      button.disabled = !shared;
      button.style.cursor = shared ? "pointer" : "not-allowed";
    });
    const withdrawButton = document.querySelector("#withdraw-button");
    withdrawButton.disabled = !shared;
    withdrawButton.style.opacity = shared ? "1" : ".5";
    withdrawButton.style.cursor = shared ? "pointer" : "not-allowed";
    document.querySelector("#withdraw-consent").classList.toggle("hidden", !shared);
    renderAudit();
  }

  function withdraw() {
    state.consent.shared = false;
    state.consent.withdrawn = true;
    state.consent.choices = [false, false, false, false];
    syncCheckboxes();
    recordAudit(`Access withdrawn by ${applicantName()}`);
    update();
    core.showToast("Access withdrawn. No information is shared.");
  }

  function init() {
    dialog = document.querySelector("#share-dialog");
    const shareButton = document.querySelector("#share-button");
    if (!dialog || !shareButton) return;

    syncCheckboxes();

    shareButton.addEventListener("click", () => {
      const selected = [...document.querySelectorAll(".consent-toggle:checked")].length;
      if (!selected) {
        core.showToast("Choose at least one item to include in your share.");
        return;
      }
      document.querySelector("#share-dialog-copy").textContent = `${selected} selected item${selected === 1 ? "" : "s"} will appear in the officer preview on this device only. Nothing will be sent to Absa.`;
      dialog.showModal();
    });

    document.querySelector("#confirm-share").addEventListener("click", (event) => {
      event.preventDefault();
      state.consent.shared = true;
      state.consent.withdrawn = false;
      state.consent.choices = [...document.querySelectorAll(".consent-toggle")].map((toggle) => toggle.checked);
      dialog.close();
      recordAudit(`Consent confirmed by ${applicantName()}`);
      update();
      core.showToast("Your sample profile is ready in the officer view.");
    });

    document.querySelectorAll(".consent-toggle").forEach((toggle) => {
      toggle.addEventListener("change", () => {
        state.consent.choices = [...document.querySelectorAll(".consent-toggle")].map((item) => item.checked);
        if (state.consent.shared) {
          state.consent.shared = false;
          state.consent.withdrawn = false;
          core.persist();
          update();
          core.showToast("Your selection changed. Confirm again to share it.");
        } else {
          core.persist();
        }
      });
    });

    document.querySelector("#withdraw-consent").addEventListener("click", withdraw);
    document.querySelector("#withdraw-button").addEventListener("click", withdraw);

    document.querySelectorAll("[data-decision]").forEach((button) => {
      button.addEventListener("click", () => {
        const action = button.dataset.decision;
        if (!state.consent.shared) {
          core.showToast("The applicant has not shared this profile.");
          return;
        }
        recordAudit(`${action} recorded for ${applicantName()}`);
        core.showToast(`${action}. No lending decision was made.`);
      });
    });
  }

  return { init, update };
})();
