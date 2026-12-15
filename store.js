// Слой хранения данных: автоматически работает с Supabase (облако для всей семьи)
// или с localStorage (локальный демо-режим, если ключи Supabase ещё не вставлены).

(function () {
  const LOCAL_MEMBERS_KEY = "family_wishlist_members_v2";
  const LOCAL_WISHES_KEY = "family_wishlist_wishes_v2";

  let supabaseClient = null;
  let realtimeChannel = null;

  function cfg() {
    return window.WISHLIST_CONFIG || {};
  }

  function isCloud() {
    const c = cfg();
    return Boolean(
      c.SUPABASE_URL &&
      c.SUPABASE_ANON_KEY &&
      c.SUPABASE_URL.startsWith("http") &&
      window.supabase &&
      typeof window.supabase.createClient === "function"
    );
  }

  function genId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "id_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
  }

  function seedFamilyIfEmpty() {
    if (localStorage.getItem(LOCAL_MEMBERS_KEY)) return;

    const now = Date.now();
    const members = [
      { id: genId(), name: "Рашид", avatar: "🎅", pin_hash: "", created_at: new Date(now - 40000).toISOString() },
      { id: genId(), name: "Ася", avatar: "🦊", pin_hash: "", created_at: new Date(now - 30000).toISOString() },
      { id: genId(), name: "Няня", avatar: "🤶", pin_hash: "", created_at: new Date(now - 20000).toISOString() },
      { id: genId(), name: "Саша", avatar: "🐰", pin_hash: "", created_at: new Date(now - 10000).toISOString() }
    ];

    localStorage.setItem(LOCAL_MEMBERS_KEY, JSON.stringify(members));
    localStorage.setItem(LOCAL_WISHES_KEY, JSON.stringify([]));
  }

  function readLocal(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
    } catch {
      return [];
    }
  }

  function writeLocal(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  async function init(onRemoteChange) {
    if (isCloud()) {
      const c = cfg();
      supabaseClient = window.supabase.createClient(c.SUPABASE_URL, c.SUPABASE_ANON_KEY);

      if (realtimeChannel) {
        supabaseClient.removeChannel(realtimeChannel);
      }
      realtimeChannel = supabaseClient
        .channel("family-wishlist-changes")
        .on("postgres_changes", { event: "*", schema: "public", table: "family_members" }, () => {
          if (onRemoteChange) onRemoteChange();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "wishes" }, () => {
          if (onRemoteChange) onRemoteChange();
        })
        .subscribe();
    } else {
      seedFamilyIfEmpty();
    }
  }

  async function getMembers() {
    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("family_members")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    }
    return readLocal(LOCAL_MEMBERS_KEY);
  }

  // Компактное хеширование пароля (работает и на file://, и на https://)
  function hashPin(rawPin) {
    const str = "ny_wishlist_salt_v1:" + String(rawPin || "").trim();
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  async function addMember({ name, avatar, pin }) {
    const cleanName = name.trim();
    const cleanAvatar = avatar || "🎄";
    const pinHash = pin ? hashPin(pin) : "";
    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("family_members")
        .insert([{ name: cleanName, avatar: cleanAvatar, pin_hash: pinHash }])
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const members = readLocal(LOCAL_MEMBERS_KEY);
    const created = {
      id: genId(),
      name: cleanName,
      avatar: cleanAvatar,
      pin_hash: pinHash,
      created_at: new Date().toISOString()
    };
    members.push(created);
    writeLocal(LOCAL_MEMBERS_KEY, members);
    return created;
  }

  async function setMemberPin(memberId, pin) {
    const pinHash = hashPin(pin);
    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("family_members")
        .update({ pin_hash: pinHash })
        .eq("id", memberId)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const members = readLocal(LOCAL_MEMBERS_KEY).map((m) =>
      m.id === memberId ? { ...m, pin_hash: pinHash } : m
    );
    writeLocal(LOCAL_MEMBERS_KEY, members);
    return members.find((m) => m.id === memberId);
  }

  async function updateMemberAvatar(memberId, avatar) {
    const cleanAvatar = avatar || "🎄";
    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("family_members")
        .update({ avatar: cleanAvatar })
        .eq("id", memberId)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const members = readLocal(LOCAL_MEMBERS_KEY).map((m) =>
      m.id === memberId ? { ...m, avatar: cleanAvatar } : m
    );
    writeLocal(LOCAL_MEMBERS_KEY, members);
    return members.find((m) => m.id === memberId);
  }

  async function deleteMember(memberId) {
    if (isCloud() && supabaseClient) {
      const { error } = await supabaseClient.from("family_members").delete().eq("id", memberId);
      if (error) throw error;
      return;
    }
    const members = readLocal(LOCAL_MEMBERS_KEY).filter((m) => m.id !== memberId);
    const wishes = readLocal(LOCAL_WISHES_KEY)
      .filter((w) => w.member_id !== memberId)
      .map((w) => (w.booked_by_id === memberId ? { ...w, booked_by_id: null, booked_by_name: "" } : w));
    writeLocal(LOCAL_MEMBERS_KEY, members);
    writeLocal(LOCAL_WISHES_KEY, wishes);
  }

  async function getWishes() {
    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("wishes")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
    return readLocal(LOCAL_WISHES_KEY).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  async function addWish(wish) {
    const payload = {
      member_id: wish.member_id,
      title: wish.title.trim(),
      url: normalizeUrl(wish.url),
      price: wish.price ? parseInt(wish.price, 10) || null : null,
      note: (wish.note || "").trim(),
      priority: wish.priority || "normal",
      image_data: wish.image_data || "",
      booked_by_id: null,
      booked_by_name: ""
    };

    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("wishes")
        .insert([payload])
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const wishes = readLocal(LOCAL_WISHES_KEY);
    const created = { id: genId(), ...payload, created_at: new Date().toISOString() };
    wishes.unshift(created);
    writeLocal(LOCAL_WISHES_KEY, wishes);
    return created;
  }

  async function updateWish(id, patch) {
    const cleanPatch = {
      title: patch.title.trim(),
      url: normalizeUrl(patch.url),
      price: patch.price ? parseInt(patch.price, 10) || null : null,
      note: (patch.note || "").trim(),
      priority: patch.priority || "normal",
      image_data: patch.image_data || ""
    };

    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("wishes")
        .update(cleanPatch)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const wishes = readLocal(LOCAL_WISHES_KEY).map((w) => (w.id === id ? { ...w, ...cleanPatch } : w));
    writeLocal(LOCAL_WISHES_KEY, wishes);
    return wishes.find((w) => w.id === id);
  }

  async function deleteWish(id) {
    if (isCloud() && supabaseClient) {
      const { error } = await supabaseClient.from("wishes").delete().eq("id", id);
      if (error) throw error;
      return;
    }
    const wishes = readLocal(LOCAL_WISHES_KEY).filter((w) => w.id !== id);
    writeLocal(LOCAL_WISHES_KEY, wishes);
  }

  async function bookWish(wishId, memberId, memberName) {
    if (isCloud() && supabaseClient) {
      const { data, error } = await supabaseClient
        .from("wishes")
        .update({ booked_by_id: memberId, booked_by_name: memberName })
        .eq("id", wishId)
        .is("booked_by_id", null)
        .select();
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error("Похоже, этот подарок уже кто-то успел забронировать!");
      }
      return data[0];
    }
    const wishes = readLocal(LOCAL_WISHES_KEY);
    const target = wishes.find((w) => w.id === wishId);
    if (!target) throw new Error("Подарок не найден");
    if (target.booked_by_id && target.booked_by_id !== memberId) {
      throw new Error("Похоже, этот подарок уже кто-то успел забронировать!");
    }
    target.booked_by_id = memberId;
    target.booked_by_name = memberName;
    writeLocal(LOCAL_WISHES_KEY, wishes);
    return target;
  }

  async function unbookWish(wishId, memberId) {
    if (isCloud() && supabaseClient) {
      const { error } = await supabaseClient
        .from("wishes")
        .update({ booked_by_id: null, booked_by_name: "" })
        .eq("id", wishId)
        .eq("booked_by_id", memberId);
      if (error) throw error;
      return;
    }
    const wishes = readLocal(LOCAL_WISHES_KEY).map((w) =>
      w.id === wishId && w.booked_by_id === memberId
        ? { ...w, booked_by_id: null, booked_by_name: "" }
        : w
    );
    writeLocal(LOCAL_WISHES_KEY, wishes);
  }

  // Если вставили текст из «Поделиться» в приложении WB/Ozon (название + ссылка)
  // или просто цифры артикула WB — аккуратно вытаскиваем рабочую ссылку
  function normalizeUrl(raw) {
    const str = (raw || "").trim();
    if (!str) return "";

    // Вытаскиваем http(s)://... даже если перед ссылкой есть текст из кнопки «Поделиться»
    const urlMatch = str.match(/https?:\/\/[^\s]+/i);
    if (urlMatch) {
      return urlMatch[0].replace(/[),.;]+$/, "");
    }

    // Если вставили просто артикул WB (6-12 цифр)
    if (/^\d{6,12}$/.test(str)) {
      return `https://www.wildberries.ru/catalog/${str}/detail.aspx`;
    }

    if (/^[a-z]+:/i.test(str)) {
      return "";
    }

    if (str.includes(".") && !str.includes(" ")) {
      return "https://" + str;
    }
    return "";
  }

  function parseStoreInfo(url) {
    if (!url) return null;
    const lower = url.toLowerCase();

    // Wildberries + извлечение артикула
    if (lower.includes("wildberries.") || lower.includes("wb.ru")) {
      const artMatch = url.match(/catalog\/(\d+)/i) || url.match(/[?&]nm=(\d+)/i);
      return {
        name: "Wildberries",
        short: "WB",
        colorClass: "badge-wb",
        article: artMatch ? artMatch[1] : null
      };
    }
    if (lower.includes("ozon.")) {
      return { name: "Ozon", short: "Ozon", colorClass: "badge-ozon", article: null };
    }
    if (lower.includes("market.yandex.")) {
      return { name: "Яндекс Маркет", short: "Я.Маркет", colorClass: "badge-ym", article: null };
    }
    if (lower.includes("goldapple.")) {
      return { name: "Золотое Яблоко", short: "ЗЯ", colorClass: "badge-ga", article: null };
    }
    if (lower.includes("aliexpress.")) {
      return { name: "AliExpress", short: "AliExpress", colorClass: "badge-ali", article: null };
    }
    if (lower.includes("lamoda.")) {
      return { name: "Lamoda", short: "Lamoda", colorClass: "badge-other", article: null };
    }
    return { name: "Магазин", short: "Ссылка", colorClass: "badge-other", article: null };
  }

  // Сжимаем загруженное фото/скриншот с телефона (iPhone/Android) до ~40-70 КБ
  function compressImage(file, maxSize = 720, quality = 0.76) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Этот формат изображения не поддерживается браузером"));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width > height) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            } else {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // Обрезаем и сжимаем фото для круглой аватарки (220×220, ~10-15 КБ)
  function compressAvatar(file, size = 220, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Этот формат изображения не поддерживается"));
        img.onload = () => {
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  window.WishlistStore = {
    isCloud,
    init,
    getMembers,
    addMember,
    setMemberPin,
    updateMemberAvatar,
    hashPin,
    deleteMember,
    getWishes,
    addWish,
    updateWish,
    deleteWish,
    bookWish,
    unbookWish,
    normalizeUrl,
    parseStoreInfo,
    compressImage,
    compressAvatar
  };
})();
