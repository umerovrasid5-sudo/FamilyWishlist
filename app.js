// Логика приложения «Семейный Вишлист»
(function () {
  const Store = window.WishlistStore;
  const CFG = window.WISHLIST_CONFIG || {};

  const UNLOCK_KEY = "family_wishlist_unlocked_v1";
  const CURRENT_MEMBER_KEY = "family_wishlist_current_member_v1";
  const EMOJIS = ["🎅", "🤶", "🦊", "🐱", "🐶", "🐻‍❄️", "🦌", "⛄", "🎄", "⭐", "🎁", "❄️", "🦉", "🐰", "🧸", "🎀"];

  const state = {
    members: [],
    wishes: [],
    currentMemberId: sessionStorage.getItem(CURRENT_MEMBER_KEY) || null,
    pendingMemberId: null,
    activeTab: "family", // 'profile' | 'family' | 'mine' | 'giving'
    selectedFamilyFilter: "all", // 'all' | memberId
    selectedBudgetFilter: "all", // 'all' | 'up500' | 'up1000' | 'over1000'
    selectedPriority: "normal",
    selectedEmoji: "🎅",
    draftProfileAvatar: "",
    uploadedImageData: ""
  };

  // ==================== Утилиты ====================
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isImageAvatar(av) {
    return typeof av === "string" && (av.startsWith("data:image/") || av.startsWith("http://") || av.startsWith("https://"));
  }

  function renderAvatarHtml(av, sizeClass = "avatar-sm") {
    const val = av || "🎄";
    if (isImageAvatar(val)) {
      return `<img class="avatar-img ${sizeClass}" src="${escapeHtml(val)}" alt="" />`;
    }
    return `<span>${escapeHtml(val)}</span>`;
  }

  function formatPrice(num) {
    if (!num && num !== 0) return "";
    return Number(num).toLocaleString("ru-RU") + " ₽";
  }

  function pluralize(n, forms) {
    const abs = Math.abs(n) % 100;
    const n1 = abs % 10;
    if (abs > 10 && abs < 20) return forms[2];
    if (n1 > 1 && n1 < 5) return forms[1];
    if (n1 === 1) return forms[0];
    return forms[2];
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function updateCountdown() {
    const now = new Date();
    const nextYear = now.getMonth() === 0 && now.getDate() === 1 ? now.getFullYear() : now.getFullYear() + 1;
    const ny = new Date(nextYear, 0, 1, 0, 0, 0);
    const diffDays = Math.ceil((ny - now) / (1000 * 60 * 60 * 24));
    const el = $("countdown-text");
    if (diffDays <= 0) {
      el.textContent = "🎉 С Новым годом!";
    } else {
      el.textContent = `⏳ До НГ: ${diffDays} ${pluralize(diffDays, ["день", "дня", "дней"])}`;
    }
  }

  // ==================== Загрузка и синхронизация ====================
  async function loadAllData() {
    try {
      const [members, wishes] = await Promise.all([Store.getMembers(), Store.getWishes()]);
      state.members = members;
      state.wishes = wishes;

      // Если выбранного профиля больше нет — сбрасываем
      if (state.currentMemberId && !state.members.some((m) => m.id === state.currentMemberId)) {
        state.currentMemberId = null;
        sessionStorage.removeItem(CURRENT_MEMBER_KEY);
      }

      renderScreens();
    } catch (err) {
      console.error(err);
      showToast("Ошибка загрузки данных: " + (err.message || err));
    }
  }

  function getCurrentMember() {
    return state.members.find((m) => m.id === state.currentMemberId) || null;
  }

  // ==================== Отрисовка экранов ====================
  function renderScreens() {
    const familyCode = (CFG.FAMILY_CODE || "").trim();
    const isUnlocked = !familyCode || localStorage.getItem(UNLOCK_KEY) === familyCode;

    const gateScreen = $("gate-screen");
    const profileScreen = $("profile-screen");
    const appShell = $("app-shell");

    if (!isUnlocked) {
      gateScreen.classList.remove("hidden");
      profileScreen.classList.add("hidden");
      appShell.classList.add("hidden");
      return;
    }

    gateScreen.classList.add("hidden");

    const currentMember = getCurrentMember();
    if (!currentMember) {
      profileScreen.classList.remove("hidden");
      appShell.classList.add("hidden");
      renderProfilePicker();
      return;
    }

    profileScreen.classList.add("hidden");
    appShell.classList.remove("hidden");
    renderApp(currentMember);
  }

  function renderProfilePicker() {
    const grid = $("profile-grid");
    if (state.members.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="padding:20px"><p>Пока никого нет — добавь себя первым!</p></div>`;
      return;
    }

    grid.innerHTML = state.members
      .map((m) => {
        const count = state.wishes.filter((w) => w.member_id === m.id).length;
        const lockText = m.pin_hash ? "🔐 защищён паролем" : "✨ первый вход";
        return `
          <button type="button" class="profile-card" data-select-member="${escapeHtml(m.id)}">
            <span class="profile-card-avatar">${renderAvatarHtml(m.avatar, "avatar-card")}</span>
            <span class="profile-card-name">${escapeHtml(m.name)}</span>
            <span class="profile-card-count">${count} ${pluralize(count, ["подарок", "подарка", "подарков"])} · ${lockText}</span>
          </button>
        `;
      })
      .join("");
  }

  function renderApp(currentMember) {
    $("current-user-avatar").innerHTML = renderAvatarHtml(currentMember.avatar, "avatar-sm");
    $("current-user-name").textContent = currentMember.name;

    // Статус облако / локально
    const modeBadge = $("mode-badge");
    const demoBanner = $("demo-banner");
    if (Store.isCloud()) {
      modeBadge.textContent = "☁️ Онлайн";
      modeBadge.className = "mode-pill cloud";
      demoBanner.classList.add("hidden");
    } else {
      modeBadge.textContent = "🧪 Демо";
      modeBadge.className = "mode-pill local";
      demoBanner.classList.remove("hidden");
    }

    // Бейдж количества моих броней
    const myBookings = state.wishes.filter(
      (w) => w.booked_by_id === currentMember.id && w.member_id !== currentMember.id
    );
    const badge = $("nav-giving-badge");
    if (myBookings.length > 0) {
      badge.textContent = myBookings.length;
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }

    // Активные вкладки
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
    });
    $("tab-profile").classList.toggle("hidden", state.activeTab !== "profile");
    $("tab-family").classList.toggle("hidden", state.activeTab !== "family");
    $("tab-mine").classList.toggle("hidden", state.activeTab !== "mine");
    $("tab-giving").classList.toggle("hidden", state.activeTab !== "giving");
    $("fab-add-wish").classList.toggle("hidden", state.activeTab !== "mine");

    if (state.activeTab === "profile") {
      renderProfileTab(currentMember);
    } else if (state.activeTab === "family") {
      renderFamilyTab(currentMember);
    } else if (state.activeTab === "mine") {
      renderMineTab(currentMember);
    } else {
      renderGivingTab(currentMember, myBookings);
    }
  }

  function renderProfileTab(currentMember) {
    if (!state.draftProfileAvatar) {
      state.draftProfileAvatar = currentMember.avatar || "🎄";
    }
    $("profile-settings-name").textContent = currentMember.name;
    $("profile-big-avatar").innerHTML = renderAvatarHtml(state.draftProfileAvatar, "avatar-xl");

    const picker = $("profile-emoji-picker");
    picker.innerHTML = EMOJIS.map(
      (e) =>
        `<button type="button" class="emoji-opt ${e === state.draftProfileAvatar ? "active" : ""}" data-profile-emoji="${e}">${e}</button>`
    ).join("");
  }

  function renderFamilyTab(currentMember) {
    const others = state.members.filter((m) => m.id !== currentMember.id);
    if (
      state.selectedFamilyFilter !== "all" &&
      !others.some((m) => m.id === state.selectedFamilyFilter)
    ) {
      state.selectedFamilyFilter = "all";
    }

    const otherWishes = state.wishes.filter((w) => w.member_id !== currentMember.id);

    // Фильтр по родственникам
    const filterBar = $("member-filter-bar");
    const pills = [
      `<button type="button" class="member-pill ${state.selectedFamilyFilter === "all" ? "active" : ""}" data-filter-member="all">
        🎄 Все <span class="pill-count">${otherWishes.length}</span>
      </button>`
    ];

    others.forEach((m) => {
      const cnt = otherWishes.filter((w) => w.member_id === m.id).length;
      pills.push(`
        <button type="button" class="member-pill ${state.selectedFamilyFilter === m.id ? "active" : ""}" data-filter-member="${escapeHtml(m.id)}">
          ${renderAvatarHtml(m.avatar, "avatar-sm")} ${escapeHtml(m.name)} <span class="pill-count">${cnt}</span>
        </button>
      `);
    });

    filterBar.innerHTML = pills.join("");

    // Карточки подарков (фильтр по человеку + фильтр по бюджету)
    const byMember =
      state.selectedFamilyFilter === "all"
        ? otherWishes
        : otherWishes.filter((w) => w.member_id === state.selectedFamilyFilter);

    const filtered = byMember.filter((w) => {
      if (state.selectedBudgetFilter === "all") return true;
      const price = Number(w.price);
      if (!price || Number.isNaN(price)) return false;
      if (state.selectedBudgetFilter === "up500") return price <= 500;
      if (state.selectedBudgetFilter === "up1000") return price <= 1000;
      if (state.selectedBudgetFilter === "over1000") return price > 1000;
      return true;
    });

    // Подсветка активной кнопки бюджета
    document.querySelectorAll("#budget-filter-bar .budget-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.budget === state.selectedBudgetFilter);
    });

    const container = $("family-wishes-container");
    if (others.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-emoji">👨‍👩‍👧‍👦</div>
          <h3>Пока ты здесь один(одна)</h3>
          <p>Отправь ссылку в семейный чат Telegram — как только родные добавят себя и подарки, они появятся здесь!</p>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      const emptyMsg =
        state.selectedBudgetFilter !== "all" && byMember.length > 0
          ? "В этом бюджете подарков пока нет — попробуй выбрать другой фильтр цены 💰"
          : "Этот человек ещё не добавил подарки в свой вишлист. Напомни ему в семейном чате 🙂";
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-emoji">${state.selectedBudgetFilter !== "all" && byMember.length > 0 ? "💰" : "❄️"}</div>
          <h3>Ничего не нашлось</h3>
          <p>${emptyMsg}</p>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered.map((w) => renderWishCard(w, "family", currentMember)).join("");
  }

  function renderMineTab(currentMember) {
    const myWishes = state.wishes.filter((w) => w.member_id === currentMember.id);
    const container = $("my-wishes-container");

    if (myWishes.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-emoji">✨</div>
          <h3>Твой вишлист пока пуст</h3>
          <p>Добавь ссылки с Wildberries, Ozon или просто загрузи скриншоты того, что хочешь получить на Новый год!</p>
          <button type="button" class="btn btn-primary" id="empty-add-wish-btn">＋ Добавить первый подарок</button>
        </div>
      `;
      const btn = $("empty-add-wish-btn");
      if (btn) btn.addEventListener("click", () => openWishModal());
      return;
    }

    container.innerHTML = myWishes.map((w) => renderWishCard(w, "mine", currentMember)).join("");
  }

  function renderGivingTab(currentMember, myBookings) {
    const total = myBookings.reduce((sum, w) => sum + (Number(w.price) || 0), 0);
    $("giving-count").textContent = `${myBookings.length} ${pluralize(myBookings.length, ["подарок", "подарка", "подарков"])}`;
    $("giving-total").textContent = formatPrice(total);

    const container = $("giving-wishes-container");
    if (myBookings.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-emoji">🎁</div>
          <h3>Ты ещё ничего не забронировал(а)</h3>
          <p>Открой вкладку «Семья», выбери подарок и нажми «Я подарю это!» — он появится здесь, а хозяин списка об этом не узнает.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = myBookings.map((w) => renderWishCard(w, "giving", currentMember)).join("");
  }

  function renderWishCard(wish, mode, currentMember) {
    const owner = state.members.find((m) => m.id === wish.member_id);
    const store = Store.parseStoreInfo(wish.url);

    const isBookedByMe = wish.booked_by_id === currentMember.id;
    const isBookedByOther = Boolean(wish.booked_by_id && !isBookedByMe);

    // ВАЖНО: в режиме 'mine' (свой вишлист) НИКАКИХ классов или надписей о бронях!
    let cardClass = "wish-card";
    if (mode !== "mine") {
      if (isBookedByMe) cardClass += " booked-by-me";
      else if (isBookedByOther) cardClass += " booked-by-other";
    }

    const prioLabel =
      wish.priority === "high"
        ? `<span class="wish-prio-tag high">🔥 Очень хочу</span>`
        : wish.priority === "idea"
        ? `<span class="wish-prio-tag">🎄 Идея</span>`
        : "";

    const ownerTag =
      mode !== "mine" && owner
        ? `<span class="wish-owner-tag">${renderAvatarHtml(owner.avatar, "avatar-sm")} ${escapeHtml(owner.name)}</span>`
        : "";

    const mediaHtml = wish.image_data
      ? `<img src="${escapeHtml(wish.image_data)}" alt="${escapeHtml(wish.title)}" loading="lazy" data-zoom-img="1" />`
      : `<div class="wish-media-placeholder">
           <span class="big-emoji">${store && store.short === "WB" ? "🟣" : store && store.short === "Ozon" ? "🔵" : "🎁"}</span>
           <span>${store ? escapeHtml(store.name) : "Новогоднее желание"}</span>
         </div>`;

    const badges = [];
    if (wish.price) {
      badges.push(`<span class="price-chip">${escapeHtml(formatPrice(wish.price))}</span>`);
    }
    if (store) {
      badges.push(`<span class="store-badge ${store.colorClass}">${escapeHtml(store.name)}</span>`);
      if (store.article) {
        badges.push(
          `<button type="button" class="article-chip" data-copy-article="${escapeHtml(store.article)}" title="Нажми, чтобы скопировать артикул">Арт. ${escapeHtml(store.article)} 📋</button>`
        );
      }
    }

    const linkBtn = wish.url
      ? `<a href="${escapeHtml(wish.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
           Открыть ${store ? escapeHtml(store.short) : "ссылку"} ↗
         </a>`
      : "";

    let actionsHtml = "";
    if (mode === "mine") {
      actionsHtml = `
        ${linkBtn}
        <div class="wish-actions-row">
          <button type="button" class="btn btn-ghost" data-edit-wish="${escapeHtml(wish.id)}">✏️ Изменить</button>
          <button type="button" class="btn btn-danger" data-delete-wish="${escapeHtml(wish.id)}">🗑️ Удалить</button>
        </div>
      `;
    } else {
      let bookControl = "";
      if (isBookedByMe) {
        bookControl = `<button type="button" class="btn btn-booked-me" data-unbook-wish="${escapeHtml(wish.id)}">✅ Вы дарите (отменить)</button>`;
      } else if (isBookedByOther) {
        const who = wish.booked_by_name ? `: ${escapeHtml(wish.booked_by_name)}` : "";
        bookControl = `<div class="booked-pill">🔒 Уже занято${who}</div>`;
      } else {
        bookControl = `<button type="button" class="btn btn-book" data-book-wish="${escapeHtml(wish.id)}">🎁 Я подарю это!</button>`;
      }

      actionsHtml = `${linkBtn}${bookControl}`;
    }

    return `
      <article class="${cardClass}">
        <div class="wish-media">
          ${mediaHtml}
          ${ownerTag}
          ${prioLabel}
        </div>
        <div class="wish-body">
          <h3 class="wish-title">${escapeHtml(wish.title)}</h3>
          ${badges.length ? `<div class="wish-badges">${badges.join("")}</div>` : ""}
          ${wish.note ? `<p class="wish-note">${escapeHtml(wish.note)}</p>` : ""}
          <div class="wish-actions">${actionsHtml}</div>
        </div>
      </article>
    `;
  }

  // ==================== Модалка подарка ====================
  function openWishModal(wishToEdit = null) {
    $("wish-form").reset();
    $("wish-id").value = wishToEdit ? wishToEdit.id : "";
    $("wish-modal-title").textContent = wishToEdit ? "Редактировать подарок ✏️" : "Новый подарок 🎁";
    $("wish-title").value = wishToEdit ? wishToEdit.title : "";
    $("wish-url").value = wishToEdit ? wishToEdit.url || "" : "";
    $("wish-price").value = wishToEdit && wishToEdit.price ? wishToEdit.price : "";
    $("wish-note").value = wishToEdit ? wishToEdit.note || "" : "";

    state.selectedPriority = wishToEdit ? wishToEdit.priority || "normal" : "normal";
    updatePriorityButtons();

    const imgData = wishToEdit ? wishToEdit.image_data || "" : "";
    if (imgData.startsWith("data:")) {
      state.uploadedImageData = imgData;
      $("wish-image-url").value = "";
    } else {
      state.uploadedImageData = "";
      $("wish-image-url").value = imgData;
    }
    updateImagePreview(imgData);
    updateUrlHint();

    $("wish-modal").classList.remove("hidden");
    setTimeout(() => $("wish-title").focus(), 60);
  }

  function updatePriorityButtons() {
    document.querySelectorAll(".prio-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.prio === state.selectedPriority);
    });
  }

  function updateImagePreview(src) {
    const wrap = $("wish-image-preview-wrap");
    const img = $("wish-image-preview");
    if (src) {
      img.src = src;
      wrap.classList.remove("hidden");
    } else {
      img.removeAttribute("src");
      wrap.classList.add("hidden");
    }
  }

  function updateUrlHint() {
    const raw = $("wish-url").value.trim();
    const hint = $("url-preview-hint");
    if (!raw) {
      hint.classList.add("hidden");
      return;
    }
    const normalized = Store.normalizeUrl(raw);
    const info = Store.parseStoreInfo(normalized);
    if (info) {
      hint.textContent = info.article
        ? `✓ Распознано: ${info.name} (Артикул ${info.article})`
        : `✓ Магазин: ${info.name}`;
      hint.classList.remove("hidden");
    } else {
      hint.classList.add("hidden");
    }
  }

  function closeModal(id) {
    $(id).classList.add("hidden");
  }

  // ==================== Модалка участника семьи ====================
  function renderEmojiPicker() {
    const box = $("emoji-picker");
    box.innerHTML = EMOJIS.map(
      (e) =>
        `<button type="button" class="emoji-opt ${e === state.selectedEmoji ? "active" : ""}" data-emoji="${e}">${e}</button>`
    ).join("");
  }

  function openMemberModal() {
    $("member-form").reset();
    $("member-pin").type = "password";
    state.selectedEmoji = EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
    renderEmojiPicker();
    $("member-modal").classList.remove("hidden");
    setTimeout(() => $("member-name").focus(), 60);
  }

  function openPinModal(member) {
    state.pendingMemberId = member.id;
    $("pin-form").reset();
    $("pin-input").type = "password";
    $("pin-confirm-input").type = "password";
    $("pin-error").classList.add("hidden");

    const isFirstTime = !member.pin_hash;
    const titlePrefix = isImageAvatar(member.avatar) ? "🔐" : member.avatar;
    if (isFirstTime) {
      $("pin-modal-title").textContent = `${titlePrefix} ${member.name} — придумай пароль`;
      $("pin-modal-desc").textContent =
        "Это первый вход! Придумай свой личный пароль (от 4 символов), чтобы никто другой не мог зайти в твой профиль и подсмотреть подарки 🤫";
      $("pin-input-label").textContent = "Новый пароль";
      $("pin-input").setAttribute("autocomplete", "new-password");
      $("pin-confirm-wrap").classList.remove("hidden");
      $("pin-confirm-input").required = true;
      $("pin-submit-btn").textContent = "Сохранить и войти ✨";
    } else {
      $("pin-modal-title").textContent = `${titlePrefix} Вход: ${member.name}`;
      $("pin-modal-desc").textContent = "Введи свой личный пароль, чтобы открыть профиль.";
      $("pin-input-label").textContent = "Твой пароль";
      $("pin-input").setAttribute("autocomplete", "current-password");
      $("pin-confirm-wrap").classList.add("hidden");
      $("pin-confirm-input").required = false;
      $("pin-submit-btn").textContent = "Войти 🔓";
    }

    $("pin-modal").classList.remove("hidden");
    setTimeout(() => $("pin-input").focus(), 60);
  }

  // ==================== Обработчики событий ====================
  function bindEvents() {
    // Галочки «Показать пароль / код»
    document.querySelectorAll("[data-toggle-pass]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const ids = cb.dataset.togglePass.split(",");
        ids.forEach((id) => {
          const input = $(id.trim());
          if (input) input.type = cb.checked ? "text" : "password";
        });
      });
    });

    // Вход по семейному коду
    $("gate-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const entered = $("gate-input").value.trim();
      const expected = (CFG.FAMILY_CODE || "").trim();
      if (entered.toLowerCase() === expected.toLowerCase()) {
        localStorage.setItem(UNLOCK_KEY, expected);
        $("gate-error").classList.add("hidden");
        renderScreens();
      } else {
        $("gate-error").classList.remove("hidden");
      }
    });

    // Выбор профиля — всегда через личный пароль (или его создание при первом входе)
    $("profile-grid").addEventListener("click", (e) => {
      const card = e.target.closest("[data-select-member]");
      if (!card) return;
      const member = state.members.find((m) => m.id === card.dataset.selectMember);
      if (!member) return;
      openPinModal(member);
    });

    // Подтверждение / создание личного пароля профиля
    $("pin-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const member = state.members.find((m) => m.id === state.pendingMemberId);
      if (!member) return;

      const pin = $("pin-input").value.trim();
      const errEl = $("pin-error");
      errEl.classList.add("hidden");

      if (pin.length < 4) {
        errEl.textContent = "Пароль должен быть не короче 4 символов";
        errEl.classList.remove("hidden");
        return;
      }

      if (!member.pin_hash) {
        const confirmPin = $("pin-confirm-input").value.trim();
        if (pin !== confirmPin) {
          errEl.textContent = "Пароли не совпадают — попробуй ещё раз";
          errEl.classList.remove("hidden");
          return;
        }
        try {
          await Store.setMemberPin(member.id, pin);
          state.currentMemberId = member.id;
          sessionStorage.setItem(CURRENT_MEMBER_KEY, member.id);
          closeModal("pin-modal");
          showToast(`Пароль установлен! Добро пожаловать, ${member.name} 🎄`);
          await loadAllData();
        } catch (err) {
          errEl.textContent = "Ошибка сохранения пароля: " + (err.message || err);
          errEl.classList.remove("hidden");
        }
      } else {
        if (Store.hashPin(pin) !== member.pin_hash) {
          errEl.textContent = "Неверный пароль — попробуй ещё раз 🔐";
          errEl.classList.remove("hidden");
          return;
        }
        state.currentMemberId = member.id;
        sessionStorage.setItem(CURRENT_MEMBER_KEY, member.id);
        closeModal("pin-modal");
        renderScreens();
      }
    });

    $("open-add-member-btn").addEventListener("click", openMemberModal);
    $("switch-profile-btn").addEventListener("click", () => {
      state.currentMemberId = null;
      sessionStorage.removeItem(CURRENT_MEMBER_KEY);
      renderScreens();
    });

    // Кнопка Поделиться (отлично работает в Telegram на iPhone/Android после выкладки в интернет)
    $("share-btn").addEventListener("click", async () => {
      if (window.location.protocol === "file:") {
        showToast("Сначала выложи сайт на Netlify — тогда кнопка будет делиться ссылкой в ТГ! 🚀");
        return;
      }
      const shareText = `🎄 Наш семейный новогодний вишлист!${CFG.FAMILY_CODE ? ` Код для входа: ${CFG.FAMILY_CODE}` : ""}`;
      const shareUrl = window.location.href;
      if (navigator.share) {
        try {
          await navigator.share({ title: CFG.FAMILY_TITLE || "Семейный Вишлист", text: shareText, url: shareUrl });
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
        showToast("Ссылка скопирована — кидай в семейный чат ТГ! 📤");
      } catch {
        const ta = document.createElement("textarea");
        ta.value = `${shareText}\n${shareUrl}`;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast("Ссылка скопирована — кидай в семейный чат ТГ! 📤");
      }
    });

    // Нижняя навигация
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.dataset.tab;
        const cm = getCurrentMember();
        if (cm) {
          if (state.activeTab === "profile") {
            state.draftProfileAvatar = cm.avatar || "🎄";
          }
          renderApp(cm);
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    // Вкладка «Профиль»: выбор смайлика, загрузка фото и сохранение аватара для всей семьи
    $("profile-emoji-picker").addEventListener("click", (e) => {
      const opt = e.target.closest("[data-profile-emoji]");
      if (!opt) return;
      state.draftProfileAvatar = opt.dataset.profileEmoji;
      const cm = getCurrentMember();
      if (cm) renderProfileTab(cm);
    });

    $("avatar-file-input").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        showToast("Обрабатываю фото...");
        const compressed = await Store.compressAvatar(file, 220, 0.8);
        state.draftProfileAvatar = compressed;
        const cm = getCurrentMember();
        if (cm) renderProfileTab(cm);
        showToast("Фото выбрано! Нажми «Сохранить аватар» ✨");
      } catch (err) {
        showToast(err.message || "Не удалось обработать фото");
      }
    });

    $("save-avatar-btn").addEventListener("click", async () => {
      const cm = getCurrentMember();
      if (!cm || !state.draftProfileAvatar) return;
      const btn = $("save-avatar-btn");
      btn.disabled = true;
      try {
        await Store.updateMemberAvatar(cm.id, state.draftProfileAvatar);
        showToast("Аватар сохранён для всей семьи! ✨");
        await loadAllData();
      } catch (err) {
        showToast("Ошибка сохранения аватара: " + (err.message || err));
      } finally {
        btn.disabled = false;
      }
    });

    $("profile-logout-btn").addEventListener("click", () => {
      state.currentMemberId = null;
      state.draftProfileAvatar = "";
      sessionStorage.removeItem(CURRENT_MEMBER_KEY);
      renderScreens();
    });

    // Фильтр родственников
    $("member-filter-bar").addEventListener("click", (e) => {
      const pill = e.target.closest("[data-filter-member]");
      if (!pill) return;
      state.selectedFamilyFilter = pill.dataset.filterMember;
      const cm = getCurrentMember();
      if (cm) renderFamilyTab(cm);
    });

    // Фильтр по бюджету
    $("budget-filter-bar").addEventListener("click", (e) => {
      const pill = e.target.closest("[data-budget]");
      if (!pill) return;
      state.selectedBudgetFilter = pill.dataset.budget;
      const cm = getCurrentMember();
      if (cm) renderFamilyTab(cm);
    });

    // Кнопки добавления подарка
    $("add-wish-btn").addEventListener("click", () => openWishModal());
    $("fab-add-wish").addEventListener("click", () => openWishModal());

    // Делегирование кликов по карточкам подарков
    document.querySelector(".main-content").addEventListener("click", async (e) => {
      const copyBtn = e.target.closest("[data-copy-article]");
      if (copyBtn) {
        const art = copyBtn.dataset.copyArticle;
        try {
          await navigator.clipboard.writeText(art);
          showToast(`Артикул ${art} скопирован! 📋`);
        } catch {
          showToast(`Артикул WB: ${art}`);
        }
        return;
      }

      const zoomImg = e.target.closest("[data-zoom-img]");
      if (zoomImg) {
        $("lightbox-img").src = zoomImg.src;
        $("lightbox").classList.remove("hidden");
        return;
      }

      const editBtn = e.target.closest("[data-edit-wish]");
      if (editBtn) {
        const wish = state.wishes.find((w) => w.id === editBtn.dataset.editWish);
        if (wish) openWishModal(wish);
        return;
      }

      const delBtn = e.target.closest("[data-delete-wish]");
      if (delBtn) {
        if (!confirm("Удалить этот подарок из вишлиста?")) return;
        try {
          await Store.deleteWish(delBtn.dataset.deleteWish);
          showToast("Подарок удалён");
          await loadAllData();
        } catch (err) {
          showToast("Не удалось удалить: " + err.message);
        }
        return;
      }

      const bookBtn = e.target.closest("[data-book-wish]");
      if (bookBtn) {
        const cm = getCurrentMember();
        if (!cm) return;
        bookBtn.disabled = true;
        try {
          await Store.bookWish(bookBtn.dataset.bookWish, cm.id, cm.name);
          showToast("Подарок тайно забронирован за тобой! 🎁");
          await loadAllData();
        } catch (err) {
          showToast(err.message || "Не удалось забронировать");
          await loadAllData();
        }
        return;
      }

      const unbookBtn = e.target.closest("[data-unbook-wish]");
      if (unbookBtn) {
        const cm = getCurrentMember();
        if (!cm) return;
        if (!confirm("Отменить бронь этого подарка? Тогда его сможет подарить кто-то другой.")) return;
        try {
          await Store.unbookWish(unbookBtn.dataset.unbookWish, cm.id);
          showToast("Бронь снята");
          await loadAllData();
        } catch (err) {
          showToast("Не удалось отменить: " + err.message);
        }
      }
    });

    // Закрытие модалок
    document.querySelectorAll("[data-close-modal]").forEach((el) => {
      el.addEventListener("click", () => closeModal(el.dataset.closeModal));
    });

    // Выбор приоритета
    document.querySelectorAll(".prio-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPriority = btn.dataset.prio;
        updatePriorityButtons();
      });
    });

    // Подсказка по ссылке / артикулу WB (+ автоподстановка названия из «Поделиться» WB)
    $("wish-url").addEventListener("input", () => {
      const raw = $("wish-url").value.trim();
      const urlMatch = raw.match(/https?:\/\/[^\s]+/i);
      if (urlMatch && !$("wish-title").value.trim()) {
        const beforeUrl = raw.slice(0, urlMatch.index).replace(/[-—:\s]+$/, "").trim();
        if (beforeUrl.length >= 3) {
          $("wish-title").value = beforeUrl.slice(0, 140);
        }
      }
      updateUrlHint();
    });

    // Загрузка фото с телефона + автосжатие
    $("wish-file-input").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        showToast("Сжимаю фото...");
        const compressed = await Store.compressImage(file, 720, 0.76);
        state.uploadedImageData = compressed;
        $("wish-image-url").value = "";
        updateImagePreview(compressed);
        showToast("Фото готово! 📸");
      } catch (err) {
        showToast(err.message || "Не удалось обработать фото");
      }
    });

    $("wish-image-url").addEventListener("input", () => {
      const url = $("wish-image-url").value.trim();
      if (url) {
        state.uploadedImageData = "";
        updateImagePreview(url);
      } else if (!state.uploadedImageData) {
        updateImagePreview("");
      }
    });

    $("remove-image-btn").addEventListener("click", () => {
      state.uploadedImageData = "";
      $("wish-image-url").value = "";
      $("wish-file-input").value = "";
      updateImagePreview("");
    });

    // Сохранение подарка
    $("wish-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const cm = getCurrentMember();
      if (!cm) return;

      const submitBtn = $("wish-submit-btn");
      submitBtn.disabled = true;

      const wishId = $("wish-id").value;
      const payload = {
        member_id: cm.id,
        title: $("wish-title").value,
        url: $("wish-url").value,
        price: $("wish-price").value,
        note: $("wish-note").value,
        priority: state.selectedPriority,
        image_data: state.uploadedImageData || $("wish-image-url").value.trim()
      };

      try {
        if (wishId) {
          await Store.updateWish(wishId, payload);
          showToast("Подарок обновлён ✨");
        } else {
          await Store.addWish(payload);
          showToast("Подарок добавлен в твой вишлист! 🎄");
        }
        closeModal("wish-modal");
        await loadAllData();
      } catch (err) {
        showToast("Ошибка сохранения: " + (err.message || err));
      } finally {
        submitBtn.disabled = false;
      }
    });

    // Выбор эмодзи и добавление члена семьи
    $("emoji-picker").addEventListener("click", (e) => {
      const opt = e.target.closest("[data-emoji]");
      if (!opt) return;
      state.selectedEmoji = opt.dataset.emoji;
      renderEmojiPicker();
    });

    $("member-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = $("member-name").value.trim();
      const pin = $("member-pin").value.trim();
      if (!name) return;
      if (pin.length < 4) {
        showToast("Пароль должен быть не короче 4 символов");
        return;
      }
      try {
        const created = await Store.addMember({ name, avatar: state.selectedEmoji, pin });
        state.currentMemberId = created.id;
        sessionStorage.setItem(CURRENT_MEMBER_KEY, created.id);
        closeModal("member-modal");
        showToast(`Добро пожаловать, ${created.name}! 🎄`);
        await loadAllData();
      } catch (err) {
        showToast("Не удалось добавить профиль: " + (err.message || err));
      }
    });

    // Лайтбокс
    $("lightbox").addEventListener("click", () => $("lightbox").classList.add("hidden"));
    $("lightbox-close").addEventListener("click", () => $("lightbox").classList.add("hidden"));

    // Обновляем данные при возврате в вкладку (например, после Wildberries или Telegram)
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        loadAllData();
      }
    });
  }

  // ==================== Лёгкий снег на фоне ====================
  function startSnow() {
    const canvas = $("snow-canvas");
    const ctx = canvas.getContext("2d");
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const count = Math.min(36, Math.floor(width / 28));
    const flakes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.2 + Math.random() * 2.4,
      vy: 0.35 + Math.random() * 0.75,
      vx: -0.25 + Math.random() * 0.5,
      a: 0.2 + Math.random() * 0.45
    }));

    window.addEventListener("resize", () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    function tick() {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx;
        if (f.y > height + 5) {
          f.y = -5;
          f.x = Math.random() * width;
        }
        if (f.x > width + 5) f.x = -5;
        if (f.x < -5) f.x = width + 5;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.a})`;
        ctx.fill();
      }
      requestAnimationFrame(tick);
    }
    tick();
  }

  // ==================== Старт ====================
  async function bootstrap() {
    const title = CFG.FAMILY_TITLE || "Семейный Вишлист";
    document.title = title;
    $("app-title").textContent = title;
    $("gate-title").textContent = title;

    updateCountdown();
    startSnow();
    bindEvents();

    await Store.init(() => {
      // Realtime-обновление от других членов семьи
      loadAllData();
    });
    await loadAllData();
  }

  bootstrap();
})();
