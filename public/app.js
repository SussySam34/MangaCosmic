const app = document.getElementById("app");
const quickInput = document.getElementById("quick-search-input");
const quickResults = document.getElementById("quick-search-results");
const toastEl = document.getElementById("toast");

const STORAGE_BOOKMARKS = "mangacosmic_bookmarks_v1";
const STORAGE_HISTORY = "mangacosmic_history_v1";
const STORAGE_SETTINGS = "mangacosmic_settings_v1";
const STORAGE_PROFILE = "mangacosmic_profile_v1";
const STORAGE_WALLPAPER = "mangacosmic_wallpaper_v2";

const WALLPAPER_OPTIONS = [
  { id: "cosmic-landscape", name: "Cosmic Horizon", desc: "Planets and glowing cosmic clouds", image: "/wallpapers/cosmic-landscape-space-background.jpg" },
  { id: "moonlit", name: "Moonlit Horizon", desc: "Atmospheric night sky artwork", image: "/footer-wallpaper-optimized.jpg" },
  { id: "starlight", name: "Starlight Nebula", desc: "Vibrant cosmic backdrop", image: "/legal-background.jpg" },
  { id: "raindrops-autumn", name: "Raindrops Autumn", desc: "Rain-soaked golden leaves", image: "/wallpapers/raindrops-autumn-leaves.jpg" },
  { id: "autumn-lake", name: "Golden Forest", desc: "Autumn trees reflecting on water", image: "/wallpapers/autumn-lake-reflection.jpg" },
  { id: "mountain-lake", name: "Alpine Autumn", desc: "Snowy peaks over a quiet river", image: "/wallpapers/autumn-mountain-lake.jpg" },
  { id: "twilight-lake", name: "Twilight Glow", desc: "Crimson sunset over dark ridges", image: "/wallpapers/twilight-lake.jpg" },
  { id: "winter-pines", name: "Winter Pines", desc: "Frosty mountain forest", image: "/wallpapers/snowy-winter-mountains.jpg" },
  { id: "moonlit-torii", name: "Moonlit Torii", desc: "Full moon behind a shrine gate", image: "/wallpapers/moonlit-torii.jpg" }
];

const WALLPAPER_DB_NAME = "mangacosmic_wallpapers_db";
const WALLPAPER_STORE = "wallpapers";
let customWallpapersCache = [];

function openWallpaperDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(WALLPAPER_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(WALLPAPER_STORE)) {
        db.createObjectStore(WALLPAPER_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadCustomWallpapers() {
  try {
    const db = await openWallpaperDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(WALLPAPER_STORE, "readonly");
      const req = tx.objectStore(WALLPAPER_STORE).getAll();
      req.onsuccess = () => {
        customWallpapersCache = req.result || [];
        resolve(customWallpapersCache);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function saveCustomWallpaper(item) {
  const db = await openWallpaperDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(WALLPAPER_STORE, "readwrite");
    tx.objectStore(WALLPAPER_STORE).put(item);
    tx.oncomplete = () => {
      customWallpapersCache = [...customWallpapersCache.filter((w) => w.id !== item.id), item];
      resolve(item);
    };
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteCustomWallpaper(id) {
  const db = await openWallpaperDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(WALLPAPER_STORE, "readwrite");
    tx.objectStore(WALLPAPER_STORE).delete(id);
    tx.oncomplete = () => {
      customWallpapersCache = customWallpapersCache.filter((w) => w.id !== id);
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

function getAllWallpapers() {
  return [...WALLPAPER_OPTIONS, ...customWallpapersCache];
}

function getSavedWallpaper() {
  return localStorage.getItem(STORAGE_WALLPAPER) || "cosmic-landscape";
}

function applyWallpaper(id) {
  const all = getAllWallpapers();
  const opt = all.find((w) => w.id === id) || WALLPAPER_OPTIONS[0];
  localStorage.setItem(STORAGE_WALLPAPER, opt.id);
  if (opt.image) {
    document.body.classList.add("wallpaper-active");
    document.documentElement.style.setProperty("--wallpaper-image", `url("${opt.image}")`);
  } else {
    document.body.classList.remove("wallpaper-active");
    document.documentElement.style.removeProperty("--wallpaper-image");
  }
}

function getProfile() {
  const defaults = {
    username: "MangaCosmic Reader",
    avatar: "/logo.png",
    joined: "16 Dec 2026",
    birthday: "—",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
    readerId: "21022660",
    malUsername: ""
  };
  try {
    return Object.assign(defaults, JSON.parse(localStorage.getItem(STORAGE_PROFILE) || "{}"));
  } catch {
    return defaults;
  }
}

function saveProfile(profile) {
  localStorage.setItem(STORAGE_PROFILE, JSON.stringify(profile));
}

let searchTimer = null;
let currentSeriesCache = null;

function proxyImg(url) {
  if (!url) return "";
  return `/api/image?url=${encodeURIComponent(url)}`;
}

function coverSrc(url) {
  return escapeHtml(url || "");
}

function seriesHref(item) {
  try {
    localStorage.setItem(`mangacosmic_series_fallback_${item.id}`, JSON.stringify({
      id: String(item.id), malId: item.malId ? Number(item.malId) : null,
      title: item.title || "Manga", cover: item.cover || "", slug: item.weebcentralId || item.slug || "series",
      weebcentralId: item.weebcentralId || "", description: item.description || "",
      type: item.type || "", status: item.status || "", released: item.released || "",
      tags: item.tags || [], authors: item.authors || [], averageScore: item.averageScore || null,
      aniListChapters: item.aniListChapters || null, anilistUrl: item.anilistUrl || "",
    }));
  } catch {}
  return `#/series/${encodeURIComponent(item.id)}/${encodeURIComponent(item.weebcentralId || item.slug || "series")}`;
}

function safeHttpsUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add("hidden"), 2500);
}

function getBookmarks() {
  try { return JSON.parse(localStorage.getItem(STORAGE_BOOKMARKS) || "[]"); }
  catch { return []; }
}

function saveBookmarks(list) {
  localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify(list));
}

const malState = {
  checked: false,
  configured: false,
  connected: false,
  user: null,
  syncing: false,
};

async function fetchMalStatus() {
  try {
    const res = await fetch("/api/mal/status", { credentials: "same-origin" });
    if (!res.ok) return malState;
    const data = await res.json();
    malState.checked = true;
    malState.configured = Boolean(data.configured);
    malState.connected = Boolean(data.connected);
    malState.user = data.user || null;
    if (malState.connected && malState.user?.name) {
      const profile = getProfile();
      saveProfile({
        ...profile,
        malUsername: malState.user.name,
        username: profile.username === "MangaCosmic Reader" ? malState.user.name : profile.username,
        avatar: malState.user.picture || profile.avatar,
      });
    }
  } catch {
    malState.checked = true;
  }
  return malState;
}

async function logoutMal() {
  try {
    await fetch("/api/mal/logout", { method: "POST", credentials: "same-origin" });
  } catch {}
  malState.connected = false;
  malState.user = null;
  const profile = getProfile();
  saveProfile({ ...profile, malUsername: "" });
  showToast("Disconnected from MyAnimeList");
}

async function pushMalUpdate(malId, payload, { isRemove = false } = {}) {
  const id = Number.parseInt(String(malId || ""), 10);
  if (!malState.connected || !Number.isFinite(id) || id <= 0) return false;
  try {
    const res = await fetch("/api/mal/update", {
      method: isRemove ? "DELETE" : "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(isRemove ? { malId: id, remove: true } : { malId: id, ...payload }),
    });
    if (res.status === 401) {
      malState.connected = false;
      showToast("MAL session expired — reconnect on Sign In");
      return false;
    }
    return res.ok;
  } catch {
    return false;
  }
}

async function syncMalList({ notify = false } = {}) {
  if (!malState.connected || malState.syncing) return 0;
  malState.syncing = true;
  try {
    const res = await fetch("/api/mal/list", { credentials: "same-origin" });
    if (res.status === 401) {
      malState.connected = false;
      if (notify) showToast("MAL session expired — please reconnect");
      return 0;
    }
    if (!res.ok) {
      if (notify) showToast("Could not sync MAL list");
      return 0;
    }
    const data = await res.json();
    const remoteItems = Array.isArray(data?.items) ? data.items : [];
    const localList = getBookmarks();
    const merged = [...localList];
    const byMalId = new Map();
    merged.forEach((item, idx) => {
      if (item?.malId) byMalId.set(Number(item.malId), idx);
    });

    for (const r of remoteItems) {
      const mId = Number(r.malId);
      if (!Number.isFinite(mId) || mId <= 0) continue;
      if (byMalId.has(mId)) {
        const idx = byMalId.get(mId);
        merged[idx] = {
          ...merged[idx],
          malId: mId,
          status: r.status || merged[idx].status || "reading",
          score: Number(r.score ?? merged[idx].score ?? 0),
          numChaptersRead: Number(r.numChaptersRead ?? merged[idx].numChaptersRead ?? 0),
          reread: Number(r.numTimesRereading ?? merged[idx].reread ?? 0),
          fromMal: true,
        };
      } else {
        merged.push({
          id: `mal-${mId}`,
          malId: mId,
          slug: "series",
          weebcentralId: "",
          title: r.title || "Untitled",
          cover: r.cover || "",
          status: r.status || "reading",
          score: Number(r.score || 0),
          numChaptersRead: Number(r.numChaptersRead || 0),
          reread: Number(r.numTimesRereading || 0),
          fromMal: true,
        });
      }
    }

    saveBookmarks(merged);
    if (notify) showToast(`Synced ${remoteItems.length} series from MAL`);
    return remoteItems.length;
  } catch {
    if (notify) showToast("Unable to reach MyAnimeList");
    return 0;
  } finally {
    malState.syncing = false;
  }
}

async function resolveMalIdForSeries(series) {
  if (series?.malId) return Number(series.malId);
  const id = Number.parseInt(String(series?.id || ""), 10);
  if (!Number.isFinite(id) || id <= 0) return null;
  try {
    const root = await postAniListDirect("query($id:Int){ Media(id:$id,type:MANGA){ idMal } }", { id });
    return Number(root?.data?.Media?.idMal || 0) || null;
  } catch {
    return null;
  }
}

function isBookmarked(id) {
  return getBookmarks().some((b) => b.id === id);
}

function updateBookmarkMeta(seriesId, patch) {
  const list = getBookmarks();
  const idx = list.findIndex((b) => b.id === seriesId);
  if (idx < 0) return;
  list[idx] = { ...list[idx], ...patch };
  saveBookmarks(list);
  const entry = list[idx];
  if (entry.malId && malState.connected) {
    pushMalUpdate(entry.malId, {
      status: patch.status !== undefined ? patch.status : entry.status,
      score: patch.score !== undefined ? patch.score : entry.score,
    }).then((ok) => {
      if (ok) showToast("Synced update to MyAnimeList");
    });
  }
}

function toggleBookmark(series) {
  const list = getBookmarks();
  const idx = list.findIndex((b) => b.id === series.id);
  if (idx >= 0) {
    const removed = list[idx];
    list.splice(idx, 1);
    saveBookmarks(list);
    showToast("Removed from Library");
    if (malState.connected && removed?.malId) {
      pushMalUpdate(removed.malId, {}, { isRemove: true }).then((ok) => {
        if (ok) showToast("Removed from MyAnimeList");
      });
    }
    return false;
  } else {
    const entry = {
      id: series.id,
      malId: series.malId ? Number(series.malId) : null,
      slug: series.weebcentralId || series.slug,
      weebcentralId: series.weebcentralId || "",
      title: series.title,
      cover: series.cover,
      status: "reading",
      score: 0,
      reread: 0,
    };
    list.unshift(entry);
    saveBookmarks(list);
    showToast("Added to Library");
    if (malState.connected) {
      resolveMalIdForSeries(series).then((malId) => {
        if (!malId) return;
        const curr = getBookmarks();
        const found = curr.findIndex((b) => b.id === series.id);
        if (found >= 0) {
          curr[found].malId = malId;
          saveBookmarks(curr);
        }
        pushMalUpdate(malId, { status: "reading" }).then((ok) => {
          if (ok) showToast("Saved to MyAnimeList");
        });
      });
    }
    return true;
  }
}

function getHistory() {
  try { return JSON.parse(localStorage.getItem(STORAGE_HISTORY) || "[]"); }
  catch { return []; }
}

function recordHistory(entry) {
  const list = getHistory().filter((h) => h.seriesId !== entry.seriesId);
  list.unshift({ ...entry, updatedAt: Date.now() });
  localStorage.setItem(STORAGE_HISTORY, JSON.stringify(list.slice(0, 40)));
}

function clearHistory() {
  localStorage.removeItem(STORAGE_HISTORY);
}

function getSettings() {
  try {
    return Object.assign({ mode: "strip", fit: "compact" }, JSON.parse(localStorage.getItem(STORAGE_SETTINGS) || "{}"));
  } catch {
    return { mode: "strip", fit: "compact" };
  }
}

function saveSettings(s) {
  localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(s));
}

function setActiveNav(route) {
  document.querySelectorAll(".app-sidebar [data-nav]").forEach((el) => {
    el.classList.toggle("active", el.dataset.nav === route);
  });
  const showHomeFooter = route === "home";
  document.getElementById("footer-extras")?.classList.toggle("hidden", !showHomeFooter);
  const labels = { home: "Latest updates", popular: "Popular manga", browse: "Discover", library: "Reading history", profile: "Your profile" };
  const label = document.getElementById("header-section-label");
  if (label) label.textContent = labels[route] || "Discover";
}

const footerGenres = [
  "Action", "Adaptation", "Adventure", "Anime", "Comedy", "Completed", "Cooking", "Crime",
  "Delinquents", "Demons", "Detective", "Drama", "Ecchi", "Fantasy", "Game", "Ghosts",
  "Harem", "Historical", "Horror", "Isekai", "Josei", "Magic", "Magical", "Manhua",
  "Manhwa", "Martial Arts", "Mature", "Mecha", "Medical", "Military", "Monsters", "Music",
  "Mystery", "Office Workers", "One Shot", "Philosophical", "Police", "Psychological", "Reincarnation", "Reverse Harem",
  "Romance", "Royal Family", "School Life", "Sci-Fi", "Seinen", "Shoujo", "Shoujo Ai", "Shounen",
  "Shounen Ai", "Slice of Life", "Sports", "Super Power", "Superhero", "Supernatural", "Survival", "Thriller",
  "Time Travel", "Tragedy", "Vampire", "Villainess", "Webtoon", "Yaoi", "Yuri", "Zombies"
];
const footerGenreLinks = document.getElementById("footer-genre-links");
if (footerGenreLinks) {
  footerGenreLinks.innerHTML = footerGenres.map((genre) => `<a href="#/browse?tag=${encodeURIComponent(genre)}">${escapeHtml(genre)}</a>`).join("");
}

function renderLoading(text = "Loading...") {
  app.innerHTML = `<div class="loading-state"><div class="spinner"></div><p>${escapeHtml(text)}</p></div>`;
}

function renderCard(item, badgeText = "") {
  const href = seriesHref(item);
  return `
    <a class="manga-card" href="${href}">
      <div class="cover-wrap">
        <img src="${coverSrc(item.cover)}" alt="${escapeHtml(item.title)}" loading="lazy" />
        ${badgeText ? `<span class="card-badge">${escapeHtml(badgeText)}</span>` : ""}
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(item.title)}</div>
        ${item.sub ? `<div class="card-sub">${escapeHtml(item.sub)}</div>` : ""}
      </div>
    </a>
  `;
}

// Direct AniList GraphQL client helpers (avoids Cloudflare Workers -> AniList rate-limit/WAF blocks)
const ANILIST_GENRES_CLIENT = new Map([
  ["action", "Action"], ["adventure", "Adventure"], ["comedy", "Comedy"], ["drama", "Drama"],
  ["ecchi", "Ecchi"], ["fantasy", "Fantasy"], ["hentai", "Hentai"], ["horror", "Horror"],
  ["mahou shoujo", "Mahou Shoujo"], ["mecha", "Mecha"], ["music", "Music"], ["mystery", "Mystery"],
  ["psychological", "Psychological"], ["romance", "Romance"], ["sci-fi", "Sci-Fi"],
  ["slice of life", "Slice of Life"], ["sports", "Sports"], ["supernatural", "Supernatural"], ["thriller", "Thriller"],
]);

function aniListStatusLabelClient(status) {
  if (status === "RELEASING") return "Ongoing";
  if (status === "FINISHED") return "Complete";
  if (status === "HIATUS") return "Hiatus";
  if (status === "CANCELLED") return "Cancelled";
  if (status === "NOT_YET_RELEASED") return "Not yet released";
  return status || "";
}

function cleanAniListText(raw) {
  const el = document.createElement("div");
  el.innerHTML = String(raw || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ");
  return (el.textContent || "").replace(/\s+/g, " ").trim();
}

async function postAniListDirect(query, variables) {
  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    if (res.status === 429) throw new Error("AniList is rate limiting requests right now. Please try again in a minute.");
    throw new Error(`AniList returned HTTP ${res.status}. Please try again shortly.`);
  }
  const parsed = await res.json();
  if (Array.isArray(parsed?.errors) && parsed.errors.length > 0) {
    throw new Error(parsed.errors[0]?.message || "AniList request failed.");
  }
  return parsed;
}

async function getAniListPageDirect({ page = 1, perPage = 24, search = "", genre = "", status = "", country = "", sort = ["POPULARITY_DESC"] }) {
  const normalizedSearch = String(search || "").trim();
  const normalizedGenre = String(genre || "").trim();
  const normalizedStatus = String(status || "").trim();
  let normalizedCountry = String(country || "").trim();

  const varDefs = ["$page:Int", "$perPage:Int", "$sort:[MediaSort]"];
  const mediaArgs = ["type:MANGA", "sort:$sort", "isAdult:false"];
  const variables = { page, perPage, sort };

  if (normalizedSearch) {
    varDefs.push("$search:String");
    mediaArgs.push("search:$search");
    variables.search = normalizedSearch;
  }
  if (normalizedGenre) {
    const canonical = ANILIST_GENRES_CLIENT.get(normalizedGenre.toLowerCase());
    if (canonical) {
      varDefs.push("$genreIn:[String]");
      mediaArgs.push("genre_in:$genreIn");
      variables.genreIn = [canonical];
    } else if (normalizedGenre.toLowerCase() === "manhwa") {
      if (!normalizedCountry) normalizedCountry = "KR";
    } else if (normalizedGenre.toLowerCase() === "manhua") {
      if (!normalizedCountry) normalizedCountry = "CN";
    } else {
      const tagName = normalizedGenre.toLowerCase() === "school life" ? "School" : normalizedGenre;
      varDefs.push("$tagIn:[String]");
      mediaArgs.push("tag_in:$tagIn");
      variables.tagIn = [tagName];
    }
  }
  if (normalizedStatus) {
    varDefs.push("$status:MediaStatus");
    mediaArgs.push("status:$status");
    variables.status = normalizedStatus;
  }
  if (normalizedCountry) {
    varDefs.push("$countryOfOrigin:CountryCode");
    mediaArgs.push("countryOfOrigin:$countryOfOrigin");
    variables.countryOfOrigin = normalizedCountry;
  }

  const query = `query(${varDefs.join(",")}) {
    Page(page:$page,perPage:$perPage) {
      pageInfo { hasNextPage total }
      media(${mediaArgs.join(",")}) {
        id idMal title { english romaji native } coverImage { extraLarge large medium }
        description(asHtml:false) genres status countryOfOrigin format chapters averageScore popularity trending
        startDate { year } siteUrl
      }
    }
  }`;

  const root = await postAniListDirect(query, variables);
  const pageData = root?.data?.Page || {};
  const pageInfo = pageData?.pageInfo || {};
  const mediaList = Array.isArray(pageData?.media) ? pageData.media : [];

  const items = mediaList.map((media) => {
    const c = media.countryOfOrigin || "";
    return {
      id: String(media.id || ""),
      slug: "series",
      title: media.title?.english || media.title?.romaji || media.title?.native || "",
      titleEnglish: media.title?.english || "",
      titleRomaji: media.title?.romaji || "",
      titleNative: media.title?.native || "",
      cover: media.coverImage?.extraLarge || media.coverImage?.large || media.coverImage?.medium || "",
      description: cleanAniListText(media.description),
      tags: Array.isArray(media.genres) ? media.genres.filter(Boolean) : [],
      status: aniListStatusLabelClient(media.status),
      type: c === "KR" ? "Manhwa" : c === "CN" ? "Manhua" : c === "JP" ? "Manga" : "",
      released: media.startDate?.year ? String(media.startDate.year) : "",
      chapters: media.chapters ?? null,
      averageScore: media.averageScore ?? null,
      popularity: media.popularity ?? null,
      trending: media.trending ?? null,
      anilistUrl: media.siteUrl || "",
    };
  });
  const filteredItems = await filterByWeebCentral(items);
  return { items: filteredItems, hasNextPage: Boolean(pageInfo.hasNextPage), total: pageInfo.total ?? 0 };
}

const WC_MATCH_CACHE_KEY = "mc_wc_match_cache_v1";
const WC_MATCH_TTL_MS = 24 * 60 * 60 * 1000;
let wcMatchMemCache = null;

function loadWcMatchCache() {
  if (wcMatchMemCache) return wcMatchMemCache;
  try {
    const raw = localStorage.getItem(WC_MATCH_CACHE_KEY);
    wcMatchMemCache = raw ? JSON.parse(raw) : {};
  } catch {
    wcMatchMemCache = {};
  }
  return wcMatchMemCache;
}

function saveWcMatchCache(cache) {
  wcMatchMemCache = cache;
  try {
    localStorage.setItem(WC_MATCH_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

async function filterByWeebCentral(items) {
  if (!Array.isArray(items) || !items.length) return items || [];
  const cache = loadWcMatchCache();
  const now = Date.now();
  const uncached = [];

  for (const item of items) {
    const id = String(item?.id || "");
    if (!id) continue;
    const entry = cache[id];
    if (!entry || now - (entry.t || 0) > WC_MATCH_TTL_MS) {
      uncached.push({
        id,
        title: item.title || "",
        titleEnglish: item.titleEnglish || "",
        titleRomaji: item.titleRomaji || "",
        titleNative: item.titleNative || "",
      });
    }
  }

  if (uncached.length > 0) {
    try {
      const res = await fetch("/api/wc-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: uncached.slice(0, 30) }),
      });
      if (!res.ok) return items;
      const data = await res.json();
      const matched = data?.matched || {};
      for (const reqItem of uncached.slice(0, 30)) {
        cache[reqItem.id] = { m: matched[reqItem.id] || null, t: now };
      }
      saveWcMatchCache(cache);
    } catch {
      return items;
    }
  }

  return items
    .map((item) => {
      const entry = cache[String(item?.id || "")];
      if (!entry) return item;
      if (!entry.m) return null;
      return {
        ...item,
        weebcentralId: item.weebcentralId || entry.m.wcId,
        weebcentralSlug: item.weebcentralSlug || entry.m.wcSlug,
      };
    })
    .filter(Boolean);
}

async function getAniListMediaDirect(id) {
  const numericId = Number.parseInt(String(id), 10);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;
  const query = `query($id:Int) {
    Media(id:$id,type:MANGA) {
      id title { english romaji native } coverImage { extraLarge large medium }
      description(asHtml:false) genres status countryOfOrigin format chapters averageScore popularity trending
      startDate { year } siteUrl staff(perPage:10) { edges { role node { name { full } } } }
    }
  }`;
  const root = await postAniListDirect(query, { id: numericId });
  const m = root?.data?.Media;
  if (!m) return null;
  const c = m.countryOfOrigin || "";
  const authors = (m.staff?.edges || [])
    .filter((e) => e?.node?.name?.full && /story|art|author|original/i.test(e.role || ""))
    .map((e) => e.node.name.full);
  return {
    id: String(m.id || id),
    malId: m.idMal ? Number(m.idMal) : null,
    slug: "series",
    weebcentralId: "",
    weebcentralSlug: "",
    chapterSourceAvailable: false,
    title: m.title?.english || m.title?.romaji || m.title?.native || "",
    titleEnglish: m.title?.english || "",
    titleRomaji: m.title?.romaji || "",
    titleNative: m.title?.native || "",
    cover: m.coverImage?.extraLarge || m.coverImage?.large || m.coverImage?.medium || "",
    description: cleanAniListText(m.description),
    tags: Array.isArray(m.genres) ? m.genres.filter(Boolean) : [],
    authors: [...new Set(authors)].slice(0, 5),
    status: aniListStatusLabelClient(m.status),
    type: c === "KR" ? "Manhwa" : c === "CN" ? "Manhua" : c === "JP" ? "Manga" : "",
    released: m.startDate?.year ? String(m.startDate.year) : "",
    aniListChapters: m.chapters ?? null,
    averageScore: m.averageScore ?? null,
    anilistUrl: m.siteUrl || "",
    chapters: [],
  };
}

// Quick Search
quickInput.addEventListener("input", () => {
  const q = quickInput.value.trim();
  clearTimeout(searchTimer);
  if (q.length < 2) {
    quickResults.classList.add("hidden");
    return;
  }
  searchTimer = setTimeout(async () => {
    try {
      const data = await getAniListPageDirect({
        page: 1,
        perPage: 8,
        search: q,
        sort: ["SEARCH_MATCH", "POPULARITY_DESC"],
      });
      if (!data.items || data.items.length === 0) {
        quickResults.innerHTML = `<div style="padding:14px;color:var(--text-muted);font-size:0.9rem;">No results found</div>`;
      } else {
        quickResults.innerHTML = data.items
          .map((item) => `
            <a class="quick-item" href="${seriesHref(item)}">
              <img src="${coverSrc(item.cover)}" alt="" />
              <div class="quick-item-title">${escapeHtml(item.title)}</div>
            </a>
          `)
          .join("");
      }
      quickResults.classList.remove("hidden");
    } catch {
      quickResults.classList.add("hidden");
    }
  }, 400);
});

quickInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    const q = quickInput.value.trim();
    if (q) {
      quickResults.classList.add("hidden");
      location.hash = `#/browse?q=${encodeURIComponent(q)}`;
    }
  }
});

document.getElementById("quick-search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = quickInput.value.trim();
  if (q) {
    quickResults.classList.add("hidden");
    location.hash = `#/browse?q=${encodeURIComponent(q)}`;
  }
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrap")) {
    quickResults.classList.add("hidden");
  }
});

let heroTimer = null;

function stripHtmlText(html) {
  return String(html || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchHeroManga(fallbackList) {
  const query = `
    query {
      Page(page: 1, perPage: 30) {
        media(type: MANGA, sort: TRENDING_DESC, isAdult: false) {
          id
          title { english romaji }
          bannerImage
          coverImage { extraLarge large }
          chapters
          status
          startDate { year }
          genres
          description(asHtml: false)
        }
      }
    }
  `;
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query })
    });
    if (!res.ok) throw new Error("AniList hero fetch failed");
    const json = await res.json();
    const list = (json?.data?.Page?.media || []).filter((m) => m.bannerImage);
    const chosen = list.length >= 15 ? list.slice(0, 15) : (json?.data?.Page?.media || []).slice(0, 15);
    if (chosen.length) {
      const heroItems = chosen.map((m) => ({
        id: String(m.id),
        slug: "series",
        weebcentralId: "",
        title: m.title?.english || m.title?.romaji || "Untitled",
        titleEnglish: m.title?.english || "",
        titleRomaji: m.title?.romaji || "",
        banner: m.bannerImage || m.coverImage?.extraLarge || m.coverImage?.large || "",
        cover: m.coverImage?.extraLarge || m.coverImage?.large || m.bannerImage || "",
        chapters: m.chapters || null,
        status: m.status || "",
        year: m.startDate?.year || null,
        genres: Array.isArray(m.genres) ? m.genres.slice(0, 2) : [],
        description: stripHtmlText(m.description)
      }));
      const matchedHero = await filterByWeebCentral(heroItems);
      const finalHero = matchedHero.length ? matchedHero : heroItems;
      return finalHero;
    }
  } catch {
    // fallback below
  }
  return (fallbackList || []).slice(0, 15).map((item) => ({
    id: String(item.id),
    slug: item.weebcentralId || item.slug || "series",
    weebcentralId: item.weebcentralId || "",
    title: item.title || "Untitled",
    banner: item.banner || item.cover || "",
    cover: item.cover || "",
    chapters: item.chapters || null,
    status: item.status || "",
    year: item.year || null,
    genres: Array.isArray(item.genres) ? item.genres.slice(0, 2) : [],
    description: stripHtmlText(item.description || "")
  }));
}

