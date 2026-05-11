function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const scrapeState = {
  cancelled: false,
  running: false,
};

function scrapeResetStart() {
  scrapeState.cancelled = false;
}

function scrapeCancel() {
  scrapeState.cancelled = true;
}

function scrapeIsCancelled() {
  return scrapeState.cancelled;
}

const SNOW = "\\d{17,19}";

function isSnowflake(s) {
  return typeof s === "string" && new RegExp(`^${SNOW}$`).test(s);
}

function extractIdFromCustomAvatarUrl(url) {
  if (!url) return null;
  if (url.includes("/embed/avatars/")) return null;
  const match = url.match(new RegExp(`/avatars/(${SNOW})/`));
  return match ? match[1] : null;
}

function pathContextIds() {
  const m = window.location.pathname.match(/^\/channels\/(\d{17,19})\/(\d+)/);
  if (!m) return { guildId: null, channelId: null };
  return { guildId: m[1], channelId: m[2] };
}

function extractUserIdFromMemberRow(row) {
  const { guildId, channelId } = pathContextIds();
  const reject = new Set();
  if (guildId) reject.add(guildId);
  if (channelId && /^\d{17,19}$/.test(channelId)) reject.add(channelId);

  const withUser = row.querySelector("[data-user-id]");
  if (withUser) {
    const id = withUser.getAttribute("data-user-id");
    if (isSnowflake(id) && !reject.has(id)) return id;
  }

  for (const el of row.querySelectorAll("[data-user-id]")) {
    const id = el.getAttribute("data-user-id");
    if (isSnowflake(id) && !reject.has(id)) return id;
  }

  for (const a of row.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href") || "";
    const m = href.match(new RegExp(`/users/(${SNOW})(?:/|\\?|$)`));
    if (m && !reject.has(m[1])) return m[1];
  }

  for (const el of row.querySelectorAll("[data-list-item-id]")) {
    const v = el.getAttribute("data-list-item-id") || "";
    const m1 = v.match(new RegExp(`members[_\\-](${SNOW})`, "i"));
    if (m1 && !reject.has(m1[1])) return m1[1];
    const m2 = v.match(new RegExp(`___(${SNOW})(?:$|_|\\b)`));
    if (m2 && !reject.has(m2[1])) return m2[1];
  }

  const snippet = (row.innerHTML || "").slice(0, 14000);
  const userHref = [...snippet.matchAll(new RegExp(`/users/(${SNOW})(?:/|"|'|\\?|$|>)`, "g"))];
  for (const m of userHref) {
    if (m[1] && !reject.has(m[1])) return m[1];
  }

  for (const img of row.querySelectorAll('img[src*="cdn.discordapp.com/avatars/"]')) {
    const id = extractIdFromCustomAvatarUrl(img.getAttribute("src") || "");
    if (id && !reject.has(id)) return id;
  }

  return null;
}

function isLikelySuggestedSectionRow(row) {
  let p = row.parentElement;
  let depth = 0;
  while (p && depth < 14) {
    const t = (p.textContent || "").slice(0, 200).toLowerCase();
    if (
      t.includes("sugest") ||
      t.includes("suggest") ||
      t.includes("mutual") ||
      t.includes("em comum") ||
      t.includes("add friend") ||
      t.includes("adicionar amigo")
    ) {
      return true;
    }
    p = p.parentElement;
    depth += 1;
  }
  return false;
}

function rejectGuildChannelIds() {
  const { guildId, channelId } = pathContextIds();
  const reject = new Set();
  if (guildId) reject.add(guildId);
  if (channelId && /^\d{17,19}$/.test(channelId)) reject.add(channelId);
  return reject;
}

function listitemAncestor(el, root) {
  let p = el;
  while (p && root.contains(p)) {
    if (p.getAttribute && p.getAttribute("role") === "listitem") return p;
    if (p === root) break;
    p = p.parentElement;
  }
  return null;
}

function collectMemberIds(root, bucket) {
  if (!root) return 0;
  const before = bucket.size;
  const reject = rejectGuildChannelIds();
  root.querySelectorAll("[data-user-id]").forEach((el) => {
    if (!root.contains(el)) return;
    const li = listitemAncestor(el, root);
    if (li && isLikelySuggestedSectionRow(li)) return;
    const id = el.getAttribute("data-user-id");
    if (isSnowflake(id) && !reject.has(id)) bucket.add(id);
  });
  root.querySelectorAll('[role="listitem"]').forEach((row) => {
    if (!root.contains(row)) return;
    if (isLikelySuggestedSectionRow(row)) return;
    const id = extractUserIdFromMemberRow(row);
    if (id && !reject.has(id)) bucket.add(id);
  });
  return bucket.size - before;
}

