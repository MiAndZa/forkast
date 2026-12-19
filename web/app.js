(() => {
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, "").slice(0, 20);
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOST = "host:claude_browser";

/* ---------------- Dates ---------------- */
const pad = n => String(n).padStart(2, "0");
const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return x; }
function parseIso(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
const fmtShort = d => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });

/* ---------------- Ingredient parsing ---------------- */
const FRAC = { "¼": "1/4", "½": "1/2", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8", "⅕": "1/5" };
const UNITS = {
  tsp: ["tsp", "tsps", "teaspoon", "teaspoons", "tspn"], tbsp: ["tbsp", "tbsps", "tbs", "tbl", "tblsp", "tablespoon", "tablespoons"],
  cup: ["cup", "cups"], floz: ["fl oz", "fl. oz", "fluid ounce", "fluid ounces"], ml: ["ml", "milliliter", "milliliters", "millilitre", "millilitres"],
  l: ["l", "liter", "liters", "litre", "litres", "ltr"], pint: ["pint", "pints", "pt"], quart: ["quart", "quarts", "qt"],
  g: ["g", "gram", "grams", "gr", "grms"], kg: ["kg", "kgs", "kilogram", "kilograms", "kilo", "kilos"],
  oz: ["oz", "ounce", "ounces"], lb: ["lb", "lbs", "pound", "pounds"],
  clove: ["clove", "cloves"], can: ["can", "cans", "tin", "tins"], pinch: ["pinch", "pinches"], dash: ["dash", "dashes"],
  slice: ["slice", "slices"], bunch: ["bunch", "bunches"], sprig: ["sprig", "sprigs"], stick: ["stick", "sticks"],
  package: ["package", "packages", "pkg", "packet", "packets", "pack", "packs"], jar: ["jar", "jars"], head: ["head", "heads"],
  handful: ["handful", "handfuls"], bottle: ["bottle", "bottles"], bag: ["bag", "bags"], box: ["box", "boxes"], stalk: ["stalk", "stalks"], fillet: ["fillet", "fillets"]
};
const VOL = { tsp: 4.929, tbsp: 14.787, cup: 236.59, floz: 29.574, ml: 1, l: 1000, pint: 473.18, quart: 946.35 };
const MASS = { g: 1, kg: 1000, oz: 28.35, lb: 453.59 };
const ALIAS = {};
Object.entries(UNITS).forEach(([u, a]) => a.forEach(x => ALIAS[x] = u));
const unitRe = new RegExp("^(" + Object.keys(ALIAS).sort((a, b) => b.length - a.length).map(a => a.replace(/[.]/g, "\\.").replace(/ /g, "\\s+")).join("|") + ")\\.?(?=[\\s,)]|$)", "i");
const numPat = "(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?)";
const qtyRe = new RegExp("^" + numPat + "(?:\\s*(?:-|–|to)\\s*" + numPat + ")?");
function num(s) { s = s.trim(); if (s.includes(" ")) { const [w, f] = s.split(/\s+/); return Number(w) + num(f); } if (s.includes("/")) { const [a, b] = s.split("/").map(Number); return b ? a / b : 0; } return Number(s); }

function parseIngredient(raw) {
  let s = String(raw || "").trim();
  Object.entries(FRAC).forEach(([k, v]) => { s = s.split(k).join(" " + v); });
  s = s.replace(/^[\s•\-*–·]+/, "").replace(/\s+/g, " ").trim();
  s = s.replace(/^(\d+)\s+(\d+\/\d+)/, "$1 $2");
  let qty = null, unit = null, note = "";
  const m = s.match(qtyRe);
  if (m) { qty = num(m[2] || m[1]); s = s.slice(m[0].length).trim(); }
  if (s.startsWith("(")) { const end = s.indexOf(")"); if (end > 0) { note = s.slice(1, end); s = s.slice(end + 1).trim(); } }
  const u = s.match(unitRe);
  if (u && (qty !== null || /^(pinch|dash|handful|bunch)/i.test(u[1]))) { unit = ALIAS[u[1].toLowerCase().replace(/\s+/g, " ")] || null; s = s.slice(u[0].length).trim(); if (qty === null) qty = 1; }
  // A size can also follow the unit: "1 can (14 oz) diced tomatoes".
  if (!note && unit && s.startsWith("(")) { const end = s.indexOf(")"); if (end > 0) { note = s.slice(1, end); s = s.slice(end + 1).trim(); } }
  s = s.replace(/^of\s+/i, "").trim();
  return { raw: String(raw || "").trim(), qty, unit, name: s || String(raw || "").trim(), note };
}
// Containers whose size matters when shopping ("1 can (14 oz)" and "1 can (28 oz)" are different things to buy).
const CONTAINERS = new Set(["can", "jar", "package", "bottle", "bag", "box"]);
const SIZE_UNITS = { oz: "oz", ounce: "oz", ounces: "oz", g: "g", gram: "g", grams: "g", kg: "kg", ml: "ml", l: "l", lb: "lb", lbs: "lb", pound: "lb", pounds: "lb", "fl oz": "fl oz", "fluid ounce": "fl oz", "fluid ounces": "fl oz" };
// "14 oz", "14.5-ounce", "400g", "15 oz each" → "14 oz", "14.5 oz", "400 g", "15 oz"; anything else → "".
function containerSize(note) {
  const m = String(note || "").toLowerCase().match(/(\d+(?:\.\d+)?)\s*-?\s*(fl\.?\s*oz|fluid ounces?|ounces?|oz|grams?|g|kg|ml|l|lbs?|pounds?)\.?(?![a-z])/);
  return m ? `${m[1]} ${SIZE_UNITS[m[2].replace(/\.\s*/, " ").replace(/\s+/g, " ")] || m[2]}` : "";
}

const DROP = new Set("fresh freshly chopped diced minced sliced thinly thickly finely roughly coarsely grated shredded peeled seeded cored crushed large small medium extra virgin organic boneless skinless halved quartered cubed packed softened melted divided optional ripe trimmed rinsed drained cooked uncooked dry dried whole raw lean plus more about approx approximately good quality to taste for serving garnish".split(" "));
const SYN = { "scallion": "green onion", "spring onion": "green onion", "chilli": "chili", "chile": "chili", "chilli flake": "red pepper flake", "red chilli flake": "red pepper flake", "red chili flake": "red pepper flake", "crushed red pepper": "red pepper flake", "garlic clove": "garlic", "clove garlic": "garlic", "egg yolk": "egg yolk", "all purpose flour": "flour", "plain flour": "flour", "caster sugar": "sugar", "granulated sugar": "sugar", "white sugar": "sugar", "kosher salt": "salt", "sea salt": "salt", "black pepper": "pepper", "ground black pepper": "pepper", "olive oil": "olive oil", "chopped tomato": "canned tomato", "tinned tomato": "canned tomato", "coriander leaf": "cilantro", "parmigiano reggiano": "parmesan", "parmesan cheese": "parmesan" };
function singular(w) {
  if (w.length <= 3 || /ss$|us$|is$/.test(w)) return w;
  if (/(tomato|potato|mango|avocado)es$/.test(w)) return w.slice(0, -2);
  if (/ies$/.test(w)) return w.slice(0, -3) + "y";
  if (/(ch|sh|x)es$/.test(w)) return w.slice(0, -2);
  if (/oes$/.test(w)) return w.slice(0, -1);
  if (/s$/.test(w)) return w.slice(0, -1);
  return w;
}
// Like nameKey, but keeps descriptors ("diced", "crushed", "whole") and drops "can of" / "canned" wording.
function cannedKey(name) {
  const words = cleanName(name).toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/-/g, " ").split(/\s+/)
    .filter(w => w && !["of", "canned", "tinned", "can", "cans", "tin", "jar", "jarred"].includes(w));
  if (!words.length) return nameKey(name);
  words[words.length - 1] = singular(words[words.length - 1]);
  return words.join(" ");
}
function cleanName(name) {
  return String(name).replace(/\([^)]*\)/g, " ").split(",")[0].replace(/\b(to taste|for serving|for garnish|or more|as needed)\b.*$/i, "").replace(/\s+/g, " ").trim();
}
function nameKey(name) {
  let s = cleanName(name).toLowerCase().replace(/[^a-z\s-]/g, " ").replace(/-/g, " ");
  let words = s.split(/\s+/).filter(w => w && !DROP.has(w) && w !== "and" && w !== "or");
  if (!words.length) words = s.split(/\s+/).filter(Boolean);
  if (words.length) words[words.length - 1] = singular(words[words.length - 1]);
  let k = words.join(" ");
  if (SYN[k]) k = SYN[k];
  return k || s.trim();
}
const AISLES = [
  ["Produce", /\b(onion|garlic|shallot|tomato|potato|carrot|celery|lettuce|spinach|kale|arugula|cabbage|pepper(?! flake)|bell|chili|jalape|zucchini|squash|cucumber|broccoli|cauliflower|mushroom|lemon|lime|orange|apple|banana|berr|grape|avocado|cilantro|parsley|basil|mint|thyme|rosemary|dill|ginger|scallion|green onion|leek|corn|pea|bean sprout|eggplant|aubergine|herb|fruit|mango|pear|peach|radish|beet|sweet potato|asparagus|green bean|chive|lemongrass|bok choy|salad)\b/],
  ["Meat & seafood", /\b(chicken|beef|pork|lamb|turkey|bacon|sausage|ham|steak|mince|ground (beef|pork|turkey|chicken)|shrimp|prawn|salmon|tuna|cod|fish|crab|mussel|clam|scallop|anchov|chorizo|prosciutto|pancetta|veal|duck|thigh|breast|fillet)\b/],
  ["Dairy & eggs", /\b(milk|cream|butter|cheese|cheddar|mozzarella|parmesan|feta|ricotta|yogurt|yoghurt|egg|sour cream|creme|crème|ghee|half and half|buttermilk|mascarpone|gruyere|goat cheese)\b/],
  ["Bakery", /\b(bread|bun|roll|tortilla|pita|naan|baguette|croissant|bagel|brioche|wrap|flatbread|sourdough)\b/],
  ["Spices & seasonings", /\b(salt|pepper|cumin|paprika|oregano|cinnamon|nutmeg|turmeric|curry powder|garam|chili powder|cayenne|clove|bay leaf|seasoning|spice|coriander|cardamom|allspice|flake|vanilla|saffron|fennel seed|mustard seed|sesame seed|five spice)\b/],
  ["Pantry", /\b(flour|sugar|rice|pasta|spaghetti|penne|noodle|oil|vinegar|soy sauce|sauce|stock|broth|bean|lentil|chickpea|oat|honey|syrup|maple|baking|yeast|cornstarch|cocoa|chocolate|nut|almond|walnut|peanut|cashew|pecan|raisin|canned|paste|ketchup|mustard|mayo|mayonnaise|sriracha|tahini|coconut milk|breadcrumb|panko|quinoa|couscous|cracker|wine|jam|stock cube|bouillon|worcestershire|fish sauce|hoisin|miso|olive|caper)\b/],
  ["Frozen", /\b(frozen|ice cream)\b/]
];
function aisleFor(key) { if (/^(salt|pepper|salt pepper|pepper salt|peppercorn)$/.test(key)) return "Spices & seasonings"; if (/^canned /.test(key)) return "Pantry"; for (const [a, re] of AISLES) if (re.test(key)) return a; return "Other"; }
const AISLE_ORDER = ["Produce", "Meat & seafood", "Dairy & eggs", "Bakery", "Pantry", "Spices & seasonings", "Frozen", "Other", "Added by you"];

function fmtNum(n) {
  if (n >= 10) return String(Math.round(n));
  const whole = Math.floor(n + 1e-9), frac = n - whole;
  const opts = [[0, ""], [0.125, "1/8"], [0.25, "1/4"], [1 / 3, "1/3"], [0.5, "1/2"], [2 / 3, "2/3"], [0.75, "3/4"], [1, ""]];
  let best = opts[0];
  for (const o of opts) if (Math.abs(frac - o[0]) < Math.abs(frac - best[0])) best = o;
  const w = best[0] === 1 ? whole + 1 : whole;
  if (!best[1]) return String(w || (n > 0 ? "1/8" : "0"));
  return w ? `${w} ${best[1]}` : best[1];
}
function plural(u, n) {
  if (["g", "kg", "ml", "l", "oz", "lb", "tsp", "tbsp", "floz"].includes(u) || n <= 1) return u === "floz" ? "fl oz" : u;
  if (/(ch|sh|x)$/.test(u)) return u + "es";
  return u + "s";
}
function fmtVol(ml, metric) {
  if (metric) return ml < 1000 ? `${Math.round(ml / 5) * 5 || Math.round(ml)} ml` : `${(ml / 1000).toFixed(ml % 1000 ? 1 : 0)} l`;
  const tsp = ml / 4.929;
  if (tsp < 3) return `${fmtNum(tsp)} tsp`;
  if (tsp < 11.9) return `${fmtNum(tsp / 3)} tbsp`;
  const c = ml / 236.59; return `${fmtNum(c)} ${c > 1 ? "cups" : "cup"}`;
}
function fmtMass(g, metric) {
  if (metric) return g < 1000 ? `${Math.round(g)} g` : `${(g / 1000).toFixed(1).replace(/\.0$/, "")} kg`;
  const oz = g / 28.35; return oz < 15.95 ? `${fmtNum(oz)} oz` : `${fmtNum(oz / 16)} lb`;
}
function fmtQty(qty, unit) {
  if (qty == null) return "";
  return unit ? `${fmtNum(qty)} ${plural(unit, qty)}` : fmtNum(qty);
}

/* ---------------- State ---------------- */
const state = {
  recipes: new Map(), recipesLoaded: false,
  weekOf: isoDate(mondayOf(new Date())),
  plan: { slots: [] }, planLoaded: false,
  shop: { status: {}, extras: [] },
  shopFilter: "need",
  lib: { q: "", sort: "rating", min: 0, tag: "" },
  disc: { results: [], loading: false },
};
let unsubPlan = null, unsubShop = null;

/* ---------------- Storage ----------------
   A backend keeps docs by path ("recipes/<id>", "plans/<week>", "shopping/<week>") and image blobs by id:
   ready(), getAll(col) -> [[path, doc]], get(path), set(path, doc), del(path), putImage(blob) -> id, getImage(id), delImage(id).
   localBackend uses this browser's IndexedDB and is always the working copy; Google Drive sync (below) merges it with
   the copy in Drive. For that, every write also stamps "meta" (path -> {ts, deleted?}), so deletes survive as tombstones. */
function idbReq(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function txDone(t) { return new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); }); }
const localBackend = {
  label: "this browser", db: null,
  async ready() {
    if (this.db) return;
    const open = indexedDB.open("larder", 2);
    open.onupgradeneeded = () => { for (const s of ["docs", "images", "meta", "kv"]) if (!open.result.objectStoreNames.contains(s)) open.result.createObjectStore(s); };
    this.db = await idbReq(open);
  },
  os(name, mode = "readonly") { return this.db.transaction(name, mode).objectStore(name); },
  async getAll(col) {
    const os = this.os("docs"), range = IDBKeyRange.bound(col + "/", col + "/￿");
    const [keys, vals] = await Promise.all([idbReq(os.getAllKeys(range)), idbReq(os.getAll(range))]);
    return keys.map((k, i) => [k, vals[i]]);
  },
  async get(path) { return (await idbReq(this.os("docs").get(path))) ?? null; },
  async set(path, doc) { await this.write(path, doc, { ts: Date.now() }); sync.changed(); },
  async del(path) { await this.write(path, null, { ts: Date.now(), deleted: true }); sync.changed(); },
  async write(path, doc, meta) {
    const t = this.db.transaction(["docs", "meta"], "readwrite");
    if (doc) t.objectStore("docs").put(doc, path); else t.objectStore("docs").delete(path);
    t.objectStore("meta").put(meta, path);
    await txDone(t);
  },
  async putImage(blob, id = uid()) { await idbReq(this.os("images", "readwrite").put(blob, id)); return id; },
  async getImage(id) { return (await idbReq(this.os("images").get(id))) || null; },
  async delImage(id) { await idbReq(this.os("images", "readwrite").delete(id)); },
  // For sync: every doc as {ts, deleted?, data?}. Docs saved before meta existed count as their updatedAt.
  async snapshot() {
    const t = this.db.transaction(["docs", "meta"]), d = t.objectStore("docs"), m = t.objectStore("meta");
    const [dk, dv, mk, mv] = await Promise.all([idbReq(d.getAllKeys()), idbReq(d.getAll()), idbReq(m.getAllKeys()), idbReq(m.getAll())]);
    const out = {};
    mk.forEach((k, i) => { out[k] = mv[i].deleted ? { ts: mv[i].ts, deleted: true } : { ts: mv[i].ts }; });
    dk.forEach((k, i) => { out[k] = { ts: (out[k] && out[k].ts) || dv[i].updatedAt || 1, data: dv[i] }; });
    return out;
  },
  // Applies a doc from Drive unless this device changed it more recently (e.g. while the sync was running).
  async applyRemote(path, e) {
    const t = this.db.transaction(["docs", "meta"], "readwrite"), m = t.objectStore("meta");
    const cur = await idbReq(m.get(path));
    if (cur && cur.ts > e.ts) return false;
    if (e.deleted) t.objectStore("docs").delete(path); else t.objectStore("docs").put(e.data, path);
    m.put(e.deleted ? { ts: e.ts, deleted: true } : { ts: e.ts }, path);
    await txDone(t);
    return true;
  },
  async kvGet(k) { return (await idbReq(this.os("kv").get(k))) ?? null; },
  async kvSet(k, v) { await idbReq(this.os("kv", "readwrite").put(v, k)); },
};
const memoryBackend = {
  label: "memory only", docs: new Map(), imgs: new Map(),
  async ready() {},
  async getAll(col) { return [...this.docs].filter(([k]) => k.startsWith(col + "/")); },
  async get(path) { return this.docs.get(path) ?? null; },
  async set(path, doc) { this.docs.set(path, doc); },
  async del(path) { this.docs.delete(path); },
  async putImage(blob) { const id = uid(); this.imgs.set(id, blob); return id; },
  async getImage(id) { return this.imgs.get(id) || null; },
  async delImage(id) { this.imgs.delete(id); },
};
let backend = localBackend;