function formatHeroStatus(status) {
  const map = {
    RELEASING: "Ongoing",
    FINISHED: "Completed",
    NOT_YET_RELEASED: "Upcoming",
    HIATUS: "Hiatus",
    CANCELLED: "Cancelled"
  };
  return map[status] || status || "";
}

function buildHeroHtml(slides) {
  if (!slides.length) return "";
  return `
    <section class="hero-slider" id="hero-slider" aria-label="Featured manga">
      <div class="hero-slides">
        ${slides.map((s, i) => {
          const saved = isBookmarked(s.id);
          const metaParts = [
            s.chapters ? `${s.chapters} Chapters` : formatHeroStatus(s.status),
            s.year ? String(s.year) : "",
            ...s.genres
          ].filter(Boolean);
          const href = seriesHref(s);
          return `
            <article class="hero-slide ${i === 0 ? "active" : ""}" data-hero-index="${i}">
              <img class="hero-slide-bg" src="${escapeHtml(s.banner || s.cover)}" alt="${escapeHtml(s.title)}" loading="${i === 0 ? "eager" : "lazy"}" ${s.fallbackBanner ? `data-fallback="${escapeHtml(s.fallbackBanner)}" onerror="if(this.dataset.fallback){const f=this.dataset.fallback;this.dataset.fallback='';this.src=f;}"` : ""} />
              <div class="hero-slide-shade" aria-hidden="true"></div>
              <div class="hero-slide-content">
                <h1 class="hero-slide-title">${escapeHtml(s.title)}</h1>
                ${metaParts.length ? `<div class="hero-slide-meta">${metaParts.map((p) => `<span>${escapeHtml(p)}</span>`).join(`<span class="hero-meta-dot">•</span>`)}</div>` : ""}
                ${s.description ? `<p class="hero-slide-desc">${escapeHtml(s.description)}</p>` : ""}
                <div class="hero-slide-actions">
                  <a href="${href}" class="hero-btn-play">
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
                    <span>Read Now</span>
                  </a>
                  <a href="${href}" class="hero-btn-details">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 15h-2v-6h2zm0-8h-2V7h2z"/></svg>
                    <span>Details</span>
                  </a>
                  <button type="button" class="hero-btn-add ${saved ? "is-saved" : ""}" data-hero-bookmark="${i}" aria-label="${saved ? "Remove from library" : "Add to library"}" title="${saved ? "In Library" : "Add to Library"}">${saved ? "✓" : "+"}</button>
                </div>
              </div>
              <a class="hero-slide-poster" href="${href}" aria-label="${escapeHtml(s.title)}">
                <img src="${escapeHtml(s.cover || s.banner)}" alt="${escapeHtml(s.title)} cover" loading="${i === 0 ? "eager" : "lazy"}" />
              </a>
            </article>
          `;
        }).join("")}
      </div>
      ${slides.length > 1 ? `
        <div class="hero-arrows">
          <button type="button" class="hero-arrow-btn" id="hero-prev-btn" aria-label="Previous featured manga">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button type="button" class="hero-arrow-btn" id="hero-next-btn" aria-label="Next featured manga">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
        <div class="hero-dots" id="hero-dots" role="tablist" aria-label="Featured slides">
          ${slides.map((s, i) => `<button type="button" class="hero-dot ${i === 0 ? "active" : ""}" data-hero-dot="${i}" role="tab" aria-selected="${i === 0}" aria-label="Show ${escapeHtml(s.title)}"></button>`).join("")}
        </div>
      ` : ""}
    </section>
  `;
}

function initHeroSlider(slides) {
  if (heroTimer) {
    clearInterval(heroTimer);
    heroTimer = null;
  }
  const slider = document.getElementById("hero-slider");
  if (!slider || !slides.length) return;

  const slideEls = Array.from(slider.querySelectorAll(".hero-slide"));
  const dotEls = Array.from(slider.querySelectorAll(".hero-dot"));
  let current = 0;

  const goTo = (idx) => {
    current = (idx + slideEls.length) % slideEls.length;
    slideEls.forEach((el, i) => el.classList.toggle("active", i === current));
    dotEls.forEach((el, i) => {
      el.classList.toggle("active", i === current);
      el.setAttribute("aria-selected", i === current ? "true" : "false");
    });
  };

  const startAuto = () => {
    if (slideEls.length <= 1) return;
    if (heroTimer) clearInterval(heroTimer);
    heroTimer = setInterval(() => {
      if (!document.body.contains(slider)) {
        clearInterval(heroTimer);
        heroTimer = null;
        return;
      }
      goTo(current + 1);
    }, 6000);
  };

  const prevBtn = document.getElementById("hero-prev-btn");
  const nextBtn = document.getElementById("hero-next-btn");
  if (prevBtn) prevBtn.onclick = () => { goTo(current - 1); startAuto(); };
  if (nextBtn) nextBtn.onclick = () => { goTo(current + 1); startAuto(); };

  dotEls.forEach((dot) => {
    dot.onclick = () => {
      goTo(Number(dot.dataset.heroDot || 0));
      startAuto();
    };
  });

  slider.querySelectorAll("[data-hero-bookmark]").forEach((btn) => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.heroBookmark || 0);
      const s = slides[idx];
      if (!s) return;
      const saved = toggleBookmark(s);
      btn.textContent = saved ? "✓" : "+";
      btn.classList.toggle("is-saved", saved);
      btn.title = saved ? "In Library" : "Add to Library";
      btn.setAttribute("aria-label", saved ? "Remove from library" : "Add to library");
    };
  });

  slider.addEventListener("mouseenter", () => {
    if (heroTimer) { clearInterval(heroTimer); heroTimer = null; }
  });
  slider.addEventListener("mouseleave", startAuto);

  startAuto();
}

// Views
async function renderHome() {
  setActiveNav("home");
  if (heroTimer) { clearInterval(heroTimer); heroTimer = null; }
  renderLoading("Fetching latest & popular manga...");
  try {
    const [popular, latest] = await Promise.all([
      getAniListPageDirect({ page: 1, perPage: 18, sort: ["POPULARITY_DESC"] }),
      getAniListPageDirect({ page: 1, perPage: 18, sort: ["UPDATED_AT_DESC"] }),
    ]);
    const data = { popular: popular.items, latest: latest.items };
    const heroSlides = await fetchHeroManga(data.popular || []);
    const history = getHistory();

    const continueHtml = history.length > 0 ? `
      <section class="continue-banner">
        <div class="continue-info">
          <img src="${coverSrc(history[0].cover)}" alt="" />
          <div><div class="continue-kicker">Continue Reading</div><div class="continue-title">${escapeHtml(history[0].title)}</div><div class="continue-sub">${escapeHtml(history[0].chapterTitle || "Resume reading")}</div></div>
        </div>
        <div class="section-actions"><a href="#/read/${encodeURIComponent(history[0].seriesId)}/${encodeURIComponent(history[0].seriesSlug)}/${encodeURIComponent(history[0].chapterId)}" class="btn btn-primary">Resume Reading →</a></div>
      </section>
    ` : "";

    app.innerHTML = `
      ${buildHeroHtml(heroSlides)}
      <div class="home-content-inner">
        ${continueHtml}

        <section class="hot-section">
          <div class="section-header">
            <h2 class="section-title">Hot Updates</h2>
            <div class="section-actions"><button type="button" class="btn btn-sm" id="hot-prev-btn" aria-label="Scroll popular manga left">‹</button><button type="button" class="btn btn-sm" id="hot-next-btn" aria-label="Scroll popular manga right">›</button></div>
          </div>
          <div class="hot-rail" id="hot-rail">
            ${(data.popular || []).map((item) => `
              <a href="${seriesHref(item)}" class="hot-card">
                <div class="hot-cover-wrap"><img src="${coverSrc(item.cover)}" alt="${escapeHtml(item.title)}" loading="lazy" /><span class="hot-badge">Popular</span></div>
                <div class="hot-card-title">${escapeHtml(item.title)}</div>
              </a>
            `).join("")}
          </div>
        </section>

        <section>
          <div class="section-header">
            <h2 class="section-title">Latest Updates</h2>
            <div class="section-actions"><a href="#/browse?sort=Latest%20Updates" class="btn btn-sm">View all →</a></div>
          </div>
          <div class="manga-grid">
            ${(data.latest || []).map((item) => renderCard(item, "Updated")).join("")}
          </div>
        </section>
      </div>
    `;
    initHeroSlider(heroSlides);
    const hotRail = document.getElementById("hot-rail");
    if (hotRail) {
      document.getElementById("hot-prev-btn").onclick = () => hotRail.scrollBy({ left: -520, behavior: "smooth" });
      document.getElementById("hot-next-btn").onclick = () => hotRail.scrollBy({ left: 520, behavior: "smooth" });
    }
  } catch (err) {
    app.innerHTML = `<div class="empty-state">Failed to load home feed: ${escapeHtml(err.message)}</div>`;
  }
}