function getMembersListEl() {
  return document.querySelector("[data-list-id^='members-']");
}

function isMemberListVisible() {
  const el = getMembersListEl();
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const st = window.getComputedStyle(el);
  if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return false;
  return r.width > 12 && r.height > 20;
}

function memberListToggleButton() {
  const want = [
    '[role="button"][aria-label="Mostrar lista de membros"]',
    '[role="button"][aria-label="Show Member List"]',
    '[aria-label="Mostrar lista de membros"]',
    '[aria-label="Show Member List"]',
  ];
  for (const sel of want) {
    const el = document.querySelector(sel);
    if (el && el.getAttribute("aria-disabled") === "true") continue;
    if (el) return el;
  }
  for (const el of document.querySelectorAll('[role="button"][aria-label]')) {
    const a = (el.getAttribute("aria-label") || "").toLowerCase();
    if ((a.includes("mostrar") || a.includes("show")) && a.includes("member") && a.includes("list")) {
      if (el.getAttribute("aria-disabled") === "true") continue;
      return el;
    }
  }
  return null;
}

function memberListIndicatesOpen() {
  for (const el of document.querySelectorAll('[role="button"][aria-label]')) {
    const a = (el.getAttribute("aria-label") || "").toLowerCase();
    if ((a.includes("ocultar") || a.includes("hide") || a.includes("esconder")) && a.includes("member")) {
      return true;
    }
    if ((a.includes("ocultar") || a.includes("hide")) && a.includes("membro")) {
      return true;
    }
  }
  return false;
}

async function ensureMemberPanelOpen() {
  if (scrapeIsCancelled()) return;
  if (memberListIndicatesOpen()) return;
  if (isMemberListVisible() && getMembersListEl()?.querySelector('[role="listitem"]')) return;
  const btn = memberListToggleButton();
  if (!btn) return;
  btn.click?.();
  await sleep(160);
  for (let i = 0; i < 14; i++) {
    if (scrapeIsCancelled()) return;
    if (getMembersListEl()?.querySelector('[role="listitem"]')) break;
    await sleep(85);
  }
}

function maxScroll(el) {
  return Math.max(0, el.scrollHeight - el.clientHeight);
}

async function waitForDomIdle(root, bucket, idleMs, absoluteMaxMs) {
  const t0 = performance.now();
  let lastActivity = t0;
  const bump = () => {
    lastActivity = performance.now();
    collectMemberIds(root, bucket);
  };
  const obs =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(bump)
      : null;
  if (obs) obs.observe(root, { childList: true, subtree: true });
  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(bump);
    ro.observe(root);
  }
  bump();
  while (performance.now() - t0 < absoluteMaxMs) {
    if (scrapeIsCancelled()) break;
    await sleep(8);
    if (performance.now() - lastActivity >= idleMs) break;
  }
  if (obs) obs.disconnect();
  if (ro) ro.disconnect();
  collectMemberIds(root, bucket);
}

function focusMemberList(root) {
  try {
    root.focus({ preventScroll: true });
  } catch {}
}

async function densifyScrollSamples(root, ids) {
  const strideOf = () => Math.max(48, Math.floor(root.clientHeight * 0.34));
  let maxT = maxScroll(root);
  const stride = strideOf();
  for (let pos = 0; pos <= maxT; pos += stride) {
    if (scrapeIsCancelled()) return;
    maxT = maxScroll(root);
    root.scrollTop = Math.min(maxT, pos);
    await waitForDomIdle(root, ids, 22, 1400);
    collectMemberIds(root, ids);
  }
  if (scrapeIsCancelled()) return;
  maxT = maxScroll(root);
  root.scrollTop = maxT;
  await waitForDomIdle(root, ids, 32, 2200);
  collectMemberIds(root, ids);
}