const watchers = new Set();
function loadWatch(w) {
  if (w.doc) return backend.get(w.doc).then(d => watchers.has(w) && w.cb(d)).catch(e => { console.warn(e); w.cb(null); });
  return backend.getAll(w.col).then(rows => watchers.has(w) && w.cb(rows.map(([k, v]) => ({ id: k.slice(w.col.length + 1), ...v }))))
    .catch(e => { console.warn(e); showStoreBanner("Couldn't load your saved recipes: " + (e.message || e)); w.cb([]); });
}
const store = {
  set(path, data) { return backend.set(path, data); },
  del(path) { return backend.del(path); },
  watchDoc(path, cb) { const w = { doc: path, cb }; watchers.add(w); loadWatch(w); return () => watchers.delete(w); },
  watchCol(col, cb) { const w = { col, cb }; watchers.add(w); loadWatch(w); return () => watchers.delete(w); },
  refresh() { watchers.forEach(loadWatch); },
};

/* Image blobs are shown through object URLs, loaded once per id. */
const imgUrls = new Map();
let imgRenderQueued = false;
function loadImages() {
  for (const r of state.recipes.values()) for (const id of r.imageIds || []) {
    if (imgUrls.has(id)) continue;
    imgUrls.set(id, "");
    backend.getImage(id).then(b => b || (backend === localBackend ? fetchDriveImage(id) : null)).then(b => {
      if (!b) { if (imgUrls.get(id) === "") imgUrls.delete(id); return; }
      imgUrls.set(id, URL.createObjectURL(b));
      if (!imgRenderQueued) { imgRenderQueued = true; setTimeout(() => { imgRenderQueued = false; renderAll(); }, 30); }
    }).catch(() => {});
  }
}

/* ---------------- Google Drive sync ----------------
   IndexedDB stays the working copy, so the app works offline; Drive holds a merged copy for the other devices.
   The "Forkast" folder in Drive (drive.file scope: the app sees only files it made) holds one file per photo and
   forkast-data.json = {format: "forkast-sync", version: 1, docs: {path: {ts, deleted?, data?}}, images: {imageId: {fileId, ts}}}.
   A sync downloads that file, keeps the newer side of every doc, uploads photos Drive lacks and writes the merge back.
   The merge is a union, so two devices syncing at once can't lose edits: whatever one overwrote in Drive is still local
   on the other and goes back up on its next sync. */
const GOOGLE_CLIENT_ID = "677487657676-bmoo7igdgk9eq0pr8dtq6nmpvh89gv8f.apps.googleusercontent.com"; // OAuth web client from Google Cloud; public by design, not a secret
const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const DRIVE = "https://www.googleapis.com/drive/v3/files", UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const TOMBSTONE_DAYS = 90;
const sync = {
  status: "off", // off | idle | syncing | offline | reconnect | error
  email: "", lastSync: 0, error: "", images: {},
  token: "", tokenExp: 0, timer: null, running: null, again: false, imgTried: new Set(), imgRetries: {}, imgError: "",
  changed() { scheduleSync(); },
};
const driveOn = () => !!GOOGLE_CLIENT_ID && backend === localBackend;
const hasToken = () => !!sync.token && Date.now() < sync.tokenExp - 60000;
function saveToken() { try { localStorage.setItem("forkast-drive-token", JSON.stringify({ t: sync.token, e: sync.tokenExp })); } catch {} }
function loadToken() { try { const j = JSON.parse(localStorage.getItem("forkast-drive-token")); if (j) { sync.token = j.t || ""; sync.tokenExp = j.e || 0; } } catch {} }

let gisLoading = null;
function loadGis() {
  return gisLoading ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = () => res(); s.onerror = () => { gisLoading = null; rej(new Error("Couldn't load Google sign-in. Check your connection.")); };
    document.head.appendChild(s);
  });
}
// Must run inside a click handler: Google opens its sign-in window from here.
function requestToken() {
  return new Promise((res, rej) => {
    google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: DRIVE_FILE_SCOPE + " openid email", login_hint: sync.email || undefined,
      callback: r => r.error ? rej(new Error(r.error_description || r.error)) : res(r),
      error_callback: e => rej(new Error(e && e.type === "popup_closed" ? "The Google sign-in window was closed." : e && e.type === "popup_failed_to_open" ? "Allow pop-ups for this site, then try again." : "Google sign-in failed.")),
    }).requestAccessToken({ prompt: sync.email ? "" : "consent" });
  });
}
async function connectDrive() {
  if (!window.google || !google.accounts || !google.accounts.oauth2) { loadGis().catch(() => {}); toast("Google sign-in is still loading. Try again in a moment."); return; }
  try {
    const r = await requestToken();
    if (!google.accounts.oauth2.hasGrantedAllScopes(r, DRIVE_FILE_SCOPE)) throw new Error("Forkast needs permission to keep its files in your Google Drive. Tick that box when Google asks.");
    sync.token = r.access_token; sync.tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000; saveToken();
    if (!sync.email) {
      const u = await (await gfetch("https://www.googleapis.com/oauth2/v3/userinfo")).json();
      sync.email = u.email || "your Google account";
      await localBackend.kvSet("drive", { ...((await localBackend.kvGet("drive")) || {}), email: sync.email });
    }
    await syncNow();
    if (sync.status === "idle") toast("Synced with Google Drive");
  } catch (e) { toast(e.message || "Couldn't connect to Google Drive"); }
  drawDriveBox();
}
async function disconnectDrive() {
  try { if (sync.token && window.google) google.accounts.oauth2.revoke(sync.token, () => {}); } catch {}
  Object.assign(sync, { email: "", token: "", tokenExp: 0, lastSync: 0, images: {}, error: "" });
  saveToken(); await localBackend.kvSet("drive", null);
  setSyncStatus("off"); drawDriveBox(); toast("Disconnected. Your data stays on this device and in Drive.");
}

async function gfetch(url, opts = {}) {
  if (!hasToken()) throw Object.assign(new Error("Google sign-in expired"), { code: "reconnect" });
  const res = await fetch(url, { ...opts, headers: { Authorization: "Bearer " + sync.token, ...(opts.headers || {}) } });
  if (res.status === 401) { sync.token = ""; saveToken(); throw Object.assign(new Error("Google sign-in expired"), { code: "reconnect" }); }
  if (!res.ok) {
    let msg = String(res.status); try { msg = (await res.json()).error.message || msg; } catch {}
    throw Object.assign(new Error("Google Drive: " + msg), { status: res.status });
  }
  return res;
}
async function driveFind(name, parent, folder) {
  const q = [`name = '${name}'`, "trashed = false", parent && `'${parent}' in parents`, folder && "mimeType = 'application/vnd.google-apps.folder'"].filter(Boolean).join(" and ");
  const j = await (await gfetch(`${DRIVE}?q=${encodeURIComponent(q)}&spaces=drive&fields=files(id)&pageSize=1`)).json();
  return j.files && j.files[0] ? j.files[0].id : null;
}
async function driveCreate(meta, body) {
  if (body == null) return (await (await gfetch(`${DRIVE}?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(meta) })).json()).id;
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify(meta)], { type: "application/json" }));
  fd.append("file", body instanceof Blob ? body : new Blob([body], { type: meta.mimeType || "application/json" }));
  return (await (await gfetch(`${UPLOAD}?uploadType=multipart&fields=id`, { method: "POST", body: fd })).json()).id;
}
async function driveDelete(id) { try { await gfetch(`${DRIVE}/${id}`, { method: "DELETE" }); } catch (e) { if (e.status !== 404) throw e; } }

async function runSync() {
  const st = (await localBackend.kvGet("drive")) || { email: sync.email };
  if (!st.folderId) st.folderId = (await driveFind("Forkast", null, true)) || (await driveCreate({ name: "Forkast", mimeType: "application/vnd.google-apps.folder" }));
  if (!st.fileId) st.fileId = await driveFind("forkast-data.json", st.folderId);
  let remote = { docs: {}, images: {} }, raw = "";
  if (st.fileId) {
    try { raw = await (await gfetch(`${DRIVE}/${st.fileId}?alt=media`)).text(); const j = JSON.parse(raw); if (j && j.format === "forkast-sync") remote = { docs: j.docs || {}, images: j.images || {} }; }
    catch (e) {
      if (e.status !== 404) { if (e instanceof SyntaxError) raw = ""; else throw e; }
      // The file or folder was deleted in Drive: forget both and start a fresh copy there.
      else if (!st.retried) { await localBackend.kvSet("drive", { email: st.email, retried: true }); return runSync(); }
    }
  }
  delete st.retried;
  // Merge: newer timestamp wins per doc; old tombstones are dropped.
  const local = await localBackend.snapshot(), merged = {}, cutoff = Date.now() - TOMBSTONE_DAYS * 864e5;
  let pulled = 0;
  for (const path of new Set([...Object.keys(local), ...Object.keys(remote.docs)])) {
    const l = local[path], r = remote.docs[path];
    const win = r && (!l || r.ts > l.ts) ? r : l;
    if (win === r && (!l || !!l.deleted !== !!r.deleted || JSON.stringify(l.data) !== JSON.stringify(r.data))) { if (await localBackend.applyRemote(path, r)) pulled++; }
    if (!(win.deleted && win.ts < cutoff)) merged[path] = win;
  }
  // Photos: upload the ones Drive lacks; remove ones no recipe has used for a day.
  const images = { ...remote.images }, used = new Set();
  for (const e of Object.values(merged)) if (!e.deleted && e.data && Array.isArray(e.data.imageIds)) e.data.imageIds.forEach(id => used.add(id));
  for (const id of used) {
    if (images[id]) continue;
    const blob = await localBackend.getImage(id); if (!blob) continue;
    images[id] = { fileId: await driveCreate({ name: id + ".jpg", parents: [st.folderId], mimeType: blob.type || "image/jpeg" }, blob), ts: Date.now() };
  }
  for (const [id, im] of Object.entries(images)) if (!used.has(id) && Date.now() - (im.ts || 0) > 864e5) { await driveDelete(im.fileId); delete images[id]; }
  const out = JSON.stringify({ format: "forkast-sync", version: 1, docs: merged, images });
  if (out !== raw) {
    if (st.fileId) await gfetch(`${UPLOAD}/${st.fileId}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: out });
    else st.fileId = await driveCreate({ name: "forkast-data.json", parents: [st.folderId], mimeType: "application/json" }, out);
  }
  st.lastSync = Date.now(); st.images = images;
  await localBackend.kvSet("drive", st);
  Object.assign(sync, { lastSync: st.lastSync, images, error: "" });
  sync.imgTried.clear();
  // Photos this device still lacks get another try now that the list of Drive photos is fresh.
  for (const [id, u] of imgUrls) if (!u) imgUrls.delete(id);
  if (pulled) store.refresh(); else renderAll();
}
async function fetchDriveImage(id) {
  const im = sync.images[id];
  if (!im || !hasToken() || sync.imgTried.has(id)) return null;
  sync.imgTried.add(id);
  try { const b = await (await gfetch(`${DRIVE}/${im.fileId}?alt=media`)).blob(); await localBackend.putImage(b, id); return b; }
  catch (e) {
    console.warn(e); sync.imgError = e.message || String(e);
    // Try again shortly, up to three times, instead of waiting for the next sync.
    const n = (sync.imgRetries[id] || 0) + 1; sync.imgRetries[id] = n;
    if (n <= 3) setTimeout(() => { sync.imgTried.delete(id); renderAll(); }, 15000 * n);
    return null;
  }
}
// For "Your data": how many recipe photos exist, are on this device and are listed in Drive.
async function photoStatus() {
  const ids = new Set(); for (const r of state.recipes.values()) (r.imageIds || []).forEach(id => ids.add(id));
  let here = 0; for (const id of ids) if (await backend.getImage(id).catch(() => null)) here++;
  const inDrive = [...ids].filter(id => sync.images[id]).length;
  const web = [...state.recipes.values()].filter(r => !(r.imageIds || []).length && (r.thumbUrl || r.thumbData)).length;
  return `Photos: ${ids.size} saved with recipes, ${here} on this device${sync.email ? `, ${inDrive} in Drive` : ""}. ${web} more recipe${web === 1 ? "" : "s"} show a photo from the web.${sync.imgError ? ` Last photo download error: ${sync.imgError}` : ""}`;
}
function scheduleSync(delay = 2500) { if (!sync.email || !driveOn()) return; clearTimeout(sync.timer); sync.timer = setTimeout(syncNow, delay); }
function syncNow() {
  if (!sync.email || !driveOn()) return Promise.resolve();
  if (sync.running) { sync.again = true; return sync.running; }
  if (navigator.onLine === false) { setSyncStatus("offline"); return Promise.resolve(); }
  if (!hasToken()) { setSyncStatus("reconnect"); return Promise.resolve(); }
  setSyncStatus("syncing");
  sync.running = runSync().then(() => setSyncStatus("idle")).catch(e => {
    console.warn(e);
    if (e.code === "reconnect") setSyncStatus("reconnect"); else { sync.error = e.message || String(e); setSyncStatus("error"); }
  }).finally(() => { sync.running = null; if (sync.again) { sync.again = false; scheduleSync(300); } });
  return sync.running;
}
function agoText(t) {
  if (!t) return "never"; const s = (Date.now() - t) / 1000;
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t).toLocaleDateString();
}
const SYNC_LABEL = { idle: "Synced", syncing: "Syncing…", offline: "Offline", reconnect: "Reconnect Drive", error: "Sync problem" };
function setSyncStatus(s) {
  sync.status = s;
  const b = $("#syncBtn");
  b.hidden = s === "off";
  b.dataset.state = s;
  b.textContent = SYNC_LABEL[s] || "";
  b.title = s === "idle" ? `Synced with Google Drive ${agoText(sync.lastSync)}` : s === "error" ? sync.error : s === "reconnect" ? "Sign in to Google again to keep syncing" : "";
  drawDriveBox();
}
function drawDriveBox() {
  const box = $("#driveBox"); if (!box) return;
  if (!GOOGLE_CLIENT_ID) { box.innerHTML = `<span class="hint">Google Drive sync isn't set up in this copy of Forkast yet.</span>`; return; }
  if (backend !== localBackend) { box.innerHTML = `<span class="hint">This browser can't save data, so sync is off.</span>`; return; }
  if (!sync.email) {
    box.innerHTML = `<div><button class="btn primary" type="button" id="driveConnect">Connect Google Drive</button></div>
      <span class="hint">Keeps your recipes, plans and shopping lists in a Forkast folder in your Google Drive, so every device you sign in on shares them. Forkast can only see the files it creates. <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a></span>`;
    return;
  }
  const s = sync.status;
  box.innerHTML = `<div>Connected to <b>${esc(sync.email)}</b>. ${s === "syncing" ? "Syncing now…" : s === "error" ? `<span class="status err" style="display:inline">Last sync failed: ${esc(sync.error)}</span>` : s === "reconnect" ? "Google sign-in has expired." : s === "offline" ? "You're offline; changes sync when you reconnect." : `Last synced ${agoText(sync.lastSync)}.`}</div>
    <div class="row">${s === "reconnect" ? `<button class="btn primary" type="button" id="driveConnect">Reconnect</button>` : `<button class="btn" type="button" id="driveSync" ${s === "syncing" ? "disabled" : ""}>Sync now</button>`}<button class="btn ghost danger" type="button" id="driveOff">Disconnect</button></div>`;
}
async function startSync() {
  if (!driveOn()) return;
  loadToken();
  const st = await localBackend.kvGet("drive");
  if (st && st.email) Object.assign(sync, { email: st.email, lastSync: st.lastSync || 0, images: st.images || {} });
  loadGis().catch(() => {});
  if (sync.email) syncNow();
  setInterval(() => { if (document.visibilityState === "visible") scheduleSync(0); }, 5 * 60 * 1000);
  window.addEventListener("online", () => scheduleSync(0));
}

function showStoreBanner(msg) { const b = $("#storeBanner"); b.textContent = msg; b.hidden = false; }

