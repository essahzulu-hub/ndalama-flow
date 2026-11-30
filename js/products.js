/* Products & services: the catalogue, image compression, and recording a sale.
   Everything here is scoped to the signed-in account and saved through NF.core. */
window.NF = window.NF || {};

NF.products = (() => {
  const core = NF.core;
  const state = core.state;
  const { icon, money, escapeHtml } = core;
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const MAX_IMAGE_DIM = 320;

  let pendingImage = "";
  let editingId = null;
  let formCard = null;
  let form = null;
  let formTitle = null;
  let nameField = null;
  let priceField = null;
  let typeField = null;
  let imageField = null;
  let preview = null;
  let previewImage = null;
  let previewName = null;

  function render() {
    const grid = document.getElementById("product-grid");
    if (!grid) return;
    const units = state.products.reduce((sum, item) => sum + item.sold, 0);
    const revenue = state.products.reduce((sum, item) => sum + item.revenue, 0);
    document.getElementById("product-count").textContent = state.products.length;
    document.getElementById("product-units").textContent = units;
    document.getElementById("product-revenue").textContent = money(revenue);

    if (!state.products.length) {
      grid.innerHTML = `<p class="empty-note">No items yet. Add what you sell to start tracking sales.</p>`;
      return;
    }

    grid.innerHTML = state.products.map((item) => `
      <article class="product-card">
        <div class="product-thumb">${item.image ? `<img src="${escapeHtml(item.image)}" alt="">` : icon(item.type === "Service" ? "briefcase" : "store")}</div>
        <div class="product-body">
          <span class="product-type">${escapeHtml(item.type)}</span>
          <h3>${escapeHtml(item.name)}</h3>
          <div class="product-meta"><strong>${money(item.price)}</strong><span>${item.sold} sold · ${money(item.revenue)}</span></div>
        </div>
        <div class="product-actions">
          <button class="button button-primary product-sell" type="button" data-sell="${escapeHtml(item.id)}">${icon("check")} Mark sold</button>
          <button class="product-edit" type="button" data-edit="${escapeHtml(item.id)}" aria-label="Edit ${escapeHtml(item.name)}">Edit</button>
          <button class="product-remove" type="button" data-remove="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">${icon("close")}</button>
        </div>
      </article>`).join("");
  }

  function add({ name, price, type, image }) {
    state.products.push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name,
      price,
      type,
      image,
      sold: 0,
      revenue: 0
    });
    core.persist();
    render();
  }

  function update(id, { name, price, type, image }) {
    const item = state.products.find((product) => product.id === id);
    if (!item) return;
    item.name = name;
    item.price = price;
    item.type = type;
    if (image !== undefined) item.image = image;
    core.persist();
    render();
  }

  function adjustSold(id, deltaUnits, deltaRevenue) {
    const item = state.products.find((product) => product.id === id);
    if (!item) return;
    item.sold = Math.max(0, (item.sold || 0) + deltaUnits);
    item.revenue = Math.max(0, (item.revenue || 0) + deltaRevenue);
    render();
  }

  function recordSale(id) {
    const item = state.products.find((product) => product.id === id);
    if (!item) return;
    item.sold += 1;
    item.revenue += item.price;
    state.transactions.unshift({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      type: "income",
      category: item.type,
      amount: item.price,
      units: 1,
      productId: item.id,
      name: item.name,
      detail: `Sale from your ${item.type === "Service" ? "services" : "products"} list`,
      date: "Today",
      createdAt: new Date().toISOString()
    });
    core.persist();
    render();
    NF.records.refresh();
    core.showToast(`${item.name} sold · ${money(item.price)} added to cash flow.`);
  }

  function remove(id) {
    const item = state.products.find((product) => product.id === id);
    if (!item) return;
    state.products = state.products.filter((product) => product.id !== id);
    core.persist();
    render();
    core.showToast(`${item.name} removed from your catalogue.`);
  }

  function compressImage(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onerror = () => resolve("");
      reader.onload = () => {
        const rawUrl = typeof reader.result === "string" ? reader.result : "";
        if (!rawUrl) {
          resolve("");
          return;
        }
        const img = new Image();
        img.onerror = () => resolve(rawUrl.length <= 200000 ? rawUrl : "");
        img.onload = () => {
          try {
            const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width || 1, img.height || 1));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round((img.width || MAX_IMAGE_DIM) * scale));
            canvas.height = Math.max(1, Math.round((img.height || MAX_IMAGE_DIM) * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              resolve(rawUrl);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const compressed = canvas.toDataURL("image/webp", 0.8);
            resolve(compressed.startsWith("data:image/") ? compressed : canvas.toDataURL("image/jpeg", 0.8));
          } catch (error) {
            resolve(rawUrl);
          }
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function openForm(item = null) {
    if (!form || !formCard) return;
    editingId = item ? item.id : null;
    if (formTitle) formTitle.textContent = item ? "Edit product or service" : "Add a product or service";
    if (item) {
      nameField.value = item.name;
      priceField.value = item.price;
      typeField.value = item.type === "Service" ? "Service" : "Product";
      pendingImage = item.image || "";
      if (pendingImage) {
        previewImage.src = pendingImage;
        previewName.textContent = "Current photo";
        preview.classList.remove("hidden");
      } else {
        preview.classList.add("hidden");
      }
    } else {
      form.reset();
      pendingImage = "";
      preview.classList.add("hidden");
      previewImage.removeAttribute("src");
      previewName.textContent = "";
    }
    formCard.classList.remove("hidden");
    nameField.focus();
  }

  function resetForm() {
    if (!form) return;
    form.reset();
    editingId = null;
    pendingImage = "";
    if (formTitle) formTitle.textContent = "Add a product or service";
    preview.classList.add("hidden");
    previewImage.removeAttribute("src");
    previewName.textContent = "";
    formCard.classList.add("hidden");
  }

  function init() {
    formCard = document.querySelector("#product-form-card");
    form = document.querySelector("#product-form");
    formTitle = formCard?.querySelector(".section-header h2") || null;
    nameField = document.querySelector("#product-name");
    priceField = document.querySelector("#product-price");
    typeField = document.querySelector("#product-type");
    imageField = document.querySelector("#product-image");
    preview = document.querySelector("#product-preview");
    previewImage = document.querySelector("#product-preview-image");
    previewName = document.querySelector("#product-preview-name");
    if (!form || !formCard) return;

    document.querySelector("#add-product-button").addEventListener("click", () => openForm(null));
    document.querySelector("#cancel-product").addEventListener("click", resetForm);

    imageField.addEventListener("change", async () => {
      const file = imageField.files && imageField.files[0];
      if (!file) return;
      if (file.size > MAX_IMAGE_BYTES) {
        imageField.value = "";
        core.showToast("Choose an image smaller than 5 MB.");
        return;
      }
      const compressed = await compressImage(file);
      if (!compressed) {
        core.showToast("Could not read that image file.");
        return;
      }
      pendingImage = compressed;
      previewImage.src = pendingImage;
      previewName.textContent = file.name;
      preview.classList.remove("hidden");
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = nameField.value.trim().slice(0, 60);
      const price = Number(priceField.value);
      if (!name || !Number.isFinite(price) || price <= 0) {
        core.showToast("Add a name and a price above zero.");
        return;
      }
      const payload = {
        name,
        price,
        type: typeField.value === "Service" ? "Service" : "Product",
        image: pendingImage
      };
      if (editingId) {
        update(editingId, payload);
        core.showToast(`${name} updated.`);
      } else {
        add(payload);
        core.showToast(`${name} added to your catalogue.`);
      }
      resetForm();
    });

    document.querySelector("#product-grid").addEventListener("click", (event) => {
      const sellButton = event.target.closest("[data-sell]");
      if (sellButton) {
        recordSale(sellButton.dataset.sell);
        return;
      }
      const editButton = event.target.closest("[data-edit]");
      if (editButton) {
        const item = state.products.find((product) => product.id === editButton.dataset.edit);
        if (item) openForm(item);
        return;
      }
      const removeButton = event.target.closest("[data-remove]");
      if (removeButton) remove(removeButton.dataset.remove);
    });
  }

  return { render, init, adjustSold };
})();