async function renderBrowse(params) {
  const q = params.get("q") || "";
  const kind = params.get("kind") === "characters" ? "characters" : "manga";
  const sort = params.get("sort") || "Popularity";
  const isTrending = kind === "manga" && (params.get("view") === "trending" || (params.has("sort") && sort === "Popularity" && !q));
  setActiveNav(isTrending ? "popular" : "browse");
  const type = params.get("type") || "";
  const tag = params.get("tag") || "";
  const status = params.get("status") || "";
  const offset = parseInt(params.get("offset") || "0", 10);

  const typeOptions = `
    <option value="">All Types</option>
    <option value="Manga" ${type === "Manga" ? "selected" : ""}>Manga</option>
    <option value="Manhwa" ${type === "Manhwa" ? "selected" : ""}>Manhwa</option>
    <option value="Manhua" ${type === "Manhua" ? "selected" : ""}>Manhua</option>
  `;
  const statusOptions = `
    <option value="">All Statuses</option>
    <option value="Ongoing" ${status === "Ongoing" ? "selected" : ""}>Ongoing</option>
    <option value="Complete" ${status === "Complete" ? "selected" : ""}>Complete</option>
  `;
  const sortOptions = `
    <option value="Popularity" ${sort === "Popularity" ? "selected" : ""}>${isTrending ? "Trending" : "Popularity"}</option>
    <option value="Latest Updates" ${sort === "Latest Updates" ? "selected" : ""}>Latest Updates</option>
    <option value="Newest Additions" ${sort === "Newest Additions" ? "selected" : ""}>Newest Additions</option>
    <option value="Alphabetical" ${sort === "Alphabetical" ? "selected" : ""}>Alphabetical</option>
  `;

  if (isTrending) {
    const genres = ["Action", "Adventure", "Comedy", "Drama", "Ecchi", "Fantasy", "Horror", "Mystery", "Romance", "Sci-Fi", "Slice of Life"];
    app.innerHTML = `
      <div class="trending-page">
        <form id="browse-form" class="trending-filter-panel">
          <h2><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4"/><circle cx="8" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="10" cy="18" r="2"/></svg>Filter Trending Manga</h2>
          <div class="trending-filter-fields">
            <select id="f-type" class="trending-select" aria-label="Manga type">${typeOptions}</select>
            <select id="f-tag" class="trending-select" aria-label="Genre"><option value="">All Genres</option>${genres.map((genre) => `<option value="${escapeHtml(genre)}" ${tag === genre ? "selected" : ""}>${escapeHtml(genre)}</option>`).join("")}</select>
            <select id="f-status" class="trending-select" aria-label="Status">${statusOptions}</select>
            <select id="f-sort" class="trending-select" aria-label="Sort order">${sortOptions}</select>
            <button type="submit" class="trending-apply">Apply Filters</button>
          </div>
        </form>
        <div class="trending-heading"><div><p class="trending-eyebrow">TRENDING ON ANILIST</p><h1>Trending Manga</h1></div><span id="trending-count">Loading titles…</span></div>
        <div id="browse-results"><div class="loading-state"><div class="spinner"></div><p>Finding trending manga…</p></div></div>
      </div>
    `;
  } else {
    const genreOptions = `<option value="">Genres</option>${footerGenres.map((genre) => `<option value="${escapeHtml(genre)}" ${tag === genre ? "selected" : ""}>${escapeHtml(genre)}</option>`).join("")}`;
    const formatOptions = `
      <option value="">Formats</option>
      <option value="Manga" ${type === "Manga" ? "selected" : ""}>Manga</option>
      <option value="Manhwa" ${type === "Manhwa" ? "selected" : ""}>Manhwa</option>
      <option value="Manhua" ${type === "Manhua" ? "selected" : ""}>Manhua</option>
    `;
    const browseStatusOptions = `
      <option value="">Status</option>
      <option value="Ongoing" ${status === "Ongoing" ? "selected" : ""}>Ongoing</option>
      <option value="Complete" ${status === "Complete" ? "selected" : ""}>Complete</option>
    `;
    const browseSortOptions = `
      <option value="Popularity" ${sort === "Popularity" ? "selected" : ""}>Most Popular</option>
      <option value="Latest Updates" ${sort === "Latest Updates" ? "selected" : ""}>Latest Updates</option>
      <option value="Newest Additions" ${sort === "Newest Additions" ? "selected" : ""}>Newest Additions</option>
      <option value="Alphabetical" ${sort === "Alphabetical" ? "selected" : ""}>Alphabetical</option>
    `;

    const mangaIcon = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-2px;margin-right:5px;"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`;
    const charIcon = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-2px;margin-right:5px;"><circle cx="12" cy="8" r="4"/><path d="M5 20c.5-3.8 3.1-6 7-6s6.5 2.2 7 6"/></svg>`;

    app.innerHTML = `
      <div class="search-page">
        <section class="search-filter-panel">
          <div class="search-panel-heading">
            <div>
              <h1>Search</h1>
              <p>Simple when you want it, extremely specific when you need it.</p>
            </div>
            <div class="search-kind-links">
              <a href="#/browse" class="${kind === "manga" ? "active" : ""}">${mangaIcon}Manga</a>
              <a href="#/browse?kind=characters" class="${kind === "characters" ? "active" : ""}">${charIcon}Characters</a>
            </div>
          </div>
          ${kind === "characters" ? `
            <form id="browse-form" class="search-filter-form" style="grid-template-columns:1fr auto auto;">
              <input id="f-text" type="search" placeholder="Search character name..." value="${escapeHtml(q)}" aria-label="Search character" />
              <button type="submit" class="search-reset-btn">Search</button>
              <button type="button" id="search-reset-btn" class="search-reset-btn">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                Reset
              </button>
            </form>
          ` : `
            <form id="browse-form" class="search-filter-form">
              <select id="f-tag" aria-label="Genres">${genreOptions}</select>
              <select id="f-type" aria-label="Formats">${formatOptions}</select>
              <select id="f-status" aria-label="Status">${browseStatusOptions}</select>
              <input id="f-text" type="search" placeholder="Search title..." value="${escapeHtml(q)}" aria-label="Search title" />
              <select id="f-sort" aria-label="Sort">${browseSortOptions}</select>
              <button type="button" id="search-reset-btn" class="search-reset-btn">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
                Reset
              </button>
            </form>
          `}
        </section>
        <div id="browse-results"><div class="loading-state"><div class="spinner"></div><p>${kind === "characters" ? "Searching characters..." : "Searching catalog..."}</p></div></div>
      </div>
    `;
  }

  const submitBrowse = () => {
    const textInput = document.getElementById("f-text");
    const nq = textInput ? textInput.value.trim() : "";
    const sp = new URLSearchParams();
    if (kind === "characters") {
      sp.set("kind", "characters");
      if (nq) sp.set("q", nq);
      location.hash = `#/browse?${sp.toString()}`;
      return;
    }
    const genreInput = document.getElementById("f-tag");
    const ns = document.getElementById("f-sort").value;
    const nt = document.getElementById("f-type").value;
    const nst = document.getElementById("f-status").value;
    if (isTrending) sp.set("view", "trending");
    if (nq) sp.set("q", nq);
    if (ns) sp.set("sort", ns);
    if (nt) sp.set("type", nt);
    if (nst) sp.set("status", nst);
    if (genreInput && genreInput.value) sp.set("tag", genreInput.value);
    location.hash = `#/browse?${sp.toString()}`;
  };

  document.getElementById("browse-form").addEventListener("submit", (e) => {
    e.preventDefault();
    submitBrowse();
  });

  if (!isTrending) {
    document.querySelectorAll("#browse-form select").forEach((sel) => {
      sel.addEventListener("change", submitBrowse);
    });
    const resetBtn = document.getElementById("search-reset-btn");
    if (resetBtn) {
      resetBtn.onclick = () => {
        location.hash = kind === "characters" ? "#/browse?kind=characters" : "#/browse";
      };
    }
  }

  try {
    let data;
    if (kind === "characters") {
      const page = Math.max(1, Math.floor(offset / 24) + 1);
      const gqlQuery = `
        query ($page: Int, $perPage: Int, $search: String) {
          Page(page: $page, perPage: $perPage) {
            pageInfo { hasNextPage }
            characters(search: $search, sort: FAVOURITES_DESC) {
              id
              name { full native }
              image { large }
              favourites
              gender
              age
              description
              siteUrl
              media(sort: POPULARITY_DESC, type: MANGA, perPage: 4) {
                nodes { id title { romaji english } }
              }
            }
          }
        }
      `;
      const variables = { page, perPage: 24 };
      if (q) variables.search = q;
      const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query: gqlQuery, variables })
      });
      const json = await res.json();
      if (!res.ok || json.errors) {
        throw new Error(json.errors?.[0]?.message || "Unable to load AniList characters.");
      }
      const pageData = json.data?.Page || {};
      const chars = pageData.characters || [];
      data = {
        hasNextPage: Boolean(pageData.pageInfo?.hasNextPage),
        items: chars.map((c) => {
          const nodes = c.media?.nodes || [];
          const firstMedia = nodes[0] || null;
          return {
            id: c.id,
            name: c.name?.full || "Unknown",
            nativeName: c.name?.native || "",
            image: c.image?.large || "",
            favourites: c.favourites || 0,
            gender: c.gender || "",
            age: c.age || "",
            description: (c.description || "").replace(/~!|!~/g, "").trim(),
            siteUrl: c.siteUrl || "",
            mediaId: firstMedia?.id || "",
            mediaTitle: firstMedia?.title?.english || firstMedia?.title?.romaji || "",
            mediaList: nodes.map((m) => ({
              id: m.id,
              title: m.title?.english || m.title?.romaji || "Manga"
            }))
          };
        })
      };
    } else {
      const statusCode = status === "Ongoing" ? "RELEASING" : status === "Complete" ? "FINISHED" : "";
      const country = type === "Manhwa" ? "KR" : type === "Manhua" ? "CN" : type === "Manga" ? "JP" : "";
      let sortValues;
      if (isTrending && sort === "Popularity") sortValues = ["TRENDING_DESC", "POPULARITY_DESC"];
      else if (sort === "Latest Updates") sortValues = ["UPDATED_AT_DESC"];
      else if (sort === "Newest Additions") sortValues = ["ID_DESC"];
      else if (sort === "Alphabetical") sortValues = ["TITLE_ROMAJI"];
      else sortValues = ["POPULARITY_DESC"];

      const perPage = 24;
      const page = Math.max(1, Math.floor(offset / perPage) + 1);
      data = await getAniListPageDirect({ page, perPage, search: q, genre: tag, status: statusCode, country, sort: sortValues });
    }

    const container = document.getElementById("browse-results");
    if (isTrending) {
      document.getElementById("trending-count").textContent = `${data.items?.length || 0} titles on this page`;
    }
    if (!data.items || data.items.length === 0) {
      container.innerHTML = `<div class="empty-state">${kind === "characters" ? "No characters matched your search." : "No series matched your filters."}</div>`;
      return;
    }

    const prevOff = Math.max(0, offset - 24);
    const nextOff = offset + 24;
    const baseParams = new URLSearchParams(params);

    const resultCards = kind === "characters" ? `
      <div class="manga-grid">
        ${data.items.map((c, idx) => `
          <button type="button" class="manga-card char-card-btn" data-char-idx="${idx}" style="text-align:left;cursor:pointer;">
            <div class="cover-wrap">
              <img src="${coverSrc(c.image)}" alt="${escapeHtml(c.name)}" loading="lazy" />
              ${c.favourites ? `<span class="card-badge">♥ ${escapeHtml(c.favourites)}</span>` : ""}
            </div>
            <div class="card-body">
              <div class="card-title">${escapeHtml(c.name)}</div>
              ${c.mediaTitle ? `<div class="card-chap-link">${escapeHtml(c.mediaTitle)}</div>` : ""}
            </div>
          </button>
        `).join("")}
      </div>
      <div id="char-modal" class="char-modal hidden" role="dialog" aria-modal="true"></div>
    ` : (isTrending ? `
      <div class="trending-grid">
        ${data.items.map((item) => `
          <a class="trending-card" href="${seriesHref(item)}">
            <div class="trending-cover"><img src="${coverSrc(item.cover)}" alt="${escapeHtml(item.title)}" loading="lazy" /><span>Trending</span></div>
            <div class="trending-card-copy"><div class="trending-card-kicker">TRENDING ON ANILIST</div><h2>${escapeHtml(item.title)}</h2><p class="trending-card-meta">${escapeHtml([item.type, item.status, item.released].filter(Boolean).join(" · ") || "Manga")}</p><p class="trending-card-description">${escapeHtml(item.description || "Open the title to see more details and available chapters.")}</p><span class="trending-card-link">View manga <b aria-hidden="true">→</b></span></div>
          </a>
        `).join("")}
      </div>
    ` : `<div class="manga-grid">${data.items.map((item) => renderCard(item)).join("")}</div>`);

    container.innerHTML = `
      ${resultCards}
      <div class="reader-footer">
        <button class="btn" id="prev-page-btn" ${offset <= 0 ? "disabled" : ""}>← Previous</button>
        <button class="btn" id="next-page-btn" ${!data.hasNextPage ? "disabled" : ""}>Next →</button>
      </div>
    `;

    document.getElementById("prev-page-btn").onclick = () => {
      baseParams.set("offset", String(prevOff));
      location.hash = `#/browse?${baseParams.toString()}`;
    };
    document.getElementById("next-page-btn").onclick = () => {
      baseParams.set("offset", String(nextOff));
      location.hash = `#/browse?${baseParams.toString()}`;
    };

    if (kind === "characters") {
      const modal = document.getElementById("char-modal");
      document.querySelectorAll(".char-card-btn[data-char-idx]").forEach((btn) => {
        btn.onclick = () => {
          const c = data.items[Number(btn.dataset.charIdx)];
          if (!c || !modal) return;
          const meta = [c.nativeName, c.gender, c.age ? `Age ${c.age}` : "", c.favourites ? `♥ ${c.favourites}` : ""].filter(Boolean).join(" · ");
          modal.innerHTML = `
            <div class="char-modal-card">
              <div class="char-modal-head">
                <img src="${coverSrc(c.image)}" alt="${escapeHtml(c.name)}" />
                <div class="char-modal-meta">
                  <h2>${escapeHtml(c.name)}</h2>
                  ${meta ? `<p class="char-modal-sub">${escapeHtml(meta)}</p>` : ""}
                  <div class="char-modal-links">
                    ${(c.mediaList || []).map((m) => `<a class="btn btn-sm" href="#/series/${encodeURIComponent(m.id)}/series">${escapeHtml(m.title)}</a>`).join("")}
                    ${safeHttpsUrl(c.siteUrl) ? `<a class="btn btn-sm btn-primary" href="${escapeHtml(safeHttpsUrl(c.siteUrl))}" target="_blank" rel="noopener noreferrer">AniList ↗</a>` : ""}
                    <button type="button" id="char-modal-close" class="btn btn-sm">Close</button>
                  </div>
                </div>
              </div>
              ${c.description ? `<p class="char-modal-desc">${escapeHtml(c.description)}</p>` : `<p class="char-modal-desc">No description available on AniList.</p>`}
            </div>
          `;
          modal.classList.remove("hidden");
          document.getElementById("char-modal-close").onclick = () => modal.classList.add("hidden");
        };
      });
      if (modal) {
        modal.onclick = (e) => {
          if (e.target === modal) modal.classList.add("hidden");
        };
      }
    }
  } catch (err) {
    document.getElementById("browse-results").innerHTML = `<div class="empty-state">Error: ${escapeHtml(err.message)}</div>`;
  }
}