/* ---------------- Toast & helpers ---------------- */
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }
function hueOf(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
function initials(t) { return String(t || "?").split(/\s+/).filter(w => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "?"; }
function allImgs(r) { const a = (r.imageIds || []).map(id => imgUrls.get(id)).filter(Boolean); if (!a.length && (r.thumbData || r.thumbUrl)) a.push(r.thumbData || r.thumbUrl); return a; }
function imgSrc(r) { return allImgs(r)[0] || null; }
function domainOf(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } }
function starsHtml(val, id, cls = "") {
  if (cls.includes("ro")) { let o = `<span class="stars ro" aria-label="${val || 0} of 5 stars">`; for (let i = 1; i <= 5; i++) o += `<span class="${i <= (val || 0) ? "on" : ""}">★</span>`; return o + "</span>"; }
  let h = `<span class="stars ${cls}" role="group" aria-label="Rating">`;
  for (let i = 1; i <= 5; i++) h += `<button type="button" class="${i <= (val || 0) ? "on" : ""}" data-rate="${i}" data-id="${esc(id || "")}" aria-label="${i} star${i > 1 ? "s" : ""}">★</button>`;
  return h + "</span>";
}
function thumbHtml(r, cls = "thumb") {
  const src = imgSrc(r);
  return `<button type="button" class="${cls}" style="--h:${hueOf(r.title)}" data-open="${esc(r.id)}" aria-label="Open ${esc(r.title)}">${src ? `<img src="${esc(src)}" alt="" loading="lazy">` : `<span class="ini">${esc(initials(r.title))}</span>`}</button>`;
}
function recipeIngredients(r) { return (r.ingredients || []).map(x => typeof x === "string" ? parseIngredient(x) : x); }

/* ---------------- Recipes data ops ---------------- */
async function saveRecipe(r) {
  r.updatedAt = Date.now();
  if (!r.createdAt) r.createdAt = Date.now();
  state.recipes.set(r.id, r); renderAll();
  try { await store.set("recipes/" + r.id, stripId(r)); } catch (e) { toast("Couldn't save: " + (e.message || e.code)); }
}
function stripId(r) { const { id, ...rest } = r; return JSON.parse(JSON.stringify(rest)); }
async function rateRecipe(id, n) {
  const r = state.recipes.get(id); if (!r) return;
  r.rating = r.rating === n ? 0 : n;
  await saveRecipe(r);
}
async function deleteRecipe(id) {
  const r = state.recipes.get(id);
  state.recipes.delete(id);
  if (state.plan.slots.some(s => s.recipeId === id)) { state.plan.slots = state.plan.slots.filter(s => s.recipeId !== id); savePlan(); }
  renderAll();
  try { await store.del("recipes/" + id); } catch (e) { toast("Couldn't delete: " + (e.message || e.code)); }
  if (r && r.imageIds) for (const a of r.imageIds) { backend.delImage(a).catch(() => {}); if (imgUrls.get(a)) URL.revokeObjectURL(imgUrls.get(a)); imgUrls.delete(a); }
}

/* ---------------- Plan & shopping ops ---------------- */
let planTimer, shopTimer, planDirty = false, shopDirty = false;
function savePlan() {
  clearTimeout(planTimer); planDirty = true;
  const wk = state.weekOf, data = JSON.parse(JSON.stringify({ weekOf: wk, slots: state.plan.slots }));
  planTimer = setTimeout(() => store.set("plans/" + wk, data).catch(e => toast("Couldn't save plan: " + (e.message || e.code))).finally(() => { planDirty = false; }), 350);
}
function saveShop() {
  clearTimeout(shopTimer); shopDirty = true;
  const wk = state.weekOf, data = JSON.parse(JSON.stringify({ weekOf: wk, status: state.shop.status, extras: state.shop.extras }));
  shopTimer = setTimeout(() => store.set("shopping/" + wk, data).catch(e => toast("Couldn't save list: " + (e.message || e.code))).finally(() => { shopDirty = false; }), 350);
}
function addToPlan(recipeId, day) {
  const r = state.recipes.get(recipeId); if (!r) return;
  state.plan.slots.push({ id: uid(), recipeId, day, servings: r.servings || 4 });
  savePlan();
  r.timesPlanned = (r.timesPlanned || 0) + 1; r.lastPlanned = state.weekOf; saveRecipe(r);
  renderAll();
  toast(`Added ${r.title} to ${DAYS[day]}`);
}
function watchWeek() {
  unsubPlan && unsubPlan(); unsubShop && unsubShop();
  state.planLoaded = false; state.plan = { slots: [] }; state.shop = { status: {}, extras: [] };
  const wk = state.weekOf;
  unsubPlan = store.watchDoc("plans/" + wk, d => { if (wk !== state.weekOf || planDirty) return; state.plan = { slots: (d && d.slots) || [] }; state.planLoaded = true; renderAll(); });
  unsubShop = store.watchDoc("shopping/" + wk, d => { if (wk !== state.weekOf || shopDirty) return; state.shop = { status: (d && d.status) || {}, extras: (d && d.extras) || [] }; renderAll(); });
  renderAll();
}

function buildShopping() {
  const map = new Map();
  for (const slot of state.plan.slots) {
    const r = state.recipes.get(slot.recipeId); if (!r) continue;
    const factor = r.servings ? (slot.servings || r.servings) / r.servings : 1;
    for (const ing of recipeIngredients(r)) {
      let key = nameKey(ing.name); if (!key) continue;
      // Canned and jarred goods keep words like "diced" and "crushed": those are different products on the shelf.
      if (["can", "jar"].includes(ing.unit)) key = "canned " + cannedKey(ing.name);
      let e = map.get(key);
      if (!e) { e = { key, name: cleanName(ing.name).toLowerCase() || key, vol: 0, volMetric: true, mass: 0, massMetric: true, units: {}, none: false, sources: new Set(), aisle: aisleFor(key) }; map.set(key, e); }
      e.sources.add(r.title);
      if (ing.qty == null) { e.none = true; continue; }
      const q = ing.qty * factor;
      if (ing.unit && VOL[ing.unit]) { e.vol += q * VOL[ing.unit]; if (!["ml", "l"].includes(ing.unit)) e.volMetric = false; }
      else if (ing.unit && MASS[ing.unit]) { e.mass += q * MASS[ing.unit]; if (!["g", "kg"].includes(ing.unit)) e.massMetric = false; }
      else {
        // A container's size travels with it, so cans of different sizes stay separate lines: "can|14 oz".
        const size = CONTAINERS.has(ing.unit) ? containerSize(ing.note) : "";
        const u = (ing.unit || "") + (size ? "|" + size : "");
        e.units[u] = (e.units[u] || 0) + q;
      }
    }
  }
  const items = [...map.values()].map(e => {
    const parts = [];
    if (e.mass) parts.push(fmtMass(e.mass, e.massMetric));
    if (e.vol) parts.push(fmtVol(e.vol, e.volMetric));
    for (const [uk, q] of Object.entries(e.units)) {
      const [u, size] = uk.split("|");
      parts.push(u ? `${fmtNum(q)} ${plural(u, q)}${size ? ` (${size})` : ""}` : fmtNum(Math.ceil(q * 4) / 4));
    }
    return { key: e.key, name: e.name, qty: parts.join(" + "), sources: [...e.sources], aisle: e.aisle, manual: false };
  });
  for (const x of state.shop.extras) items.push({ key: "x_" + x.id, id: x.id, name: x.name, qty: x.qty || "", sources: [], aisle: "Added by you", manual: true });
  for (const it of items) it.status = state.shop.status[it.key] || "need";
  return items;
}

/* ---------------- Rendering ---------------- */
function currentView() { const h = location.hash.replace("#", ""); return ["plan", "shopping", "recipes", "discover"].includes(h) ? h : "plan"; }
function renderAll() {
  loadImages();
  const v = currentView();
  $$("nav.tabs a").forEach(a => a.setAttribute("aria-current", a.dataset.view === v ? "page" : "false"));
  ["plan", "shopping", "recipes", "discover"].forEach(x => $("#view-" + x).hidden = x !== v);
  const items = buildShopping();
  const need = items.filter(i => i.status === "need").length;
  $("#tabShopCount").textContent = need ? need : "";
  if (v === "plan") renderPlan(items);
  if (v === "shopping") renderShop(items);
  if (v === "recipes") renderLib();
  if (v === "discover") renderDisc();
}

function renderPlan(items) {
  const start = parseIso(state.weekOf), end = addDays(start, 6);
  const isThis = state.weekOf === isoDate(mondayOf(new Date()));
  $("#weekTitle").textContent = isThis ? "This week" : (start < new Date() ? "Past week" : "Upcoming week");
  $("#weekLbl").textContent = `${fmtShort(start)} – ${fmtShort(end)}`;
  $("#thisWeek").hidden = isThis;
  const todayIso = isoDate(new Date());
  let h = "";
  for (let d = 0; d < 7; d++) {
    const date = addDays(start, d);
    const slots = state.plan.slots.filter(s => s.day === d);
    h += `<div class="day ${isoDate(date) === todayIso ? "today" : ""}"><div class="day-h"><b>${DAYS[d]}</b><span>${fmtShort(date)}</span></div>`;
    for (const s of slots) {
      const r = state.recipes.get(s.recipeId);
      const title = r ? r.title : "Recipe removed";
      h += `<div class="meal"><div class="t" data-open="${esc(s.recipeId)}">${esc(title)}</div>
        <div class="ctl"><button class="icon-btn" data-serv="${s.id}" data-delta="-1" aria-label="Fewer servings">−</button><span class="mono">${s.servings || "–"}</span><button class="icon-btn" data-serv="${s.id}" data-delta="1" aria-label="More servings">+</button><span>servings</span>
        <button class="icon-btn sp" data-unslot="${s.id}" aria-label="Remove ${esc(title)} from ${DAYS[d]}">×</button></div></div>`;
    }
    h += `<button class="add-meal" type="button" data-addday="${d}">+ Add meal</button></div>`;
  }
  $("#week").innerHTML = h;
  const need = items.filter(i => i.status === "need").length, have = items.filter(i => i.status === "have").length;
  $("#planSummary").innerHTML = `
    <div><div class="k">Meals planned</div><div class="v mono">${state.plan.slots.length}</div></div>
    <div><div class="k">To buy</div><div class="v mono">${need}</div></div>
    <div><div class="k">Already have</div><div class="v mono">${have}</div></div>
    <div class="sp row">${state.plan.slots.length ? `<span id="clearWrap"><button class="btn sm ghost danger" type="button" id="clearWeek">Clear week</button></span>` : ""}<a class="btn primary" href="#shopping">Open shopping list</a></div>`;
}

function renderShop(items) {
  if (IS_IOS && currentView() === "shopping") shopPdfPrep(); // so Print can open the share sheet straight from the tap
  const start = parseIso(state.weekOf);
  const counts = { need: 0, have: 0, got: 0 };
  items.forEach(i => counts[i.status]++);
  $("#shopSub").textContent = items.length ? `Week of ${fmtShort(start)} · ${state.plan.slots.length} meals · ${counts.got} in cart` : `Week of ${fmtShort(start)}`;
  $("#nNeed").textContent = counts.need + counts.got; $("#nHave").textContent = counts.have; $("#nAll").textContent = items.length;
  $$("#shopSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.f === state.shopFilter));
  const f = state.shopFilter;
  const shown = items.filter(i => f === "all" || (f === "need" ? i.status !== "have" : i.status === "have"));
  if (!items.length) {
    $("#shopBody").innerHTML = `<div class="empty"><h2>Nothing on the list yet</h2><p>Add meals to this week's plan and their ingredients show up here, grouped by aisle. You can also add one-off items above.</p><div class="row"><a class="btn primary" href="#plan">Plan meals</a></div></div>`;
    return;
  }
  if (!shown.length) {
    $("#shopBody").innerHTML = `<div class="empty"><h2>${f === "have" ? "Nothing marked as on hand" : "All covered"}</h2><p>${f === "have" ? "Tap “Have it” on any item you already have at home and it moves here." : "Everything on the list is marked as already at home."}</p></div>`;
    return;
  }
  const groups = {};
  shown.forEach(i => (groups[i.aisle] ||= []).push(i));
  let h = `<div class="aisles">`;
  for (const a of AISLE_ORDER) {
    const g = groups[a]; if (!g) continue;
    g.sort((x, y) => (x.status === "got") - (y.status === "got") || x.name.localeCompare(y.name));
    h += `<div class="aisle"><h3>${esc(a)}</h3>`;
    for (const i of g) {
      const cid = "c_" + hueOf(i.key) + "_" + i.key.replace(/[^a-z0-9]/gi, "");
      h += `<div class="item ${i.status}">
        <input type="checkbox" id="${esc(cid)}" data-got="${esc(i.key)}" ${i.status === "got" ? "checked" : ""} ${i.status === "have" ? "disabled" : ""} aria-label="In cart: ${esc(i.name)}">
        <label for="${esc(cid)}" style="min-width:0"><div><span class="q">${esc(i.qty)}</span><span class="nm">${esc(i.name)}</span></div>${i.sources.length ? `<div class="src">for ${esc(i.sources.join(", "))}</div>` : ""}</label>
        <span class="row" style="gap:4px;flex-wrap:nowrap">${i.manual ? `<button class="icon-btn" data-rmx="${esc(i.id)}" aria-label="Remove ${esc(i.name)}">×</button>` : ""}<button type="button" class="pill ${i.status === "have" ? "have" : ""}" data-have="${esc(i.key)}">${i.status === "have" ? "Have it ✓" : "Have it"}</button></span>
      </div>`;
    }
    h += `</div>`;
  }
  $("#shopBody").innerHTML = h + `</div>`;
}

function filteredRecipes() {
  const { q, sort, min, tag } = state.lib;
  const ql = q.trim().toLowerCase();
  let list = [...state.recipes.values()];
  if (ql) list = list.filter(r => (r.title + " " + (r.tags || []).join(" ") + " " + (r.ingredients || []).map(x => typeof x === "string" ? x : x.raw).join(" ")).toLowerCase().includes(ql));
  if (min) list = list.filter(r => (r.rating || 0) >= min);
  if (tag) list = list.filter(r => (r.tags || []).includes(tag));
  const by = { rating: (a, b) => (b.rating || 0) - (a.rating || 0) || (b.createdAt || 0) - (a.createdAt || 0), recent: (a, b) => (b.createdAt || 0) - (a.createdAt || 0), cooked: (a, b) => (b.timesCooked || 0) - (a.timesCooked || 0) || (b.rating || 0) - (a.rating || 0), az: (a, b) => a.title.localeCompare(b.title) };
  return list.sort(by[sort] || by.rating);
}
function renderLib() {
  const all = [...state.recipes.values()];
  const rated = all.filter(r => r.rating).length;
  $("#libSub").textContent = all.length ? `${all.length} recipe${all.length > 1 ? "s" : ""} · ${rated} rated` : "";
  const tags = {}; all.forEach(r => (r.tags || []).forEach(t => tags[t] = (tags[t] || 0) + 1));
  const tl = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 16);
  $("#libTags").innerHTML = tl.length ? `<button class="chip" type="button" data-tag="" aria-pressed="${!state.lib.tag}">All</button>` + tl.map(([t]) => `<button class="chip" type="button" data-tag="${esc(t)}" aria-pressed="${state.lib.tag === t}">${esc(t)}</button>`).join("") : "";
  if (!state.recipesLoaded) { $("#libBody").innerHTML = `<div class="status"><span class="spin"></span>Loading your recipes…</div>`; return; }
  if (!all.length) {
    $("#libBody").innerHTML = `<div class="empty"><h2>Your recipe box is empty</h2><p>Paste a recipe from a website, type one in, or import the recipes you saved in Forkast on claude.ai. Or browse the open recipe database in Discover.</p><div class="row"><button class="btn primary" type="button" data-addmode="paste">Paste a recipe</button><button class="btn" type="button" data-addmode="manual">Type it in</button><button class="btn" type="button" data-addmode="import">Import</button><a class="btn ghost" href="#discover">Discover</a></div></div>`;
    return;
  }
  const list = filteredRecipes();
  if (!list.length) { $("#libBody").innerHTML = `<div class="empty"><h2>No matches</h2><p>Try a different search or rating filter.</p></div>`; return; }
  $("#libBody").innerHTML = `<div class="grid">` + list.map(cardHtml).join("") + `</div>`;
}
function cardHtml(r) {
  const meta = [];
  if (r.totalTime) meta.push(esc(r.totalTime));
  if (r.servings) meta.push(`serves ${r.servings}`);
  if (r.sourceUrl) meta.push(esc(domainOf(r.sourceUrl)));
  else if (r.source === "photo") meta.push("from photo");
  if (r.timesCooked) meta.push(`cooked ${r.timesCooked}×`);
  const ex = (r.tags || []).includes("example");
  return `<article class="card">${thumbHtml(r)}<div class="body">
    ${ex ? `<span class="tag ex">Example recipe</span>` : (r.tags && r.tags[0] ? `<span class="tag">${esc(r.tags[0])}</span>` : "")}
    <div class="ttl" data-open="${esc(r.id)}">${esc(r.title)}</div>
    <div class="meta">${meta.map(m => `<span>${m}</span>`).join("")}</div>
    <div class="foot">${starsHtml(r.rating, r.id)}<button class="btn sm sp" type="button" data-planpick="${esc(r.id)}">Add to week</button></div>
  </div></article>`;
}

/* ---------------- Modals ---------------- */
const overlay = $("#overlay");
let modalCleanup = null;
function openModal(html, opts = {}) {
  closeModal();
  overlay.innerHTML = `<div class="modal ${opts.narrow ? "narrow" : ""}" role="dialog" aria-modal="true">${html}</div>`;
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  const f = overlay.querySelector("[autofocus], input, textarea, button.primary");
  setTimeout(() => f && f.focus(), 30);
  return overlay.firstElementChild;
}
function closeModal() {
  if (modalCleanup) { try { modalCleanup(); } catch {} modalCleanup = null; }
  overlay.hidden = true; overlay.innerHTML = ""; document.body.style.overflow = "";
}
overlay.addEventListener("mousedown", e => { if (e.target === overlay) closeModal(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") { if (!$("#lightbox").hidden) $("#lightbox").hidden = true; else if (!overlay.hidden) closeModal(); } });
$("#lightbox").addEventListener("click", () => $("#lightbox").hidden = true);
const closeBtn = `<button class="icon-btn" type="button" data-close aria-label="Close">×</button>`;

function openPicker(day) {
  const m = openModal(`<div class="m-head"><h2>Add a meal to ${DAYS[day]}</h2>${closeBtn}</div>
    <div class="m-body"><input type="search" id="pickQ" placeholder="Search your recipes" aria-label="Search your recipes" autofocus><div class="pick-list" id="pickList"></div>
    <div class="row muted" style="font-size:13px">Not in your box yet? <button class="btn sm" type="button" data-addmode="paste">Paste a recipe</button><button class="btn sm" type="button" data-addmode="manual">Type it in</button><a class="btn sm ghost" href="#discover" data-close>Discover</a></div></div>`, { narrow: true });
  const draw = () => {
    const q = $("#pickQ", m).value.toLowerCase();
    const list = [...state.recipes.values()].filter(r => !q || r.title.toLowerCase().includes(q)).sort((a, b) => (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title));
    $("#pickList", m).innerHTML = list.length ? list.map(r => {
      const src = imgSrc(r);
      return `<button class="pick" type="button" data-pickadd="${esc(r.id)}" data-day="${day}"><span class="mini" style="--h:${hueOf(r.title)}">${src ? `<img src="${esc(src)}" alt="">` : esc(initials(r.title))}</span><span class="nm">${esc(r.title)}</span><span class="sp">${starsHtml(r.rating, "", "ro")}</span></button>`;
    }).join("") : `<div class="muted" style="padding:12px">${state.recipes.size ? "No matching recipes." : "Your recipe box is empty. Add a recipe first."}</div>`;
  };
  $("#pickQ", m).addEventListener("input", draw); draw();
}
function openDayPick(recipeId) {
  const r = state.recipes.get(recipeId); if (!r) return;
  const start = parseIso(state.weekOf);
  openModal(`<div class="m-head"><h2>Add “${esc(r.title)}” to…</h2>${closeBtn}</div>
    <div class="m-body"><div class="muted" style="font-size:13px">Week of ${fmtShort(start)}</div><div class="day-pick">${DAYS.map((d, i) => `<button type="button" data-dayadd="${i}" data-rid="${esc(recipeId)}">${d}<br><span class="mono muted" style="font-size:11px">${addDays(start, i).getDate()}</span></button>`).join("")}</div></div>`, { narrow: true });
}

function openDetail(id) {
  const r = state.recipes.get(id); if (!r) return;
  const imgs = allImgs(r);
  const ings = recipeIngredients(r);
  const m = openModal(`<div class="m-head"><h2>${esc(r.title)}</h2>${closeBtn}</div>
    <div class="m-body">
      ${imgs.length ? `<img class="hero-img" src="${esc(imgs[0])}" alt="" data-zoom="${esc(imgs[0])}" style="cursor:zoom-in">` : ""}
      ${imgs.length > 1 ? `<div class="gallery">${imgs.slice(1).map(s => `<img src="${esc(s)}" alt="" data-zoom="${esc(s)}">`).join("")}</div>` : ""}
      <div class="det-meta">${starsHtml(r.rating, r.id, "lg")}
        ${r.servings ? `<span>Serves <b class="mono">${r.servings}</b></span>` : ""}${r.totalTime ? `<span>${esc(r.totalTime)}</span>` : ""}
        ${r.timesCooked ? `<span>Cooked ${r.timesCooked}×</span>` : ""}
        ${r.sourceUrl ? `<a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(domainOf(r.sourceUrl) || "Source")} ↗</a>` : ""}</div>
      ${(r.tags || []).length ? `<div class="chips">${r.tags.map(t => `<span class="chip">${esc(t)}</span>`).join("")}</div>` : ""}
      <div class="cols">
        <div><h3 class="sec">Ingredients</h3><ul class="ing">${ings.map(i => `<li>${i.qty != null ? `<span class="q">${esc(fmtQty(i.qty, i.unit))}</span>${esc(i.note ? `(${i.note}) ` : "")}${esc(i.name)}` : esc(i.raw)}</li>`).join("") || `<li class="muted">No ingredients listed</li>`}</ul></div>
        <div><h3 class="sec">Method</h3>${(r.steps || []).length ? `<ol class="steps">${r.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>` : `<p class="muted">No steps saved.</p>`}
        ${r.notes ? `<h3 class="sec" style="margin-top:18px">Notes</h3><p style="white-space:pre-wrap;margin:0">${esc(r.notes)}</p>` : ""}</div>
      </div>
    </div>
    <div class="m-foot"><span id="delWrap" style="margin-right:auto"><button class="btn ghost danger" type="button" id="delBtn">Delete</button></span>
      <button class="btn" type="button" id="printBtn">Print</button>
      <button class="btn" type="button" id="cookedBtn">Cooked it</button>
      <button class="btn" type="button" id="editBtn">Edit</button>
      <button class="btn primary" type="button" data-planpick="${esc(r.id)}">Add to week</button></div>`);
  preparePrint(recipePrintHtml(r));
  // iPhone and iPad print through a PDF; get it ready now so the share sheet can open straight from the tap.
  const pdfPrep = IS_IOS ? pdfJob(Promise.all([loadJsPdf(), photoForPdf(imgs[0])])) : null;
  $("#printBtn", m).onclick = e => {
    if (!IS_IOS) return printNow(r.title, async () => {
      const [J, photo] = await Promise.all([loadJsPdf(), photoForPdf(imgs[0])]);
      return recipePdf(J, state.recipes.get(id) || r, photo);
    });
    whenPdfReady(e.currentTarget, pdfPrep, ([J, photo]) => sharePdf(recipePdf(J, state.recipes.get(id) || r, photo), r.title));
  };
  $("#editBtn", m).onclick = () => openEditor(r);
  $("#cookedBtn", m).onclick = () => { r.timesCooked = (r.timesCooked || 0) + 1; r.lastCooked = Date.now(); saveRecipe(r); toast(`Logged: cooked ${r.timesCooked}×`); openDetail(id); };
  $("#delBtn", m).onclick = () => {
    $("#delWrap", m).innerHTML = `<span class="confirm">Delete this recipe? <button class="btn sm danger" type="button" id="delYes">Delete</button><button class="btn sm ghost" type="button" id="delNo">Keep</button></span>`;
    $("#delYes", m).onclick = () => { deleteRecipe(id); closeModal(); toast("Recipe deleted"); };
    $("#delNo", m).onclick = () => openDetail(id);
  };
}

/* ---------- Printing ----------
   #printArea holds a plain layout of what to print; the print styles hide everything else. It's filled ahead of time
   where there are photos (when a recipe opens), so they've loaded by the time Print is tapped, and window.print() runs
   straight from the tap, which iOS Safari requires. */
function preparePrint(html) {
  let a = $("#printArea");
  if (!a) { a = document.createElement("div"); a.id = "printArea"; document.body.appendChild(a); }
  a.innerHTML = html;
}
// makePdf: () => Promise<Blob>, offered as a download if no print dialog opens (some Android browsers and home-screen
// apps ignore window.print()). A dialog that opens fires beforeprint, so its absence after a moment means nothing happened.
function printNow(title, makePdf) {
  const prev = document.title;
  document.title = title; // becomes the file name when saving as PDF
  document.body.classList.add("printing");
  let opened = false;
  const mark = () => { opened = true; };
  const done = () => { document.body.classList.remove("printing"); document.title = prev; window.removeEventListener("afterprint", done); };
  window.addEventListener("beforeprint", mark);
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(() => {
    window.removeEventListener("beforeprint", mark);
    if (opened || !makePdf) return;
    done();
    offerPdf(title, makePdf);
  }, 1500);
}
function offerPdf(title, makePdf) {
  const m = openModal(`<div class="m-head"><h2>Print “${esc(title)}”</h2>${closeBtn}</div>
    <div class="m-body"><p style="margin:0">This browser didn't open a print window. Download the printout as a PDF instead, then open it and print from there.</p><div class="status" id="pdfStatus"></div></div>
    <div class="m-foot"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="pdfGo">Download PDF</button></div>`, { narrow: true });
  $("#pdfGo", m).onclick = async () => {
    const st = $("#pdfStatus", m); st.className = "status"; st.innerHTML = `<span class="spin"></span>Making the PDF…`;
    try {
      const blob = await makePdf(), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = title.replace(/[\\/:*?"<>|]+/g, "").slice(0, 80) + ".pdf";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      closeModal(); toast("PDF downloaded");
    } catch (e) { st.className = "status err"; st.textContent = e.message || "Couldn't make the PDF"; }
  };
}
function recipePrintHtml(r) {
  const img = allImgs(r)[0];
  const meta = [r.servings && `Serves ${r.servings}`, r.totalTime, r.sourceUrl && domainOf(r.sourceUrl)].filter(Boolean).map(esc).join(" · ");
  return `<article class="p-recipe">
    ${img ? `<img class="p-photo" src="${esc(img)}" alt="">` : ""}
    <h1>${esc(r.title)}</h1>${meta ? `<p class="p-meta">${meta}</p>` : ""}
    <h2>Ingredients</h2><ul class="p-ing">${(r.ingredients || []).map(x => `<li>${esc(typeof x === "string" ? x : x.raw)}</li>`).join("")}</ul>
    ${(r.steps || []).length ? `<h2>Method</h2><ol class="p-steps">${r.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
    ${r.notes ? `<h2>Notes</h2><p class="p-notes">${esc(r.notes)}</p>` : ""}
    ${r.sourceUrl ? `<p class="p-src">${esc(r.sourceUrl)}</p>` : ""}
  </article>`;
}
function shopPrintHtml(items) {
  const groups = {}; items.forEach(i => (groups[i.aisle] ||= []).push(i));
  return `<article class="p-shop"><h1>Shopping list</h1><p class="p-meta">Week of ${esc(fmtShort(parseIso(state.weekOf)))} · ${items.length} item${items.length === 1 ? "" : "s"}</p>
    <div class="p-cols">${AISLE_ORDER.filter(a => groups[a]).map(a => `<section><h2>${esc(a)}</h2><ul class="p-check">${groups[a].map(i => `<li>${i.qty ? `<b>${esc(i.qty)}</b> ` : ""}${esc(i.name)}</li>`).join("")}</ul></section>`).join("")}</div></article>`;
}

/* On iPhone and iPad, window.print() does nothing in a home-screen app, which has no Share button to fall back on either.
   There Print makes a PDF with jsPDF (loaded from jsDelivr ahead of time) and opens the share sheet, which has Print,
   Save to Files and so on. The share sheet only opens from a tap, so the PDF is built synchronously inside it. */
let pdfLoading = null;
function loadJsPdf() {
  return pdfLoading ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js";
    s.onload = () => res(window.jspdf.jsPDF); s.onerror = () => { pdfLoading = null; rej(new Error("Couldn't load the printout maker. Check your internet connection.")); };
    document.head.appendChild(s);
  });
}
// A recipe photo as a JPEG data URL for the PDF, or null (a photo from another site can't be read, so it's left out).
async function photoForPdf(src) {
  if (!src) return null;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.85), w: c.width, h: c.height };
  } catch { return null; }
}
// Getting a PDF ready (loading jsPDF, reading the photo), with its result kept so a later tap can use it at once.
function pdfJob(promise) {
  const job = { done: false, value: null, error: null };
  job.promise = promise.then(v => { job.done = true; job.value = v; return v; }, e => { job.error = e; throw e; });
  job.promise.catch(() => {});
  return job;
}
// Runs make(value) straight from the tap when the job is done; otherwise waits, then asks for another tap.
function whenPdfReady(btn, job, make) {
  if (job.done) { try { make(job.value); } catch (e) { toast("Couldn't make the printout: " + (e.message || e)); } return; }
  const label = btn.textContent;
  btn.disabled = true; btn.textContent = "Preparing…";
  job.promise.then(() => toast("Printout ready. Tap Print again."), e => toast(e.message || "Couldn't make the printout"))
    .finally(() => { btn.disabled = false; btn.textContent = label; });
}
let shopPdfJob = null;
const shopPdfPrep = () => (!shopPdfJob || shopPdfJob.error ? (shopPdfJob = pdfJob(loadJsPdf())) : shopPdfJob);
function sharePdf(blob, name) {
  const file = new File([blob], name.replace(/[\\/:*?"<>|]+/g, "").slice(0, 80) + ".pdf", { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file] }).catch(e => { if (e.name !== "AbortError") window.open(URL.createObjectURL(blob), "_blank"); });
  } else window.open(URL.createObjectURL(blob), "_blank");
}
// The PDF's standard font only has Western European characters, so swap or drop the rest.
const PDF_FRAC = { "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8", "⅕": "1/5", "⅙": "1/6" };
const PDF_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const pdfSafe = s => String(s ?? "").replace(/[⅓⅔⅛⅜⅝⅞⅕⅙]/g, c => PDF_FRAC[c]).replace(/[⁄∕]/g, "/").replace(/[‐-‒]/g, "-")
  .replace(/[^\t\n\x20-\x7E\xA0-\xFF]/g, c => PDF_EXTRA.includes(c) ? c : "");
// A Letter-size page writer: text that wraps and flows onto new pages.
function pdfWriter(J) {
  const doc = new J({ unit: "pt", format: "letter" }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 50;
  const p = { doc, W, M, y: M };
  p.font = (size, bold, gray = 0) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(gray); return size * 1.32; };
  p.room = h => { if (p.y + h > H - M) { doc.addPage(); p.y = M; } };
  // Wrapped text at x; `lead` (a bullet, number or checkbox) is drawn beside the first line.
  p.text = (s, { size = 11, bold = false, gray = 0, x = M, w = W - M - x, gap = 4, lead = null } = {}) => {
    const lh = p.font(size, bold, gray);
    doc.splitTextToSize(pdfSafe(s), w).forEach((line, i) => {
      p.room(lh);
      if (i === 0 && lead) lead(p.y + size * 0.85);
      doc.text(line, x, p.y + size * 0.85); p.y += lh;
    });
    p.y += gap;
  };
  p.heading = s => { p.y += 8; p.room(40); p.text(s, { size: 13, bold: true, gap: 2 }); doc.setDrawColor(150); doc.line(M, p.y, W - M, p.y); p.y += 8; };
  return p;
}
function recipePdf(J, r, photo) {
  const p = pdfWriter(J), { doc, W, M } = p;
  let textW = W - 2 * M, photoBottom = 0;
  if (photo) {
    const pw = 180, ph = Math.min(pw * photo.h / photo.w, 220);
    doc.addImage(photo.data, "JPEG", W - M - pw, M, pw, ph);
    photoBottom = M + ph; textW -= pw + 18;
  }
  p.text(r.title, { size: 22, bold: true, w: textW });
  const meta = [r.servings && `Serves ${r.servings}`, r.totalTime, r.sourceUrl && domainOf(r.sourceUrl)].filter(Boolean).join(" · ");
  if (meta) p.text(meta, { size: 10, gray: 90, w: textW });
  p.y = Math.max(p.y, photoBottom + 6);
  p.heading("Ingredients");
  for (const x of r.ingredients || []) p.text(typeof x === "string" ? x : x.raw, { x: M + 14, lead: y => doc.text("•", M + 2, y) });
  if ((r.steps || []).length) {
    p.heading("Method");
    r.steps.forEach((s, i) => p.text(s, { x: M + 20, gap: 7, lead: y => doc.text(i + 1 + ".", M, y) }));
  }
  if (r.notes) { p.heading("Notes"); p.text(r.notes); }
  if (r.sourceUrl) { p.y += 10; p.text(r.sourceUrl, { size: 8, gray: 110 }); }
  return doc.output("blob");
}
function shopPdf(J, items) {
  const p = pdfWriter(J), { doc, M } = p, groups = {};
  items.forEach(i => (groups[i.aisle] ||= []).push(i));
  p.text("Shopping list", { size: 22, bold: true });
  p.text(`Week of ${fmtShort(parseIso(state.weekOf))} · ${items.length} item${items.length === 1 ? "" : "s"}`, { size: 10, gray: 90 });
  for (const a of AISLE_ORDER.filter(a => groups[a])) {
    p.heading(a);
    for (const i of groups[a]) p.text((i.qty ? i.qty + "  " : "") + i.name, { x: M + 18, gap: 5, lead: y => { doc.setDrawColor(0); doc.rect(M + 1, y - 9, 10, 10); } });
  }
  return doc.output("blob");
}

/* ---------- Add recipe flow ---------- */
let pendingImages = []; // {blob, url}
function clearPending() { pendingImages.forEach(p => URL.revokeObjectURL(p.url)); pendingImages = []; }

async function resizeImage(file, max = 1600, q = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(b => res(b || file), "image/jpeg", q));
  } catch { return file; } finally { URL.revokeObjectURL(url); }
}
async function blobToDataUrl(blob) { return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); }); }
async function dataUrlToBlob(u) { return (await fetch(u)).blob(); }

/* Handwritten recipes and pages no reader can open read best with Claude, in the claude.ai version of Forkast; recipes come across through Export / Import. */
const ARTIFACT_URL = "https://claude.ai/artifact/MAHqYJJTxErbmnriGsY1MN";
const aiTip = `<div class="banner" style="margin:0"><span>Need Claude to read a tricky photo or page? Open <a href="${ARTIFACT_URL}" target="_blank" rel="noopener">Forkast on claude.ai ↗</a>, add it there, tap <b>Export</b>, then bring it in with <b>Import</b> here.</span></div>`;

function addModalShell(mode) {
  return openModal(`<div class="m-head"><h2>Add a recipe</h2>${closeBtn}</div>
    <div class="tabs2" role="tablist">
      <button role="tab" type="button" data-amode="link" aria-selected="${mode === "link"}">Link</button>
      <button role="tab" type="button" data-amode="paste" aria-selected="${mode === "paste"}">Paste</button>
      <button role="tab" type="button" data-amode="manual" aria-selected="false">Type</button>
      <button role="tab" type="button" data-amode="photo" aria-selected="${mode === "photo"}">Photo</button>
      <button role="tab" type="button" data-amode="import" aria-selected="${mode === "import"}">Import</button>
    </div><div class="m-body" id="addBody"></div><div class="m-foot" id="addFoot"></div>`);
}
function openAdd(mode = "link", url = "") {
  if (mode === "manual") { clearPending(); return openEditor(null); }
  if (!["link", "paste", "photo", "import"].includes(mode)) mode = "link";
  const m = addModalShell(mode);
  ({ link: drawLinkAdd, paste: drawPasteAdd, photo: drawPhotoAdd, import: drawImportAdd })[mode](m, url);
}

function drawLinkAdd(m, url = "") {
  const body = $("#addBody", m), foot = $("#addFoot", m);
  const canPaste = !!(navigator.clipboard && navigator.clipboard.readText);
  body.innerHTML = `
    <div class="field"><label for="linkUrl">Recipe link</label>
      <div style="display:flex;gap:8px"><input type="url" id="linkUrl" inputmode="url" autocomplete="off" placeholder="https://www.example.com/best-chili" value="${esc(url)}" style="flex:1;min-width:0">${canPaste ? `<button class="btn" type="button" id="linkPaste">Paste</button>` : ""}</div>
      <span class="hint">Forkast reads the recipe from the page. You check everything before saving.</span></div>
    <div class="status" id="linkStatus"></div>
    <details class="muted" style="font-size:14px"><summary>Add straight from a recipe page</summary>
      <p>These send the recipe from the page you have open, so they also work on sites that block readers, like Allrecipes.</p>
      <p><b>iPhone or iPad</b> (Shortcuts app): tap <b>+</b> to make a shortcut named <b>Add to Forkast</b>. Its only action is <b>Run JavaScript on Web Page</b>, running on the <b>Shortcut Input</b>: replace its code with the script below. Don't add Open URLs; the script opens Forkast itself. In the shortcut's settings, turn on <b>Show in Share Sheet</b>. On a recipe page in Safari, tap Share → Add to Forkast, and that tab turns into Forkast with the recipe ready to save.
      <span style="display:flex;gap:8px;margin-top:6px"><button class="btn sm" type="button" id="copyShortcut">Copy script</button></span></p>
      <p><b>Computer</b> (Chrome, Edge or Firefox):</p>${bookmarkHelp(false)}
      <p><b>Android:</b> with Forkast installed, tap <b>Share</b> on a recipe page in Chrome and pick <b>Forkast</b>. For sites that block readers, set up the bookmark (Chrome):</p>${bookmarkHelp(true)}
      <p>On iPhone and on computers, recipes sent this way open in the browser. Connect Google Drive there too, and they sync to your Forkast app.</p>
    </details>${aiTip}`;
  foot.innerHTML = `<button class="btn primary" type="button" id="linkGo">Read recipe</button>`;
  const inp = $("#linkUrl", m), st = $("#linkStatus", m), btn = $("#linkGo", m);
  $("#copyShortcut", m).onclick = async e => {
    try { await navigator.clipboard.writeText(SHORTCUT_JS); toast("Script copied"); }
    catch { e.target.parentElement.innerHTML = `<textarea rows="4" readonly style="width:100%">${esc(SHORTCUT_JS)}</textarea>`; }
  };
  if ($("#linkPaste", m)) $("#linkPaste", m).onclick = async () => {
    try { const t = await navigator.clipboard.readText(); const u = findUrl(t); inp.value = u || t.trim(); if (u) go(); } catch { inp.focus(); }
  };
  const go = async () => {
    $("#linkHelp", m)?.remove();
    const u = findUrl(inp.value);
    if (!u) { st.className = "status err"; st.textContent = "Enter a web link that starts with https://"; inp.focus(); return; }
    inp.value = u; btn.disabled = true;
    try {
      const r = await readRecipeLink(u, t => { st.className = "status"; st.innerHTML = `<span class="spin"></span>${esc(t)}`; });
      if (overlay.firstElementChild !== m) return;
      openEditor(r, true);
    } catch (e) {
      st.className = "status err"; st.textContent = e.message || "Couldn't read that page."; btn.disabled = false;
      // On a computer or Android, put the bookmark right under the error instead of inside the collapsed help.
      if (!IS_IOS && e.blocked) st.insertAdjacentHTML("afterend", `<div id="linkHelp" style="font-size:14px"><div style="margin-top:4px">To add it from the page, set up the <b>Add to Forkast</b> bookmark once${IS_ANDROID ? " in Chrome" : ""}:</div>${bookmarkHelp()}</div>`);
    }
  };
  btn.onclick = go;
  inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  if (url) go(); else setTimeout(() => inp.focus(), 40);
}

function drawPasteAdd(m) {
  const body = $("#addBody", m), foot = $("#addFoot", m);
  body.innerHTML = `
    <div class="field"><label for="pasteTxt">Recipe text</label><textarea id="pasteTxt" rows="10" placeholder="Paste a recipe copied from a website, email, note or photo: the title, ingredients and steps."></textarea>
    <span class="hint">Forkast splits it into title, ingredients and steps. You check everything before saving.</span></div>
    <div class="field"><label for="pasteUrl">Source link (optional)</label><input type="url" id="pasteUrl" placeholder="https://"></div>
    <div class="status" id="pasteStatus"></div>${aiTip}`;
  foot.innerHTML = `<button class="btn primary" type="button" id="pasteGo">Continue</button>`;
  setTimeout(() => $("#pasteTxt", m)?.focus(), 40);
  $("#pasteGo", m).onclick = () => {
    const txt = $("#pasteTxt", m).value.trim(), url = $("#pasteUrl", m).value.trim();
    if (!txt) { const st = $("#pasteStatus", m); st.className = "status err"; st.textContent = "Paste the recipe text first."; return; }
    const exp = parseExport(txt);
    if (exp) { runImport(exp, $("#pasteStatus", m)); return; }
    if (/^\S+$/.test(txt) && findUrl(txt)) { drawLinkAdd(addModalShell("link"), findUrl(txt)); return; }
    openEditor({ ...parseRecipeText(txt), source: url ? "link" : "manual", sourceUrl: url }, true);
  };
}

const BULLET = /^[•\-*–·▢□☐◦]\s*/;
const H_ING = /^(ingredients?|you(?:'|’)ll need|you will need|what you(?:'|’)ll need|what you need)\b\s*:?$/i;
const H_STEP = /^(instructions?|directions?|method|steps|preparation|how to make(?: it)?)\b\s*:?$/i;
const H_NOTE = /^((?:recipe |cook'?s )?notes?|tips?)\b\s*:?$/i;
const stripStepNo = s => s.replace(/^\s*(step\s*)?\d+[.):\s-]+/i, "").trim();
// "2", "1 1/2", "½ cup", "200 g": just an amount, maybe with a unit, and nothing to buy.
function isAmountOnly(l) {
  const m = l.match(/^([\d¼½¾⅓⅔⅛⅜⅝⅞⅕]+(?:[\s./-]*[\d¼½¾⅓⅔⅛⅜⅝⅞⅕]+)*)\s*([a-z. ]*)$/i);
  return !!m && l.length <= 14 && (!m[2].trim() || !!ALIAS[m[2].trim().toLowerCase().replace(/\.$/, "")]);
}
const openParen = s => (s.match(/\(/g) || []).length > (s.match(/\)/g) || []).length;
function parseRecipeText(text) {
  const out = { title: "", servings: null, totalTime: "", ingredients: [], steps: [], tags: [], notes: "" };
  const intro = [], notes = [];
  let sec = "intro", newStep = false, heldQty = "";
  // Text copied out of a photo or a narrow page: re-join words split by a hyphen at the end of a line.
  const lines = String(text).replace(/\r/g, "").replace(/([a-z])-\n\s*([a-z])/g, "$1$2").split("\n");
  for (let l of lines) {
    l = l.replace(/\s+/g, " ").replace(/^#+\s*/, "").trim();
    if (!l) continue;
    if (H_ING.test(l)) { sec = "ing"; continue; }
    if (H_STEP.test(l)) { sec = "step"; continue; }
    if (H_NOTE.test(l)) { sec = "note"; continue; }
    const sv = l.match(/^(?:serves|servings|yield|yields|makes)\s*:?\s*(\d+)/i);
    if (sv && !out.servings) { out.servings = +sv[1]; continue; }
    const tm = l.match(/^total(?: time)?\s*:?\s*(.+)$/i);
    if (tm && !out.totalTime) { out.totalTime = tm[1]; continue; }
    // A page number on its own line. (In the ingredients a lone number is an amount; in the steps, a step number.)
    if ((sec === "intro" || sec === "note") && /^(page\s*)?\d{1,3}$/i.test(l)) continue;
    if (sec === "intro") intro.push(l);
    else if (sec === "ing") {
      if (/:$/.test(l)) continue;
      l = l.replace(BULLET, "");
      // An amount on its own line ("2", "1 1/2 cups") belongs to the next line, as in a two-column ingredient table.
      if (isAmountOnly(l)) { heldQty = heldQty ? heldQty + " " + l : l; continue; }
      if (heldQty) { if (!/^[\d¼½¾⅓⅔⅛⅜⅝⅞⅕]/.test(l)) l = heldQty + " " + l; heldQty = ""; }
      // A wrapped line continues the previous ingredient when that one clearly isn't finished.
      const prev = out.ingredients.length - 1;
      if (prev >= 0 && !/^[\d¼½¾⅓⅔⅛⅜⅝⅞⅕(]/.test(l) && (/[,(–-]$|\b(and|or|of|to|plus|with|into|for|in)$/i.test(out.ingredients[prev]) || openParen(out.ingredients[prev])))
        out.ingredients[prev] += " " + l;
      else out.ingredients.push(l);
    }
    else if (sec === "step") {
      if (/^(step\s*)?\d+[.):]?$/i.test(l)) { newStep = true; continue; }
      // Lines wrapped by a photo or a narrow page continue the previous step until it ends a sentence.
      // A number starts a new step when it's written "3." / "3)" / "Step 3", or is plainly the next one; "30 minutes" isn't.
      const prev = out.steps.length - 1, nm = l.match(/^\s*(step\s*)?(\d+)\s*([.):-])?\s/i);
      const numbered = !!nm && (!!nm[1] || !!nm[3] || (+nm[2] === out.steps.length + 1 && (prev < 0 || /[.!?)]$/.test(out.steps[prev]))));
      const marked = numbered || BULLET.test(l), s = numbered ? stripStepNo(l) : l.replace(BULLET, "").trim();
      if (!s) continue;
      if (prev >= 0 && !marked && !newStep && !/[.!?:)]$/.test(out.steps[prev])) out.steps[prev] += " " + s; else out.steps.push(s);
      newStep = false;
    }
    else notes.push(l);
  }
  out.title = intro.shift() || "";
  if (!out.ingredients.length && !out.steps.length) {
    // No headings: short or quantity-first lines are ingredients, sentences are steps.
    for (const l of intro) {
      const b = l.replace(BULLET, "");
      if (BULLET.test(l) || /^[\d¼½¾⅓⅔⅛⅜⅝⅞⅕]/.test(b) && !/^\d+[.)]\s/.test(b) || (b.length < 60 && !/[.!]$/.test(b))) out.ingredients.push(b);
      else out.steps.push(stripStepNo(b));
    }
  } else if (intro.length) notes.unshift(intro.join(" ").slice(0, 1000));
  out.notes = notes.join("\n");
  return out;
}

/* ---------------- Reading a recipe from a web link ----------------
   A static site can't load other sites' pages itself, so pages come through a reader:
   your own Google Apps Script (READER_URL, see reader/Code.gs), then Jina's free reader (r.jina.ai).
   Most recipe sites include schema.org Recipe data, which is used first; otherwise the page text goes through parseRecipeText.
   Sites that block readers (the Allrecipes family answers 402) can still be sent from the user's own browser:
   grabRecipe runs on the open page (as a bookmarklet, or in an iOS shortcut) and opens Forkast with #s=<packed> (after #,
   so the server never sees it; GitHub Pages refuses long addresses): base64url of
   {u: page URL, r: the Recipe's fields that ldToRecipe reads, photo?: a JPEG data URL}. The photo is copied there because
   sites behind bot protection (the Allrecipes family) refuse their images to devices that haven't visited them. */
const APP_VERSION = "2026-12-19"; // shown in Your data, so it's clear which version a device is running
const READER_URL ="https://script.google.com/macros/s/AKfycbyEtetYVZt1pvPZHAuPhFbTM0xK7G4DYrYEVoHMXnVkk_mL31vyaE0zM6y8FFOU9o7LvA/exec";
const JINA = "https://r.jina.ai/";
const SHARE_BASE = new URL("./", location.href).href;
// Runs on the recipe page, not in Forkast: its source is copied into the bookmarklet and the iOS shortcut, so it
// must be self-contained, and use semicolons and no line comments (the bookmarklet is squeezed onto one line).
function grabRecipe(base, done) {
  var find = function (n) {
    if (!n || typeof n != "object") return null;
    if (Array.isArray(n)) { for (var i = 0; i < n.length; i++) { var x = find(n[i]); if (x) return x; } return null; }
    if ([].concat(n["@type"] || []).some(function (t) { return /Recipe$/.test(t); })) return n;
    return find(n["@graph"]) || find(n.mainEntity);
  };
  var r = null;
  document.querySelectorAll('script[type="application/ld+json"]').forEach(function (s) { try { r = r || find(JSON.parse(s.textContent)); } catch (e) {} });
  var p = { u: location.href }, sent = false;
  var go = function () {
    if (sent) return;
    sent = true;
    done(base + "#s=" + btoa(unescape(encodeURIComponent(JSON.stringify(p)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
  };
  if (!r) return go();
  var steps = [], add = function (v) {
    [].concat(v || []).forEach(function (x) {
      if (typeof x == "string") steps.push(x);
      else if (x && x.itemListElement) add(x.itemListElement);
      else if (x && (x.text || x.name)) steps.push(x.text || x.name);
    });
  };
  add(r.recipeInstructions);
  var img = [].concat(r.image || []).map(function (i) { return typeof i == "string" ? i : i && i.url; })[0] || "";
  p.r = { "@type": "Recipe", name: r.name, recipeIngredient: r.recipeIngredient || r.ingredients, recipeInstructions: steps,
    recipeYield: r.recipeYield, totalTime: r.totalTime, prepTime: r.prepTime, cookTime: r.cookTime, recipeCategory: r.recipeCategory,
    recipeCuisine: r.recipeCuisine, keywords: r.keywords, description: String(r.description || "").slice(0, 300), image: img };
  if (!img) return go();
  /* Copy the photo, shrunk to 400px. An image from another site can only be copied if that site allows it. */
  var im = new Image();
  try { if (new URL(img, location.href).origin != location.origin) im.crossOrigin = "anonymous"; } catch (e) {}
  im.onload = function () {
    try {
      var k = Math.min(1, 400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      p.photo = c.toDataURL("image/jpeg", 0.65);
    } catch (e) {}
    go();
  };
  im.onerror = go;
  setTimeout(go, 5000);
  im.src = img;
}
const GRAB_SRC = String(grabRecipe).replace(/\s*\n\s*/g, " ");
const BOOKMARKLET = `javascript:void((${GRAB_SRC})(${JSON.stringify(SHARE_BASE)},function(u){location.href=u;}))`;
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/i.test(navigator.userAgent);
const MOD = /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";
// Setting up the bookmarklet. Shown in the Link tab's help, and after a blocked site fails.
// Chrome on Android has no bookmarks bar: a bookmarklet runs by typing its name in the address bar and tapping it.
function bookmarkHelp(android = IS_ANDROID) {
  if (android) return `<ol style="margin:4px 0 10px;padding-left:20px;font-size:14px">
    <li><button class="btn sm" type="button" data-bmcopy>Copy bookmark address</button></li>
    <li>In Chrome, on any page, tap <b>⋮</b> then the <b>☆</b> star to bookmark it. Tap <b>Edit</b> on the message that appears (or find it under <b>⋮ → Bookmarks</b>, tap its <b>⋮ → Edit</b>).</li>
    <li>Change the name to <b>Add to Forkast</b>, replace the URL with the address you copied, and go back to save.</li>
    <li>On a recipe page (Serious Eats, Allrecipes…), tap the address bar, type <b>Add to Forkast</b>, and tap the bookmark in the suggestions (the one with the star). The page turns into Forkast with the recipe and its photo, ready to save.</li>
  </ol>`;
  return `<ol style="margin:4px 0 10px;padding-left:20px;font-size:14px">
    <li>Show the bookmarks bar: press <b>${MOD}+Shift+B</b>.</li>
    <li>Drag this button onto the bar: <a class="btn sm" href="${esc(BOOKMARKLET)}" data-bm>Add to Forkast</a></li>
    <li>On a recipe page (Serious Eats, Allrecipes…), click <b>Add to Forkast</b> in the bar. The tab turns into Forkast with the recipe and its photo, ready to save.</li>
  </ol>
  <p style="font-size:14px">If dragging doesn't work: <button class="btn sm" type="button" data-bmcopy>Copy bookmark address</button>, then right-click the bookmarks bar, choose <b>Add page</b> (Chrome, Edge) or <b>Add Bookmark</b> (Firefox), name it Add to Forkast and paste into the URL box.</p>`;
}
// The iOS shortcut is this one action: the script runs in the Safari tab itself and takes it to Forkast, like the bookmarklet.
// (Handing the link to an Open URLs action failed: Shortcuts cut long links down to "…/forkast/?s".)
const SHORTCUT_JS = `(${GRAB_SRC})(${JSON.stringify(SHARE_BASE)},function(u){location.href=u;completion("Opening Forkast");});`;
const findUrl = t => { const m = String(t || "").match(/https?:\/\/[^\s<>"']+/i); return m ? m[0].replace(/[).,;!?]+$/, "") : ""; };

async function fetchTimeout(url, opts = {}, ms = 30000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal }); } finally { clearTimeout(t); }
}
async function readRecipeLink(url, say) {
  if (navigator.onLine === false) throw new Error("You're offline. Connect to the internet to read a recipe link.");
  let fallbackText = "";
  if (READER_URL) {
    say("Opening the page…");
    try {
      const j = await (await fetchTimeout(READER_URL + "?url=" + encodeURIComponent(url))).json();
      const rec = j.status < 400 && findLdRecipe(j.ld || []);
      if (rec) return ldToRecipe(rec, url, j.image);
      if (j.status < 400 && j.text) fallbackText = (j.title ? j.title + "\n" : "") + htmlText(j.text);
    } catch (e) { console.warn("Reader:", e); }
  }
  say("Reading the page… this can take a few seconds.");
  try {
    const res = await fetchTimeout(JINA + url, { headers: { "X-Return-Format": "html" } });
    if (res.ok) {
      const doc = new DOMParser().parseFromString(await res.text(), "text/html");
      const rec = findLdRecipe([...doc.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent));
      if (rec) return ldToRecipe(rec, url, doc.querySelector('meta[property="og:image"]')?.content);
      const md = await (await fetchTimeout(JINA + url)).text();
      const r = parseRecipeText(mdRecipeText(md));
      if (r.ingredients.length && r.steps.length) return { ...r, source: "link", sourceUrl: url };
    }
  } catch (e) { console.warn("Jina:", e); }
  if (fallbackText) { const r = parseRecipeText(fallbackText); if (r.ingredients.length) return { ...r, source: "link", sourceUrl: url }; }
  throw Object.assign(new Error("Couldn't read a recipe from that page. Some sites (like Allrecipes and Serious Eats) block readers: open the page and use your Add to Forkast shortcut or bookmark there, or copy the recipe and use Paste."), { blocked: true });
}

// schema.org Recipe, found anywhere in the page's JSON-LD (plain, in an array, in @graph or as mainEntity).
function findLdRecipe(blocks) {
  const walk = n => {
    if (!n || typeof n !== "object") return null;
    if (Array.isArray(n)) { for (const x of n) { const r = walk(x); if (r) return r; } return null; }
    if ([].concat(n["@type"] || []).some(t => /^(schema:)?Recipe$/i.test(t))) return n;
    return walk(n["@graph"]) || walk(n.mainEntity);
  };
  for (const b of blocks) { try { const r = walk(JSON.parse(String(b).replace(/[\u0000-\u001f]+/g, " "))); if (r) return r; } catch {} }
  return null;
}
const decodeEl = document.createElement("textarea");
function htmlText(s) { decodeEl.innerHTML = String(s || "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "); return decodeEl.value.replace(/[ \t ]+/g, " ").trim(); }
// ISO 8601 durations such as PT1H30M or P0Y0M0DT1H50M0.000S, in minutes.
function durMins(s) {
  const [date, time = ""] = String(s || "").toUpperCase().split("T");
  if (date[0] !== "P") return 0;
  const n = (str, u) => +(str.match(new RegExp("(\\d+)" + u)) || [])[1] || 0;
  return n(date, "D") * 1440 + n(time, "H") * 60 + n(time, "M");
}
function fmtMins(mins) { const h = Math.floor(mins / 60), mm = mins % 60; return [h && `${h} hr`, mm && `${mm} min`].filter(Boolean).join(" "); }
function ldToRecipe(n, url, pageImage) {
  const list = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
  const steps = [];
  const addSteps = v => {
    for (const x of list(v)) {
      if (typeof x === "string") htmlText(x).split(/\n+/).forEach(s => { s = stripStepNo(s); if (s) steps.push(s); });
      else if (x && x.itemListElement) addSteps(x.itemListElement);
      else if (x && (x.text || x.name)) { const s = stripStepNo(htmlText(x.text || x.name)); if (s) steps.push(s); }
    }
  };
  addSteps(n.recipeInstructions);
  const yields = list(n.recipeYield).map(String).find(y => /\d/.test(y)) || "";
  const tags = [...list(n.recipeCategory), ...list(n.recipeCuisine), ...list(n.keywords).flatMap(k => String(k).split(","))]
    .map(t => htmlText(t).toLowerCase()).filter(t => t && t.length <= 24);
  const img = list(n.image).map(i => typeof i === "string" ? i : i && i.url).find(Boolean) || pageImage || "";
  return {
    title: htmlText(n.name), servings: +(yields.match(/\d+/) || [])[0] || null,
    totalTime: fmtMins(durMins(n.totalTime) || durMins(n.prepTime) + durMins(n.cookTime)),
    ingredients: list(n.recipeIngredient || n.ingredients).map(htmlText).filter(Boolean),
    steps, tags: [...new Set(tags)].slice(0, 5), notes: htmlText(n.description).slice(0, 600),
    source: "link", sourceUrl: url, thumbUrl: /^https?:/i.test(img) ? img : "",
  };
}

// Jina's markdown of a whole page, cut down to the title plus the part from the ingredients to the end of the steps.
function mdRecipeText(md) {
  const title = (md.match(/^Title:\s*(.+)$/m) || [])[1] || "";
  const lines = (md.split(/^Markdown Content:\s*$/m)[1] ?? md)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__/g, "").split("\n");
  const head = l => { const h = l.match(/^(#{1,6})\s+(.*)$/); return h ? { lvl: h[1].length, txt: h[2].trim() } : null; };
  // The recipe card is usually the last "Ingredients" heading that has a steps heading after it.
  let ing = -1, step = -1;
  for (let i = 0; i < lines.length; i++) { const h = head(lines[i]); if (h && H_ING.test(h.txt)) for (let j = i + 1; j < lines.length; j++) { const k = head(lines[j]); if (k && H_STEP.test(k.txt)) { ing = i; step = j; break; } } }
  if (ing < 0) return title + "\n" + lines.join("\n");
  let end = lines.length;
  const lvl = head(lines[step]).lvl;
  for (let j = step + 1; j < lines.length; j++) { const h = head(lines[j]); if (h && h.lvl <= lvl && !H_NOTE.test(h.txt)) { end = j; break; } }
  return title + "\n" + lines.slice(ing, end).map(l => l.replace(/^\s*[*+-]\s+/, "• ")).join("\n");
}

// The phone's own text recognition (Live Text on iPhone, Google Lens on Android) reads photos far better than
// Tesseract; this explains copying the text out with it and pasting it into the Paste tab.
function copyTextTip() {
  const steps = IS_IOS ? "Open the photo in <b>Photos</b>, press and hold on the text, tap <b>Select All</b>, then <b>Copy</b>."
    : IS_ANDROID ? "Open the photo in <b>Google Photos</b>, tap <b>Lens</b>, then <b>Text</b>, <b>Select all</b> and <b>Copy</b>."
    : "On Windows, open the photo in the <b>Snipping Tool</b> or <b>Photos</b> and use <b>Text actions → Copy all text</b>; on a Mac, open it in <b>Photos</b> or <b>Preview</b>, select the text and copy it.";
  return `<div class="banner" style="margin:0"><span><b>Best results: let your ${IS_IOS ? "iPhone" : IS_ANDROID ? "phone" : "computer"} read it.</b> ${steps} Then come back and use <button class="btn sm" type="button" data-amode="paste">Paste</button>. Add the photo in the editor if you want to keep it.</span></div>`;
}
function drawPhotoAdd(m) {
  if (modalCleanup) { try { modalCleanup(); } catch {} modalCleanup = null; }
  const body = $("#addBody", m), foot = $("#addFoot", m);
  body.innerHTML = `${copyTextTip()}
    <div class="drop" id="drop"><b>Or let Forkast read the photos</b>Cookbook pages, printed recipe cards or screenshots, in page order. You can also paste a screenshot with Ctrl/Cmd+V.<div style="margin-top:12px"><button class="btn" type="button" id="pickFiles">Take or choose photos</button></div></div>
    <div class="thumbs" id="pendThumbs"></div>
    <div class="status" id="photoStatus"></div>
    <div class="muted" style="font-size:14px">Forkast reads printed text right on this device, and the photos are saved with the recipe. For a crisper read, <b>Crop</b> each photo to just the recipe text, and <b>Rotate</b> any that are sideways. Handwriting usually doesn't read well; use “Fill in by hand” for that.</div>${aiTip}`;
  foot.innerHTML = `<button class="btn ghost" type="button" id="photoNext" disabled>Fill in by hand</button><button class="btn primary" type="button" id="photoRead" disabled>Read recipe from photos</button>`;
  const drawThumbs = () => {
    $("#pendThumbs", m).innerHTML = pendingImages.map((p, i) => `<div class="thumb-item"><figure><img src="${p.url}" alt="Recipe image ${i + 1}"><button type="button" data-rmimg="${i}" aria-label="Remove image">×</button>${p.crop ? `<span class="thumb-badge">Cropped</span>` : ""}</figure>
      <div class="thumb-tools"><button class="btn sm" type="button" data-rotimg="${i}" aria-label="Rotate image ${i + 1}">Rotate</button><button class="btn sm" type="button" data-cropimg="${i}" aria-label="Crop image ${i + 1}">Crop</button></div></div>`).join("");
    $("#photoNext", m).disabled = $("#photoRead", m).disabled = !pendingImages.length;
  };
  const addFiles = async files => {
    for (const f of files) { if (!f.type.startsWith("image/")) continue; const b = await resizeImage(f); pendingImages.push({ blob: b, url: URL.createObjectURL(b), src: f, rot: 0, crop: null }); }
    drawThumbs();
  };
  drawThumbs();
  $("#pickFiles", m).onclick = () => { $("#fileInput").onchange = e => { addFiles([...e.target.files]); e.target.value = ""; }; $("#fileInput").click(); };
  const drop = $("#drop", m);
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); addFiles([...e.dataTransfer.files]); });
  const onPaste = e => { const fs = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith("image/")); if (fs.length) { e.preventDefault(); addFiles(fs); } };
  document.addEventListener("paste", onPaste);
  modalCleanup = () => document.removeEventListener("paste", onPaste);
  $("#pendThumbs", m).addEventListener("click", async e => {
    const rm = e.target.closest("[data-rmimg]"), rot = e.target.closest("[data-rotimg]"), crop = e.target.closest("[data-cropimg]");
    if (rm) { const [p] = pendingImages.splice(+rm.dataset.rmimg, 1); URL.revokeObjectURL(p.url); drawThumbs(); }
    if (rot) {
      // Turning changes the saved copy too; a crop no longer lines up, so it's cleared.
      const p = pendingImages[+rot.dataset.rotimg]; rot.disabled = true;
      p.src ||= p.blob; p.rot = ((p.rot || 0) + 90) % 360; p.crop = null;
      const b = await turnedCopy(p.src, p.rot); URL.revokeObjectURL(p.url); p.blob = b; p.url = URL.createObjectURL(b);
      drawThumbs();
    }
    if (crop) drawCrop(m, +crop.dataset.cropimg);
  });
  $("#photoNext", m).onclick = () => openEditor({ source: "photo" }, true);
  $("#photoRead", m).onclick = async () => {
    const st = $("#photoStatus", m), btn = $("#photoRead", m);
    const say = t => { st.className = "status"; st.innerHTML = `<span class="spin"></span>${esc(t)}`; };
    btn.disabled = true;
    say("Loading the text reader… the first time takes a little while.");
    try {
      const text = await ocrImages(pendingImages, p => say(`Reading the photos… ${Math.round(p * 100)}%`));
      if (overlay.firstElementChild !== m) return;
      if (text.replace(/\s/g, "").length < 20) { st.className = "status err"; st.textContent = "Couldn't find readable text. Try a sharper, well-lit photo taken straight on, or fill it in by hand."; btn.disabled = false; return; }
      openEditor({ ...parseRecipeText(text), source: "photo" }, true);
    } catch (e) { st.className = "status err"; st.textContent = e.message || "Couldn't read the photos."; btn.disabled = false; }
  };
}

// Crop a photo for reading: drag across the recipe text. The crop is kept as fractions of the (turned) photo and
// only affects reading; the saved photo stays whole.
function drawCrop(m, i) {
  const p = pendingImages[i]; if (!p) return;
  if (modalCleanup) { try { modalCleanup(); } catch {} modalCleanup = null; }
  const body = $("#addBody", m), foot = $("#addFoot", m);
  let r = p.crop ? { ...p.crop } : null;
  body.innerHTML = `<p style="margin:0">Drag across the part of the photo with the recipe text. Leave out page headers, pictures and other recipes.</p>
    <div class="crop-stage" id="cropStage"><img src="${p.url}" alt="Photo to crop" draggable="false"><div class="crop-box" id="cropBox" hidden></div></div>`;
  foot.innerHTML = `<button class="btn ghost" type="button" id="cropCancel">Cancel</button><button class="btn ghost" type="button" id="cropClear">Whole photo</button><button class="btn primary" type="button" id="cropDone">Use this area</button>`;
  const stage = $("#cropStage", m), box = $("#cropBox", m);
  const show = () => { box.hidden = !r; if (r) Object.assign(box.style, { left: r.x * 100 + "%", top: r.y * 100 + "%", width: r.w * 100 + "%", height: r.h * 100 + "%" }); };
  const at = e => { const b = stage.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))]; };
  let start = null;
  stage.addEventListener("pointerdown", e => { e.preventDefault(); stage.setPointerCapture(e.pointerId); start = at(e); r = { x: start[0], y: start[1], w: 0, h: 0 }; show(); });
  stage.addEventListener("pointermove", e => { if (!start) return; const [x, y] = at(e); r = { x: Math.min(x, start[0]), y: Math.min(y, start[1]), w: Math.abs(x - start[0]), h: Math.abs(y - start[1]) }; show(); });
  stage.addEventListener("pointerup", () => { start = null; if (r && (r.w < 0.03 || r.h < 0.03)) r = null; show(); });
  show();
  $("#cropCancel", m).onclick = () => drawPhotoAdd(m);
  $("#cropClear", m).onclick = () => { p.crop = null; drawPhotoAdd(m); };
  $("#cropDone", m).onclick = () => { p.crop = r && r.w < 0.98 || r && r.h < 0.98 ? r : null; drawPhotoAdd(m); };
}

/* Getting a photo ready for the text reader. The saved copy of a photo is shrunk to 1600px, so reading uses the
   original (p.src), turned (p.rot) and cropped (p.crop, fractions of the turned photo) as the person chose. It's
   scaled so the text is big enough to read (long side 1800–3000px), made grey, and evened out: shadows and uneven
   light are divided away using the brightest paper in each small block as the local white, then the contrast is
   stretched. Tesseract does its own black-and-white step after that. */
function loadImg(blob) {
  return new Promise((res, rej) => { const u = URL.createObjectURL(blob), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = e => { URL.revokeObjectURL(u); rej(e); }; i.src = u; });
}
function turnedSize(img, rot) { const w = img.naturalWidth, h = img.naturalHeight; return rot % 180 ? [h, w] : [w, h]; }
function drawTurned(g, img, rot, rw, rh) { g.translate(rw / 2, rh / 2); g.rotate(rot * Math.PI / 180); g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2); }
// The saved copy of a photo, turned and shrunk.
async function turnedCopy(src, rot, max = 1600, q = 0.85) {
  const img = await loadImg(src), [rw, rh] = turnedSize(img, rot), k = Math.min(1, max / Math.max(rw, rh));
  const c = document.createElement("canvas"); c.width = Math.round(rw * k); c.height = Math.round(rh * k);
  const g = c.getContext("2d"); g.scale(k, k); drawTurned(g, img, rot, rw, rh);
  return new Promise(res => c.toBlob(b => res(b || src), "image/jpeg", q));
}
async function prepForOcr(p) {
  const img = await loadImg(p.src || p.blob), rot = p.rot || 0, [rw, rh] = turnedSize(img, rot);
  const c = p.crop || { x: 0, y: 0, w: 1, h: 1 };
  const cx = c.x * rw, cy = c.y * rh, cw = Math.max(1, c.w * rw), ch = Math.max(1, c.h * rh), long = Math.max(cw, ch);
  const k = Math.min(3000 / long, Math.max(1, 1800 / long)), W = Math.max(1, Math.round(cw * k)), H = Math.max(1, Math.round(ch * k));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = "high";
  g.scale(k, k); g.translate(-cx, -cy); drawTurned(g, img, rot, rw, rh);
  const d = g.getImageData(0, 0, W, H), px = d.data, n = W * H, raw = new Float32Array(n), gray = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = px[4 * i] * 0.299 + px[4 * i + 1] * 0.587 + px[4 * i + 2] * 0.114;
  // A light 3×3 smoothing, so camera grain isn't read as specks of text.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, m = 0;
    for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < W) { s += raw[yy * W + xx]; m++; } } }
    gray[y * W + x] = s / m;
  }
  // Local white: the brightest pixel in each block, smoothed with its neighbours.
  const B = Math.max(12, Math.round(Math.max(W, H) / 50)), bw = Math.ceil(W / B), bh = Math.ceil(H / B), bmax = new Float32Array(bw * bh);
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const j = ((y / B) | 0) * bw + ((x / B) | 0); if (gray[y * W + x] > bmax[j]) bmax[j] = gray[y * W + x]; }
  const bg = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let s = 0, m = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = by + dy, xx = bx + dx; if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) { s += bmax[yy * bw + xx]; m++; } }
    bg[by * bw + bx] = Math.max(40, s / m);
  }
  // Blocks far darker than the paper (the table, a hand, the next page in shadow) aren't page: they become blank
  // instead of having their grain stretched into fake letters.
  const sorted = Float32Array.from(bmax).sort(), paper = sorted[Math.floor(sorted.length * 0.9)] || 255;
  const offPage = new Uint8Array(bw * bh); for (let j = 0; j < bmax.length; j++) offPage[j] = bmax[j] < paper * 0.35 ? 1 : 0;
  const hist = new Uint32Array(256), out = new Uint8ClampedArray(n);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(Math.max(y / B - 0.5, 0), bh - 1), y0 = fy | 0, y1 = Math.min(y0 + 1, bh - 1), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(Math.max(x / B - 0.5, 0), bw - 1), x0 = fx | 0, x1 = Math.min(x0 + 1, bw - 1), tx = fx - x0;
      const b = (bg[y0 * bw + x0] * (1 - tx) + bg[y0 * bw + x1] * tx) * (1 - ty) + (bg[y1 * bw + x0] * (1 - tx) + bg[y1 * bw + x1] * tx) * ty;
      const v = offPage[((y / B) | 0) * bw + ((x / B) | 0)] ? 255 : Math.min(255, gray[y * W + x] * 255 / b); out[y * W + x] = v; hist[v | 0]++;
    }
  }
  // Stretch: the darkest 1% becomes black; paper stays white.
  let lo = 0; for (let acc = 0; lo < 200 && (acc += hist[lo]) < n * 0.01; lo++);
  const span = Math.max(30, 245 - lo);
  for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, (out[i] - lo) * 255 / span)); px[4 * i] = px[4 * i + 1] = px[4 * i + 2] = v; px[4 * i + 3] = 255; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(d, 0, 0);
  return cv;
}
// Typical misreads in printed recipes: "l cup" for "1 cup", "Vz" or "%" for ½, "1O" for "10", "11/2" for 1 1/2,
// "1b" for lb, stray specks on their own line or after a sentence.
const OCR_UNITS = "(?:\\d|\\/|cups?|c\\b|tbsps?|tsps?|tablespoons?|teaspoons?|oz|ounces?|lbs?|pounds?|g\\b|kg|ml|cans?|cloves?|large|medium|small|pinch|stick)";
function fixOcrText(text) {
  return String(text).split("\n").map(l => l.trim()
    .replace(new RegExp("^[lI|!]\\s*(?=" + OCR_UNITS + ")", "i"), "1 ")
    .replace(/(^|\s)(?:Vz|V2|Y2|y2|%)(?=\s)/g, "$11/2")
    .replace(/(^|\s)(?:Y4|V4|y4)(?=\s)/g, "$11/4")
    .replace(/(\d)[oO](?=[\d\s]|$)/g, "$10")
    .replace(/(\d) ?\/ ?(\d)/g, "$1/$2")
    .replace(/(^|\s)([1-9])([1-3]\/[2348])(?=\s|$)/g, "$1$2 $3")      // "11/2 tsp" is 1 1/2, the space lost
    .replace(/(\d\s*)(?:1b|Ib|1bs|Ibs)\b/g, "$1lb")                    // "4 1b" → "4 lb"
    .replace(/^(\d+)([a-z]{3,})/i, "$1 $2")                             // "1lemon" → "1 lemon"
    .replace(/([.,;:)])(\s+[A-Za-z0-9]{1,2})+$/, "$1")                  // specks after the end of a sentence: "twice. 4"
  ).filter(l => !l || /[A-Za-z0-9]/.test(l) && !/^[^A-Za-z0-9]*[A-Za-z]?[^A-Za-z0-9]*$/.test(l)).join("\n");
}

