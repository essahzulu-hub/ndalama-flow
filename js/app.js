/* App shell: navigation, the signed-in identity, sign out, and the boot order. */
window.NF = window.NF || {};

NF.app = (() => {
  const core = NF.core;
  const state = core.state;

  const screens = {
    chat: "Overview",
    products: "Products & services",
    dashboard: "Cash flow",
    readiness: "Loan readiness",
    consent: "Share with Absa",
    officer: "Officer view"
  };

  function navigate(screen) {
    if (!screens[screen]) return;
    document.querySelectorAll(".screen").forEach((element) => {
      element.classList.toggle("hidden", element.id !== `screen-${screen}`);
    });
    document.querySelectorAll(".nav-item").forEach((element) => {
      element.classList.toggle("active", element.dataset.screen === screen);
    });
    const crumb = document.querySelector("#current-page");
    if (crumb) crumb.textContent = screens[screen];
    if (screen === "officer") NF.consent.update();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function paintIdentity() {
    const user = state.user;
    if (!user) return;
    const now = new Date();
    const greetingPrefix = core.dayGreeting(now);
    const name = user.username;
    const phone = NF.auth.formatPhone(user.phone);
    const business = String(user.business || "").trim() || "Your business";
    const initials = core.initials(business);

    document.querySelectorAll(".profile strong").forEach((element) => { element.textContent = name; });
    document.querySelectorAll(".profile small").forEach((element) => { element.textContent = business; });
    const profile = document.querySelector(".profile");
    if (profile) profile.title = phone;
    document.querySelectorAll(".profile .avatar").forEach((element) => { element.textContent = initials; });

    const heroDate = document.getElementById("greeting-date");
    if (heroDate) {
      heroDate.textContent = new Intl.DateTimeFormat("en-GB", {
        weekday: "long", day: "numeric", month: "long"
      }).format(now).toUpperCase();
    }
    const greetingPrefixEl = document.getElementById("greeting-prefix");
    if (greetingPrefixEl) greetingPrefixEl.textContent = greetingPrefix;
    const greeting = document.getElementById("greeting-name");
    if (greeting) greeting.textContent = name;

    const chatDateLabel = document.getElementById("chat-date-label");
    if (chatDateLabel) {
      chatDateLabel.textContent = `Today, ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" }).format(now)}`;
    }
    const initialTime = document.getElementById("initial-greeting-time");
    if (initialTime) initialTime.textContent = core.formatTime(now);

    const chatGreeting = document.querySelector("[data-greeting]");
    if (chatGreeting) {
      const count = state.transactions.length;
      const tail = count
        ? `You already have ${count} ${count === 1 ? "entry" : "entries"} saved.`
        : "Nothing has been recorded yet, so this is a clean start.";
      chatGreeting.textContent = `${greetingPrefix}, ${name}! How is ${business} doing today? Tell me about a sale or expense and I’ll add it to your records. ${tail}`;
    }

    const applicant = document.getElementById("officer-applicant-name");
    if (applicant) applicant.textContent = name;
    const applicantAvatar = document.getElementById("officer-applicant-avatar");
    if (applicantAvatar) applicantAvatar.textContent = initials;
    const applicantBusiness = document.getElementById("officer-applicant-business");
    if (applicantBusiness) applicantBusiness.textContent = `${business} · ${phone}`;
  }

  function signOut() {
    NF.auth.signOut();
    window.location.replace("login.html");
  }

  function wire() {
    document.querySelectorAll("[data-screen]").forEach((button) => {
      button.addEventListener("click", () => navigate(button.dataset.screen));
    });

    const signOutButton = document.querySelector("#signout");
    if (signOutButton) signOutButton.addEventListener("click", signOut);

    const language = document.querySelector("#language");
    if (language) {
      language.addEventListener("change", (event) => {
        if (event.target.value !== "en") {
          core.showToast("English content shown. Bemba and Nyanja translations are not yet available.");
          event.target.value = "en";
        }
      });
    }

    const periodToggle = document.getElementById("period-toggle");
    if (periodToggle) {
      periodToggle.addEventListener("click", () => {
        state.periodDays = state.periodDays === 30 ? 0 : 30;
        const label = state.periodDays === 30 ? "LAST 30 DAYS" : "ALL TIME";
        periodToggle.innerHTML = `${label} <span>${core.icon("chevron")}</span>`;
        NF.records.refresh();
        core.showToast(`Showing ${state.periodDays === 30 ? "last 30 days" : "all recorded entries"}.`);
      });
    }

    document.getElementById("export-csv")?.addEventListener("click", () => core.exportCsv());
    document.querySelector(".notification-button")?.addEventListener("click", () => {
      const snap = NF.records.readinessSnapshot();
      core.showToast(
        snap.ready
          ? `${snap.entries} entries saved · illustrative readiness ${snap.score}/100.`
          : `${snap.entries} of ${core.MIN_ENTRIES} entries recorded toward your illustrative profile.`
      );
    });
    document.querySelector(".category-details-button")?.addEventListener("click", () => {
      const categories = NF.records.expenseCategories();
      core.showToast(categories.length ? `Top expense: ${categories[0].name} (${core.money(categories[0].amount)}).` : "No expense categories recorded yet.");
    });

    document.querySelector(".attach-button")?.addEventListener("click", () => core.showToast("Statement upload is not connected yet."));
    document.querySelector(".mic-button")?.addEventListener("click", () => core.showToast("Voice input is not available yet."));
  }

  function boot() {
    const user = NF.auth.current();
    if (!user) {
      window.location.replace("login.html");
      return;
    }
    core.loadUser(user);
    NF.products.init();
    NF.records.init();
    NF.chat.init();
    NF.consent.init();
    wire();
    paintIdentity();
    NF.products.render();
    NF.records.refresh();
    NF.consent.update();
    document.documentElement.classList.remove("locked");
  }

  return { navigate, boot, signOut, paintIdentity };
})();

NF.app.boot();