function renderLibrary() {
  setActiveNav("library");
  const history = getHistory();

  app.innerHTML = `
    <section class="section-block">
      <div class="section-head">
        <h2 class="section-title">Reading History</h2>
        <div class="section-actions">
          <button type="button" id="clear-history-btn" class="btn btn-sm" ${history.length ? "" : "disabled"}>Clear History</button>
        </div>
      </div>
      ${history.length ? `
        <div class="manga-grid">
          ${history.map((h) => `
            <a class="manga-card" href="#/read/${encodeURIComponent(h.seriesId)}/${encodeURIComponent(h.seriesSlug)}/${encodeURIComponent(h.chapterId)}">
              <div class="cover-wrap">
                <img src="${coverSrc(h.cover)}" alt="${escapeHtml(h.title)}" loading="lazy" />
                <span class="card-badge">${escapeHtml(h.chapterTitle || "Resume")}</span>
              </div>
              <div class="card-body">
                <div class="card-title">${escapeHtml(h.title)}</div>
              </div>
            </a>
          `).join("")}
        </div>
      ` : `<div class="empty-state">No reading history yet.</div>`}
    </section>
  `;

  const clearBtn = document.getElementById("clear-history-btn");
  if (clearBtn) {
    clearBtn.onclick = () => {
      clearHistory();
      showToast("Reading history cleared");
      renderLibrary();
    };
  }
}

function renderProfile(tab = "profile", listFilter = "all") {
  setActiveNav("profile");
  const profile = getProfile();
  const bookmarks = getBookmarks();
  const history = getHistory();
  const activeWallpaper = getSavedWallpaper();

  const statusCounts = {
    reading: 0,
    completed: 0,
    on_hold: 0,
    dropped: 0,
    plan_to_read: 0
  };
  let scoredCount = 0;
  let scoreSum = 0;
  let rereadTotal = 0;

  bookmarks.forEach((b) => {
    const st = statusCounts[b.status] !== undefined ? b.status : "reading";
    statusCounts[st]++;
    const sc = Number(b.score || 0);
    if (sc > 0) {
      scoredCount++;
      scoreSum += sc;
    }
    rereadTotal += Number(b.reread || 0);
  });

  const totalEntries = bookmarks.length;
  const meanScore = scoredCount ? (scoreSum / scoredCount).toFixed(2) : "0.00";
  const chaptersRead = history.length;

  const pct = (n) => (totalEntries > 0 && n > 0 ? ((n / totalEntries) * 100).toFixed(2) : 0);

  const tabIcon = {
    profile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M5 20c.5-3.8 3.1-6 7-6s6.5 2.2 7 6"/></svg>`,
    readlist: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>`,
    notifications: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>`,
    appearance: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.7-.7 1.7-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.8.7-1.5 1.5-1.5H16c3.3 0 6-2.7 6-6 0-5.2-4.5-9-10-9z"/></svg>`
  };

  let panelHtml = "";

  if (tab === "readlist") {
    const filtered = listFilter === "all"
      ? bookmarks
      : bookmarks.filter((b) => (b.status || "reading") === listFilter);

    const filterLabels = [
      ["all", `All (${bookmarks.length})`],
      ["reading", `Reading (${statusCounts.reading})`],
      ["completed", `Completed (${statusCounts.completed})`],
      ["on_hold", `On-Hold (${statusCounts.on_hold})`],
      ["dropped", `Dropped (${statusCounts.dropped})`],
      ["plan_to_read", `Plan to Read (${statusCounts.plan_to_read})`]
    ];

    panelHtml = `
      <div class="profile-panel bookmark-panel">
        <div class="section-head" style="margin-bottom:14px;">
          <h2 class="section-title">Read List</h2>
          <a href="#/browse" class="btn btn-sm">Discover Manga</a>
        </div>
        <div class="readlist-filters">
          ${filterLabels.map(([key, label]) => `
            <button type="button" class="readlist-filter-btn ${listFilter === key ? "active" : ""}" data-filter="${key}">${escapeHtml(label)}</button>
          `).join("")}
        </div>
        ${filtered.length ? `
          <div class="manga-grid">
            ${filtered.map((b) => `
              <div class="manga-card">
                <a class="cover-wrap" href="${seriesHref(b)}" style="display:block;">
                  <img src="${coverSrc(b.cover)}" alt="${escapeHtml(b.title)}" loading="lazy" />
                  ${Number(b.score || 0) > 0 ? `<span class="card-badge">★ ${escapeHtml(b.score)}</span>` : ""}
                </a>
                <div class="card-body">
                  <a href="${seriesHref(b)}" class="card-title" style="display:block;text-decoration:none;color:inherit;">${escapeHtml(b.title)}</a>
                  <div class="readlist-card-meta">
                    <div class="readlist-card-controls">
                      <select class="readlist-select" data-status-id="${escapeHtml(b.id)}" aria-label="Reading status">
                        <option value="reading" ${(b.status || "reading") === "reading" ? "selected" : ""}>Reading</option>
                        <option value="completed" ${b.status === "completed" ? "selected" : ""}>Completed</option>
                        <option value="on_hold" ${b.status === "on_hold" ? "selected" : ""}>On-Hold</option>
                        <option value="dropped" ${b.status === "dropped" ? "selected" : ""}>Dropped</option>
                        <option value="plan_to_read" ${b.status === "plan_to_read" ? "selected" : ""}>Plan to Read</option>
                      </select>
                      <select class="readlist-select" data-score-id="${escapeHtml(b.id)}" aria-label="Score">
                        <option value="0" ${!b.score ? "selected" : ""}>Score</option>
                        ${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${Number(b.score) === n ? "selected" : ""}>${n}</option>`).join("")}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            `).join("")}
          </div>
        ` : `<div class="empty-state">No manga in this list yet. Add titles from any series page!</div>`}
      </div>
    `;
  } else if (tab === "notifications") {
    panelHtml = `
      <div class="profile-panel notifications-panel">
        <div class="appearance-heading">
          <div class="profile-kicker">UPDATES</div>
          <h1>Notifications</h1>
        </div>
        <div class="notifications-empty">
          <div class="notification-bell">${tabIcon.notifications}</div>
          <h2>No notifications yet</h2>
          <p>New chapter alerts and library updates will appear here.</p>
        </div>
      </div>
    `;
  } else if (tab === "appearance") {
    panelHtml = `
      <div class="profile-panel appearance-panel">
        <div class="appearance-heading">
          <div class="profile-kicker">CUSTOMIZATION</div>
          <h1>Appearance</h1>
          <p>Choose a background wallpaper for your MangaCosmic workspace.</p>
        </div>
        <div class="wallpaper-grid">
          ${getAllWallpapers().map((w) => {
            const selected = activeWallpaper === w.id;
            return `
              <div class="wallpaper-option-wrap">
                <button type="button" class="wallpaper-option ${selected ? "selected" : ""}" data-wallpaper="${escapeHtml(w.id)}">
                  <div class="wallpaper-preview ${w.image ? "" : "default-wallpaper-preview"}">
                    ${w.image ? `<img src="${escapeHtml(w.image)}" alt="${escapeHtml(w.name)}" />` : `<span>MangaCosmic</span>`}
                  </div>
                  <div class="wallpaper-option-copy">
                    <strong>${escapeHtml(w.name)}</strong>
                    <small>${escapeHtml(w.desc)}</small>
                  </div>
                  ${selected ? `<span class="wallpaper-selected" aria-label="Selected">✓</span>` : ""}
                </button>
                ${w.custom ? `<button type="button" class="wallpaper-remove-btn" data-remove-wallpaper="${escapeHtml(w.id)}" title="Remove wallpaper" aria-label="Remove wallpaper">×</button>` : ""}
              </div>
            `;
          }).join("")}
          <button type="button" class="wallpaper-option wallpaper-add-card" id="add-wallpaper-btn">
            <div class="wallpaper-preview wallpaper-add-preview">
              <span class="wallpaper-add-plus">+</span>
            </div>
            <div class="wallpaper-option-copy">
              <strong>Add Wallpaper</strong>
              <small>Upload any image from your device</small>
            </div>
          </button>
          <input type="file" id="custom-wallpaper-input" accept="image/*" class="hidden" />
        </div>
      </div>
    `;
  } else {
    const metaParts = malState.connected ? [
      profile.joined ? `Joined ${profile.joined}` : null,
      profile.birthday && profile.birthday !== "—" ? `Birthday ${profile.birthday}` : null,
      profile.readerId ? `Reader ID ${profile.readerId}` : null
    ].filter(Boolean) : [];

    const hasMal = Boolean(profile.malUsername && profile.malUsername.trim());
    const kickerText = hasMal ? "MYANIMELIST ACCOUNT" : "MANGACOSMIC ACCOUNT";

    panelHtml = `
      <div class="profile-panel">
        <div class="profile-card">
          <div class="profile-account-head">
            <img class="profile-avatar" src="${escapeHtml(profile.avatar || "/logo.png")}" alt="${escapeHtml(profile.username)}" onerror="this.src='/logo.png'" />
            <div class="profile-identity">
              <div class="profile-kicker">${escapeHtml(kickerText)}</div>
              <h1>${escapeHtml(profile.username)}</h1>
              ${metaParts.length ? `<p>${escapeHtml(metaParts.join(" · "))}</p>` : ""}
            </div>
            <div class="profile-actions-row">
              ${hasMal ? `
                <a class="profile-link-action" href="https://myanimelist.net/profile/${encodeURIComponent(profile.malUsername.trim())}" target="_blank" rel="noopener noreferrer">
                  View MAL profile
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                </a>
              ` : ""}
              ${malState.connected ? `<button type="button" id="profile-mal-logout" class="btn profile-action">Disconnect MAL</button>` : ""}

              <button type="button" id="profile-refresh-btn" class="btn profile-action">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                ${malState.connected ? "Sync MAL" : "Refresh"}
              </button>
            </div>
          </div>

          <form id="profile-edit-form" class="profile-edit-form hidden">
            <div class="profile-edit-field">
              <label for="edit-username">Display Name</label>
              <input id="edit-username" type="text" value="${escapeHtml(profile.username)}" maxlength="40" required />
            </div>
            <div class="profile-edit-field">
              <label for="edit-avatar">Avatar Image URL</label>
              <input id="edit-avatar" type="text" value="${escapeHtml(profile.avatar)}" placeholder="/logo.png or https://..." />
            </div>
            <div class="profile-edit-field">
              <label for="edit-birthday">Birthday</label>
              <input id="edit-birthday" type="text" value="${escapeHtml(profile.birthday === "—" ? "" : profile.birthday)}" placeholder="e.g. 3 Apr 2007" />
            </div>
            <div class="profile-edit-field">
              <label for="edit-mal">MyAnimeList Username (optional)</label>
              <input id="edit-mal" type="text" value="${escapeHtml(profile.malUsername || "")}" placeholder="e.g. SussySam_69" />
            </div>
            <div class="profile-edit-actions">
              <button type="button" id="profile-edit-cancel" class="btn btn-sm">Cancel</button>
              <button type="submit" class="btn btn-sm btn-primary">Save Profile</button>
            </div>
          </form>

          <div class="profile-stats">
            <div class="profile-stat">
              <span>Chapters read</span>
              <strong>${chaptersRead}</strong>
            </div>
            <div class="profile-stat">
              <span>Mean score</span>
              <strong>${meanScore}</strong>
            </div>
          </div>

          <div class="profile-progress-bar" aria-label="Reading status distribution">
            ${statusCounts.reading > 0 ? `<div class="profile-progress-seg seg-reading" style="width:${pct(statusCounts.reading)}%"></div>` : ""}
            ${statusCounts.completed > 0 ? `<div class="profile-progress-seg seg-completed" style="width:${pct(statusCounts.completed)}%"></div>` : ""}
            ${statusCounts.on_hold > 0 ? `<div class="profile-progress-seg seg-onhold" style="width:${pct(statusCounts.on_hold)}%"></div>` : ""}
            ${statusCounts.dropped > 0 ? `<div class="profile-progress-seg seg-dropped" style="width:${pct(statusCounts.dropped)}%"></div>` : ""}
            ${statusCounts.plan_to_read > 0 ? `<div class="profile-progress-seg seg-plan" style="width:${pct(statusCounts.plan_to_read)}%"></div>` : ""}
          </div>

          <div class="profile-lower-grid">
            <button type="button" class="profile-summary-tile" data-jump-status="reading">
              <span class="profile-dot status-reading-dot"></span>
              <span>Reading</span>
              <strong>${statusCounts.reading}</strong>
            </button>
            <button type="button" class="profile-summary-tile" data-jump-status="completed">
              <span class="profile-dot status-completed-dot"></span>
              <span>Completed</span>
              <strong>${statusCounts.completed}</strong>
            </button>
            <button type="button" class="profile-summary-tile" data-jump-status="on_hold">
              <span class="profile-dot status-onhold-dot"></span>
              <span>On-Hold</span>
              <strong>${statusCounts.on_hold}</strong>
            </button>
            <button type="button" class="profile-summary-tile" data-jump-status="dropped">
              <span class="profile-dot status-dropped-dot"></span>
              <span>Dropped</span>
              <strong>${statusCounts.dropped}</strong>
            </button>
            <button type="button" class="profile-summary-tile" data-jump-status="plan_to_read">
              <span class="profile-dot status-plan-dot"></span>
              <span>Plan to Read</span>
              <strong>${statusCounts.plan_to_read}</strong>
            </button>
            <button type="button" class="profile-summary-tile no-dot" data-jump-status="all">
              <span>Total Entries</span>
              <strong>${totalEntries}</strong>
            </button>
            <button type="button" class="profile-summary-tile no-dot" data-jump-status="all">
              <span>Reread</span>
              <strong>${rereadTotal}</strong>
            </button>
            <a class="profile-summary-tile no-dot" href="#/library" style="text-decoration:none;">
              <span>History Titles</span>
              <strong>${history.length}</strong>
            </a>
          </div>
        </div>
      </div>
    `;
  }

  app.innerHTML = `
    <section class="profile-page">
      <div class="profile-tabs" role="tablist" aria-label="Profile sections">
        <button type="button" class="profile-tab ${tab === "profile" ? "active" : ""}" data-tab="profile">
          <span>${tabIcon.profile}</span>Profile
        </button>
        <button type="button" class="profile-tab ${tab === "readlist" ? "active" : ""}" data-tab="readlist">
          <span>${tabIcon.readlist}</span>Read list
        </button>
        <button type="button" class="profile-tab ${tab === "notifications" ? "active" : ""}" data-tab="notifications">
          <span>${tabIcon.notifications}</span>Notifications
        </button>
        <button type="button" class="profile-tab ${tab === "appearance" ? "active" : ""}" data-tab="appearance">
          <span>${tabIcon.appearance}</span>Appearance
        </button>
      </div>
      ${panelHtml}
    </section>
  `;

  document.querySelectorAll(".profile-tab[data-tab]").forEach((btn) => {
    btn.onclick = () => {
      location.hash = `#/profile?tab=${encodeURIComponent(btn.dataset.tab)}`;
    };
  });

  document.querySelectorAll("[data-jump-status]").forEach((btn) => {
    btn.onclick = () => {
      location.hash = `#/profile?tab=readlist&status=${encodeURIComponent(btn.dataset.jumpStatus)}`;
    };
  });

  document.querySelectorAll(".readlist-filter-btn[data-filter]").forEach((btn) => {
    btn.onclick = () => {
      location.hash = `#/profile?tab=readlist&status=${encodeURIComponent(btn.dataset.filter)}`;
    };
  });

  document.querySelectorAll(".readlist-select[data-status-id]").forEach((sel) => {
    sel.onchange = () => {
      updateBookmarkMeta(sel.dataset.statusId, { status: sel.value });
      showToast("Reading status updated");
      renderProfile("readlist", listFilter);
    };
  });

  document.querySelectorAll(".readlist-select[data-score-id]").forEach((sel) => {
    sel.onchange = () => {
      updateBookmarkMeta(sel.dataset.scoreId, { score: Number(sel.value || 0) });
      showToast("Score updated");
      renderProfile("readlist", listFilter);
    };
  });

  document.querySelectorAll(".wallpaper-option[data-wallpaper]").forEach((btn) => {
    btn.onclick = () => {
      applyWallpaper(btn.dataset.wallpaper);
      showToast("Wallpaper updated");
      renderProfile("appearance");
    };
  });

  document.querySelectorAll(".wallpaper-remove-btn[data-remove-wallpaper]").forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const id = btn.dataset.removeWallpaper;
      await deleteCustomWallpaper(id);
      if (getSavedWallpaper() === id) applyWallpaper("cosmic-landscape");
      showToast("Wallpaper removed");
      renderProfile("appearance");
    };
  });

  const addWpBtn = document.getElementById("add-wallpaper-btn");
  const addWpInput = document.getElementById("custom-wallpaper-input");
  if (addWpBtn && addWpInput) {
    addWpBtn.onclick = () => addWpInput.click();
    addWpInput.onchange = () => {
      const file = addWpInput.files && addWpInput.files[0];
      if (!file) return;
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        showToast("Please select a JPG, PNG, or WebP image");
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        const id = "custom-" + Date.now();
        const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 28) || "Custom Wallpaper";
        await saveCustomWallpaper({
          id,
          name: cleanName,
          desc: "Custom uploaded wallpaper",
          image: reader.result,
          custom: true
        });
        applyWallpaper(id);
        showToast("Custom wallpaper added");
        renderProfile("appearance");
      };
      reader.readAsDataURL(file);
    };
  }

  const malLogoutBtn = document.getElementById("profile-mal-logout");
  if (malLogoutBtn) {
    malLogoutBtn.onclick = async () => {
      await logoutMal();
      renderProfile("profile");
    };
  }

  const refreshBtn = document.getElementById("profile-refresh-btn");
  if (refreshBtn) {
    refreshBtn.onclick = async () => {
      if (malState.connected) {
        await syncMalList({ notify: true });
      } else {
        await fetchMalStatus();
        if (malState.connected) await syncMalList({ notify: true });
        else showToast("Profile refreshed");
      }
      renderProfile("profile");
    };
  }

  const editToggle = document.getElementById("profile-edit-toggle");
  const editForm = document.getElementById("profile-edit-form");
  const editCancel = document.getElementById("profile-edit-cancel");
  if (editToggle && editForm) {
    editToggle.onclick = () => editForm.classList.toggle("hidden");
    if (editCancel) editCancel.onclick = () => editForm.classList.add("hidden");
    editForm.onsubmit = (e) => {
      e.preventDefault();
      const next = {
        ...profile,
        username: document.getElementById("edit-username").value.trim() || "MangaCosmic Reader",
        avatar: document.getElementById("edit-avatar").value.trim() || "/logo.png",
        birthday: document.getElementById("edit-birthday").value.trim() || "—",
        malUsername: document.getElementById("edit-mal").value.trim()
      };
      saveProfile(next);
      showToast("Profile saved");
      renderProfile("profile");
    };
  }
}