/* On-device text recognition with Tesseract.js, loaded on first use. Its English data downloads once, then the browser caches it. */
let tessLoading = null;
function loadTesseract() {
  return tessLoading ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
    s.onload = () => res(window.Tesseract); s.onerror = () => { tessLoading = null; rej(new Error("Couldn't load the text reader. Check your internet connection.")); };
    document.head.appendChild(s);
  });
}
// The reader's text without the words it was unsure of (specks, edges, pictures read as letters); a line keeps its
// words only if enough of it was read with confidence. Falls back to the plain text if there's no word detail.
// A cropped photo is mostly recipe text, so it can afford a lower bar (min) than a whole page with its edges.
function confidentText(data, min = 45) {
  const lines = (data.blocks || []).flatMap(b => (b.paragraphs || []).flatMap(p => p.lines || []));
  if (!lines.length) return data.text || "";
  return lines.map(l => {
    const words = (l.words || []).filter(w => w.confidence >= min || /^[\d¼½¾⅓⅔⅛/().,-]+$/.test(w.text) && w.confidence >= 30);
    return words.length && words.length >= (l.words || []).length * 0.4 ? words.map(w => w.text).join(" ") : "";
  }).filter(Boolean).join("\n");
}
// photos: pendingImages entries ({blob, src?, rot?, crop?}); returns the text of all of them, in order, misreads fixed.
async function ocrImages(photos, onProgress) {
  const T = await loadTesseract();
  let i = 0;
  const worker = await T.createWorker("eng", 1, { logger: x => { if (x.status === "recognizing text") onProgress((i + x.progress) / photos.length); } });
  try {
    await worker.setParameters({ user_defined_dpi: "300" });
    const pages = [];
    for (; i < photos.length; i++) pages.push(confidentText((await worker.recognize(await prepForOcr(photos[i]), {}, { blocks: true, text: true })).data, photos[i].crop ? 25 : 45));
    return fixOcrText(pages.join("\n"));
  } finally { worker.terminate(); }
}