async function scrapeUntilEndOfMemberList(root, ids) {
  const wallEnd = performance.now() + 180000;
  const idleAfterScrollMs = 56;
  const idleMaxPerWaitMs = 7200;
  let settleBottom = 0;
  let prevH = root.scrollHeight;
  let prevCount = ids.size;
  let bottomPasses = 0;

  focusMemberList(root);
  root.scrollTop = 0;
  await waitForDomIdle(root, ids, 48, idleMaxPerWaitMs);
  if (scrapeIsCancelled()) return;
  collectMemberIds(root, ids);

  while (performance.now() < wallEnd && !scrapeIsCancelled()) {
    const maxTop = maxScroll(root);
    const step = Math.max(80, Math.floor(root.clientHeight * 0.78));
    const beforeTop = root.scrollTop;
    const beforeH = root.scrollHeight;
    const beforeIds = ids.size;

    const mt = maxScroll(root);
    root.scrollTop = Math.min(mt, beforeTop + step);
    if (root.scrollTop >= mt - 4) root.scrollTop = mt;
    await waitForDomIdle(root, ids, idleAfterScrollMs, idleMaxPerWaitMs);
    if (scrapeIsCancelled()) break;

    const mt2 = maxScroll(root);
    const atBottom = root.scrollTop >= mt2 - 2;
    if (atBottom) {
      bottomPasses += 1;
      if (bottomPasses === 1 || bottomPasses % 5 === 0) {
        const items = root.querySelectorAll('[role="listitem"]');
        const last = items[items.length - 1];
        if (last) {
          last.scrollIntoView({ block: "end", behavior: "instant" });
          await waitForDomIdle(root, ids, 48, idleMaxPerWaitMs);
        }
      }
    } else {
      bottomPasses = 0;
    }
    if (scrapeIsCancelled()) break;

    collectMemberIds(root, ids);
    const afterH = root.scrollHeight;
    const afterIds = ids.size;
    const grew = afterH > beforeH || afterH > prevH;
    const newIds = afterIds > beforeIds || afterIds > prevCount;

    if (grew || newIds) {
      settleBottom = 0;
      prevH = afterH;
      prevCount = afterIds;
      continue;
    }

    if (atBottom) {
      settleBottom += 1;
      if (settleBottom >= 8) break;
    } else {
      settleBottom = 0;
    }

    prevH = afterH;
    prevCount = afterIds;

    if (root.scrollTop <= beforeTop + 2 && !atBottom && !grew && !newIds) {
      root.scrollTop = Math.min(maxScroll(root), beforeTop + Math.max(24, Math.floor(step * 0.32)));
      await waitForDomIdle(root, ids, idleAfterScrollMs, 4000);
      collectMemberIds(root, ids);
    }
  }

  if (!scrapeIsCancelled()) {
    await densifyScrollSamples(root, ids);
  }

  if (scrapeIsCancelled()) return;

  root.scrollTop = maxScroll(root);
  await waitForDomIdle(root, ids, 36, 5000);
  collectMemberIds(root, ids);

  root.scrollTop = 0;
  await waitForDomIdle(root, ids, 28, 3500);
  collectMemberIds(root, ids);
}

async function runScraper() {
  scrapeResetStart();
  await ensureMemberPanelOpen();
  if (scrapeIsCancelled()) return [];
  await sleep(100);
  if (scrapeIsCancelled()) return [];

  const ids = new Set();
  const root = getMembersListEl();
  if (!root) {
    return [];
  }

  const originalTop = root.scrollTop;
  try {
    collectMemberIds(root, ids);
    await waitForDomIdle(root, ids, 55, 8000);
    if (scrapeIsCancelled()) return Array.from(ids);

    await scrapeUntilEndOfMemberList(root, ids);

    if (!scrapeIsCancelled()) {
      root.scrollTop = originalTop;
      await waitForDomIdle(root, ids, 24, 2200);
      collectMemberIds(root, ids);
    }
  } finally {
    try {
      root.scrollTop = originalTop;
    } catch {}
  }

  return Array.from(ids);
}