function renderAboutPage() {
  setActiveNav("about");
  app.innerHTML = `
    <div class="about-page">
      <section class="about-hero about-glass">
        <div class="about-hero-copy">
          <div class="about-eyebrow"><span class="about-dot"></span>ABOUT MANGACOSMIC</div>
          <h1>Find your next<br />favorite manga.</h1>
          <p class="about-intro">MangaCosmic brings trending titles, latest updates, genre browsing, and your reading list together in one easy place to explore.</p>
          <div class="about-hero-actions">
            <a class="about-btn about-btn-primary" href="#/browse">Explore manga <span aria-hidden="true">→</span></a>
            <a class="about-btn about-btn-secondary" href="#/browse?sort=Popularity">View trending</a>
          </div>
        </div>
        <div class="about-showcase">
          <div class="about-showcase-heading">YOUR NEXT READ STARTS HERE</div>
          <a class="about-showcase-card" href="#/browse">
            <span class="about-icon-box"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg></span>
            <div>
              <strong>Find something new</strong>
              <p>Browse by genre, popularity, and what's trending.</p>
            </div>
            <span class="about-ext" aria-hidden="true">↗</span>
          </a>
          <a class="about-showcase-card" href="#/browse?sort=Latest%20Updates">
            <span class="about-icon-box"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></span>
            <div>
              <strong>Keep up with releases</strong>
              <p>See what's updating right now.</p>
            </div>
            <span class="about-ext" aria-hidden="true">↗</span>
          </a>
          <div class="about-showcase-caption"><span class="about-dot"></span>MADE FOR MANGA FANS</div>
        </div>
      </section>

      <section class="about-features">
        <div class="about-section-head">
          <div class="about-eyebrow"><span class="about-dot"></span>MADE TO EXPLORE</div>
          <h2>A little less searching.<br />A lot more discovering.</h2>
        </div>
        <div class="about-feature-grid">
          <article class="about-feature-card about-glass">
            <span class="about-icon-box"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>
            <h3>Browse your way</h3>
            <p>Explore manga by genre, popularity, format, and more to find a story that fits your mood.</p>
          </article>
          <article class="about-feature-card about-glass">
            <span class="about-icon-box"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2c1.5 3.5 5 5.2 5 9.5a5 5 0 0 1-10 0c0-2.1.8-4 2-5.5 0 2 1.5 3 2.5 3-.8-2.2-.5-4.8.5-7z"/></svg></span>
            <h3>See what's popular</h3>
            <p>Catch up on trending and popular titles, or look ahead at newest additions.</p>
          </article>
          <article class="about-feature-card about-glass">
            <span class="about-icon-box"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg></span>
            <h3>Track your reading</h3>
            <p>Save titles to your Read list, rate what you've finished, and pick up where you left off.</p>
          </article>
        </div>
      </section>

      <section class="about-story about-glass">
        <div class="about-story-mark"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></div>
        <div>
          <div class="about-eyebrow"><span class="about-dot"></span>OUR APPROACH</div>
          <h2>Made for the moment<br />you ask, "What should I read?"</h2>
          <p class="about-story-body">MangaCosmic is built around manga discovery. We bring useful ways to browse and keep up with new chapters into a focused experience, whether you already know what you like or want to find something different.</p>
          <p class="about-story-note">Chapters and catalog metadata may be provided by third-party services.</p>
        </div>
      </section>

      <section class="about-closing about-glass">
        <div>
          <div class="about-eyebrow"><span class="about-dot"></span>READY TO EXPLORE?</div>
          <h2>Your next favorite is out there.</h2>
        </div>
        <a class="about-btn about-btn-primary" href="#/browse">Browse MangaCosmic <span aria-hidden="true">→</span></a>
      </section>
    </div>
  `;
}