function drawImportAdd(m) {
  const body = $("#addBody", m), foot = $("#addFoot", m);
  body.innerHTML = `
    <div class="drop" id="impDrop"><b>Import from Forkast</b>Choose a file exported from Forkast on claude.ai, or a backup from another device.<div style="margin-top:12px"><button class="btn" type="button" id="impPick">Choose file</button></div></div>
    <div class="field"><label for="impTxt">Or paste exported text</label><textarea id="impTxt" rows="5" placeholder='{"format": "larder-export", …}'></textarea></div>
    <div class="status" id="impStatus"></div>`;
  foot.innerHTML = `<button class="btn primary" type="button" id="impGo">Import</button>`;
  const st = $("#impStatus", m);
  const fromText = txt => { const data = parseExport(txt); if (data) runImport(data, st); else { st.className = "status err"; st.textContent = "That isn't a Forkast export. Use Export in Forkast on claude.ai, or Download backup on another device."; } };
  const fromFile = async f => { if (f) fromText(await f.text()); };
  $("#impPick", m).onclick = () => { const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,application/json,text/plain"; inp.onchange = () => fromFile(inp.files[0]); inp.click(); };
  const drop = $("#impDrop", m);
  drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); fromFile(e.dataTransfer.files[0]); });
  $("#impGo", m).onclick = () => { const t = $("#impTxt", m).value.trim(); if (t) fromText(t); else { st.className = "status err"; st.textContent = "Choose a file or paste the exported text."; } };
}