function parseGuildIdFromUrl() {
  const m = window.location.pathname.match(/^\/channels\/(\d{17,19})\//);
  return m ? m[1] : null;
}

function serverNameFromDocumentTitle() {
  const t = (document.title || "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const segments = (sep) => t.split(sep).map((s) => s.trim()).filter(Boolean);
  const byPipe = segments(/\s*\|\s*/);
  if (byPipe.length >= 3 && /^discord$/i.test(byPipe[byPipe.length - 1])) {
    return byPipe[byPipe.length - 2] || null;
  }
  const byDot = segments(/\s*·\s*/);
  if (byDot.length >= 3 && /^discord$/i.test(byDot[byDot.length - 1])) {
    return byDot[byDot.length - 2] || null;
  }
  const byDash = segments(/\s*-\s*/);
  if (byDash.length >= 3 && /^discord$/i.test(byDash[byDash.length - 1])) {
    return byDash[byDash.length - 2] || null;
  }
  if (byPipe.length === 3 && /^discord$/i.test(byPipe[2])) {
    return byPipe[1] || null;
  }
  return null;
}

function getGuildNameFromChannelHeader() {
  const dd = document.querySelector('[class*="guildDropdown"]');
  if (dd) {
    const h2 = dd.querySelector("h2");
    const fromH2 = h2?.textContent?.trim();
    if (fromH2) return fromH2;
    const ar = dd.getAttribute("aria-label") || "";
    const m = ar.match(/^(.+?),\s*(ações de servidor|server actions|serveraktionen|acciones)/i);
    if (m) return m[1].trim();
    const cut = ar.split(",")[0]?.trim();
    if (cut) return cut;
  }
  return null;
}

function getGuildIconUrl(guildId) {
  const navImg = document.querySelector(`[data-list-item-id="guildsnav___${guildId}"] img[src*="cdn.discordapp.com/icons/"]`);
  const navSrc = navImg?.getAttribute("src");
  if (navSrc) return navSrc;
  const any = document.querySelector(`img[src*="/icons/${guildId}/"]`);
  return any?.getAttribute("src") || null;
}

function getGuildNameFromNav(guildId) {
  const item = document.querySelector(`[data-list-item-id="guildsnav___${guildId}"]`);
  if (item) {
    const label = item.getAttribute("aria-label");
    if (label && label.trim()) return label.trim();
  }
  return null;
}

function getGuildPreview() {
  const guildId = parseGuildIdFromUrl();
  if (!guildId) {
    return {
      mode: "dm",
      guildId: null,
      name: "Mensagens diretas",
      description: "",
      iconUrl: null,
    };
  }
  const iconUrl = getGuildIconUrl(guildId);
  const name =
    getGuildNameFromChannelHeader() ||
    getGuildNameFromNav(guildId) ||
    serverNameFromDocumentTitle() ||
    "Servidor";
  return {
    mode: "guild",
    guildId,
    name,
    description: "",
    iconUrl,
  };
}

function sortIds(ids) {
  return ids.sort((a, b) => {
    try {
      if (BigInt(a) < BigInt(b)) return -1;
      if (BigInt(a) > BigInt(b)) return 1;
      return 0;
    } catch {
      return a.localeCompare(b);
    }
  });
}

const PANEL_HOST_ID = "bitcord-scraper-host";

function renderGuildInto(guildEl, g) {
  guildEl.classList.remove("bc-show");
  guildEl.textContent = "";
  if (!g || g.mode !== "guild" || !g.guildId) return;
  guildEl.classList.add("bc-show");
  if (g.iconUrl) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = g.iconUrl;
    guildEl.appendChild(img);
  } else {
    const ph = document.createElement("div");
    ph.className = "ph";
    ph.textContent = (g.name || "?").replace(/\s+/g, "").slice(0, 2).toUpperCase() || "?";
    guildEl.appendChild(ph);
  }
  const nm = document.createElement("div");
  nm.className = "nm";
  nm.textContent = g.name || "Servidor";
  guildEl.appendChild(nm);
  const idRow = document.createElement("div");
  idRow.className = "id";
  idRow.appendChild(document.createTextNode("ID "));
  const span = document.createElement("span");
  span.className = "idv";
  span.textContent = g.guildId;
  idRow.appendChild(span);
  guildEl.appendChild(idRow);
}

function destroyScraperPanel() {
  const h = document.getElementById(PANEL_HOST_ID);
  if (h) h.remove();
}

function getPanelShadow() {
  const h = document.getElementById(PANEL_HOST_ID);
  return h?.shadowRoot || null;
}

function mountScraperPanel() {
  if (document.getElementById(PANEL_HOST_ID)) return;

  const host = document.createElement("div");
  host.id = PANEL_HOST_ID;
  host.setAttribute("data-bitcord-scraper", "1");
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
<style>
  * { box-sizing: border-box; }
  .bc-card {
    position: fixed;
    z-index: 2147483646;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 300px;
    max-width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
    display: flex;
    flex-direction: column;
    background: #1a1a1a;
    color: #fff;
    border-radius: 12px;
    border: 1px solid #333;
    box-shadow: 0 12px 40px rgba(0,0,0,0.55);
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 12px;
    overflow: hidden;
    user-select: none;
  }
  .bc-head {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 11px 32px 11px 12px;
    background: #222;
    border-bottom: 1px solid #333;
    cursor: grab;
  }
  .bc-head:active { cursor: grabbing; }
  .bc-title { font-weight: 600; font-size: 13px; text-align: center; }
  .bc-close {
    position: absolute;
    right: 6px;
    top: 50%;
    transform: translateY(-50%);
    border: none;
    background: transparent;
    color: #666;
    width: 22px;
    height: 22px;
    padding: 0;
    margin: 0;
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
    border-radius: 4px;
    font-weight: 300;
  }
  .bc-close:hover { color: #aaa; background: rgba(255,255,255,0.06); }
  .bc-body { padding: 12px; display: flex; flex-direction: column; gap: 10px; min-height: 0; }
  .bc-warn {
    margin: 0;
    font-size: 10px;
    line-height: 1.4;
    color: #a8945c;
    background: #252318;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid #3a3528;
  }
  .bc-guild { text-align: center; padding: 8px 0; border-bottom: 1px solid #333; display: none; }
  .bc-guild.bc-show { display: block; }
  .bc-guild img { width: 48px; height: 48px; border-radius: 12px; object-fit: cover; margin-bottom: 6px; }
  .bc-guild .ph {
    width: 48px; height: 48px; border-radius: 12px; background: #5865F2;
    display: inline-flex; align-items: center; justify-content: center;
    font-weight: 700; font-size: 16px; margin-bottom: 6px;
  }
  .bc-guild .nm { font-weight: 600; margin-bottom: 4px; word-break: break-word; }
  .bc-guild .id { font-family: ui-monospace, monospace; font-size: 10px; color: #888; }
  .bc-status {
    min-height: 36px; display: flex; align-items: center; justify-content: center;
    text-align: center; background: #262626; border-radius: 8px; padding: 8px;
    font-size: 11px;
  }
  .bc-ids-wrap {
    display: none;
    background: #262626;
    border-radius: 8px;
    padding: 8px;
    max-height: none;
    overflow: visible;
  }
  .bc-ids-wrap.bc-show { display: block; }
  .bc-ids-wrap.bc-scroll {
    max-height: calc(11px * 1.5 * 10 + 8px);
    overflow-y: auto;
  }
  .bc-ids-wrap pre {
    margin: 0;
    font-family: ui-monospace, monospace;
    font-size: 10px;
    white-space: pre-wrap;
    word-break: break-all;
    color: #eee;
    user-select: text;
  }
  .bc-actions { display: flex; flex-direction: column; gap: 8px; }
  .bc-primary {
    width: 100%;
    padding: 10px;
    border: none;
    border-radius: 8px;
    background: #fff;
    color: #111;
    font-weight: 600;
    cursor: pointer;
    font-size: 12px;
  }
  .bc-primary:disabled { background: #555; color: #999; cursor: not-allowed; }
  .bc-secondary {
    width: 100%;
    padding: 10px;
    border: none;
    border-radius: 8px;
    background: #404040;
    color: #fff;
    font-weight: 600;
    cursor: pointer;
    font-size: 12px;
    display: none;
  }
  .bc-secondary.bc-show { display: block; }
  .bc-beta { margin: 0; text-align: center; font-size: 10px; color: #777; }
</style>
<div class="bc-card" id="bc_card">
  <div class="bc-head" id="bc_drag">
    <span class="bc-title">BitCord Scraper</span>
    <button type="button" class="bc-close" id="bc_close" title="Fechar e parar">×</button>
  </div>
  <div class="bc-body">
    <p class="bc-warn">Enquanto coleta: não mexas no Discord (outro canal, minimizar aba).</p>
    <div class="bc-guild" id="bc_guild"></div>
    <div class="bc-status" id="bc_status">Coletar IDs quando quiser.</div>
    <div class="bc-ids-wrap" id="bc_ids_wrap"><pre id="bc_ids"></pre></div>
    <div class="bc-actions">
      <button type="button" class="bc-primary" id="bc_scrape">Coletar IDs</button>
      <button type="button" class="bc-secondary" id="bc_copy">Copiar IDs</button>
    </div>
    <p class="bc-beta">Ferramenta em BETA</p>
  </div>
</div>
`;

  const card = shadow.getElementById("bc_card");
  const dragEl = shadow.getElementById("bc_drag");
  const closeBtn = shadow.getElementById("bc_close");
  const statusEl = shadow.getElementById("bc_status");
  const guildEl = shadow.getElementById("bc_guild");
  const idsWrap = shadow.getElementById("bc_ids_wrap");
  const idsPre = shadow.getElementById("bc_ids");
  const scrapeBtn = shadow.getElementById("bc_scrape");
  const copyBtn = shadow.getElementById("bc_copy");

  const syncGuild = () => {
    renderGuildInto(guildEl, getGuildPreview());
  };

  const setIdsScroll = (n) => {
    idsWrap.classList.toggle("bc-scroll", n > 10);
  };

  let collected = [];

  scrapeBtn.addEventListener("click", async () => {
    if (scrapeState.running) return;
    scrapeState.running = true;
    scrapeBtn.disabled = true;
    statusEl.textContent = "Coletando…";
    collected = [];
    idsWrap.classList.remove("bc-show");
    copyBtn.classList.remove("bc-show");
    setIdsScroll(0);
    try {
      const raw = await runScraper();
      collected = sortIds(raw);
      if (scrapeIsCancelled()) {
        statusEl.textContent = `Parado. ${collected.length} ID(s) até o momento.`;
      } else if (collected.length) {
        idsPre.textContent = collected.join("\n");
        idsWrap.classList.add("bc-show");
        setIdsScroll(collected.length);
        statusEl.textContent = `${collected.length} IDs`;
        copyBtn.classList.add("bc-show");
      } else {
        statusEl.textContent = "Nenhum ID. Abre a lista de membros ou outro canal e tenta de novo.";
      }
    } catch {
      statusEl.textContent = "Erro ao coletar.";
    } finally {
      scrapeState.running = false;
      scrapeBtn.disabled = false;
      scrapeResetStart();
      syncGuild();
    }
  });

  copyBtn.addEventListener("click", () => {
    if (!collected.length) return;
    navigator.clipboard.writeText(collected.join("\n")).then(() => {
      statusEl.textContent = "Copiado.";
      setTimeout(() => {
        statusEl.textContent = `${collected.length} IDs`;
      }, 1600);
    });
  });

  const hardClose = async () => {
    scrapeCancel();
    scrapeBtn.disabled = true;
    let n = 0;
    while (scrapeState.running && n < 600) {
      await sleep(50);
      n += 1;
    }
    scrapeBtn.disabled = false;
    destroyScraperPanel();
  };

  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    hardClose();
  });

  card.addEventListener("mousedown", (e) => e.stopPropagation());
  card.addEventListener("click", (e) => e.stopPropagation());

  let drag = null;
  dragEl.addEventListener("mousedown", (e) => {
    if (e.target.closest("button")) return;
    const r = card.getBoundingClientRect();
    drag = { x: e.clientX - r.left, y: e.clientY - r.top };
    card.style.transform = "none";
    card.style.left = `${r.left}px`;
    card.style.top = `${r.top}px`;
  });

  window.addEventListener(
    "mousemove",
    (e) => {
      if (!drag) return;
      let nx = e.clientX - drag.x;
      let ny = e.clientY - drag.y;
      const pad = 8;
      const cw = card.offsetWidth;
      const ch = card.offsetHeight;
      nx = Math.max(pad, Math.min(nx, window.innerWidth - cw - pad));
      ny = Math.max(pad, Math.min(ny, window.innerHeight - ch - pad));
      card.style.left = `${nx}px`;
      card.style.top = `${ny}px`;
    },
    true
  );

  window.addEventListener(
    "mouseup",
    () => {
      drag = null;
    },
    true
  );

  syncGuild();
}

function toggleScraperPanelFromExtension() {
  if (document.getElementById(PANEL_HOST_ID)) return;
  mountScraperPanel();
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (request.action === "bitcordPanelToggle") {
    toggleScraperPanelFromExtension();
    sendResponse({ ok: true });
    return;
  }
  if (request.action === "getGuildPreview") {
    sendResponse(getGuildPreview());
    return;
  }
  sendResponse?.();
});