function renderLoginPage(params = new URLSearchParams()) {
  setActiveNav("login");
  const malError = params.get("mal_error") || "";
  const errorMessages = {
    not_configured: "MyAnimeList OAuth is not configured yet on Cloudflare Pages.",
    invalid_state: "Login session expired or state mismatch. Please try again.",
    token_exchange_failed: "Could not exchange MyAnimeList authorization code.",
    missing_token: "MyAnimeList did not return an access token.",
    profile_fetch_failed: "Could not fetch your MyAnimeList profile.",
    access_denied: "MyAnimeList authorization was cancelled.",
    callback_exception: "Unexpected error while completing MyAnimeList login.",
  };
  const errorText = malError ? (errorMessages[malError] || "MyAnimeList login failed. Please try again.") : "";

  app.innerHTML = `
    <div class="login-page">
      <div class="login-bg" aria-hidden="true"></div>
      <div class="login-card">
        <div class="login-left">
          <div class="login-brand">
            <img src="/logo.png" alt="" width="30" height="30" />MangaCosmic
          </div>
          <div class="login-welcome">
            <h2>Welcome!<br /><span>To MangaCosmic.</span></h2>
            <p>Create an account to enjoy more features.</p>
            <div class="login-socials">
              <a href="#/about" aria-label="Instagram"><svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg></a>
            </div>
          </div>
        </div>
        <div class="login-right">
          <form id="login-form" class="login-form">
            <div class="login-signin-head">
              <h2>Sign In</h2>
              <span class="login-mal-pill">MAL</span>
            </div>
            <div class="login-sub">
              <p>Connect securely with MyAnimeList. MangaCosmic never asks for your MAL password.</p>
            </div>
            ${errorText ? `<div class="login-sub" style="color:#ffb4b4;font-weight:600;"><p>${escapeHtml(errorText)}</p></div>` : ""}
            <div class="login-terms">
              <label for="login-terms-check">
                <input id="login-terms-check" type="checkbox" required /> I agree to the
              </label>
              <a href="#/terms">terms &amp; conditions</a>
            </div>
            <button type="submit" id="login-connect-btn" class="login-connect-btn" disabled>Connect MAL</button>
          </form>
        </div>
      </div>
    </div>
  `;

  const form = document.getElementById("login-form");
  const terms = document.getElementById("login-terms-check");
  const btn = document.getElementById("login-connect-btn");
  if (terms && btn) {
    terms.addEventListener("change", () => {
      btn.disabled = !terms.checked;
    });
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!terms.checked) {
      showToast("Please agree to the terms & conditions");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Connecting...";
    const status = await fetchMalStatus();
    if (!status.configured) {
      btn.disabled = false;
      btn.textContent = "Connect MAL";
      showToast("Set MAL_CLIENT_ID and MAL_SESSION_SECRET in Cloudflare Pages first");
      return;
    }
    window.location.href = "/api/mal/login";
  };
}

function renderLegalPage(page) {
  setActiveNav("legal");
  const isDmca = page === "dmca";
  app.innerHTML = isDmca ? `
    <article class="legal-page terms-container">
      <h1 class="page-title">DMCA</h1>
      <section class="terms-section">
        <p>We take the intellectual property rights of others seriously and require that our Users do the same. The Digital Millennium Copyright Act (DMCA) established a process for addressing claims of copyright infringement. If you own a copyright or have authority to act on behalf of a copyright owner and want to report a claim that a third party is infringing that material on or through MangaCosmic's services, please submit a DMCA report using the contact email listed below, and we will take appropriate action.</p>
      </section>
      <section class="terms-section">
        <h2>DMCA Report requirements</h2>
        <ol class="dmca-requirements">
          <li>A description of the copyrighted work that you claim is being infringed;</li>
          <li>A description of the material you claim is infringing and that you want removed or access to which you want disabled and the URL or other location of that material;</li>
          <li>Your name, title (if acting as an agent), address, telephone number, and email address;</li>
          <li>The following statement: "I have a good faith belief that the use of the copyrighted material I am complaining of is not authorized by the copyright owner, its agent, or the law (e.g., as a fair use)";</li>
          <li>The following statement: "The information in this notice is accurate and, under penalty of perjury, I am the owner, or authorized to act on behalf of the owner, of the copyright or of an exclusive right that is allegedly infringed";</li>
          <li>An electronic or physical signature of the owner of the copyright or a person authorized to act on the owner's behalf.</li>
        </ol>
      </section>
    </article>
  ` : `
    <article class="legal-page terms-container">
      <h1 class="page-title">Terms of Use</h1>
      <section class="terms-section"><h2>1. Terms</h2><p>By accessing and using MANGACOSMIC, you agree to comply with these Terms of Use. If you do not agree with any part of these terms, please discontinue using the website. The materials contained in this Website are protected by copyright and trade mark law.</p></section>
      <section class="terms-section"><h2>2. Use License</h2><p>Permission is granted to temporarily access the materials available on MANGACOSMIC for personal and non-commercial use. You may not modify, copy, redistribute, or attempt to misuse any material provided through the website.</p></section>
      <section class="terms-section"><h2>3. Disclaimer</h2><p>The information and services provided on this website are provided on an "as is" basis. MANGACOSMIC makes no warranties regarding the accuracy, reliability, or availability of the website and its content.</p></section>
      <section class="terms-section"><h2>4. Website Availability</h2><p>We may modify, suspend, or discontinue any part of the website at any time without prior notice. We are not responsible for interruptions caused by technical issues, maintenance, or third-party services.</p></section>
      <section class="terms-section"><h2>5. Changes to Terms</h2><p>MANGACOSMIC reserves the right to update these Terms of Use when necessary. Continued use of the website after changes are published constitutes acceptance of the updated terms.</p></section>
      <section class="terms-section"><h2>6. Revisions</h2><p>The materials appearing on MANGACOSMIC Website may include technical, typographical, or photographic errors. MANGACOSMIC will not promise that any of the materials in this Website are accurate, complete, or current. MANGACOSMIC may change the materials contained on its Website at any time without notice. MANGACOSMIC does not make any commitment to update the materials.</p></section>
    </article>
  `;
  window.scrollTo(0, 0);
}

async function fetchSeries(id, slug) {
  if (currentSeriesCache && currentSeriesCache.id === id && (!slug || slug === "series" || currentSeriesCache.weebcentralId === slug)) return currentSeriesCache;
  const wcId = slug && slug !== "series" ? slug : "";

  // Load series metadata through our same-origin Pages Function first. This
  // avoids relying on a mobile browser's direct connection to AniList.
  try {
    const qs = new URLSearchParams({ id });
    if (wcId) qs.set("wcId", wcId);
    const res = await fetch(`/api/series?${qs.toString()}`);
    if (res.ok) {
      const data = await res.json();
      const media = {
        ...data,
        coverImage: { extraLarge: data.cover, large: data.cover, medium: data.cover },
        genres: data.tags || [],
        countryOfOrigin: data.type === "Manhwa" ? "KR" : data.type === "Manhua" ? "CN" : data.type === "Manga" ? "JP" : "",
        startDate: { year: data.released ? Number(data.released) : null },
        siteUrl: data.anilistUrl || "",
        staff: { edges: (data.authors || []).map((name) => ({ role: "Story", node: { name: { full: name } } })) },
      };
      currentSeriesCache = media;
      return media;
    }
  } catch {
    // Fall back to the direct AniList request when the Pages Function is unavailable.
  }

  let media;
  try { media = await getAniListMediaDirect(id); } catch {}
  if (!media) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(`mangacosmic_series_fallback_${id}`) || "null"); } catch {}
    if (!saved) throw new Error("Unable to load manga details.");
    media = {
      ...saved, id: String(id), slug: wcId || saved.slug || "series",
      weebcentralId: wcId || saved.weebcentralId || "", chapters: [], chapterSourceAvailable: false,
      coverImage: { extraLarge: saved.cover, large: saved.cover, medium: saved.cover },
      genres: saved.tags || [], countryOfOrigin: saved.type === "Manhwa" ? "KR" : saved.type === "Manhua" ? "CN" : saved.type === "Manga" ? "JP" : "",
      startDate: { year: saved.released ? Number(saved.released) : null }, siteUrl: saved.anilistUrl || "",
      staff: { edges: (saved.authors || []).map((name) => ({ role: "Story", node: { name: { full: name } } })) },
    };
    try {
      const qs = new URLSearchParams({ wcOnly: "1", title: saved.title || "" });
      if (wcId || saved.weebcentralId) qs.set("wcId", wcId || saved.weebcentralId);
      const res = await fetch(`/api/series?${qs.toString()}`);
      if (res.ok) {
        const chapters = await res.json();
        media.weebcentralId = chapters.weebcentralId || media.weebcentralId;
        media.slug = media.weebcentralId || "series";
        media.chapters = Array.isArray(chapters.chapters) ? chapters.chapters : [];
        media.chapterSourceAvailable = Boolean(chapters.chapterSourceAvailable);
      }
    } catch {}
    currentSeriesCache = media;
    return media;
  }

  try {
    const qs = new URLSearchParams({ id, wcOnly: "1" });
    if (wcId) qs.set("wcId", wcId);
    if (media.title) qs.set("title", media.title);
    if (media.titleEnglish) qs.set("titleEnglish", media.titleEnglish);
    if (media.titleRomaji) qs.set("titleRomaji", media.titleRomaji);
    if (media.titleNative) qs.set("titleNative", media.titleNative);

    const res = await fetch(`/api/series?${qs.toString()}`);
    if (res.ok) {
      const chData = await res.json();
      media.weebcentralId = chData.weebcentralId || "";
      media.weebcentralSlug = chData.weebcentralSlug || "";
      media.slug = chData.weebcentralId || "series";
      media.chapterSourceAvailable = Boolean(chData.chapterSourceAvailable);
      media.chapters = Array.isArray(chData.chapters) ? chData.chapters : [];
    }
  } catch {
    // Keep AniList metadata even if chapter source lookup fails.
  }

  currentSeriesCache = media;
  return media;
}

async function renderSeries(id, slug) {
  setActiveNav("");
  renderLoading("Loading series details...");
  try {
    const s = await fetchSeries(id, slug);
    const chapters = s.chapters || [];
    const seriesRef = s.weebcentralId || "series";
    const lastHist = getHistory().find((h) => h.seriesId === id);
    const firstCh = chapters.length ? chapters[chapters.length - 1] : null;
    const latestCh = chapters.length ? chapters[0] : null;
    let bookmarked = isBookmarked(id);
    let ascending = false;
    let filterText = "";

    app.innerHTML = `
      <div class="series-hero">
        <img class="series-cover" src="${coverSrc(s.cover)}" alt="${escapeHtml(s.title)}" />
        <div class="series-info">
          <h1>${escapeHtml(s.title)}</h1>
          <div class="meta-pills">
            ${s.type ? `<span class="pill accent">${escapeHtml(s.type)}</span>` : ""}
            ${s.status ? `<span class="pill">${escapeHtml(s.status)}</span>` : ""}
            ${s.released ? `<span class="pill">${escapeHtml(s.released)}</span>` : ""}
            ${s.averageScore ? `<span class="pill">AniList score ${escapeHtml(s.averageScore)}%</span>` : ""}
            ${s.aniListChapters ? `<span class="pill">${escapeHtml(s.aniListChapters)} chapters</span>` : ""}
            ${(s.authors || []).map((a) => `<span class="pill">${escapeHtml(a)}</span>`).join("")}
            ${(s.tags || []).slice(0, 6).map((t) => `<span class="pill">${escapeHtml(t)}</span>`).join("")}
          </div>
          <p class="series-desc">${escapeHtml(s.description || "No description available.")}</p>
          <div class="series-actions">
            ${lastHist ? `<a class="btn btn-primary" href="#/read/${encodeURIComponent(id)}/${encodeURIComponent(seriesRef)}/${encodeURIComponent(lastHist.chapterId)}">Continue: ${escapeHtml(lastHist.chapterTitle)}</a>` : ""}
            ${firstCh ? `<a class="btn ${lastHist ? "" : "btn-primary"}" href="#/read/${encodeURIComponent(id)}/${encodeURIComponent(seriesRef)}/${encodeURIComponent(firstCh.id)}">Read First (${escapeHtml(firstCh.title)})</a>` : ""}
            ${latestCh ? `<a class="btn" href="#/read/${encodeURIComponent(id)}/${encodeURIComponent(seriesRef)}/${encodeURIComponent(latestCh.id)}">Latest (${escapeHtml(latestCh.title)})</a>` : ""}
            ${safeHttpsUrl(s.anilistUrl) ? `<a class="btn" href="${escapeHtml(safeHttpsUrl(s.anilistUrl))}" target="_blank" rel="noopener noreferrer">AniList details ↗</a>` : ""}
            <button id="bookmark-btn" class="btn">${bookmarked ? "★ In Library" : "☆ Add to Library"}</button>
          </div>
        </div>
      </div>

      ${!s.chapterSourceAvailable ? `<div class="empty-state">We couldn’t match this title to WeebCentral, so chapter pages aren’t available here yet.</div>` : ""}
      <section class="section-block">
        <div class="chapter-controls">
          <h2 class="section-title chapter-section-title">Chapters</h2>
          <div class="reader-group">
            <input id="ch-filter" class="filter-input" style="min-width:180px;" type="search" placeholder="Filter chapter..." />
            <button id="ch-sort-btn" class="btn">Sort: Newest ↓</button>
          </div>
        </div>
        <div id="chapter-list" class="chapter-list"></div>
      </section>
    `;

    document.getElementById("bookmark-btn").onclick = () => {
      bookmarked = toggleBookmark(s);
      document.getElementById("bookmark-btn").textContent = bookmarked ? "★ In Library" : "☆ Add to Library";
    };

    const drawChapters = () => {
      const listEl = document.getElementById("chapter-list");
      let items = ascending ? [...chapters].reverse() : [...chapters];
      if (filterText) {
        items = items.filter((c) => c.title.toLowerCase().includes(filterText));
      }
      listEl.innerHTML = items.map((c) => {
        const isLast = lastHist && lastHist.chapterId === c.id;
        const dateStr = c.date ? c.date.slice(0, 10) : "";
        return `
          <a class="chapter-item ${isLast ? "read" : ""}" href="#/read/${encodeURIComponent(id)}/${encodeURIComponent(seriesRef)}/${encodeURIComponent(c.id)}">
            <span class="chapter-name">${escapeHtml(c.title)} ${isLast ? "●" : ""}</span>
            <span class="chapter-date">${escapeHtml(dateStr)}</span>
          </a>
        `;
      }).join("");
    };

    document.getElementById("ch-filter").addEventListener("input", (e) => {
      filterText = e.target.value.trim().toLowerCase();
      drawChapters();
    });
    document.getElementById("ch-sort-btn").addEventListener("click", (e) => {
      ascending = !ascending;
      e.target.textContent = ascending ? "Sort: Oldest ↑" : "Sort: Newest ↓";
      drawChapters();
    });

    drawChapters();
  } catch (err) {
    app.innerHTML = `<div class="empty-state">Failed to load series: ${escapeHtml(err.message)}</div>`;
  }
}