/* ---------------- Export & import ----------------
   {format: "larder-export", version: 1, exportedAt, recipes: [{id, ...recipe, images: [dataURL]}], plans?: {week: doc}, shopping?: {week: doc}}
   Forkast on claude.ai writes the same format with recipes only. */
async function recipeForExport(r) {
  const out = JSON.parse(JSON.stringify(r));
  delete out.imageIds; out.images = [];
  for (const id of r.imageIds || []) { try { const b = await backend.getImage(id); if (b) out.images.push(await blobToDataUrl(b)); } catch (e) { console.warn(e); } }
  return out;
}
async function buildExport() {
  const recipes = [];
  for (const r of state.recipes.values()) recipes.push(await recipeForExport(r));
  const weeks = async col => Object.fromEntries((await backend.getAll(col)).map(([k, v]) => [k.slice(col.length + 1), v]));
  return { format: "larder-export", version: 1, exportedAt: new Date().toISOString(), recipes, plans: await weeks("plans"), shopping: await weeks("shopping") };
}
function parseExport(txt) {
  try { const j = JSON.parse(String(txt).trim()); if (j && j.format === "larder-export" && Array.isArray(j.recipes)) return j; } catch {}
  return null;
}
async function importData(data) {
  let added = 0, updated = 0, weeks = 0;
  for (const src of data.recipes) {
    if (!src || !src.title) continue;
    const { images, ...rec } = src;
    rec.id = String(rec.id || "").replace(/[^\w-]/g, "").slice(0, 40) || uid();
    rec.imageIds = [];
    for (const u of images || []) { try { rec.imageIds.push(await backend.putImage(await dataUrlToBlob(u))); } catch (e) { console.warn(e); } }
    const prev = state.recipes.get(rec.id);
    if (prev) { (prev.imageIds || []).forEach(id => backend.delImage(id).catch(() => {})); updated++; } else added++;
    state.recipes.set(rec.id, rec);
    await store.set("recipes/" + rec.id, stripId(rec));
  }
  for (const col of ["plans", "shopping"]) for (const [wk, doc] of Object.entries(data[col] || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(wk) || !doc) continue;
    await store.set(col + "/" + wk, doc); if (col === "plans") weeks++;
  }
  store.refresh(); renderAll();
  return { added, updated, weeks };
}
async function runImport(data, st) {
  st.className = "status"; st.innerHTML = `<span class="spin"></span>Importing…`;
  try {
    const { added, updated, weeks } = await importData(data);
    const parts = [added && `${added} new recipe${added > 1 ? "s" : ""}`, updated && `${updated} updated`, weeks && `${weeks} week${weeks > 1 ? "s" : ""} of plans`].filter(Boolean);
    closeModal(); toast(parts.length ? "Imported " + parts.join(", ") : "Nothing new to import");
    if (added + updated && currentView() !== "plan") location.hash = "#recipes";
  } catch (e) { st.className = "status err"; st.textContent = "Import failed: " + (e.message || e); }
}
async function downloadJson(data, name) {
  const file = new File([JSON.stringify(data)], name, { type: "application/json" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function lastLinkNote() {
  let l; try { l = JSON.parse(localStorage.getItem("forkast-last-link")); } catch {}
  if (!l) return "";
  return `<br>Last shared link: ${esc(new Date(l.at).toLocaleString())}, ${l.len} characters, parts: ${esc(l.keys)}${l.hashLen ? `, # part ${l.hashLen}` : ""}. Starts “${esc(l.start)}”. Result: ${esc(l.result)}.`;
}
function openData() {
  const n = state.recipes.size;
  const m = openModal(`<div class="m-head"><h2>Your data</h2>${closeBtn}</div>
    <div class="m-body">
      <p style="margin:0">Your recipes, plans and shopping lists are saved in <b>${esc(backend.label)}</b>${backend === localBackend ? " on this device, so Forkast works offline." : "."}</p>
      <div class="field"><span class="lbl-s">Google Drive sync</span><div class="field" id="driveBox"></div></div>
      <div class="field"><span class="lbl-s">Back up</span><div><button class="btn" type="button" id="expAll">Download backup</button></div><span class="hint">${n} recipe${n === 1 ? "" : "s"} with photos, plus every week's plan and shopping list, in one .json file you can import on another device.</span></div>
      <div class="field"><span class="lbl-s">Import</span><div><button class="btn" type="button" data-addmode="import">Import recipes…</button></div><span class="hint">From a backup, or recipes exported from <a href="${ARTIFACT_URL}" target="_blank" rel="noopener">Forkast on claude.ai</a>.</span></div>
      <div class="field"><span class="lbl-s">Another device</span><span class="hint" style="margin:0">Step-by-step, printable setup guides: <a href="ios-setup.html" target="_blank" rel="noopener">iPhone or iPad</a> · <a href="android-setup.html" target="_blank" rel="noopener">Android</a>.</span></div>
      <div class="status" id="dataStatus"></div>
      <p class="muted" style="font-size:12px;margin:0"><span id="photoStat"></span><br>Forkast version ${APP_VERSION}${lastLinkNote()}</p>
    </div>`, { narrow: true });
  drawDriveBox();
  photoStatus().then(t => { if ($("#photoStat", m)) $("#photoStat", m).textContent = t; }).catch(() => {});
  $("#expAll", m).onclick = async () => {
    const st = $("#dataStatus", m); st.className = "status"; st.innerHTML = `<span class="spin"></span>Preparing backup…`;
    try { await downloadJson(await buildExport(), `forkast-backup-${isoDate(new Date())}.json`); st.textContent = ""; }
    catch (e) { st.className = "status err"; st.textContent = "Couldn't make the backup: " + (e.message || e); }
  };
}

function openEditor(r, keepImages = false) {
  if (!keepImages) clearPending();
  const isNew = !r || !r.id;
  r = r || {};
  const existing = allImgs(r);
  const m = openModal(`<div class="m-head"><h2>${isNew ? "Review & save recipe" : "Edit recipe"}</h2>${closeBtn}</div>
    <form class="m-body" id="edForm">
      <div class="field"><label for="edTitle">Title</label><input type="text" id="edTitle" required value="${esc(r.title || "")}" placeholder="e.g. Weeknight chicken tacos"></div>
      <div class="f-row">
        <div class="field"><label for="edServ">Servings</label><input type="number" id="edServ" min="1" max="99" value="${esc(r.servings || "")}" placeholder="4"></div>
        <div class="field"><label for="edTime">Total time</label><input type="text" id="edTime" value="${esc(r.totalTime || "")}" placeholder="40 min"></div>
        <div class="field"><label>Rating</label><div id="edStars">${starsHtml(r.rating || 0, "__ed", "lg")}</div></div>
      </div>
      <div class="field"><label for="edIng">Ingredients</label><textarea id="edIng" rows="8" placeholder="One per line, e.g.&#10;1 lb ground beef&#10;2 cloves garlic, minced&#10;1 (14 oz) can diced tomatoes">${esc((r.ingredients || []).map(x => typeof x === "string" ? x : x.raw).join("\n"))}</textarea><span class="hint">One per line, quantity first. These feed the shopping list.</span></div>
      <div class="field"><label for="edSteps">Steps</label><textarea id="edSteps" rows="7" placeholder="One step per line">${esc((r.steps || []).join("\n"))}</textarea></div>
      <div class="f-row">
        <div class="field"><label for="edTags">Tags</label><input type="text" id="edTags" value="${esc((r.tags || []).join(", "))}" placeholder="chicken, quick, kid-friendly"></div>
        <div class="field"><label for="edUrl">Source link</label><input type="url" id="edUrl" value="${esc(r.sourceUrl || "")}" placeholder="https://"></div>
      </div>
      <div class="field"><label for="edNotes">Notes</label><textarea id="edNotes" rows="3" placeholder="Tweaks, substitutions, what the family thought">${esc(r.notes || "")}</textarea></div>
      <div class="field"><span class="lbl-s">Photos</span><div class="thumbs" id="edThumbs"></div><div><button class="btn sm" type="button" id="edAddImg">Add photo</button></div></div>
    </form>
    <div class="m-foot"><span class="status" id="edStatus" style="margin-right:auto"></span><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="edSave">Save recipe</button></div>`);
  let rating = r.rating || 0;
  let keptIds = [...(r.imageIds || [])];
  let keepThumb = !!(r.thumbData || r.thumbUrl);
  const drawThumbs = () => {
    $("#edThumbs", m).innerHTML =
      keptIds.map(id => `<figure><img src="${esc(imgUrls.get(id) || "")}" alt=""><button type="button" data-rmkept="${esc(id)}" aria-label="Remove photo">×</button></figure>`).join("") +
      (keepThumb && !keptIds.length ? `<figure><img src="${esc(r.thumbData || r.thumbUrl)}" alt=""><button type="button" data-rmthumb aria-label="Remove photo">×</button></figure>` : "") +
      pendingImages.map((p, i) => `<figure><img src="${p.url}" alt=""><button type="button" data-rmpend="${i}" aria-label="Remove photo">×</button></figure>`).join("");
  };
  drawThumbs();
  $("#edThumbs", m).addEventListener("click", e => {
    const a = e.target.closest("[data-rmkept]"), b = e.target.closest("[data-rmpend]"), c = e.target.closest("[data-rmthumb]");
    if (a) keptIds = keptIds.filter(x => x !== a.dataset.rmkept);
    if (b) { const [p] = pendingImages.splice(+b.dataset.rmpend, 1); URL.revokeObjectURL(p.url); }
    if (c) keepThumb = false;
    drawThumbs();
  });
  $("#edAddImg", m).onclick = () => { $("#fileInput").onchange = async e => { for (const f of e.target.files) { const bl = await resizeImage(f); pendingImages.push({ blob: bl, url: URL.createObjectURL(bl) }); } e.target.value = ""; drawThumbs(); }; $("#fileInput").click(); };
  $("#edStars", m).addEventListener("click", e => { const b = e.target.closest("[data-rate]"); if (!b) return; const n = +b.dataset.rate; rating = rating === n ? 0 : n; $("#edStars", m).innerHTML = starsHtml(rating, "__ed", "lg"); });
  $("#edSave", m).onclick = async () => {
    const title = $("#edTitle", m).value.trim();
    const st = $("#edStatus", m);
    if (!title) { st.className = "status err"; st.textContent = "Add a title first."; $("#edTitle", m).focus(); return; }
    $("#edSave", m).disabled = true;
    const rec = isNew ? { id: uid(), createdAt: Date.now(), timesCooked: 0 } : { ...state.recipes.get(r.id) };
    Object.assign(rec, {
      title, servings: Number($("#edServ", m).value) || null, totalTime: $("#edTime", m).value.trim(),
      ingredients: $("#edIng", m).value.split("\n").map(s => s.trim()).filter(Boolean),
      steps: $("#edSteps", m).value.split("\n").map(s => s.trim()).filter(Boolean),
      tags: $("#edTags", m).value.split(",").map(s => s.trim().toLowerCase()).filter(Boolean),
      sourceUrl: $("#edUrl", m).value.trim(), notes: $("#edNotes", m).value.trim(), rating,
      source: r.source || rec.source || "manual",
    });
    const removed = (r.imageIds || []).filter(x => !keptIds.includes(x));
    rec.imageIds = keptIds;
    if (!keepThumb) { delete rec.thumbData; delete rec.thumbUrl; }
    else if (isNew && r.thumbUrl) rec.thumbUrl = r.thumbUrl;
    if (pendingImages.length) {
      st.className = "status"; st.innerHTML = `<span class="spin"></span>Saving photos…`;
      for (const p of pendingImages) { try { rec.imageIds.push(await backend.putImage(p.blob)); } catch (e) { console.warn(e); } }
    }
    for (const id of removed) backend.delImage(id).catch(() => {});
    clearPending();
    await saveRecipe(rec);
    closeModal();
    toast(isNew ? "Recipe saved to your box" : "Recipe updated");
    if (isNew && currentView() !== "plan") location.hash = "#recipes";
  };
}

/* ---------------- Discover (TheMealDB) ---------------- */
const MEALDB = "https://www.themealdb.com/api/json/v1/1/";
const CATS = ["Beef", "Chicken", "Pork", "Lamb", "Seafood", "Pasta", "Vegetarian", "Vegan", "Breakfast", "Side", "Dessert"];
const EXT = [["Allrecipes", q => `https://www.allrecipes.com/search?q=${q}`], ["BBC Good Food", q => `https://www.bbcgoodfood.com/search?q=${q}`], ["Budget Bytes", q => `https://www.budgetbytes.com/?s=${q}`], ["Serious Eats", q => `https://www.seriouseats.com/search?q=${q}`], ["NYT Cooking", q => `https://cooking.nytimes.com/search?q=${q}`], ["Food Network", q => `https://www.foodnetwork.com/search/${q}-`]];
const mealCache = new Map();
async function mealdb(path) {
  const res = await fetch(MEALDB + path);
  if (!res.ok) throw new Error("TheMealDB answered " + res.status);
  return (await res.json()).meals || [];
}
function netErr(e) {
  if (navigator.onLine === false) return "You're offline. Connect to the internet to search recipes.";
  return "Couldn't reach TheMealDB" + (e && e.message ? ": " + String(e.message).slice(0, 140) : ".");
}
function mealToRecipe(m) {
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ing = (m["strIngredient" + i] || "").trim(), meas = (m["strMeasure" + i] || "").trim();
    if (ing) ingredients.push((meas ? meas + " " : "") + ing);
  }
  const steps = String(m.strInstructions || "").split(/\r?\n+/).map(s => s.replace(/^\s*(step\s*)?\d+[.):\s-]*/i, "").trim()).filter(s => s.length > 2);
  const tags = [m.strCategory, m.strArea, ...(m.strTags || "").split(",")].map(t => String(t || "").trim().toLowerCase()).filter(Boolean);
  return { title: m.strMeal, servings: 4, totalTime: "", ingredients, steps, tags: [...new Set(tags)].slice(0, 5), notes: m.strYoutube ? `Video: ${m.strYoutube}` : "", sourceUrl: m.strSource || `https://www.themealdb.com/meal/${m.idMeal}`, source: "themealdb", mealdbId: m.idMeal, thumbUrl: m.strMealThumb || "" };
}
function renderDisc() {
  $("#discCats").innerHTML = CATS.map(c => `<button class="chip" type="button" data-cat="${c}">${c}</button>`).join("");
  const q = encodeURIComponent($("#discQ").value.trim() || "dinner");
  $("#extLinks").innerHTML = EXT.map(([n, f]) => `<a class="btn sm" href="${esc(f(q))}" target="_blank" rel="noopener">${n} ↗</a>`).join("") + `<button class="btn sm primary" type="button" data-addmode="paste">Paste a recipe</button>`;
  const savedIds = new Set([...state.recipes.values()].map(r => r.mealdbId).filter(Boolean));
  $("#discBody").innerHTML = state.disc.results.map(m => {
    const saved = savedIds.has(m.idMeal);
    const meta = [m.strCategory, m.strArea].filter(Boolean).join(" · ");
    return `<article class="card"><button type="button" class="thumb" style="--h:${hueOf(m.strMeal)}" data-mpreview="${esc(m.idMeal)}" aria-label="Preview ${esc(m.strMeal)}">${m.strMealThumb ? `<img src="${esc(m.strMealThumb)}/preview" alt="" loading="lazy">` : `<span class="ini">${esc(initials(m.strMeal))}</span>`}</button>
      <div class="body"><span class="tag">TheMealDB</span><div class="ttl" data-mpreview="${esc(m.idMeal)}">${esc(m.strMeal)}</div><div class="meta">${esc(meta)}</div>
      <div class="foot"><button class="btn sm" type="button" data-mpreview="${esc(m.idMeal)}">Preview</button><button class="btn sm sp ${saved ? "" : "primary"}" type="button" data-msave="${esc(m.idMeal)}" ${saved ? "disabled" : ""}>${saved ? "Saved" : "Save"}</button></div></div></article>`;
  }).join("");
}
/* TheMealDB's name search only matches the whole phrase ("chicken tacos" finds nothing), so search each word and
   the words as ingredients too, then list meals whose names contain the most search words first. */
const MEAL_SYN = { hamburger: "burger", cheeseburger: "burger", spag: "spaghetti", mac: "macaroni", bolognaise: "bolognese" };
const MEAL_STOP = new Set(["and", "with", "the", "recipe", "recipes", "easy", "best", "homemade"]);
async function searchMeals(q) {
  const words = q.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !MEAL_STOP.has(w));
  const stems = [...new Set(words.map(w => MEAL_SYN[w] || MEAL_SYN[singular(w)] || singular(w)))];
  const paths = new Set(["search.php?s=" + encodeURIComponent(q.trim())]);
  for (const w of stems) paths.add("search.php?s=" + encodeURIComponent(w));
  if (stems.length) paths.add("filter.php?i=" + encodeURIComponent(stems.join("_")));
  if (stems.length > 1) for (const w of stems) paths.add("filter.php?i=" + encodeURIComponent(w));
  const lists = await Promise.all([...paths].map(p => mealdb(p).catch(() => [])));
  const byId = new Map();
  for (const m of lists.flat()) byId.set(m.idMeal, { ...byId.get(m.idMeal), ...m });
  const score = m => { const n = m.strMeal.toLowerCase(); return stems.filter(s => n.includes(s)).length * 10 + (n.includes(q.trim().toLowerCase()) ? 5 : 0) + (m.strInstructions ? 1 : 0); };
  return [...byId.values()].sort((a, b) => score(b) - score(a) || a.strMeal.localeCompare(b.strMeal));
}
async function runDisc(kind, val) {
  const st = $("#discStatus");
  st.className = "status"; st.innerHTML = `<span class="spin"></span>Searching TheMealDB…`;
  try {
    let meals;
    if (kind === "q") meals = await searchMeals(val);
    else if (kind === "random") { meals = []; for (let i = 0; i < 3; i++) meals.push(...await mealdb("random.php")); }
    else meals = await mealdb("filter.php?c=" + encodeURIComponent(val));
    meals.forEach(m => { if (m.strInstructions) mealCache.set(m.idMeal, m); });
    state.disc.results = meals.slice(0, 48);
    st.className = "status"; st.textContent = meals.length ? `${meals.length} result${meals.length > 1 ? "s" : ""}${meals.length > 48 ? ", showing 48" : ""}` : "No recipes found. Try a simpler search, like a single ingredient.";
    renderDisc();
  } catch (e) { st.className = "status err"; st.textContent = netErr(e); }
}
async function getMeal(id) {
  if (mealCache.has(id)) return mealCache.get(id);
  const [m] = await mealdb("lookup.php?i=" + encodeURIComponent(id));
  if (!m) throw new Error("recipe not found");
  mealCache.set(id, m); return m;
}
async function saveMeal(id, thenPlanDay) {
  try {
    toast("Saving…");
    const m = await getMeal(id);
    const rec = { id: uid(), createdAt: Date.now(), timesCooked: 0, rating: 0, imageIds: [], ...mealToRecipe(m) };
    await saveRecipe(rec);
    toast(`Saved ${rec.title} to your recipe box`);
    if (thenPlanDay) openDayPick(rec.id);
    return rec;
  } catch (e) { toast(netErr(e)); }
}
async function previewMeal(id) {
  const m0 = openModal(`<div class="m-head"><h2>Loading…</h2>${closeBtn}</div><div class="m-body"><div class="status"><span class="spin"></span>Fetching recipe…</div></div>`);
  try {
    const m = await getMeal(id);
    const r = mealToRecipe(m);
    const ings = r.ingredients.map(parseIngredient);
    const saved = [...state.recipes.values()].some(x => x.mealdbId === id);
    openModal(`<div class="m-head"><h2>${esc(r.title)}</h2>${closeBtn}</div>
      <div class="m-body"><div class="det-meta"><span>${esc([m.strCategory, m.strArea].filter(Boolean).join(" · "))}</span><a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(domainOf(r.sourceUrl))} ↗</a></div>
      <div class="cols"><div><h3 class="sec">Ingredients</h3><ul class="ing">${ings.map(i => `<li>${i.qty != null ? `<span class="q">${esc(fmtQty(i.qty, i.unit))}</span>${esc(i.name)}` : esc(i.raw)}</li>`).join("")}</ul></div>
      <div><h3 class="sec">Method</h3><ol class="steps">${r.steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol></div></div></div>
      <div class="m-foot"><button class="btn" type="button" data-msave="${esc(id)}" ${saved ? "disabled" : ""}>${saved ? "Already saved" : "Save to recipe box"}</button><button class="btn primary" type="button" data-msaveplan="${esc(id)}" ${saved ? "disabled" : ""}>Save & add to week</button></div>`);
  } catch (e) {
    if (overlay.firstElementChild === m0) $(".m-body", m0).innerHTML = `<div class="status err">${esc(netErr(e))}</div>`;
  }
}