async function renderReader(seriesId, slug, chapterId) {
  setActiveNav("");
  renderLoading("Loading chapter pages...");
  try {
    const [series, chData] = await Promise.all([
      fetchSeries(seriesId, slug),
      fetch(`/api/chapter?id=${encodeURIComponent(chapterId)}`).then((r) => r.json())
    ]);

    const chapters = series.chapters || [];
    const chIdx = chapters.findIndex((c) => c.id === chapterId);
    const currentCh = chIdx >= 0 ? chapters[chIdx] : { id: chapterId, title: "Chapter" };
    // chapters are newest-first, so prev chapter is chIdx + 1, next chapter is chIdx - 1
    const prevCh = chIdx >= 0 && chIdx + 1 < chapters.length ? chapters[chIdx + 1] : null;
    const nextCh = chIdx > 0 ? chapters[chIdx - 1] : null;
    const images = chData.images || [];

    recordHistory({
      seriesId,
      seriesSlug: series.weebcentralId || slug,
      title: series.title,
      cover: series.cover,
      chapterId,
      chapterTitle: currentCh.title
    });

    const settings = getSettings();
    let pageIdx = 0;

    app.innerHTML = `
      <div class="reader-shell">
        <div class="reader-toolbar">
          <div class="reader-group">
            <a class="btn" href="#/series/${encodeURIComponent(seriesId)}/${encodeURIComponent(series.weebcentralId || slug)}">← ${escapeHtml(series.title)}</a>
            <select id="reader-ch-select" class="filter-select">
              ${chapters.map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === chapterId ? "selected" : ""}>${escapeHtml(c.title)}</option>`).join("")}
            </select>
          </div>
          <div class="reader-group">
            <button id="prev-ch-btn" class="btn" ${!prevCh ? "disabled" : ""}>← Prev</button>
            <button id="next-ch-btn" class="btn btn-primary" ${!nextCh ? "disabled" : ""}>Next →</button>
            <select id="reader-mode-select" class="filter-select">
              <option value="strip" ${settings.mode === "strip" ? "selected" : ""}>Long Strip</option>
              <option value="paged" ${settings.mode === "paged" ? "selected" : ""}>Single Page</option>
            </select>
            <select id="reader-fit-select" class="filter-select">
              <option value="compact" ${settings.fit === "compact" ? "selected" : ""}>Compact</option>
              <option value="wide" ${settings.fit === "wide" ? "selected" : ""}>Wide</option>
              <option value="full" ${settings.fit === "full" ? "selected" : ""}>Full Width</option>
            </select>
            <button id="toggle-reader-bar-btn" type="button" class="btn" title="Hide toolbar (H)">Hide Bar</button>
          </div>
        </div>
        <button id="show-reader-bar-btn" type="button" class="reader-show-bar-btn" title="Show toolbar (H)">Show Bar (H)</button>

        <div id="reader-stage"></div>

        <div class="reader-footer">
          <button id="foot-prev-btn" class="btn" ${!prevCh ? "disabled" : ""}>← Previous Chapter</button>
          <a class="btn" href="#/series/${encodeURIComponent(seriesId)}/${encodeURIComponent(series.weebcentralId || slug)}">Chapter List</a>
          <button id="foot-next-btn" class="btn btn-primary" ${!nextCh ? "disabled" : ""}>Next Chapter →</button>
        </div>
      </div>
    `;

    const stage = document.getElementById("reader-stage");

    const goChapter = (target) => {
      if (!target) return;
      location.hash = `#/read/${encodeURIComponent(seriesId)}/${encodeURIComponent(slug)}/${encodeURIComponent(target.id)}`;
    };

    const drawStage = () => {
      if (!images.length) {
        stage.innerHTML = `<div class="empty-state">No pages found for this chapter.</div>`;
        return;
      }
      if (settings.mode === "strip") {
        stage.innerHTML = `
          <div class="reader-pages fit-${settings.fit}">
            ${images.map((src, i) => `<img class="reader-img" src="${proxyImg(src)}" alt="Page ${i + 1}" loading="${i < 3 ? "eager" : "lazy"}" />`).join("")}
          </div>
        `;
      } else {
        const src = images[pageIdx];
        // Preload next 2 pages
        [pageIdx + 1, pageIdx + 2].forEach((idx) => {
          if (idx < images.length) {
            const img = new Image();
            img.src = proxyImg(images[idx]);
          }
        });
        stage.innerHTML = `
          <div class="paged-stage">
            <img id="paged-img" src="${proxyImg(src)}" alt="Page ${pageIdx + 1}" />
            <div class="reader-group">
              <button id="p-prev" class="btn" ${pageIdx <= 0 && !prevCh ? "disabled" : ""}>← Prev Page</button>
              <span class="pill">Page ${pageIdx + 1} / ${images.length}</span>
              <button id="p-next" class="btn btn-primary">${pageIdx + 1 < images.length ? "Next Page →" : (nextCh ? "Next Chapter →" : "End")}</button>
            </div>
          </div>
        `;
        const stepPrev = () => {
          if (pageIdx > 0) { pageIdx--; drawStage(); window.scrollTo(0, 0); }
          else if (prevCh) goChapter(prevCh);
        };
        const stepNext = () => {
          if (pageIdx + 1 < images.length) { pageIdx++; drawStage(); window.scrollTo(0, 0); }
          else if (nextCh) goChapter(nextCh);
        };
        document.getElementById("p-prev").onclick = stepPrev;
        document.getElementById("p-next").onclick = stepNext;
        document.getElementById("paged-img").onclick = (e) => {
          const rect = e.target.getBoundingClientRect();
          if (e.clientX - rect.left < rect.width / 2) stepPrev();
          else stepNext();
        };
      }
    };

    document.getElementById("reader-ch-select").onchange = (e) => {
      location.hash = `#/read/${encodeURIComponent(seriesId)}/${encodeURIComponent(slug)}/${encodeURIComponent(e.target.value)}`;
    };
    document.getElementById("reader-mode-select").onchange = (e) => {
      settings.mode = e.target.value;
      saveSettings(settings);
      drawStage();
    };
    document.getElementById("reader-fit-select").onchange = (e) => {
      settings.fit = e.target.value;
      saveSettings(settings);
      drawStage();
    };
    const readerShell = document.querySelector(".reader-shell");
    const hideBarBtn = document.getElementById("toggle-reader-bar-btn");
    const showBarBtn = document.getElementById("show-reader-bar-btn");
    const toggleReaderBar = () => {
      if (readerShell) readerShell.classList.toggle("reader-bar-hidden");
    };
    if (hideBarBtn) hideBarBtn.onclick = toggleReaderBar;
    if (showBarBtn) showBarBtn.onclick = toggleReaderBar;

    document.getElementById("prev-ch-btn").onclick = () => goChapter(prevCh);
    document.getElementById("next-ch-btn").onclick = () => goChapter(nextCh);
    document.getElementById("foot-prev-btn").onclick = () => goChapter(prevCh);
    document.getElementById("foot-next-btn").onclick = () => goChapter(nextCh);

    window.onkeydown = (e) => {
      if (!location.hash.startsWith("#/read/")) return;
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;
      if (e.key === "h" || e.key === "H") {
        toggleReaderBar();
        return;
      }
      if (e.key === "ArrowRight") {
        if (settings.mode === "paged" && pageIdx + 1 < images.length) { pageIdx++; drawStage(); window.scrollTo(0, 0); }
        else if (nextCh) goChapter(nextCh);
      } else if (e.key === "ArrowLeft") {
        if (settings.mode === "paged" && pageIdx > 0) { pageIdx--; drawStage(); window.scrollTo(0, 0); }
        else if (prevCh) goChapter(prevCh);
      }
    };

    drawStage();
    window.scrollTo(0, 0);
  } catch (err) {
    app.innerHTML = `<div class="empty-state">Failed to load chapter: ${escapeHtml(err.message)}</div>`;
  }
}

function router() {
  const hash = location.hash || "#/";
  const [pathPart, queryPart] = hash.slice(1).split("?");
  const parts = pathPart.split("/").filter(Boolean);
  const params = new URLSearchParams(queryPart || "");

  if (parts.length === 0) {
    renderHome();
  } else if (parts[0] === "browse") {
    renderBrowse(params);
  } else if (parts[0] === "library") {
    renderLibrary();
  } else if (parts[0] === "profile") {
    const tab = params.get("tab") || "profile";
    const statusFilter = params.get("status") || "all";
    renderProfile(tab, statusFilter);
    if (params.get("mal") === "connected") {
      fetchMalStatus().then(async (s) => {
        if (s.connected) {
          await syncMalList({ notify: true });
          if (location.hash.startsWith("#/profile")) renderProfile(tab, statusFilter);
        }
      });
    }
  } else if (parts[0] === "about") {
    renderAboutPage();
  } else if (parts[0] === "login") {
    renderLoginPage(params);
  } else if (parts[0] === "dmca" || parts[0] === "terms") {
    renderLegalPage(parts[0]);
  } else if (parts[0] === "series" && parts[1]) {
    renderSeries(decodeURIComponent(parts[1]), decodeURIComponent(parts[2] || "series"));
  } else if (parts[0] === "read" && parts[1] && parts[3]) {
    renderReader(decodeURIComponent(parts[1]), decodeURIComponent(parts[2] || "series"), decodeURIComponent(parts[3]));
  } else {
    renderHome();
  }
}

applyWallpaper(getSavedWallpaper());
loadCustomWallpapers().then(() => {
  const saved = getSavedWallpaper();
  if (saved && saved.startsWith("custom-")) {
    applyWallpaper(saved);
    if (location.hash.startsWith("#/profile")) renderProfile("appearance");
  }
});
fetchMalStatus().then((s) => {
  if (s.connected && location.hash.startsWith("#/profile")) {
    renderProfile("profile");
  }
});
window.addEventListener("hashchange", router);
router();

// PWA: Service worker registration & Download app button
let deferredInstallPrompt = null;
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});
window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  showToast("MangaCosmic installed!");
});
const downloadAppBtn = document.getElementById("download-app-btn");
if (downloadAppBtn) {
  downloadAppBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    if (isStandalone) {
      showToast("MangaCosmic is already installed");
      return;
    }
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      try {
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          showToast("Installing MangaCosmic...");
        }
      } catch {}
      deferredInstallPrompt = null;
      return;
    }
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (isIos) {
      showToast("Tap Share -> Add to Home Screen to install");
    } else {
      showToast("Open browser menu -> Install MangaCosmic");
    }
  });
}

const randomMangaBtn = document.getElementById("random-manga-btn");
if (randomMangaBtn) {
  let randomMangaLoading = false;
  randomMangaBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    if (randomMangaLoading) return;
    randomMangaLoading = true;
    showToast("Finding a random manga...");
    try {
      const randomPage = Math.floor(Math.random() * 25) + 1;
      const result = await getAniListPageDirect({
        page: randomPage,
        perPage: 20,
        sort: ["POPULARITY_DESC"],
      });
      const items = Array.isArray(result?.items) ? result.items.filter((it) => it && it.id) : [];
      if (!items.length) {
        showToast("Couldn't find a random manga right now");
        return;
      }
      const pick = items[Math.floor(Math.random() * items.length)];
      location.hash = `#/series/${encodeURIComponent(pick.id)}/${encodeURIComponent(pick.slug || "series")}`;
    } catch {
      showToast("Couldn't load a random manga right now");
    } finally {
      randomMangaLoading = false;
    }
  });
}