/* ---------------- Events ---------------- */
document.addEventListener("click", e => {
  const t = e.target.closest("button, a, [data-open], [data-mpreview]");
  if (!t) return;
  const d = t.dataset;
  if (d.close !== undefined) { closeModal(); return; }
  if (d.rate && d.id && d.id !== "__ed") { e.stopPropagation(); rateRecipe(d.id, +d.rate); if (!overlay.hidden) openDetail(d.id); return; }
  if (d.open) { if (state.recipes.has(d.open)) openDetail(d.open); return; }
  if (d.addday) { openPicker(+d.addday); return; }
  if (d.pickadd) { addToPlan(d.pickadd, +d.day); closeModal(); return; }
  if (d.planpick) { openDayPick(d.planpick); return; }
  if (d.dayadd) { addToPlan(d.rid, +d.dayadd); closeModal(); return; }
  if (d.unslot) { state.plan.slots = state.plan.slots.filter(s => s.id !== d.unslot); savePlan(); renderAll(); return; }
  if (d.serv) { const s = state.plan.slots.find(x => x.id === d.serv); if (s) { s.servings = Math.max(1, Math.min(40, (s.servings || 4) + +d.delta)); savePlan(); renderAll(); } return; }
  if (d.bm !== undefined) { e.preventDefault(); toast("Drag this button to your bookmarks bar, then click it there on a recipe page"); return; }
  if (d.bmcopy !== undefined) {
    navigator.clipboard.writeText(BOOKMARKLET).then(() => toast("Bookmark address copied"))
      .catch(() => { t.outerHTML = `<textarea rows="3" readonly style="width:100%">${esc(BOOKMARKLET)}</textarea>`; });
    return;
  }
  if (d.addmode) { openAdd(d.addmode); return; }
  if (d.amode) { if (d.amode === "manual") openEditor(null, true); else openAdd(d.amode); return; }
  if (d.have) { const k = d.have; state.shop.status[k] = state.shop.status[k] === "have" ? "need" : "have"; if (state.shop.status[k] === "need") delete state.shop.status[k]; saveShop(); renderAll(); return; }
  if (d.rmx) { state.shop.extras = state.shop.extras.filter(x => x.id !== d.rmx); delete state.shop.status["x_" + d.rmx]; saveShop(); renderAll(); return; }
  if (d.f) { state.shopFilter = d.f; renderAll(); return; }
  if (d.tag !== undefined && t.classList.contains("chip")) { state.lib.tag = d.tag; renderLib(); return; }
  if (d.cat) { runDisc("cat", d.cat); return; }
  if (d.mpreview) { previewMeal(d.mpreview); return; }
  if (d.msave) { t.disabled = true; saveMeal(d.msave).then(() => { if (!overlay.hidden) closeModal(); renderDisc(); }); return; }
  if (d.msaveplan) { t.disabled = true; saveMeal(d.msaveplan, true); return; }
  if (d.zoom) { const lb = $("#lightbox"); $("img", lb).src = d.zoom; lb.hidden = false; return; }
  if (t.id === "clearWeek") {
    $("#clearWrap").innerHTML = `<span class="confirm">Remove all ${state.plan.slots.length} meals? <button class="btn sm danger" type="button" id="clearYes">Clear</button><button class="btn sm ghost" type="button" id="clearNo">Cancel</button></span>`;
    return;
  }
  if (t.id === "clearYes") { state.plan.slots = []; state.shop = { status: {}, extras: state.shop.extras }; savePlan(); saveShop(); renderAll(); toast("Week cleared"); return; }
  if (t.id === "clearNo") { renderAll(); return; }
  if (t.id === "driveConnect" || (t.id === "syncBtn" && sync.status === "reconnect")) { connectDrive(); return; }
  if (t.id === "syncBtn") { openData(); return; }
  if (t.id === "driveSync") { syncNow(); return; }
  if (t.id === "driveOff") { disconnectDrive(); return; }
});
document.addEventListener("click", e => { const z = e.target.closest("img[data-zoom]"); if (z) { const lb = $("#lightbox"); $("img", lb).src = z.dataset.zoom; lb.hidden = false; } });
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset && t.dataset.got) { const k = t.dataset.got; if (t.checked) state.shop.status[k] = "got"; else delete state.shop.status[k]; saveShop(); renderAll(); }
});
$("#addRecipeBtn").onclick = () => openAdd("link");
$("#dataBtn").onclick = openData;
$("#prevWeek").onclick = () => { state.weekOf = isoDate(addDays(parseIso(state.weekOf), -7)); watchWeek(); };
$("#nextWeek").onclick = () => { state.weekOf = isoDate(addDays(parseIso(state.weekOf), 7)); watchWeek(); };
$("#thisWeek").onclick = () => { state.weekOf = isoDate(mondayOf(new Date())); watchWeek(); };
$("#libSearch").addEventListener("input", e => { state.lib.q = e.target.value; renderLib(); });
$("#libSort").addEventListener("change", e => { state.lib.sort = e.target.value; renderLib(); try { localStorage.setItem("larder-sort", e.target.value); } catch {} });
$("#libMin").addEventListener("change", e => { state.lib.min = +e.target.value; renderLib(); });
$("#addItemForm").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("#addItemInput").value.trim(); if (!v) return;
  const p = parseIngredient(v);
  state.shop.extras.push({ id: uid(), name: p.qty != null ? p.name : v, qty: p.qty != null ? fmtQty(p.qty, p.unit) + (p.note ? ` (${p.note})` : "") : "" });
  $("#addItemInput").value = ""; saveShop(); renderAll();
});
$("#resetChecks").onclick = () => { state.shop.status = {}; saveShop(); renderAll(); toast("All items set back to “to buy”"); };
$("#copyList").onclick = async () => {
  const items = buildShopping().filter(i => i.status === "need");
  if (!items.length) { toast("Nothing left to buy"); return; }
  const groups = {}; items.forEach(i => (groups[i.aisle] ||= []).push(i));
  const txt = AISLE_ORDER.filter(a => groups[a]).map(a => a.toUpperCase() + "\n" + groups[a].map(i => `- ${i.qty ? i.qty + " " : ""}${i.name}`).join("\n")).join("\n\n");
  try { await navigator.clipboard.writeText(txt); toast("Shopping list copied"); }
  catch { openModal(`<div class="m-head"><h2>Copy your list</h2>${closeBtn}</div><div class="m-body"><textarea rows="14" id="copyTxt">${esc(txt)}</textarea></div>`, { narrow: true }); setTimeout(() => $("#copyTxt")?.select(), 50); }
};
$("#printList").onclick = e => {
  const items = buildShopping().filter(i => i.status === "need");
  if (!items.length) { toast("Nothing left to buy"); return; }
  if (IS_IOS) { whenPdfReady(e.currentTarget, shopPdfPrep(), J => sharePdf(shopPdf(J, items), "Shopping list")); return; }
  preparePrint(shopPrintHtml(items));
  printNow("Shopping list", async () => shopPdf(await loadJsPdf(), items));
};
$("#discForm").addEventListener("submit", e => { e.preventDefault(); const q = $("#discQ").value.trim(); if (q) runDisc("q", q); renderDisc(); });
$("#discRandom").onclick = () => runDisc("random");
window.addEventListener("hashchange", () => { closeModal(); renderAll(); window.scrollTo(0, 0); });

/* ---------------- Boot ---------------- */
// The address as it arrived, before anything can change it. A summary of the last shared link is kept for "Your data",
// to troubleshoot sharing from other apps.
const startUrl = new URL(location.href);
const LINK_LOG = "forkast-last-link";
const logLink = result => { try { localStorage.setItem(LINK_LOG, JSON.stringify({ at: Date.now(), len: startUrl.href.length, keys: [...startUrl.searchParams.keys()].join(", ") || "none", hashLen: startUrl.hash.length, start: (startUrl.search + startUrl.hash).slice(0, 40), result })); } catch {} };
if (startUrl.search || /^#(ld|s)=/.test(startUrl.hash)) logLink("received");
try { const s = localStorage.getItem("larder-sort"); if (s) { state.lib.sort = s; $("#libSort").value = s; } } catch {}
renderAll();

function startData() {
  store.watchCol("recipes", list => { state.recipes = new Map(list.map(r => [r.id, r])); state.recipesLoaded = true; renderAll(); });
  watchWeek();
}
(async () => {
  try { await backend.ready(); }
  catch (e) { console.warn(e); backend = memoryBackend; showStoreBanner("This browser won't let Forkast save anything (private browsing?), so changes are lost when you close the page."); }
  if (backend === localBackend && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  startData();
  try { startSync(); } catch (e) { console.warn("Sync:", e); }
  // A link shared to Forkast (Android share menu, an iOS shortcut or the bookmarklet) arrives as ?url= or ?text=,
  // and grabRecipe sends the page and its own recipe data packed as #s= (older copies of the script used ?s=, or ?url= and #ld=).
  const qs = startUrl.searchParams, hash = startUrl.hash;
  const packed = qs.get("s") || (hash.startsWith("#s=") ? hash.slice(3) : "");
  let shared = findUrl(qs.get("url")) || findUrl(qs.get("text")), sent = null, failed = "", photo = null;
  try {
    if (packed) {
      // grabRecipe drops base64's "=" padding; put it back, since not every browser's atob accepts it missing.
      const b = packed.replace(/[^A-Za-z0-9_-]/g, "").replace(/-/g, "+").replace(/_/g, "/");
      const p = JSON.parse(decodeURIComponent(escape(atob(b + "===".slice((b.length + 3) % 4)))));
      shared = findUrl(p.u);
      if (p.r) sent = ldToRecipe(p.r, shared);
      if (sent && /^data:image\//.test(p.photo || "")) { photo = await dataUrlToBlob(p.photo); delete sent.thumbUrl; }
    } else if (hash.startsWith("#ld=")) {
      const n = findLdRecipe([decodeURIComponent(hash.slice(4))]);
      if (n) sent = ldToRecipe(n, shared);
    }
  } catch (e) { console.warn(e); failed = String(e.message || e); }
  if (qs.has("url") || qs.has("text") || packed || hash.startsWith("#ld=")) {
    history.replaceState(null, "", location.pathname + (packed || hash.startsWith("#ld=") || !location.hash ? "#recipes" : location.hash));
    renderAll();
    logLink(failed ? "couldn't unpack: " + failed : sent ? `opened the recipe${photo ? " with its photo" : ""}` : shared ? "read the page link" : "no recipe or link in it");
  }
  if (failed) openModal(`<div class="m-head"><h2>Couldn't read that recipe</h2>${closeBtn}</div><div class="m-body"><p style="margin:0">Forkast got a recipe from the page but couldn't unpack it (${esc(failed)}). Forkast version ${APP_VERSION}.</p></div>`, { narrow: true });
  else if (sent) {
    // Sending a recipe that's already in the box (same page) adds the copied photo to it instead of making a duplicate.
    for (let i = 0; i < 30 && !state.recipesLoaded; i++) await new Promise(r => setTimeout(r, 100));
    const have = sent.sourceUrl && [...state.recipes.values()].find(r => r.sourceUrl === sent.sourceUrl);
    if (have) {
      if (photo && !(have.imageIds || []).length) {
        const rec = { ...have, imageIds: [await backend.putImage(photo)] };
        delete rec.thumbUrl;
        await saveRecipe(rec);
        toast("Saved the photo with “" + have.title + "”");
      } else toast("“" + have.title + "” is already in your recipes");
      openDetail(have.id);
      return;
    }
    // The copied photo is saved with the recipe like one you took, so it syncs to your other devices.
    clearPending();
    if (photo) pendingImages.push({ blob: photo, url: URL.createObjectURL(photo) });
    openEditor(sent, true);
  } else if (shared) openAdd("link", shared);
})();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { store.refresh(); scheduleSync(0); } });
if ("serviceWorker" in navigator && window.isSecureContext) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("Service worker:", e)));
})();
