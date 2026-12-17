import { DEFAULT_COUNTRIES, STARTER_RESOURCES } from "./workflows.js";

const MIN_AI_VERSION = "1.19.0";
const isVersionAtLeast = (ver, minVer) => {
  const a = String(ver || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const b = String(minVer || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return true;
};

// Deterministic version hash computed from catalog so any workflow or country edit auto-syncs to clients
const computeCatalogVersion = (countries, workflows) => {
  const s = JSON.stringify({ countries: countries || [], workflows: workflows || [] });
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "wf-" + (h >>> 0).toString(36);
};

const normalizeCountryCode = (code) => {
  const cleaned = String(code || "EG")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 8);
  return cleaned || "EG";
};

const sanitizeCountries = (list) => {
  const out = [];
  const seen = new Set();
  const src = Array.isArray(list) ? list : [];
  for (const item of src) {
    if (!item || typeof item !== "object") continue;
    const code = normalizeCountryCode(item.code);
    if (seen.has(code)) continue;
    seen.add(code);
    const name = String(item.name || code).trim() || code;
    const flag = String(item.flag || "🌐").trim() || "🌐";
    const currency = String(item.currency || "").trim().toUpperCase();
    const currencyLabel = String(item.currencyLabel || currency || "").trim();
    out.push({ code, name, flag, currency, currencyLabel });
  }
  if (out.length === 0) {
    return structuredClone(DEFAULT_COUNTRIES);
  }
  return out;
};

const sanitizeWorkflows = (list, validCodes) => {
  const src = Array.isArray(list) ? list : [];
  const codeSet = new Set(Array.isArray(validCodes) && validCodes.length ? validCodes : ["EG"]);
  const out = [];
  for (const item of src) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name || "").trim();
    if (!name) continue;
    let country = normalizeCountryCode(item.country || "EG");
    if (!codeSet.has(country)) {
      country = codeSet.has("EG") ? "EG" : Array.from(codeSet)[0];
    }
    const wf = {
      id: String(item.id || "").trim() || crypto.randomUUID(),
      name,
      country,
      url: String(item.url || "https://britishcouncil.lightning.force.com/lightning/r/Opportunity/view").trim(),
      description: String(item.description || "").trim(),
      interactions: Array.isArray(item.interactions) ? structuredClone(item.interactions) : [],
      updatedAt: item.updatedAt || new Date().toISOString(),
      createdAt: item.createdAt || new Date().toISOString()
    };
    if (item.currency !== undefined && String(item.currency).trim()) {
      wf.currency = String(item.currency).trim().toUpperCase();
    }
    if (item.manualCallLog === true) wf.manualCallLog = true;
    if (typeof item.useFlexField3 === "boolean") wf.useFlexField3 = item.useFlexField3;
    if (typeof item.useFlexField4 === "boolean") wf.useFlexField4 = item.useFlexField4;
    if (item.isWon === true) wf.isWon = true;
    if (item.skipCurrency === true) wf.skipCurrency = true;
    out.push(wf);
  }
  return out;
};

const getDefaultCatalog = () => {
  const countries = structuredClone(DEFAULT_COUNTRIES);
  const workflows = STARTER_RESOURCES.map((w) => ({
    ...structuredClone(w),
    country: w.country || "EG"
  }));
  return {
    countries,
    workflows,
    version: computeCatalogVersion(countries, workflows),
    updatedAt: new Date().toISOString()
  };
};

const applyReplacementsToString = (str, pairs) => {
  let out = String(str);
  for (const p of pairs) {
    if (!p || !p.find) continue;
    out = out.split(String(p.find)).join(String(p.replace ?? ""));
  }
  return out;
};

const deepApplyReplacements = (wf, pairs) => {
  const cloned = structuredClone(wf);
  if (!Array.isArray(pairs) || pairs.length === 0) return cloned;
  if (typeof cloned.description === "string") {
    cloned.description = applyReplacementsToString(cloned.description, pairs);
  }
  if (Array.isArray(cloned.interactions)) {
    cloned.interactions = cloned.interactions.map((step) => {
      if (!step || typeof step !== "object") return step;
      const next = { ...step };
      if (typeof next.value === "string") {
        next.value = applyReplacementsToString(next.value, pairs);
      }
      if (typeof next.key === "string") {
        next.key = applyReplacementsToString(next.key, pairs);
      }
      if (Array.isArray(next.fields)) {
        next.fields = next.fields.map((f) => {
          if (!f || typeof f !== "object") return f;
          const nf = { ...f };
          if (typeof nf.value === "string") {
            nf.value = applyReplacementsToString(nf.value, pairs);
          }
          if (typeof nf.key === "string") {
            nf.key = applyReplacementsToString(nf.key, pairs);
          }
          return nf;
        });
      }
      return next;
    });
  }
  return cloned;
};

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-admin-secret"
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS }
  });

const normalizeKey = (k) => String(k || "").trim().toUpperCase();

const generateLicenseKey = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const seg = (offset) =>
    Array.from({ length: 4 }, (_, i) => chars[bytes[offset + i] % chars.length]).join("");
  return `SNAP-${seg(0)}-${seg(4)}-${seg(8)}`;
};

const isAdmin = (request, env) => {
  const secret = env.ADMIN_SECRET;
  if (!secret) return false;
  return request.headers.get("x-admin-secret") === secret;
};

const validateLicenseRecord = (record, deviceId, { requireRegisteredDevice = false } = {}) => {
  if (!record) return { ok: false, error: "Invalid license key." };
  if (record.revoked) return { ok: false, error: "License has been revoked." };
  if (record.expiresAt && Date.now() > new Date(record.expiresAt).getTime()) {
    return { ok: false, error: "License expired. Please renew your subscription." };
  }
  const devices = Array.isArray(record.devices) ? record.devices : [];
  const maxDevices = Number(record.maxDevices) || 1;
  if (requireRegisteredDevice && deviceId && !devices.includes(deviceId)) {
    return {
      ok: false,
      error: "Device session was reset by admin. Please re-activate your license key."
    };
  }
  if (deviceId && !devices.includes(deviceId) && devices.length >= maxDevices) {
    return {
      ok: false,
      error: `Device limit reached (${devices.length}/${maxDevices}). Contact support to reset devices.`
    };
  }
  return { ok: true };
};

const ADMIN_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>SalesSnap License Admin</title>
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <style>
    :root {
      --bg: #0d1017;
      --card: #151922;
      --card-2: #10141c;
      --border: #242a36;
      --border-strong: #333b4d;
      --text: #d1d5db;
      --text-strong: #f9fafb;
      --muted: #8b95a5;
      --accent: #10b981;
      --accent-hover: #059669;
      --accent-text: #042419;
      --ok-text: #34d399;
      --err-text: #f87171;
      --info-text: #60a5fa;
      --code-bg: #10141c;
      --code-text: #e5e7eb;
      --shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
    }
    body.theme-light {
      --bg: #f8fafc;
      --card: #ffffff;
      --card-2: #f8fafc;
      --border: #e5e7eb;
      --border-strong: #d1d5db;
      --text: #374151;
      --text-strong: #111827;
      --muted: #6b7280;
      --accent: #0f6a4b;
      --accent-hover: #0b533a;
      --accent-text: #ffffff;
      --ok-text: #047857;
      --err-text: #dc2626;
      --info-text: #0284c7;
      --code-bg: #f3f4f6;
      --code-text: #111827;
      --shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
    }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; background: var(--bg); color: var(--text); margin: 0; padding: 20px 24px 40px; transition: background 0.15s ease, color 0.15s ease; -webkit-font-smoothing: antialiased; }
    .wrap { max-width: 1360px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .app-header { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 10px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; box-shadow: var(--shadow); }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand-logo { width: 32px; height: 32px; border-radius: 8px; background: var(--accent); color: var(--accent-text); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    h1 { margin: 0; font-size: 16px; font-weight: 700; color: var(--text-strong); letter-spacing: -0.015em; line-height: 1.2; }
    .brand-sub { font-size: 11.5px; color: var(--muted); }
    .admin-tabs { display: inline-flex; gap: 2px; background: var(--card-2); border: 1px solid var(--border); border-radius: 9px; padding: 3px; flex-wrap: wrap; }
    .admin-tab-btn { background: transparent; color: var(--muted); border: none; border-radius: 6px; padding: 6px 12px; font-size: 12.5px; font-weight: 600; cursor: pointer; }
    .admin-tab-btn:hover { color: var(--text-strong); background: rgba(148, 163, 184, 0.08); }
    .admin-tab-btn.active { background: var(--card); color: var(--text-strong); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08); }
    body:not(.theme-light) .admin-tab-btn.active { background: #1f2532; }

    /* Unified Connected KPI Ribbon */
    .kpi-ribbon { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 1px; background: var(--border); border: 1px solid var(--border); border-radius: 11px; overflow: hidden; box-shadow: var(--shadow); margin-bottom: 14px; }
    .stat-card { background: var(--card); padding: 12px 16px; position: relative; transition: background 0.12s ease; text-align: left; border: none; border-radius: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
    .stat-card.is-filter { cursor: pointer; }
    .stat-card.is-filter:hover { background: var(--card-2); opacity: 1; }
    .stat-card.is-filter.active-filter::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--accent); }
    .stat-lbl { font-size: 11px; color: var(--muted); font-weight: 600; display: flex; align-items: center; justify-content: space-between; width: 100%; }
    .stat-hint { font-size: 10px; font-weight: 500; opacity: 0; color: var(--accent); transition: opacity 0.12s ease; }
    .stat-card.is-filter:hover .stat-hint, .stat-card.is-filter.active-filter .stat-hint { opacity: 1; }
    .stat-val { font-size: 21px; font-weight: 700; color: var(--text-strong); margin-top: 2px; font-variant-numeric: tabular-nums; line-height: 1.15; letter-spacing: -0.02em; }
    .stat-val.green { color: var(--ok-text); }
    .stat-val.amber { color: #d97706; }
    body:not(.theme-light) .stat-val.amber { color: #fbbf24; }
    .stat-val.red { color: var(--err-text); }

    /* Unified Surface Panels */
    .surface-panel { background: var(--card); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; box-shadow: var(--shadow); }
    .surface-section { padding: 14px 18px; border-bottom: 1px solid var(--border); }
    .surface-section.tinted { background: var(--card-2); }
    .surface-toolbar { padding: 10px 18px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; background: var(--card); }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px 18px; box-shadow: var(--shadow); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .field-col { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .field-lbl { font-size: 11px; font-weight: 600; color: var(--muted); display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .lbl-chips { display: inline-flex; gap: 3px; }
    .lbl-chip { background: var(--card); color: var(--muted); border: 1px solid var(--border); border-radius: 4px; padding: 0 5px; height: 17px; font-size: 10px; font-weight: 600; cursor: pointer; }
    .lbl-chip:hover { border-color: var(--accent); color: var(--accent); }
    .secret-wrap { position: relative; display: inline-flex; align-items: center; }
    .secret-wrap input { padding-right: 34px; }
    .secret-eye { position: absolute; right: 4px; width: 28px; height: 28px; padding: 0; background: transparent; color: var(--muted); border: none; border-radius: 6px; }
    .secret-eye:hover { color: var(--text-strong); background: rgba(148, 163, 184, 0.12); }
    .search-wrap { position: relative; flex: 1; min-width: 210px; display: flex; align-items: center; }
    .search-wrap input { width: 100%; padding-left: 32px; padding-right: 28px; }
    .search-ico { position: absolute; left: 10px; color: var(--muted); pointer-events: none; }
    .search-clear { position: absolute; right: 5px; width: 22px; height: 22px; padding: 0; border-radius: 5px; background: transparent; color: var(--muted); font-size: 13px; display: none; }
    .search-clear.show { display: inline-flex; }
    .search-clear:hover { background: rgba(148, 163, 184, 0.14); color: var(--text-strong); }
    input, select, textarea { background: var(--card); color: var(--text-strong); border: 1px solid var(--border); border-radius: 7px; padding: 7px 10px; font-size: 13px; outline: none; transition: border-color 0.12s ease, box-shadow 0.12s ease; }
    .surface-toolbar input, .surface-toolbar select, .modal-card input, .modal-card select, .modal-card textarea { background: var(--card-2); }
    input:focus, select:focus, textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.14); outline: none; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    button { background: var(--accent); color: var(--accent-text); border: 1px solid transparent; border-radius: 7px; padding: 7px 13px; font-weight: 600; font-size: 12.5px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease, opacity 0.12s ease; }
    button:hover { background: var(--accent-hover); }
    button:disabled { opacity: 0.55; cursor: wait; }
    button.danger { background: #dc2626; color: #fff; }
    button.danger:hover { background: #b91c1c; }
    button.warn { background: #d97706; color: #fff; }
    button.warn:hover { background: #b45309; }
    button.blue { background: #2563eb; color: #fff; }
    button.blue:hover { background: #1d4ed8; }
    button.sec { background: var(--card); color: var(--text); border: 1px solid var(--border); }
    button.sec:hover { background: var(--card-2); border-color: var(--border-strong); color: var(--text-strong); }
    button.blue-soft, button.warn-soft, button.danger-soft, .act-btn { background: var(--card); color: var(--text); border: 1px solid var(--border); font-weight: 500; }
    button.blue-soft:hover, .act-btn:hover { background: var(--card-2); border-color: var(--border-strong); color: var(--text-strong); }
    button.warn-soft:hover, .act-btn.is-warn:hover { background: rgba(245, 158, 11, 0.08); border-color: rgba(245, 158, 11, 0.45); color: #b45309; }
    body:not(.theme-light) button.warn-soft:hover, body:not(.theme-light) .act-btn.is-warn:hover { color: #fbbf24; }
    button.danger-soft:hover, .act-btn.is-danger:hover { background: rgba(239, 68, 68, 0.08); border-color: rgba(239, 68, 68, 0.45); color: var(--err-text); }
    button.sm { padding: 4px 9px; font-size: 11.5px; border-radius: 6px; height: 27px; }
    button.icon-sm { width: 27px; height: 27px; padding: 0; border-radius: 6px; }
    .icon-btn { width: 34px; height: 34px; padding: 0; border-radius: 7px; }
    .ai-chip { background: var(--card); color: var(--muted); border: 1px solid var(--border); padding: 3px 9px; height: 24px; border-radius: 999px; font-size: 11px; font-weight: 600; gap: 5px; }
    .ai-chip::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--border-strong); flex-shrink: 0; }
    .ai-chip.on { color: var(--ok-text); border-color: rgba(16, 185, 129, 0.35); background: rgba(16, 185, 129, 0.07); }
    .ai-chip.on::before { background: #10b981; }
    .ai-chip:not(:disabled):hover { border-color: var(--border-strong); background: var(--card-2); color: var(--text-strong); }
    .ai-chip.on:not(:disabled):hover { border-color: var(--accent); background: rgba(16, 185, 129, 0.13); color: var(--ok-text); }

    /* Floating Non-Intrusive Toast Notification */
    .status-bar { position: fixed; bottom: 20px; right: 20px; z-index: 1100; max-width: 420px; display: none; align-items: center; gap: 10px; padding: 9px 14px; border-radius: 9px; font-size: 12.5px; font-weight: 600; border: 1px solid var(--border); background: var(--card); box-shadow: 0 10px 25px rgba(0,0,0,0.18); animation: popIn 0.14s ease; }
    .status-bar.show { display: inline-flex; }
    .status-bar.ok { border-color: rgba(16, 185, 129, 0.4); color: var(--ok-text); }
    .status-bar.err { border-color: rgba(239, 68, 68, 0.45); color: var(--err-text); }
    .status-bar.info { border-color: rgba(56, 189, 248, 0.4); color: var(--info-text); }

    .auth-gate { text-align: center; padding: 48px 20px; }
    .auth-gate-icon { width: 44px; height: 44px; border-radius: 10px; background: var(--card-2); border: 1px solid var(--border); color: var(--text-strong); display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px; }
    .auth-gate h2 { margin: 0 0 6px; font-size: 17px; font-weight: 700; color: var(--text-strong); }
    .auth-gate p { margin: 0 auto; max-width: 440px; font-size: 13px; color: var(--muted); line-height: 1.5; }
    .new-key-box { display: none; background: rgba(16, 185, 129, 0.06); border-bottom: 1px solid var(--border); padding: 12px 18px; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .new-key-box.show { display: flex; }
    .new-key-code { font-family: ui-monospace, monospace; font-size: 16px; font-weight: 700; color: var(--ok-text); letter-spacing: 0.04em; }
    .table-flush { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { text-align: left; padding: 11px 14px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    thead th { background: var(--card-2); color: var(--muted); font-size: 11px; font-weight: 600; white-space: nowrap; padding-top: 9px; padding-bottom: 9px; }
    tbody tr { transition: background 0.1s ease; }
    tbody tr:hover { background: var(--card-2); }
    tbody tr:last-child td { border-bottom: none; }
    th.col-right, td.col-right { text-align: right; }
    th.col-center, td.col-center { text-align: center; }
    .nowrap { white-space: nowrap; }
    code { background: var(--code-bg); padding: 2.5px 7px; border-radius: 5px; font-size: 12px; color: var(--code-text); border: 1px solid var(--border); font-weight: 600; white-space: nowrap; display: inline-block; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .key-cell { display: inline-flex; align-items: center; gap: 3px; }
    .key-code-btn { cursor: pointer; transition: border-color 0.12s ease; }
    .key-code-btn:hover { border-color: var(--accent); }
    .key-copy-btn { width: 24px; height: 24px; padding: 0; border-radius: 5px; background: transparent; color: var(--muted); border: 1px solid transparent; }
    .key-copy-btn:hover { color: var(--text-strong); background: var(--code-bg); border-color: var(--border); }
    .dev-pill-btn { background: var(--card); color: var(--text-strong); border: 1px solid var(--border); border-radius: 6px; padding: 2px 8px; font-size: 11.5px; font-weight: 600; height: 24px; font-variant-numeric: tabular-nums; }
    .dev-pill-btn:hover { border-color: var(--border-strong); background: var(--card-2); color: var(--text-strong); }
    .ver-tag { display: inline-block; font-size: 10px; font-weight: 600; padding: 1px 5px; border-radius: 4px; background: var(--card-2); border: 1px solid var(--border); color: var(--muted); margin-left: 4px; }
    .subtext { font-size: 11px; color: var(--muted); margin-top: 2px; line-height: 1.4; }
    .badge { padding: 2.5px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; display: inline-block; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .badge.ok { background: rgba(16, 185, 129, 0.11); color: #047857; }
    body:not(.theme-light) .badge.ok { color: #6ee7b7; }
    .badge.warn { background: rgba(245, 158, 11, 0.13); color: #b45309; }
    body:not(.theme-light) .badge.warn { color: #fcd34d; }
    .badge.bad { background: rgba(239, 68, 68, 0.12); color: #dc2626; }
    body:not(.theme-light) .badge.bad { color: #fca5a5; }
    .badge.owner { background: rgba(139, 92, 246, 0.13); color: #6d28d9; }
    body:not(.theme-light) .badge.owner { color: #c4b5fd; }
    .badge.info { background: var(--code-bg); border: 1px solid var(--border); color: var(--muted); }
    .act-group { display: inline-flex; align-items: center; justify-content: flex-end; gap: 4px; flex-wrap: nowrap; white-space: nowrap; }
    .move-pair { display: inline-flex; align-items: center; }
    .move-pair button { width: 25px; height: 27px; padding: 0; border-radius: 0; }
    .move-pair button:first-child { border-radius: 6px 0 0 6px; border-right: none; }
    .move-pair button:last-child { border-radius: 0 6px 6px 0; }
    .act-sep { width: 1px; height: 16px; background: var(--border); margin: 0 2px; display: inline-block; flex-shrink: 0; }
    .country-code-chip { font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; background: rgba(128,128,128,0.14); letter-spacing: 0.03em; }
    .country-pill.active .country-code-chip { background: rgba(255,255,255,0.2); }
    .wf-name-cell { min-width: 230px; max-width: 440px; }
    .wf-name-cell .subtext { line-height: 1.45; }
    .wf-tags { display: inline-flex; gap: 4px; flex-wrap: wrap; margin-left: 6px; vertical-align: middle; }
    .empty { text-align: center; padding: 32px 20px; color: var(--muted); }

    /* Custom Modal & Duration Adjuster */
    .modal-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.48); backdrop-filter: blur(2px); display: none; align-items: center; justify-content: center; padding: 16px; z-index: 999; }
    .modal-backdrop.open { display: flex; animation: fadeIn 0.12s ease; }
    .modal-card { width: 100%; max-width: 450px; background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; box-shadow: 0 20px 40px rgba(0,0,0,0.22); animation: popIn 0.14s ease; }
    .modal-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
    .modal-icon { width: 34px; height: 34px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; border: 1px solid var(--border); background: var(--card-2); color: var(--text-strong); }
    .modal-icon.blue { color: var(--info-text); }
    .modal-icon.warn { color: #d97706; }
    .modal-icon.danger { color: var(--err-text); }
    .modal-icon.ok { color: var(--ok-text); }
    .modal-title { font-size: 15.5px; font-weight: 700; color: var(--text-strong); margin: 0; }
    .modal-desc { font-size: 12.5px; color: var(--muted); line-height: 1.5; margin: 0 0 12px; }
    .modal-key-pill { display: inline-block; margin-bottom: 10px; }
    .modal-err { display: none; margin-top: 10px; padding: 8px 11px; border-radius: 9px; font-size: 12.5px; font-weight: 600; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.45); color: var(--err-text); }
    .modal-err.show { display: block; }
    .dur-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; background: var(--card-2); border: 1px solid var(--border); padding: 4px; border-radius: 10px; margin-bottom: 12px; }
    .dur-tab { background: transparent; color: var(--muted); border: none; border-radius: 7px; padding: 6px 8px; font-size: 12px; font-weight: 700; }
    .dur-tab:hover { color: var(--text-strong); transform: none; }
    .dur-tab.active.is-add { background: var(--accent); color: var(--accent-text); }
    .dur-tab.active.is-sub { background: #f59e0b; color: #1f1600; }
    .dur-tab.active.is-set { background: #2563eb; color: #fff; }
    .preset-row { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
    .preset-btn { background: var(--card-2); color: var(--text); border: 1px solid var(--border); padding: 5px 10px; border-radius: 7px; font-size: 12px; font-weight: 700; }
    .preset-btn:hover { border-color: var(--accent); color: var(--accent); }
    .preset-btn.sub:hover { border-color: #f59e0b; color: #f59e0b; }
    .dur-preview { margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--card-2); border: 1px solid var(--border); font-size: 12px; display: grid; gap: 4px; }
    .dur-preview-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
    .modal-card.wide { max-width: 880px; max-height: 90vh; display: flex; flex-direction: column; }
    .modal-scroll { overflow-y: auto; padding: 4px; margin: -4px; flex: 1; min-height: 0; }
    .country-strip { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; }
    .country-pill { background: var(--card); color: var(--text); border: 1px solid var(--border); border-radius: 9px; padding: 6px 12px; font-size: 12px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
    .country-pill.active { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
    .country-count { background: rgba(128,128,128,0.2); border-radius: 999px; padding: 1px 7px; font-size: 11px; }
    .wf-step-card { background: var(--card-2); border: 1px solid var(--border); border-radius: 11px; padding: 10px 12px; margin-bottom: 9px; }
    .wf-step-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
    .wf-step-badge { background: rgba(16,185,129,0.16); color: var(--ok-text); padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 800; }
    .wf-field-row { display: grid; grid-template-columns: 1.3fr 1.3fr 95px 115px auto; gap: 6px; align-items: center; margin-bottom: 6px; }
    .wf-mini-chips { display: flex; gap: 5px; flex-wrap: wrap; margin-top: 4px; margin-bottom: 6px; }
    .wf-chip { background: var(--card); color: var(--muted); border: 1px solid var(--border); border-radius: 6px; padding: 2px 7px; font-size: 10.5px; font-weight: 700; cursor: pointer; }
    .wf-chip:hover { color: var(--accent); border-color: var(--accent); }
    .wf-textarea { width: 100%; min-height: 220px; background: var(--card-2); color: var(--text-strong); border: 1px solid var(--border); border-radius: 9px; padding: 10px; font-family: ui-monospace, monospace; font-size: 12px; outline: none; resize: vertical; }
    .wf-textarea.is-masked { -webkit-text-security: disc; }
    .wf-meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; margin-bottom: 10px; }
    .wf-preview-pills { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
    .wf-preview-pill { background: var(--code-bg); border: 1px solid var(--border); color: var(--text); border-radius: 6px; padding: 2px 6px; font-size: 10.5px; }
    .clone-list-box { max-height: 180px; overflow-y: auto; border: 1px solid var(--border); border-radius: 9px; padding: 8px; background: var(--card-2); margin: 8px 0; }
    .clone-chk-row { display: flex; align-items: center; gap: 8px; padding: 4px 2px; font-size: 12.5px; }
    .repl-row { display: grid; grid-template-columns: 1fr 1fr auto; gap: 6px; margin-bottom: 6px; align-items: center; }
    .create-grid { display: grid; grid-template-columns: 1.3fr 1.15fr 98px 155px 86px auto auto; gap: 8px; align-items: end; }
    @media (max-width: 980px) {
      .create-grid { grid-template-columns: 1fr 1fr; }
      .kpi-ribbon { grid-template-columns: repeat(2, 1fr); }
    }
    @media (max-width: 720px) {
      body { padding: 12px; }
      .app-header { flex-direction: column; align-items: stretch; }
      .secret-wrap { flex: 1; }
      .secret-wrap input { width: 100% !important; }
      .wf-field-row { grid-template-columns: 1fr; }
      .create-grid { grid-template-columns: 1fr; }
      .kpi-ribbon { grid-template-columns: 1fr 1fr; }
    }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes popIn { from { opacity: 0; transform: scale(0.95) translateY(4px); } to { opacity: 1; transform: scale(1) translateY(0); } }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="app-header">
      <div class="brand">
        <div class="brand-logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><path d="M13 2L3 14h8l-2 8 10-12h-8l2-8z"/></svg>
        </div>
        <div>
          <h1>SalesSnap Admin</h1>
          <div class="brand-sub">Licenses, devices, countries &amp; cloud workflows</div>
        </div>
      </div>

      <nav id="header-tabs" class="admin-tabs" role="tablist" aria-label="Admin sections" style="display:none;">
        <button id="tab-btn-licenses" type="button" role="tab" aria-selected="true" aria-controls="tab-licenses" class="admin-tab-btn active" onclick="switchAdminTab('licenses')">
          <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
          <span>Licenses</span>
        </button>
        <button id="tab-btn-workflows" type="button" role="tab" aria-selected="false" aria-controls="tab-workflows" class="admin-tab-btn" onclick="switchAdminTab('workflows')">
          <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          <span>Workflows &amp; Countries</span>
        </button>
        <button id="tab-btn-ai" type="button" role="tab" aria-selected="false" aria-controls="tab-ai" class="admin-tab-btn" onclick="switchAdminTab('ai')">
          <svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
          <span>Cloud AI Keys</span>
        </button>
      </nav>

      <div class="row">
        <button id="btn-theme" type="button" class="sec icon-btn" onclick="toggleTheme()" title="Toggle Light / Dark Mode" aria-label="Toggle Theme"></button>
        <div class="secret-wrap">
          <input id="secret" type="password" placeholder="Admin Secret..." style="width:195px" aria-label="Admin Secret" autocomplete="current-password" />
          <button id="btn-eye" type="button" class="secret-eye" onclick="toggleSecretVisibility()" title="Show / Hide Secret" aria-label="Show or Hide Admin Secret"></button>
        </div>
        <button id="btn-connect" type="button" onclick="connectAll()">Connect &amp; Refresh</button>
        <button id="btn-signout" type="button" class="sec" onclick="signOutAdmin()" style="display:none;" title="Clear Admin Secret from this session">Sign Out</button>
      </div>
    </header>

    <div id="status-bar" class="status-bar" role="status" aria-live="polite" onclick="this.classList.remove('show')" title="Click to dismiss"></div>

    <div id="auth-gate" class="card auth-gate">
      <div class="auth-gate-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      </div>
      <h2>Admin Authentication Required</h2>
      <p>Enter your Admin Secret in the top bar and click <strong>Connect &amp; Refresh</strong> to manage licenses, countries, workflows, and Cloud AI keys.</p>
    </div>

    <div id="admin-workspace" style="display:none;">
      <div id="tab-licenses" role="tabpanel">
        <div class="kpi-ribbon" id="stats">
          <button type="button" class="stat-card is-filter active-filter" data-kpi-filter="all" onclick="filterByKpi('all')">
            <div class="stat-lbl"><span>Total Keys</span><span class="stat-hint">Show all</span></div>
            <div class="stat-val" id="st-total">0</div>
          </button>
          <button type="button" class="stat-card is-filter" data-kpi-filter="active" onclick="filterByKpi('active')">
            <div class="stat-lbl"><span>Active Keys</span><span class="stat-hint">Filter</span></div>
            <div class="stat-val green" id="st-active">0</div>
          </button>
          <button type="button" class="stat-card is-filter" data-kpi-filter="soon" onclick="filterByKpi('soon')">
            <div class="stat-lbl"><span>Expiring &le; 3d</span><span class="stat-hint">Filter</span></div>
            <div class="stat-val amber" id="st-soon">0</div>
          </button>
          <div class="stat-card">
            <div class="stat-lbl"><span>Active Devices</span></div>
            <div class="stat-val" id="st-devices">0</div>
          </div>
          <button type="button" class="stat-card is-filter" data-kpi-filter="bad" onclick="filterByKpi('bad')">
            <div class="stat-lbl"><span>Revoked / Expired</span><span class="stat-hint">Filter</span></div>
            <div class="stat-val red" id="st-bad">0</div>
          </button>
        </div>

        <div class="surface-panel">
          <div class="surface-section tinted">
            <div class="create-grid">
              <div class="field-col">
                <label class="field-lbl" for="cust">Customer</label>
                <input id="cust" placeholder="e.g. Ahmed / Company" />
              </div>
              <div class="field-col">
                <label class="field-lbl" for="notes">Notes</label>
                <input id="notes" placeholder="Optional (phone, team)" />
              </div>
              <div class="field-col">
                <label class="field-lbl" for="plan">Plan</label>
                <select id="plan" onchange="onPlanChange()"><option value="PRO">PRO</option><option value="TRIAL">TRIAL</option><option value="OWNER">OWNER</option></select>
              </div>
              <div class="field-col">
                <label class="field-lbl" for="days">
                  <span>Days</span>
                  <span class="lbl-chips">
                    <button type="button" class="lbl-chip" onclick="document.getElementById('days').value=7" title="7 days">7d</button>
                    <button type="button" class="lbl-chip" onclick="document.getElementById('days').value=30" title="30 days">30d</button>
                    <button type="button" class="lbl-chip" onclick="document.getElementById('days').value=365" title="1 year">1y</button>
                    <button type="button" class="lbl-chip" onclick="document.getElementById('days').value=0" title="0 = Lifetime (Never Expires)">&infin;</button>
                  </span>
                </label>
                <input id="days" type="number" value="30" min="0" max="36500" title="0 = Lifetime" />
              </div>
              <div class="field-col">
                <label class="field-lbl" for="maxDev">Devices</label>
                <input id="maxDev" type="number" value="1" min="1" max="500" />
              </div>
              <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;height:35px;" title="Enable Call AI feature for this license (v1.19.0+)"><input id="create-ai" type="checkbox" /> Call AI</label>
              <button id="btn-create" type="button" style="height:35px;" onclick="createKey()">+ Generate Key</button>
            </div>
          </div>

          <div id="new-key-box" class="new-key-box">
            <div>
              <div style="font-size:11.5px;color:var(--muted);margin-bottom:2px;font-weight:600;">New License Key Ready:</div>
              <div id="new-key-val" class="new-key-code"></div>
            </div>
            <div class="row">
              <button type="button" class="sm" onclick="copyText(document.getElementById('new-key-val').textContent)">Copy Key</button>
              <button type="button" class="sec sm" onclick="copyInvite(document.getElementById('new-key-val').textContent)">Copy Activation Message</button>
              <button type="button" class="sec icon-sm" onclick="document.getElementById('new-key-box').classList.remove('show')" title="Dismiss">&times;</button>
            </div>
          </div>

          <div class="surface-toolbar">
            <div class="search-wrap">
              <svg class="search-ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input id="search" placeholder="Search by key, customer, or notes..." oninput="onSearchInput()" />
              <button id="search-clear" type="button" class="search-clear" onclick="clearSearch()" aria-label="Clear search">&times;</button>
            </div>
            <div class="row">
              <select id="filter-status" onchange="syncKpiHighlight(); renderTable();" aria-label="Filter by status">
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="soon">Expiring Soon (&le; 3d)</option>
                <option value="bad">Revoked / Expired</option>
                <option value="expired">Expired Only</option>
                <option value="revoked">Revoked Only</option>
              </select>
              <select id="sort-keys" onchange="renderTable()" aria-label="Sort keys">
                <option value="newest">Sort: Newest</option>
                <option value="expiring">Sort: Expiring Soonest</option>
                <option value="seen">Sort: Recently Seen</option>
                <option value="name">Sort: Customer A-Z</option>
              </select>
              <button type="button" class="sec sm" onclick="exportKeys('json')" title="Download backup as JSON">Export JSON</button>
              <button type="button" class="sec sm" onclick="exportKeys('csv')" title="Download spreadsheet as CSV">Export CSV</button>
            </div>
          </div>

          <div class="table-flush">
            <table>
              <thead><tr><th>Key</th><th>Customer</th><th>Plan</th><th>Call AI</th><th>Remaining / Expires</th><th>Devices</th><th>Last Seen</th><th>Status</th><th class="col-right">Actions</th></tr></thead>
              <tbody id="tbody"><tr><td colspan="9" class="empty">No license keys loaded yet.</td></tr></tbody>
            </table>
          </div>
        </div>
      </div>

      <div id="tab-workflows" role="tabpanel" style="display:none;">
        <div class="surface-panel">
          <div class="surface-section tinted">
            <div class="row" style="justify-content:space-between;margin-bottom:10px;">
              <div class="row">
                <strong style="font-size:13.5px;color:var(--text-strong);">Countries</strong>
                <span class="badge ok" id="wf-ver-badge">Version: -</span>
                <span class="subtext" id="wf-counts-label" style="margin-top:0;">0 countries &bull; 0 workflows</span>
              </div>
              <div class="row">
                <button type="button" class="sm" onclick="openCountryModal(false)">+ Add Country</button>
                <button type="button" class="sec sm" onclick="openCountryModal(true)">Edit Country</button>
                <button type="button" class="danger-soft sm" onclick="confirmDeleteCountry()">Delete Country</button>
              </div>
            </div>
            <div id="country-strip" class="country-strip"></div>
          </div>

          <div class="surface-toolbar">
            <div class="row" style="flex:1;min-width:260px;">
              <button type="button" class="sm" onclick="openWorkflowEditor(null)">+ New Workflow</button>
              <button type="button" class="blue-soft sm" onclick="openCloneCountryModal()">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                <span>Clone From Country</span>
              </button>
              <div class="search-wrap" style="max-width:340px;">
                <svg class="search-ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <input id="wf-search" placeholder="Filter workflows in selected country..." oninput="renderWorkflowsTable()" style="padding-right:11px;" />
              </div>
            </div>
            <div class="row">
              <button type="button" class="sec sm" onclick="loadWorkflowsCatalog()">Reload</button>
              <button type="button" class="sec sm" onclick="exportCatalogJson()">Export JSON</button>
              <button type="button" class="sec sm" onclick="document.getElementById('wf-import-file').click()">Import JSON</button>
              <input id="wf-import-file" type="file" accept=".json" style="display:none" onchange="importCatalogJson(this)" />
              <button type="button" class="danger-soft sm" onclick="confirmResetCatalog()">Reset Defaults</button>
            </div>
          </div>

          <div class="table-flush">
            <table>
              <thead><tr><th>Workflow</th><th class="col-center">Steps</th><th>Quick Preview</th><th class="col-right">Actions</th></tr></thead>
              <tbody id="wf-tbody"><tr><td colspan="4" class="empty">Connect to load cloud workflows</td></tr></tbody>
            </table>
          </div>
        </div>
      </div>

      <div id="tab-ai" role="tabpanel" style="display:none;">
        <div class="card">
          <div class="row" style="justify-content:space-between;margin-bottom:8px;">
            <div>
              <strong style="font-size:14px;color:var(--text-strong);">Cloud AI Server Keys (Groq / Gemini)</strong>
              <div class="subtext">Saved securely in Cloudflare D1. All users with <strong>AI ON</strong> (v1.19.0+) use these keys automatically without entering any personal API key. Paste keys from multiple free Groq accounts (one per line) for round-robin load balancing and 429 failover.</div>
            </div>
            <span class="badge ok" id="admin-ai-count">0 key(s)</span>
          </div>
          <textarea id="admin-ai-keys" class="wf-textarea is-masked" style="min-height:130px;margin-bottom:10px;" placeholder="Paste 1 or more free API keys (one per line for automatic failover):&#10;gsk_... (Groq)&#10;AQ.... or AIza... (Gemini)" spellcheck="false"></textarea>
          <div class="row">
            <button id="btn-ai-save" type="button" onclick="saveAdminAiKeys()">Save Server Keys</button>
            <button id="btn-ai-test" type="button" class="sec" onclick="testAdminAiKeys()">Test All Keys</button>
            <button id="btn-ai-reveal" type="button" class="sec" onclick="toggleAdminAiReveal()" aria-pressed="false">Show Keys</button>
            <button id="btn-ai-reload" type="button" class="sec" onclick="loadAdminAiKeys()">Reload</button>
          </div>
          <div id="admin-ai-test-out" class="subtext" style="white-space:pre-line;margin-top:10px;font-size:12.5px;line-height:1.5;font-weight:600;"></div>
        </div>
      </div>
    </div>
  </div>

  <!-- Custom Modal -->
  <div id="modal-backdrop" class="modal-backdrop" onclick="if(event.target===this) closeModal()">
    <div id="modal-card" class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div id="modal-icon" class="modal-icon" aria-hidden="true"></div>
        <h2 id="modal-title" class="modal-title"></h2>
      </div>
      <div id="modal-key-wrap" class="modal-key-pill"></div>
      <p id="modal-desc" class="modal-desc"></p>
      <div id="modal-extra" class="modal-scroll"></div>
      <div id="modal-err" class="modal-err" role="alert"></div>
      <div class="modal-actions">
        <button type="button" class="sec" onclick="closeModal()">Cancel</button>
        <button id="modal-confirm-btn" type="button">Confirm</button>
      </div>
    </div>
  </div>

  <script>
    const secInput = document.getElementById("secret");
    const statusBar = document.getElementById("status-bar");
    const authGate = document.getElementById("auth-gate");
    const workspaceEl = document.getElementById("admin-workspace");
    const signOutBtn = document.getElementById("btn-signout");
    const eyeBtn = document.getElementById("btn-eye");
    const newKeyBox = document.getElementById("new-key-box");
    const newKeyVal = document.getElementById("new-key-val");
    const tbody = document.getElementById("tbody");
    const themeBtn = document.getElementById("btn-theme");
    const modalErrEl = document.getElementById("modal-err");
    let allKeys = [];
    let isConnected = false;
    let modalHandler = null;

    const sunSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
    const moonSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    const eyeOpenSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const eyeClosedSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-6.5 0-10-8-10-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

    function applyTheme(light) {
      document.body.classList.toggle("theme-light", light);
      themeBtn.innerHTML = light ? moonSvg : sunSvg;
      localStorage.setItem("snap_admin_theme", light ? "light" : "dark");
    }
    function toggleTheme() {
      applyTheme(!document.body.classList.contains("theme-light"));
    }
    applyTheme(localStorage.getItem("snap_admin_theme") === "light");

    if (eyeBtn) eyeBtn.innerHTML = eyeOpenSvg;
    function toggleSecretVisibility() {
      const showing = secInput.type === "text";
      secInput.type = showing ? "password" : "text";
      if (eyeBtn) eyeBtn.innerHTML = showing ? eyeOpenSvg : eyeClosedSvg;
    }

    function setConnectedUi(connected) {
      isConnected = Boolean(connected);
      const headerTabs = document.getElementById("header-tabs");
      if (authGate) authGate.style.display = isConnected ? "none" : "";
      if (workspaceEl) workspaceEl.style.display = isConnected ? "" : "none";
      if (headerTabs) headerTabs.style.display = isConnected ? "inline-flex" : "none";
      if (signOutBtn) signOutBtn.style.display = isConnected ? "" : "none";
    }

    function signOutAdmin() {
      sessionStorage.removeItem("snap_admin");
      secInput.value = "";
      allKeys = [];
      allCountries = [];
      allWorkflows = [];
      newKeyBox.classList.remove("show");
      setConnectedUi(false);
      showStatus("Signed out. Enter Admin Secret to reconnect.", "info");
      secInput.focus();
    }

    secInput.value = sessionStorage.getItem("snap_admin") || "";

    let statusTimer = null;
    function showStatus(msg, type) {
      if (statusTimer) { clearTimeout(statusTimer); statusTimer = null; }
      statusBar.textContent = msg;
      const t = type || "info";
      statusBar.className = "status-bar show " + t;
      if (t !== "err") {
        statusTimer = setTimeout(() => statusBar.classList.remove("show"), 3800);
      }
    }

    function showModalError(msg) {
      if (!modalErrEl) return;
      modalErrEl.textContent = String(msg || "Action failed.");
      modalErrEl.classList.add("show");
    }

    function clearModalError() {
      if (!modalErrEl) return;
      modalErrEl.textContent = "";
      modalErrEl.classList.remove("show");
    }

    function escapeHtml(str) {
      return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function openModal({ title, desc, key, tone, wide, confirmText, confirmClass, extraHtml, onConfirm }) {
      const iconMap = {
        blue: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
        edit: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
        warn: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
        danger: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
        ok: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>'
      };
      clearModalError();
      const modalCard = document.getElementById("modal-card");
      if (modalCard) modalCard.className = "modal-card" + (wide ? " wide" : "");
      const iconEl = document.getElementById("modal-icon");
      iconEl.className = "modal-icon " + (tone || "blue");
      iconEl.innerHTML = iconMap[tone || "blue"] || "";
      document.getElementById("modal-title").textContent = title || "";
      document.getElementById("modal-desc").textContent = desc || "";
      document.getElementById("modal-key-wrap").innerHTML = key ? ("<code>" + escapeHtml(key) + "</code>") : "";
      document.getElementById("modal-extra").innerHTML = extraHtml || "";
      const cBtn = document.getElementById("modal-confirm-btn");
      cBtn.textContent = confirmText || "Confirm";
      cBtn.className = confirmClass || "";
      modalHandler = onConfirm;
      cBtn.onclick = async () => {
        if (!modalHandler) return;
        clearModalError();
        cBtn.disabled = true;
        try {
          const keepOpen = await modalHandler();
          if (keepOpen !== false) closeModal();
        } catch (err) {
          showModalError(err && err.message ? err.message : "Operation failed.");
        } finally {
          cBtn.disabled = false;
        }
      };
      document.getElementById("modal-backdrop").classList.add("open");
    }

    function closeModal() {
      document.getElementById("modal-backdrop").classList.remove("open");
      const modalCard = document.getElementById("modal-card");
      if (modalCard) modalCard.className = "modal-card";
      clearModalError();
      modalHandler = null;
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeModal();
    });

    function pad2(n) { return String(n).padStart(2, "0"); }

    function fmtExactDate(iso) {
      if (!iso) return "-";
      const dt = new Date(iso);
      if (isNaN(dt.getTime())) return "-";
      return dt.getFullYear() + "-" + pad2(dt.getMonth() + 1) + "-" + pad2(dt.getDate()) +
        " " + pad2(dt.getHours()) + ":" + pad2(dt.getMinutes()) + ":" + pad2(dt.getSeconds());
    }

    function fmtRemaining(expiresAt) {
      if (!expiresAt) return { text: "Lifetime", cls: "ok", daysLeft: 9999 };
      const diff = new Date(expiresAt).getTime() - Date.now();
      if (diff <= 0) {
        const ago = Math.abs(diff);
        const d = Math.floor(ago / 86400000);
        const h = Math.floor((ago % 86400000) / 3600000);
        const m = Math.floor((ago % 3600000) / 60000);
        const s = Math.floor((ago % 60000) / 1000);
        const parts = [];
        if (d > 0) parts.push(d + "d");
        if (d > 0 || h > 0) parts.push(pad2(h) + "h");
        parts.push(pad2(m) + "m", pad2(s) + "s");
        return { text: "Expired " + parts.join(" ") + " ago", cls: "bad", daysLeft: -1 };
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      const parts = [];
      if (d > 0) parts.push(d + "d");
      if (d > 0 || h > 0) parts.push(pad2(h) + "h");
      if (d > 0 || h > 0 || m > 0) parts.push(pad2(m) + "m");
      parts.push(pad2(s) + "s");
      return { text: parts.join(" ") + " left", cls: d <= 3 ? "warn" : "ok", daysLeft: diff / 86400000 };
    }

    function fmtAgo(iso) {
      if (!iso) return "Never";
      const diff = Math.max(0, Date.now() - new Date(iso).getTime());
      if (diff < 60000) return Math.floor(diff / 1000) + "s ago";
      if (diff < 3600000) return Math.floor(diff / 60000) + "m " + pad2(Math.floor((diff % 60000) / 1000)) + "s ago";
      if (diff < 86400000) return Math.floor(diff / 3600000) + "h " + pad2(Math.floor((diff % 3600000) / 60000)) + "m ago";
      return Math.floor(diff / 86400000) + "d ago";
    }

    async function copyText(txt) {
      try {
        await navigator.clipboard.writeText(txt);
        showStatus("Copied key: " + txt, "ok");
      } catch {
        showStatus("Copy failed — select the key manually.", "err");
      }
    }

    async function copyInvite(key) {
      const rec = allKeys.find((x) => x.key === key);
      const planLbl = rec && rec.plan ? rec.plan : "PRO";
      const expLbl = rec ? (rec.expiresAt ? fmtExactDate(rec.expiresAt).slice(0, 10) : "Lifetime") : "";
      const devLbl = rec ? (rec.maxDevices || 1) : 1;
      const msg = [
        "SalesSnap License Activated",
        "Key: " + key,
        "Plan: " + planLbl + (rec && (rec.aiEnabled || planLbl === "OWNER") ? " + Call AI" : ""),
        "Devices: " + devLbl,
        expLbl ? ("Valid until: " + expLbl) : ""
      ].filter(Boolean).join("\\n");
      try {
        await navigator.clipboard.writeText(msg);
        showStatus("Copied activation details for " + key, "ok");
      } catch {
        showStatus("Copy failed.", "err");
      }
    }

    function filterByKpi(val) {
      const sel = document.getElementById("filter-status");
      if (sel) sel.value = val;
      syncKpiHighlight();
      renderTable();
    }

    function syncKpiHighlight() {
      const cur = document.getElementById("filter-status")?.value || "all";
      document.querySelectorAll("[data-kpi-filter]").forEach((el) => {
        el.classList.toggle("active-filter", el.getAttribute("data-kpi-filter") === cur);
      });
    }

    function onSearchInput() {
      const inp = document.getElementById("search");
      const clr = document.getElementById("search-clear");
      if (clr && inp) clr.classList.toggle("show", Boolean(inp.value));
      renderTable();
    }

    function clearSearch() {
      const inp = document.getElementById("search");
      const clr = document.getElementById("search-clear");
      if (inp) { inp.value = ""; inp.focus(); }
      if (clr) clr.classList.remove("show");
      renderTable();
    }

    function inspectDevices(key) {
      const rec = allKeys.find((x) => x.key === key);
      if (!rec) return;
      const devs = Array.isArray(rec.devices) ? rec.devices : [];
      const listHtml = devs.length
        ? devs.map((d, i) => '<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;border-radius:8px;background:var(--card-2);border:1px solid var(--border);font-size:12px;"><span><strong>#' + (i + 1) + '</strong> <code>' + escapeHtml(d) + '</code></span></div>').join("")
        : '<div class="subtext" style="padding:10px 0;">No devices currently registered on this key.</div>';
      openModal({
        title: "Registered Devices (" + devs.length + "/" + (rec.maxDevices || 1) + ")",
        key,
        tone: devs.length ? "blue" : "ok",
        desc: devs.length
          ? "Active device IDs bound to this license. Resetting logs out all devices on their next check."
          : "This key has free device slots ready for activation.",
        confirmText: devs.length ? "Reset All Devices" : "Done",
        confirmClass: devs.length ? "warn" : "sec",
        extraHtml: '<div style="display:grid;gap:6px;">' + listHtml + (rec.lastClientVersion ? '<div class="subtext">Last client version reported: <strong>v' + escapeHtml(rec.lastClientVersion.replace(/^v/i, "")) + '</strong></div>' : '') + '</div>',
        onConfirm: async () => {
          if (!devs.length) return true;
          const d = await api("/api/admin/reset-devices", { method: "POST", body: JSON.stringify({ key }) });
          if (!d) { showModalError("Admin Secret is required."); return false; }
          if (d.record) upsertLocalRecord(d.record);
          showStatus("Reset all devices for " + key, "ok");
        }
      });
    }
    async function api(url, opts) {
      const secret = secInput.value.trim();
      if (!secret) {
        showStatus("Please enter your Admin Secret first.", "err");
        secInput.focus();
        return null;
      }
      sessionStorage.setItem("snap_admin", secret);
      const res = await fetch(url, {
        ...(opts || {}),
        headers: {
          "Content-Type": "application/json",
          "x-admin-secret": secret,
          ...((opts && opts.headers) || {})
        }
      });
      const text = await res.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error("Server error (" + res.status + "): " + text.slice(0, 140));
      }
      if (!res.ok || !data.ok) {
        if (res.status === 401) setConnectedUi(false);
        throw new Error(data.error || data.message || ("Request failed (" + res.status + ")"));
      }
      return data;
    }

    function updateStats() {
      let activeCount = 0, soonCount = 0, badCount = 0, devCount = 0;
      for (const k of allKeys) {
        const rem = fmtRemaining(k.expiresAt);
        const expired = rem.daysLeft < 0;
        devCount += (k.devices || []).length;
        if (k.revoked || expired) badCount++;
        else {
          activeCount++;
          if (rem.daysLeft <= 3) soonCount++;
        }
      }
      document.getElementById("st-total").textContent = allKeys.length;
      document.getElementById("st-active").textContent = activeCount;
      document.getElementById("st-soon").textContent = soonCount;
      document.getElementById("st-devices").textContent = devCount;
      document.getElementById("st-bad").textContent = badCount;
    }

    function renderTable() {
      const q = (document.getElementById("search").value || "").trim().toLowerCase();
      const filter = document.getElementById("filter-status").value;
      const sortMode = (document.getElementById("sort-keys")?.value) || "newest";
      const filtered = allKeys.filter(function (k) {
        const rem = fmtRemaining(k.expiresAt);
        const expired = rem.daysLeft < 0;
        const active = !k.revoked && !expired;
        if (filter === "active" && !active) return false;
        if (filter === "soon" && !(active && rem.daysLeft <= 3)) return false;
        if (filter === "bad" && !(k.revoked || expired)) return false;
        if (filter === "expired" && !(!k.revoked && expired)) return false;
        if (filter === "revoked" && !k.revoked) return false;
        if (q) {
          const hay = (String(k.key || "") + " " + String(k.customerName || "") + " " + String(k.notes || "")).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      filtered.sort(function (a, b) {
        if (sortMode === "expiring") {
          const ea = a.expiresAt ? new Date(a.expiresAt).getTime() : 9e15;
          const eb = b.expiresAt ? new Date(b.expiresAt).getTime() : 9e15;
          return ea - eb;
        }
        if (sortMode === "seen") {
          const sa = new Date(a.lastVerifiedAt || a.updatedAt || 0).getTime();
          const sb = new Date(b.lastVerifiedAt || b.updatedAt || 0).getTime();
          return sb - sa;
        }
        if (sortMode === "name") {
          return String(a.customerName || "").localeCompare(String(b.customerName || ""));
        }
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      });

      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty">No matching license keys.</td></tr>';
        return;
      }

      const copySvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
      const shareSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
      const trashSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';

      tbody.innerHTML = filtered.map(function (k) {
        const rem = fmtRemaining(k.expiresAt);
        const expired = rem.daysLeft < 0;
        const active = !k.revoked && !expired;
        const statusText = k.revoked ? "Revoked" : (expired ? "Expired" : "Active");
        const keyAttr = escapeHtml(String(k.key || ""));
        const devCount = (k.devices || []).length;
        const createdStr = fmtExactDate(k.createdAt);
        const expStr = k.expiresAt ? fmtExactDate(k.expiresAt) : "Never (Lifetime)";
        const lastSeenIso = k.lastVerifiedAt || k.updatedAt || "";
        const lastSeenExact = lastSeenIso ? fmtExactDate(lastSeenIso) : "";
        const verTagHtml = k.lastClientVersion
          ? '<span class="ver-tag" title="Extension version">v' + escapeHtml(String(k.lastClientVersion).replace(/^v/i, "")) + '</span>'
          : "";
        const custHtml = escapeHtml(k.customerName || "-");
        const notesHtml = k.notes ? ("<div class='subtext'>" + escapeHtml(k.notes) + "</div>") : "";
        const planRaw = String(k.plan || "PRO").toUpperCase();
        const planHtml = planRaw === "OWNER"
          ? '<span class="badge owner">OWNER</span>'
          : escapeHtml(planRaw);
        const aiOn = Boolean(k.aiEnabled) || planRaw === "OWNER";
        const aiBtn = planRaw === "OWNER"
          ? '<span class="ai-chip on" title="Owner plan always has Call AI enabled">On</span>'
          : '<button type="button" class="ai-chip ' + (aiOn ? "on" : "") + '" data-lic-act="toggle-ai" data-key="' + keyAttr + '" data-next="' + (!aiOn) + '" title="Click to ' + (aiOn ? "disable" : "enable") + ' Call AI">' + (aiOn ? "On" : "Off") + "</button>";
        return "<tr>" +
          '<td><div class="key-cell"><code class="key-code-btn" data-lic-act="copy" data-key="' + keyAttr + '" title="Click to copy key">' + keyAttr + '</code>' +
            '<button type="button" class="key-copy-btn" data-lic-act="copy" data-key="' + keyAttr + '" title="Copy key" aria-label="Copy key">' + copySvg + "</button>" +
            '<button type="button" class="key-copy-btn" data-lic-act="invite" data-key="' + keyAttr + '" title="Copy activation message for customer" aria-label="Copy activation message">' + shareSvg + "</button>" +
          "</div><div class='subtext nowrap'>Created: " + createdStr + "</div></td>" +
          "<td><strong>" + custHtml + "</strong>" + notesHtml + "</td>" +
          '<td class="nowrap">' + planHtml + "</td>" +
          '<td class="nowrap">' + aiBtn + "</td>" +
          '<td class="nowrap"><span class="badge rem-live ' + rem.cls + '" data-exp="' + escapeHtml(k.expiresAt || "") + '">' + rem.text + "</span><div class='subtext nowrap'>" + expStr + "</div></td>" +
          '<td class="nowrap"><button type="button" class="dev-pill-btn" data-lic-act="devices" data-key="' + keyAttr + '" title="View registered device IDs">' + devCount + "/" + (k.maxDevices || 1) + "</button></td>" +
          '<td class="nowrap"><span class="ago-live" data-seen="' + escapeHtml(lastSeenIso) + '">' + fmtAgo(lastSeenIso) + "</span>" + verTagHtml + (lastSeenExact ? "<div class='subtext nowrap'>" + lastSeenExact + "</div>" : "") + "</td>" +
          '<td class="nowrap"><span class="badge ' + (active ? "ok" : "bad") + '">' + statusText + "</span></td>" +
          '<td class="col-right"><div class="act-group">' +
            '<button type="button" class="act-btn sm" data-lic-act="edit" data-key="' + keyAttr + '">Edit</button>' +
            '<button type="button" class="act-btn sm" data-lic-act="renew" data-key="' + keyAttr + '" title="Add, subtract, or set exact days / Lifetime">&plusmn; Days</button>' +
            '<button type="button" class="act-btn sm is-warn" data-lic-act="reset" data-key="' + keyAttr + '" title="Reset registered devices">Reset</button>' +
            '<button type="button" class="act-btn sm ' + (k.revoked ? "" : "is-danger") + '" data-lic-act="revoke" data-key="' + keyAttr + '" data-next="' + (!k.revoked) + '">' + (k.revoked ? "Restore" : "Revoke") + "</button>" +
            '<span class="act-sep" aria-hidden="true"></span>' +
            '<button type="button" class="act-btn icon-sm is-danger" data-lic-act="delete" data-key="' + keyAttr + '" title="Delete key permanently" aria-label="Delete key">' + trashSvg + "</button>" +
          "</div></td>" +
        "</tr>";
      }).join("");
    }

    tbody.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-lic-act]");
      if (!btn) return;
      const act = btn.getAttribute("data-lic-act");
      const key = btn.getAttribute("data-key") || "";
      if (!key) return;
      if (act === "copy") copyText(key);
      else if (act === "invite") copyInvite(key);
      else if (act === "devices") inspectDevices(key);
      else if (act === "edit") editKey(key);
      else if (act === "renew") renewKey(key);
      else if (act === "reset") resetDev(key);
      else if (act === "revoke") toggleRevoke(key, btn.getAttribute("data-next") === "true");
      else if (act === "delete") deleteKey(key);
      else if (act === "toggle-ai") toggleAi(key, btn.getAttribute("data-next") === "true", btn);
    });

    setInterval(function () {
      document.querySelectorAll(".rem-live").forEach(function (el) {
        const exp = el.getAttribute("data-exp");
        if (!exp) return;
        const r = fmtRemaining(exp);
        el.textContent = r.text;
        el.className = "badge rem-live " + r.cls;
      });
      document.querySelectorAll(".ago-live").forEach(function (el) {
        const seen = el.getAttribute("data-seen");
        if (seen) el.textContent = fmtAgo(seen);
      });
    }, 1000);

    async function loadKeys() {
      const btn = document.getElementById("btn-connect");
      btn.disabled = true;
      btn.textContent = "Loading...";
      showStatus("Connecting to license server...", "info");
      try {
        const d = await api("/api/admin/keys");
        if (!d) return;
        allKeys = Array.isArray(d.keys) ? d.keys : [];
        setConnectedUi(true);
        updateStats();
        renderTable();
        await loadWorkflowsCatalog(true);
        await loadAdminAiKeys(true);
        showStatus("Connected! Loaded " + allKeys.length + " key(s) & " + allWorkflows.length + " workflow(s).", "ok");
      } catch (err) {
        showStatus(err.message || "Failed to load keys", "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "Connect & Refresh";
      }
    }

    function connectAll() {
      loadKeys();
    }

    function upsertLocalRecord(rec) {
      if (!rec || !rec.key) return;
      const idx = allKeys.findIndex((x) => x.key === rec.key);
      if (idx >= 0) allKeys[idx] = rec;
      else allKeys.unshift(rec);
      updateStats();
      renderTable();
    }

    function removeLocalRecord(key) {
      allKeys = allKeys.filter((x) => x.key !== key);
      updateStats();
      renderTable();
    }

    function onPlanChange() {
      const planEl = document.getElementById("plan");
      const daysEl = document.getElementById("days");
      const aiEl = document.getElementById("create-ai");
      if (!planEl || !daysEl) return;
      const p = planEl.value;
      const cur = String(daysEl.value || "").trim();
      if (p === "TRIAL" && (cur === "30" || cur === "365" || cur === "0" || cur === "")) {
        daysEl.value = "7";
      } else if (p === "PRO" && (cur === "7" || cur === "3" || cur === "0" || cur === "")) {
        daysEl.value = "30";
      } else if (p === "OWNER") {
        if (cur === "30" || cur === "7" || cur === "") daysEl.value = "0";
        if (aiEl) aiEl.checked = true;
      }
    }

    async function createKey() {
      const btn = document.getElementById("btn-create");
      const rawDays = document.getElementById("days").value;
      const daysVal = rawDays === "" ? 30 : Number(rawDays);
      const maxDevVal = Number(document.getElementById("maxDev").value);
      if (!Number.isFinite(daysVal) || daysVal < 0 || daysVal > 36500) {
        showStatus("Days must be between 0 (Lifetime) and 36500.", "err");
        return;
      }
      if (!Number.isFinite(maxDevVal) || maxDevVal < 1 || maxDevVal > 500) {
        showStatus("Max Devices must be between 1 and 500.", "err");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Generating...";
      showStatus("Generating license key...", "info");
      try {
        const d = await api("/api/admin/keys", {
          method: "POST",
          body: JSON.stringify({
            customerName: document.getElementById("cust").value,
            notes: (document.getElementById("notes") && document.getElementById("notes").value) || "",
            plan: document.getElementById("plan").value,
            days: daysVal,
            lifetime: daysVal === 0,
            maxDevices: maxDevVal,
            aiEnabled: Boolean(document.getElementById("create-ai") && document.getElementById("create-ai").checked)
          })
        });
        if (!d) return;
        const createdKey = d.record && d.record.key;
        if (createdKey) {
          upsertLocalRecord(d.record);
          newKeyVal.textContent = createdKey;
          newKeyBox.classList.add("show");
        }
        document.getElementById("cust").value = "";
        if (document.getElementById("notes")) document.getElementById("notes").value = "";
        if (document.getElementById("create-ai")) document.getElementById("create-ai").checked = false;
        showStatus("Key created: " + (createdKey || ""), "ok");
      } catch (err) {
        showStatus(err.message || "Failed to create key", "err");
      } finally {
        btn.disabled = false;
        btn.textContent = "+ Generate Key";
      }
    }

    function editKey(key) {
      const rec = allKeys.find((x) => x.key === key);
      if (!rec) return;
      const curPlan = String(rec.plan || "PRO").toUpperCase();
      openModal({
        title: "Edit License Details",
        key,
        tone: "edit",
        desc: "Update customer name, plan label, max devices, or notes without regenerating the key.",
        confirmText: "Save Changes",
        confirmClass: "",
        extraHtml:
          '<div style="display:grid;gap:10px;">' +
            '<div class="field-col"><label class="field-lbl" for="edit-cust">Customer Name</label><input id="edit-cust" value="' + escapeHtml(rec.customerName || "") + '" placeholder="Customer Name" style="width:100%" /></div>' +
            '<div class="field-col"><label class="field-lbl" for="edit-notes">Notes</label><input id="edit-notes" value="' + escapeHtml(rec.notes || "") + '" placeholder="Notes (optional)" style="width:100%" /></div>' +
            '<div class="row">' +
              '<div class="field-col" style="flex:1"><label class="field-lbl" for="edit-plan">Plan</label><select id="edit-plan" style="width:100%"><option value="PRO"' + (curPlan === "PRO" ? " selected" : "") + '>PRO</option><option value="TRIAL"' + (curPlan === "TRIAL" ? " selected" : "") + '>TRIAL</option><option value="OWNER"' + (curPlan === "OWNER" ? " selected" : "") + '>OWNER</option></select></div>' +
              '<div class="field-col" style="width:120px"><label class="field-lbl" for="edit-maxdev">Max Devices</label><input id="edit-maxdev" type="number" min="1" max="500" value="' + (rec.maxDevices || 1) + '" style="width:100%" /></div>' +
            '</div>' +
            '<label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;cursor:pointer;"><input id="edit-ai" type="checkbox"' + (rec.aiEnabled ? " checked" : "") + ' /> Enable Call AI (v1.19.0+)</label>' +
          '</div>',
        onConfirm: async () => {
          const maxDevices = Math.min(500, Math.max(1, Math.floor(Number(document.getElementById("edit-maxdev").value) || 1)));
          try {
            showStatus("Saving changes...", "info");
            const d = await api("/api/admin/edit", {
              method: "POST",
              body: JSON.stringify({
                key,
                customerName: document.getElementById("edit-cust").value,
                notes: document.getElementById("edit-notes").value,
                plan: document.getElementById("edit-plan").value,
                maxDevices,
                aiEnabled: Boolean(document.getElementById("edit-ai") && document.getElementById("edit-ai").checked)
              })
            });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            if (d.record) upsertLocalRecord(d.record);
            showStatus("Updated " + key, "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
      setTimeout(() => document.getElementById("edit-cust")?.focus(), 40);
    }

    async function toggleAi(key, aiEnabled, btn) {
      if (btn) btn.disabled = true;
      try {
        showStatus((aiEnabled ? "Enabling" : "Disabling") + " Call AI for " + key + "...", "info");
        const d = await api("/api/admin/toggle-ai", {
          method: "POST",
          body: JSON.stringify({ key, aiEnabled: Boolean(aiEnabled) })
        });
        if (!d) return;
        if (d.record) upsertLocalRecord(d.record);
        showStatus("Call AI " + (aiEnabled ? "enabled" : "disabled") + " for " + key, "ok");
      } catch (err) {
        showStatus(err.message, "err");
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function exportKeys(fmt) {
      if (!allKeys.length) {
        showStatus("No keys loaded to export.", "err");
        return;
      }
      let content = "", mime = "application/json", ext = "json";
      if (fmt === "csv") {
        ext = "csv";
        mime = "text/csv;charset=utf-8";
        const cols = ["key", "customerName", "notes", "plan", "aiEnabled", "maxDevices", "devicesCount", "revoked", "createdAt", "expiresAt", "lastVerifiedAt"];
        const esc = (v) => {
          let s = String(v == null ? "" : v);
          if (/^[=+@\\t\\r-]/.test(s)) s = "'" + s;
          return '"' + s.replace(/"/g, '""') + '"';
        };
        const rows = allKeys.map((k) => [
          k.key, k.customerName || "", k.notes || "", k.plan || "PRO", Boolean(k.aiEnabled), k.maxDevices || 1,
          (k.devices || []).length, Boolean(k.revoked), k.createdAt || "", k.expiresAt || "", k.lastVerifiedAt || ""
        ].map(esc).join(","));
        content = [cols.join(","), ...rows].join("\\n");
      } else {
        content = JSON.stringify(allKeys, null, 2);
      }
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "salessnap-licenses-" + new Date().toISOString().slice(0, 10) + "." + ext;
      a.click();
      URL.revokeObjectURL(url);
      showStatus("Exported " + allKeys.length + " keys (" + ext.toUpperCase() + ").", "ok");
    }

    let durMode = "add";
    let durActiveRec = null;

    function setDurMode(mode) {
      durMode = mode;
      document.querySelectorAll("[data-dur-tab]").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-dur-tab") === mode);
      });
      const addPresets = document.getElementById("dur-presets-add");
      const subPresets = document.getElementById("dur-presets-sub");
      const setPresets = document.getElementById("dur-presets-set");
      const inpWrap = document.getElementById("dur-input-wrap");
      const lbl = document.getElementById("dur-input-lbl");
      const inp = document.getElementById("renew-days-input");
      if (addPresets) addPresets.style.display = mode === "add" ? "flex" : "none";
      if (subPresets) subPresets.style.display = mode === "sub" ? "flex" : "none";
      if (setPresets) setPresets.style.display = mode === "set" ? "flex" : "none";
      if (inpWrap) inpWrap.style.display = mode === "lifetime" ? "none" : "";
      if (lbl) {
        lbl.textContent = mode === "add"
          ? "Days to Add (+)"
          : (mode === "sub" ? "Days to Subtract (-)" : "Exact Days Remaining From Now (0 = Expire Now, -1 = Lifetime)");
      }
      if (inp) {
        if (mode === "add") { inp.min = "1"; inp.value = "30"; }
        else if (mode === "sub") { inp.min = "1"; inp.value = "7"; }
        else if (mode === "set") { inp.min = "-1"; inp.value = "30"; }
      }
      updateDurPreview();
    }

    function pickDurPreset(val) {
      const inp = document.getElementById("renew-days-input");
      if (inp) inp.value = String(val);
      updateDurPreview();
    }

    function updateDurPreview() {
      const prevEl = document.getElementById("dur-preview-after");
      if (!prevEl || !durActiveRec) return;
      const raw = Number(document.getElementById("renew-days-input")?.value);
      const curExp = durActiveRec.expiresAt ? new Date(durActiveRec.expiresAt).getTime() : 0;
      const now = Date.now();

      if (durMode === "set" && raw === -1) {
        prevEl.innerHTML = '<span class="badge ok">&infin; Lifetime (Never Expires)</span>';
        return;
      }
      if (!Number.isFinite(raw) || (durMode !== "set" && raw <= 0) || (durMode === "set" && raw < -1) || Math.abs(raw) > 36500) {
        prevEl.innerHTML = '<span style="color:var(--err-text);font-weight:700;">Enter valid days</span>';
        return;
      }
      let nextMs = 0;
      if (durMode === "add") {
        const base = curExp > now ? curExp : now;
        nextMs = base + raw * 86400000;
      } else if (durMode === "sub") {
        const base = curExp > 0 ? curExp : now;
        nextMs = base - raw * 86400000;
      } else {
        nextMs = raw === 0 ? (now - 1000) : (now + raw * 86400000);
      }
      const nextIso = new Date(nextMs).toISOString();
      const rem = fmtRemaining(nextIso);
      prevEl.innerHTML = '<span class="badge ' + rem.cls + '">' + rem.text + '</span> <span class="subtext">(' + fmtExactDate(nextIso) + ')</span>';
    }

    function renewKey(key) {
      const rec = allKeys.find((x) => x.key === key);
      if (!rec) return;
      durActiveRec = rec;
      durMode = "add";
      const curRem = fmtRemaining(rec.expiresAt);
      const curDateStr = rec.expiresAt ? fmtExactDate(rec.expiresAt) : "Lifetime";

      openModal({
        title: "Adjust License Duration",
        key,
        tone: "blue",
        desc: "Add days, reduce days, set exact remaining days from today, or switch to Lifetime.",
        confirmText: "Apply Duration",
        confirmClass: "blue",
        extraHtml:
          '<div class="dur-tabs">' +
            '<button type="button" class="dur-tab is-add active" data-dur-tab="add" onclick="setDurMode(\\'add\\')">+ Add Days</button>' +
            '<button type="button" class="dur-tab is-sub" data-dur-tab="sub" onclick="setDurMode(\\'sub\\')">&minus; Reduce Days</button>' +
            '<button type="button" class="dur-tab is-set" data-dur-tab="set" onclick="setDurMode(\\'set\\')">Set Exact / &infin;</button>' +
          '</div>' +
          '<div id="dur-presets-add" class="preset-row">' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(1)">+1d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(7)">+7d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(15)">+15d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(30)">+30d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(90)">+90d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(365)">+1 year</button>' +
          '</div>' +
          '<div id="dur-presets-sub" class="preset-row" style="display:none;">' +
            '<button type="button" class="preset-btn sub" onclick="pickDurPreset(1)">&minus;1d</button>' +
            '<button type="button" class="preset-btn sub" onclick="pickDurPreset(3)">&minus;3d</button>' +
            '<button type="button" class="preset-btn sub" onclick="pickDurPreset(7)">&minus;7d</button>' +
            '<button type="button" class="preset-btn sub" onclick="pickDurPreset(15)">&minus;15d</button>' +
            '<button type="button" class="preset-btn sub" onclick="pickDurPreset(30)">&minus;30d</button>' +
            '<button type="button" class="preset-btn sub" onclick="pickDurPreset(90)">&minus;90d</button>' +
          '</div>' +
          '<div id="dur-presets-set" class="preset-row" style="display:none;">' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(7)">Set 7d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(30)">Set 30d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(90)">Set 90d</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(365)">Set 1y</button>' +
            '<button type="button" class="preset-btn" onclick="pickDurPreset(-1)">&infin; Lifetime</button>' +
            '<button type="button" class="preset-btn sub" onclick="pickDurPreset(0)">Expire Now</button>' +
          '</div>' +
          '<div id="dur-input-wrap" class="field-col">' +
            '<label id="dur-input-lbl" class="field-lbl" for="renew-days-input">Days to Add (+)</label>' +
            '<input id="renew-days-input" type="number" min="1" max="36500" value="30" style="width:100%" oninput="updateDurPreview()" />' +
          '</div>' +
          '<div class="dur-preview">' +
            '<div class="dur-preview-row"><span style="color:var(--muted);font-weight:700;">Current:</span><span><span class="badge ' + curRem.cls + '">' + curRem.text + '</span> <span class="subtext">(' + curDateStr + ')</span></span></div>' +
            '<div class="dur-preview-row"><span style="color:var(--muted);font-weight:700;">After Save:</span><span id="dur-preview-after"></span></div>' +
          '</div>',
        onConfirm: async () => {
          const val = Number(document.getElementById("renew-days-input").value);
          let payload = null;
          let labelMsg = "";
          if (durMode === "add") {
            if (!Number.isFinite(val) || val <= 0 || val > 36500) {
              showModalError("Enter days to add between 1 and 36500.");
              return false;
            }
            payload = { key, mode: "delta", days: val };
            labelMsg = "Added +" + val + " day(s) to " + key;
          } else if (durMode === "sub") {
            if (!Number.isFinite(val) || val <= 0 || val > 36500) {
              showModalError("Enter days to subtract between 1 and 36500.");
              return false;
            }
            payload = { key, mode: "delta", days: -Math.abs(val) };
            labelMsg = "Reduced " + key + " by -" + Math.abs(val) + " day(s).";
          } else {
            if (!Number.isFinite(val) || val < -1 || val > 36500) {
              showModalError("Enter exact days (0..36500) or -1 for Lifetime.");
              return false;
            }
            if (val === -1) {
              payload = { key, mode: "lifetime" };
              labelMsg = "Set " + key + " to Lifetime!";
            } else {
              payload = { key, mode: "set", days: val };
              labelMsg = val === 0 ? ("Expired " + key + " immediately.") : ("Set " + key + " to " + val + " day(s) from now.");
            }
          }
          try {
            showStatus("Updating license duration...", "info");
            const d = await api("/api/admin/renew", { method: "POST", body: JSON.stringify(payload) });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            if (d.record) upsertLocalRecord(d.record);
            showStatus(labelMsg, "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
      setTimeout(() => {
        updateDurPreview();
        document.getElementById("renew-days-input")?.focus();
      }, 30);
    }

    function toggleRevoke(key, revoked) {
      openModal({
        title: revoked ? "Revoke License Key?" : "Restore License Key?",
        key,
        tone: revoked ? "danger" : "ok",
        desc: revoked
          ? "This key will be blocked immediately and any active devices will lose access on their next verification check."
          : "This key will be re-enabled so the customer can use it again.",
        confirmText: revoked ? "Yes, Revoke Key" : "Yes, Restore Key",
        confirmClass: revoked ? "danger" : "",
        onConfirm: async () => {
          try {
            showStatus(revoked ? "Revoking key..." : "Restoring key...", "info");
            const d = await api("/api/admin/revoke", { method: "POST", body: JSON.stringify({ key, revoked }) });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            if (d.record) upsertLocalRecord(d.record);
            showStatus((revoked ? "Revoked " : "Restored ") + key, "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
    }

    function resetDev(key) {
      openModal({
        title: "Reset Registered Devices?",
        key,
        tone: "warn",
        desc: "All currently registered devices for this key will be cleared and automatically logged out on their next check. The customer will need to re-activate.",
        confirmText: "Yes, Reset Devices",
        confirmClass: "warn",
        onConfirm: async () => {
          try {
            showStatus("Resetting devices...", "info");
            const d = await api("/api/admin/reset-devices", { method: "POST", body: JSON.stringify({ key }) });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            if (d.record) upsertLocalRecord(d.record);
            showStatus("Devices reset for " + key + ". Previous devices have been logged out.", "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
    }

    function deleteKey(key) {
      openModal({
        title: "Delete License Key Permanently?",
        key,
        tone: "danger",
        desc: "This action cannot be undone. The license key and all its device records will be permanently removed.",
        confirmText: "Delete Permanently",
        confirmClass: "danger",
        onConfirm: async () => {
          try {
            showStatus("Deleting key...", "info");
            const d = await api("/api/admin/delete", { method: "POST", body: JSON.stringify({ key }) });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            removeLocalRecord(key);
            showStatus("Deleted key " + key, "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
    }

    // --- Workflows & Countries Cloud Manager ---
    let allCountries = [];
    let allWorkflows = [];
    let activeCountryCode = "EG";
    let currentCatalogVer = "-";
    let editingWfIndex = -1;
    let draftWorkflow = null;
    let editorMode = "visual";

    function switchAdminTab(tab) {
      const isLic = tab === "licenses";
      const isWf = tab === "workflows";
      const isAi = tab === "ai";
      document.getElementById("tab-licenses").style.display = isLic ? "" : "none";
      document.getElementById("tab-workflows").style.display = isWf ? "" : "none";
      document.getElementById("tab-ai").style.display = isAi ? "" : "none";
      const btnLic = document.getElementById("tab-btn-licenses");
      const btnWf = document.getElementById("tab-btn-workflows");
      const btnAi = document.getElementById("tab-btn-ai");
      btnLic.classList.toggle("active", isLic);
      btnWf.classList.toggle("active", isWf);
      btnAi.classList.toggle("active", isAi);
      btnLic.setAttribute("aria-selected", String(isLic));
      btnWf.setAttribute("aria-selected", String(isWf));
      btnAi.setAttribute("aria-selected", String(isAi));
      if (isWf && allWorkflows.length === 0 && secInput.value.trim()) {
        loadWorkflowsCatalog();
      }
      if (isAi && secInput.value.trim()) {
        loadAdminAiKeys();
      }
    }

    function toggleAdminAiReveal() {
      const box = document.getElementById("admin-ai-keys");
      const btn = document.getElementById("btn-ai-reveal");
      if (!box || !btn) return;
      const isMasked = box.classList.toggle("is-masked");
      btn.textContent = isMasked ? "Show Keys" : "Hide Keys";
      btn.setAttribute("aria-pressed", String(!isMasked));
    }

    function formatAiCountLabel(d) {
      const total = Number(d?.count || (Array.isArray(d?.keys) ? d.keys.length : 0));
      const envCount = Number(d?.envCount || 0);
      const savedCount = Math.max(0, total - envCount);
      if (envCount > 0) return savedCount + " saved + " + envCount + " env";
      return total + " key(s)";
    }

    async function loadAdminAiKeys(silent) {
      if (!secInput.value.trim()) return;
      const btn = document.getElementById("btn-ai-reload");
      if (btn) btn.disabled = true;
      try {
        const d = await api("/api/admin/ai-keys");
        if (!d) return;
        const box = document.getElementById("admin-ai-keys");
        const badge = document.getElementById("admin-ai-count");
        if (box) box.value = d.keysText || "";
        if (badge) badge.textContent = formatAiCountLabel(d);
        if (!silent) showStatus("Loaded " + (d.count || 0) + " Cloud AI key(s).", "ok");
      } catch (err) {
        if (!silent) showStatus(err.message || "Failed to load Cloud AI keys", "err");
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function saveAdminAiKeys() {
      const box = document.getElementById("admin-ai-keys");
      const outEl = document.getElementById("admin-ai-test-out");
      const btn = document.getElementById("btn-ai-save");
      if (btn) btn.disabled = true;
      try {
        showStatus("Saving Cloud AI keys...", "info");
        const d = await api("/api/admin/ai-keys", {
          method: "POST",
          body: JSON.stringify({ keys: box ? box.value : "" })
        });
        if (!d) return;
        if (box) box.value = d.keysText || "";
        const badge = document.getElementById("admin-ai-count");
        if (badge) badge.textContent = formatAiCountLabel(d);
        if (outEl) outEl.textContent = "";
        showStatus("Saved " + (d.count || 0) + " Cloud AI key(s)! Active for all AI ON users.", "ok");
      } catch (err) {
        showStatus(err.message || "Failed to save Cloud AI keys", "err");
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function testAdminAiKeys() {
      const box = document.getElementById("admin-ai-keys");
      const outEl = document.getElementById("admin-ai-test-out");
      const btn = document.getElementById("btn-ai-test");
      if (btn) btn.disabled = true;
      try {
        showStatus("Testing Cloud AI keys...", "info");
        if (outEl) {
          outEl.style.color = "var(--muted)";
          outEl.textContent = "Testing keys...";
        }
        const d = await api("/api/admin/ai-keys/test", {
          method: "POST",
          body: JSON.stringify({ keys: box ? box.value : "" })
        });
        if (!d) return;
        const anyValid = Boolean(d.anyValid);
        if (outEl) {
          outEl.style.color = anyValid ? "var(--ok-text)" : "var(--err-text)";
          outEl.textContent = d.message || (anyValid ? "Keys valid." : "No valid keys.");
        }
        showStatus(
          anyValid
            ? ("Cloud AI test passed (" + (d.validCount || 0) + "/" + (d.totalCount || 0) + " valid).")
            : (d.totalCount ? "All tested keys failed — check details below." : "No keys configured to test."),
          anyValid ? "ok" : "err"
        );
      } catch (err) {
        if (outEl) {
          outEl.style.color = "var(--err-text)";
          outEl.textContent = err.message || "Test failed";
        }
        showStatus(err.message || "Test failed", "err");
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function applyCatalogState(d) {
      allCountries = Array.isArray(d.countries) ? d.countries : [];
      allWorkflows = Array.isArray(d.workflows) ? d.workflows : [];
      currentCatalogVer = d.workflowsVersion || "-";
      if (!allCountries.some((c) => c.code === activeCountryCode)) {
        activeCountryCode = (allCountries[0] && allCountries[0].code) || "EG";
      }
      const verBadge = document.getElementById("wf-ver-badge");
      if (verBadge) verBadge.textContent = "Version: " + currentCatalogVer;
      const countsLbl = document.getElementById("wf-counts-label");
      if (countsLbl) countsLbl.textContent = allCountries.length + " countries \\u2022 " + allWorkflows.length + " workflows";
      renderCountriesStrip();
      renderWorkflowsTable();
    }

    async function loadWorkflowsCatalog(silent) {
      try {
        const d = await api("/api/admin/workflows");
        if (!d) return;
        applyCatalogState(d);
        if (!silent) showStatus("Loaded " + allWorkflows.length + " workflows across " + allCountries.length + " countries.", "ok");
      } catch (err) {
        if (!silent) showStatus(err.message || "Failed to load workflows", "err");
      }
    }

    async function saveCatalogToServer(msg, payload) {
      const nextCountries = payload && payload.countries ? payload.countries : allCountries;
      const nextWorkflows = payload && payload.workflows ? payload.workflows : allWorkflows;
      showStatus("Publishing workflows to server...", "info");
      const d = await api("/api/admin/workflows/save", {
        method: "POST",
        body: JSON.stringify({ countries: nextCountries, workflows: nextWorkflows })
      });
      if (!d) return false;
      applyCatalogState(d);
      showStatus(msg || ("Published! Version " + currentCatalogVer + " will sync to all devices."), "ok");
      return true;
    }

    function selectCountryTab(code) {
      activeCountryCode = code;
      renderCountriesStrip();
      renderWorkflowsTable();
    }

    function renderCountriesStrip() {
      const strip = document.getElementById("country-strip");
      if (!strip) return;
      strip.innerHTML = allCountries.map((c) => {
        const count = allWorkflows.filter((w) => (w.country || "EG") === c.code).length;
        const activeCls = c.code === activeCountryCode ? " active" : "";
        return '<button type="button" class="country-pill' + activeCls + '" data-ccode="' + escapeHtml(c.code) + '">' +
          '<span class="country-code-chip">' + escapeHtml(c.code) + '</span>' +
          '<span>' + escapeHtml(c.name) + '</span>' +
          '<span class="country-count">' + count + '</span>' +
        '</button>';
      }).join("");
      strip.querySelectorAll("[data-ccode]").forEach((btn) => {
        btn.addEventListener("click", () => selectCountryTab(btn.getAttribute("data-ccode")));
      });
    }

    function extractWfPreview(wf) {
      const badges = [];
      const steps = Array.isArray(wf.interactions) ? wf.interactions : [];
      for (const s of steps) {
        if (s.type === "MULTIPLE_FIELDS" && Array.isArray(s.fields)) {
          for (const f of s.fields) {
            if (/Subject/i.test(String(f.key || "")) && f.value) badges.push("Subj: " + f.value);
            if (/quickTextKeyboardTip|Comment/i.test(String(f.key || "")) && f.value) badges.push("Note: " + f.value);
          }
        }
        if (s.type === "CLICK" && /stage/i.test(String(s.id || "") + String(s.key || ""))) {
          const m = String(s.key || "").match(/data-value="([^"]+)"/);
          if (m) badges.push("Stage: " + m[1]);
        }
        if (s.type === "INPUT" && /Subject/i.test(String(s.id || "") + String(s.key || "")) && s.value) {
          badges.push("Task: " + s.value);
        }
      }
      if (wf.currency) badges.push("Cur: " + wf.currency);
      return badges.slice(0, 4);
    }

    function renderWorkflowsTable() {
      const tb = document.getElementById("wf-tbody");
      if (!tb) return;
      const q = (document.getElementById("wf-search")?.value || "").trim().toLowerCase();
      const list = allWorkflows
        .map((w, idx) => ({ w, idx }))
        .filter(({ w }) => (w.country || "EG") === activeCountryCode)
        .filter(({ w }) => !q || String(w.name || "").toLowerCase().includes(q) || String(w.description || "").toLowerCase().includes(q));

      if (list.length === 0) {
        tb.innerHTML = '<tr><td colspan="4" class="empty">No workflows in this country yet. Click "+ New Workflow" or "Clone From Country".</td></tr>';
        return;
      }

      const trashSvg = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
      tb.innerHTML = list.map(({ w, idx }) => {
        const previews = extractWfPreview(w).map((p) => '<span class="wf-preview-pill">' + escapeHtml(p) + '</span>').join("");
        const stepsCount = Array.isArray(w.interactions) ? w.interactions.length : 0;
        const tags = [];
        if (w.isWon) tags.push('<span class="badge ok">Won</span>');
        if (w.manualCallLog) tags.push('<span class="badge warn">Manual Call</span>');
        if (w.useFlexField3 === true) tags.push('<span class="badge info">Flex 3</span>');
        if (w.useFlexField4 === true) tags.push('<span class="badge info">Flex 4</span>');
        const tagsHtml = tags.length ? ('<span class="wf-tags">' + tags.join("") + '</span>') : "";
        return '<tr>' +
          '<td class="wf-name-cell"><strong>' + escapeHtml(w.name) + '</strong>' + tagsHtml + '<div class="subtext">' + escapeHtml(w.description || "") + '</div></td>' +
          '<td class="col-center nowrap"><code>' + stepsCount + '</code></td>' +
          '<td><div class="wf-preview-pills">' + (previews || '<span class="subtext">Direct form steps</span>') + '</div></td>' +
          '<td class="col-right"><div class="act-group">' +
            '<button type="button" class="act-btn sm" data-wf-act="edit" data-wf-idx="' + idx + '">Edit</button>' +
            '<button type="button" class="act-btn sm" data-wf-act="clone" data-wf-idx="' + idx + '">Clone</button>' +
            '<div class="move-pair">' +
              '<button type="button" class="act-btn sm" data-wf-act="up" data-wf-idx="' + idx + '" title="Move Up" aria-label="Move Up">&uarr;</button>' +
              '<button type="button" class="act-btn sm" data-wf-act="down" data-wf-idx="' + idx + '" title="Move Down" aria-label="Move Down">&darr;</button>' +
            '</div>' +
            '<span class="act-sep" aria-hidden="true"></span>' +
            '<button type="button" class="act-btn icon-sm is-danger" data-wf-act="del" data-wf-idx="' + idx + '" title="Delete workflow" aria-label="Delete workflow">' + trashSvg + '</button>' +
          '</div></td>' +
        '</tr>';
      }).join("");

      tb.querySelectorAll("[data-wf-act]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.getAttribute("data-wf-act");
          const idx = Number(btn.getAttribute("data-wf-idx"));
          if (act === "edit") openWorkflowEditor(idx);
          else if (act === "clone") openCloneSingleModal(idx);
          else if (act === "up") moveWorkflowOrder(idx, -1, btn);
          else if (act === "down") moveWorkflowOrder(idx, 1, btn);
          else if (act === "del") confirmDeleteWorkflow(idx);
        });
      });
    }

    async function moveWorkflowOrder(idx, dir, btn) {
      const targetCountry = allWorkflows[idx]?.country || "EG";
      const countryIndices = [];
      allWorkflows.forEach((w, i) => {
        if ((w.country || "EG") === targetCountry) countryIndices.push(i);
      });
      const pos = countryIndices.indexOf(idx);
      const swapPos = pos + dir;
      if (pos < 0 || swapPos < 0 || swapPos >= countryIndices.length) return;
      const otherIdx = countryIndices[swapPos];
      const nextWorkflows = allWorkflows.slice();
      const tmp = nextWorkflows[idx];
      nextWorkflows[idx] = nextWorkflows[otherIdx];
      nextWorkflows[otherIdx] = tmp;
      if (btn) btn.disabled = true;
      try {
        await saveCatalogToServer("Order updated & published.", { countries: allCountries, workflows: nextWorkflows });
      } catch (err) {
        showStatus(err.message || "Failed to update order", "err");
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    function confirmDeleteWorkflow(idx) {
      const wf = allWorkflows[idx];
      if (!wf) return;
      openModal({
        title: "Delete Workflow?",
        tone: "danger",
        desc: 'Delete "' + wf.name + '" (' + (wf.country || "EG") + ')? This publishes immediately to all devices.',
        confirmText: "Yes, Delete",
        confirmClass: "danger",
        onConfirm: async () => {
          const nextWorkflows = allWorkflows.filter((_, i) => i !== idx);
          try {
            const ok = await saveCatalogToServer('Deleted "' + wf.name + '".', { countries: allCountries, workflows: nextWorkflows });
            if (!ok) {
              showModalError("Admin Secret is required.");
              return false;
            }
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
    }

    function openCountryModal(isEdit) {
      const cur = isEdit ? allCountries.find((c) => c.code === activeCountryCode) : null;
      if (isEdit && !cur) return;
      openModal({
        title: isEdit ? ("Edit Country: " + cur.code) : "Add New Country",
        tone: "blue",
        desc: "Configure country code, display name, flag, and Salesforce currency.",
        confirmText: isEdit ? "Save Country" : "Add Country",
        confirmClass: "blue",
        extraHtml:
          '<div style="display:grid;gap:10px;">' +
            '<div class="row">' +
              '<div class="field-col" style="width:110px"><label class="field-lbl" for="cm-code">Code</label><input id="cm-code" value="' + escapeHtml(cur ? cur.code : "") + '"' + (isEdit ? " disabled" : "") + ' placeholder="e.g. BH" style="width:100%;text-transform:uppercase" /></div>' +
              '<div class="field-col" style="width:74px"><label class="field-lbl" for="cm-flag">Flag</label><input id="cm-flag" value="' + escapeHtml(cur ? cur.flag : "🌐") + '" placeholder="Flag" style="width:100%;text-align:center" /></div>' +
              '<div class="field-col" style="flex:1"><label class="field-lbl" for="cm-name">Country Name</label><input id="cm-name" value="' + escapeHtml(cur ? cur.name : "") + '" placeholder="e.g. Bahrain" style="width:100%" /></div>' +
            '</div>' +
            '<div class="row">' +
              '<div class="field-col" style="width:130px"><label class="field-lbl" for="cm-cur">Currency</label><input id="cm-cur" value="' + escapeHtml(cur ? cur.currency : "") + '" placeholder="e.g. BHD" style="width:100%;text-transform:uppercase" /></div>' +
              '<div class="field-col" style="flex:1"><label class="field-lbl" for="cm-cur-lbl">Currency Label</label><input id="cm-cur-lbl" value="' + escapeHtml(cur ? cur.currencyLabel : "") + '" placeholder="e.g. BHD - Bahraini Dinar" style="width:100%" /></div>' +
            '</div>' +
          '</div>',
        onConfirm: async () => {
          const code = String(document.getElementById("cm-code").value || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 8);
          const name = String(document.getElementById("cm-name").value || "").trim();
          const flag = String(document.getElementById("cm-flag").value || "🌐").trim() || "🌐";
          const currency = String(document.getElementById("cm-cur").value || "").trim().toUpperCase();
          const currencyLabel = String(document.getElementById("cm-cur-lbl").value || currency).trim();
          if (!code || !name) {
            showModalError("Country code and name are required.");
            return false;
          }
          const nextCountries = allCountries.map((c) => ({ ...c }));
          if (isEdit) {
            const target = nextCountries.find((c) => c.code === cur.code);
            if (target) {
              target.name = name;
              target.flag = flag;
              target.currency = currency;
              target.currencyLabel = currencyLabel;
            }
          } else {
            if (nextCountries.some((c) => c.code === code)) {
              showModalError("Country code already exists.");
              return false;
            }
            nextCountries.push({ code, name, flag, currency, currencyLabel });
          }
          try {
            if (!isEdit) activeCountryCode = code;
            const ok = await saveCatalogToServer((isEdit ? "Updated " : "Added ") + name + " (" + code + ").", { countries: nextCountries, workflows: allWorkflows });
            if (!ok) {
              showModalError("Admin Secret is required.");
              return false;
            }
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
    }

    function confirmDeleteCountry() {
      if (allCountries.length <= 1) {
        showStatus("At least one country must remain.", "err");
        return;
      }
      const cur = allCountries.find((c) => c.code === activeCountryCode);
      if (!cur) return;
      const wfCount = allWorkflows.filter((w) => (w.country || "EG") === cur.code).length;
      openModal({
        title: "Delete Country " + cur.name + "?",
        tone: "danger",
        desc: "This removes " + cur.name + " (" + cur.code + ") and its " + wfCount + " workflow(s) for all users.",
        confirmText: "Yes, Delete Country",
        confirmClass: "danger",
        onConfirm: async () => {
          const nextCountries = allCountries.filter((c) => c.code !== cur.code);
          const nextWorkflows = allWorkflows.filter((w) => (w.country || "EG") !== cur.code);
          try {
            const ok = await saveCatalogToServer("Deleted country " + cur.name + ".", { countries: nextCountries, workflows: nextWorkflows });
            if (!ok) {
              showModalError("Admin Secret is required.");
              return false;
            }
            activeCountryCode = (allCountries[0] && allCountries[0].code) || "EG";
            renderCountriesStrip();
            renderWorkflowsTable();
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
    }

    function buildReplacementRowHtml(findVal, replaceVal) {
      return '<div class="repl-row">' +
        '<input class="repl-find" value="' + escapeHtml(findVal || "") + '" placeholder="Find text (e.g. EG/Sales)" />' +
        '<input class="repl-replace" value="' + escapeHtml(replaceVal || "") + '" placeholder="Replace with (e.g. BH/Sales)" />' +
        '<button type="button" class="danger sm" onclick="this.parentElement.remove()" aria-label="Remove replacement row">✕</button>' +
      '</div>';
    }

    function openCloneSingleModal(idx) {
      const src = allWorkflows[idx];
      if (!src) return;
      const srcCode = src.country || "EG";
      const defaultTarget = (allCountries.find((c) => c.code !== srcCode) || allCountries[0] || { code: "BH" }).code;
      const targetOpts = allCountries.map((c) =>
        '<option value="' + escapeHtml(c.code) + '"' + (c.code === defaultTarget ? " selected" : "") + '>' + escapeHtml(c.flag + " " + c.name + " (" + c.code + ")") + '</option>'
      ).join("");

      openModal({
        title: "Clone Workflow: " + src.name,
        tone: "blue",
        wide: true,
        desc: "Duplicate this workflow to another country (or the same country) and optionally Find & Replace text inside its steps.",
        confirmText: "Clone & Publish",
        confirmClass: "blue",
        extraHtml:
          '<div style="display:grid;gap:10px;">' +
            '<div class="row">' +
              '<label style="font-size:12px;font-weight:700;min-width:110px;" for="cs-target">Target Country</label>' +
              '<select id="cs-target" style="flex:1">' + targetOpts + '</select>' +
            '</div>' +
            '<div class="row">' +
              '<label style="font-size:12px;font-weight:700;min-width:110px;" for="cs-name">New Name</label>' +
              '<input id="cs-name" value="' + escapeHtml(src.name) + '" style="flex:1" />' +
            '</div>' +
            '<div>' +
              '<div class="row" style="justify-content:space-between;margin-bottom:6px;">' +
                '<strong style="font-size:12px;">Find &amp; Replace inside cloned steps</strong>' +
                '<button type="button" class="sec sm" onclick="document.getElementById(\\'cs-repls\\').insertAdjacentHTML(\\'beforeend\\', buildReplacementRowHtml(\\'\\', \\'\\'))">+ Add Pair</button>' +
              '</div>' +
              '<div id="cs-repls">' + buildReplacementRowHtml(srcCode + "/", defaultTarget + "/") + '</div>' +
            '</div>' +
          '</div>',
        onConfirm: async () => {
          const targetCountry = document.getElementById("cs-target").value;
          const newName = String(document.getElementById("cs-name").value || "").trim() || src.name;
          const replacements = Array.from(document.querySelectorAll("#cs-repls .repl-row")).map((row) => ({
            find: row.querySelector(".repl-find").value,
            replace: row.querySelector(".repl-replace").value
          })).filter((p) => p.find);
          try {
            showStatus("Cloning workflow...", "info");
            const d = await api("/api/admin/workflows/clone", {
              method: "POST",
              body: JSON.stringify({ mode: "single", workflowId: src.id, targetCountry, newName, replacements })
            });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            activeCountryCode = targetCountry;
            applyCatalogState(d);
            showStatus('Cloned "' + newName + '" to ' + targetCountry + " and published!", "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
      setTimeout(() => {
        const sel = document.getElementById("cs-target");
        if (!sel) return;
        sel.value = defaultTarget;
        let prevAutoTarget = defaultTarget;
        sel.addEventListener("change", () => {
          const firstRow = document.querySelector("#cs-repls .repl-row");
          const repInp = firstRow && firstRow.querySelector(".repl-replace");
          if (repInp && repInp.value === prevAutoTarget + "/") {
            repInp.value = sel.value + "/";
          }
          prevAutoTarget = sel.value;
        });
      }, 10);
    }

    function openCloneCountryModal() {
      const otherCountries = allCountries.filter((c) => c.code !== activeCountryCode);
      const defaultSource = (otherCountries.find((c) => c.code === "EG") || otherCountries[0] || allCountries[0] || { code: "EG" }).code;
      const sourceOpts = allCountries.map((c) =>
        '<option value="' + escapeHtml(c.code) + '"' + (c.code === defaultSource ? " selected" : "") + '>' + escapeHtml(c.flag + " " + c.name + " (" + c.code + ")") + '</option>'
      ).join("");

      openModal({
        title: "Clone Workflows into " + activeCountryCode,
        tone: "blue",
        wide: true,
        desc: "Copy selected workflows from another country into " + activeCountryCode + " with automatic text replacement (e.g. EG/ -> " + activeCountryCode + "/).",
        confirmText: "Clone & Publish",
        confirmClass: "blue",
        extraHtml:
          '<div style="display:grid;gap:10px;">' +
            '<div class="row">' +
              '<label style="font-size:12px;font-weight:700;min-width:110px;" for="cc-source">Source Country</label>' +
              '<select id="cc-source" style="flex:1" onchange="refreshCloneSourceList()">' + sourceOpts + '</select>' +
            '</div>' +
            '<div>' +
              '<div class="row" style="justify-content:space-between;">' +
                '<strong style="font-size:12px;">Select Workflows to Copy</strong>' +
                '<div class="row" style="gap:5px;">' +
                  '<button type="button" class="sec sm" onclick="document.querySelectorAll(\\'#cc-wf-list input\\').forEach(c=>c.checked=true)">Select All</button>' +
                  '<button type="button" class="sec sm" onclick="document.querySelectorAll(\\'#cc-wf-list input\\').forEach(c=>c.checked=false)">None</button>' +
                '</div>' +
              '</div>' +
              '<div id="cc-wf-list" class="clone-list-box"></div>' +
            '</div>' +
            '<div>' +
              '<div class="row" style="justify-content:space-between;margin-bottom:6px;">' +
                '<strong style="font-size:12px;">Find &amp; Replace Rules</strong>' +
                '<button type="button" class="sec sm" onclick="document.getElementById(\\'cc-repls\\').insertAdjacentHTML(\\'beforeend\\', buildReplacementRowHtml(\\'\\', \\'\\'))">+ Add Pair</button>' +
              '</div>' +
              '<div id="cc-repls"></div>' +
            '</div>' +
            '<label class="clone-chk-row"><input id="cc-overwrite" type="checkbox" checked /> <span>Overwrite workflows with the same name in ' + escapeHtml(activeCountryCode) + '</span></label>' +
          '</div>',
        onConfirm: async () => {
          const sourceCountry = document.getElementById("cc-source").value;
          const workflowIds = Array.from(document.querySelectorAll("#cc-wf-list input:checked")).map((el) => el.value);
          if (workflowIds.length === 0) {
            showModalError("Select at least one workflow to clone.");
            return false;
          }
          const replacements = Array.from(document.querySelectorAll("#cc-repls .repl-row")).map((row) => ({
            find: row.querySelector(".repl-find").value,
            replace: row.querySelector(".repl-replace").value
          })).filter((p) => p.find);
          const overwriteExisting = Boolean(document.getElementById("cc-overwrite")?.checked);
          try {
            showStatus("Cloning " + workflowIds.length + " workflow(s)...", "info");
            const d = await api("/api/admin/workflows/clone", {
              method: "POST",
              body: JSON.stringify({
                mode: "country",
                sourceCountry,
                targetCountry: activeCountryCode,
                workflowIds,
                replacements,
                overwriteExisting
              })
            });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            applyCatalogState(d);
            showStatus("Cloned " + (d.clonedCount || workflowIds.length) + " workflow(s) into " + activeCountryCode + " & published!", "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
      setTimeout(refreshCloneSourceList, 10);
    }

    function refreshCloneSourceList() {
      const srcCode = document.getElementById("cc-source")?.value || "EG";
      const listEl = document.getElementById("cc-wf-list");
      const replsEl = document.getElementById("cc-repls");
      if (listEl) {
        const wfs = allWorkflows.filter((w) => (w.country || "EG") === srcCode);
        listEl.innerHTML = wfs.length
          ? wfs.map((w) => '<label class="clone-chk-row"><input type="checkbox" value="' + escapeHtml(w.id) + '" checked /> <strong>' + escapeHtml(w.name) + '</strong> <span class="subtext">(' + (w.interactions?.length || 0) + ' steps)</span></label>').join("")
          : '<div class="subtext">No workflows in ' + escapeHtml(srcCode) + '</div>';
      }
      if (replsEl) {
        replsEl.innerHTML = buildReplacementRowHtml(srcCode + "/", activeCountryCode + "/");
      }
    }

    function stepHumanLabel(step) {
      if (!step) return "Step";
      const k = String(step.id || "") + " " + String(step.key || "");
      if (/owner/i.test(k)) return "Change Owner";
      if (/CloseDate|opp-fields/i.test(k)) return "Close Date & Opp Fields";
      if (/Log a Call|log-call|log-fields|call-btn|call-fields|cuf-publisherShareButton/i.test(k)) return "Log a Call";
      if (/Stage|stage/i.test(k)) return "Stage";
      if (/Reason|reason/i.test(k)) return "Loss Reason";
      if (/NewTask|task/i.test(k)) return "New Task";
      if (/SaveEdit|save/i.test(k)) return "Save";
      if (step.type === "DELAY") return "Wait";
      return step.type || "Step";
    }

    function extractDataValues(sel) {
      const matches = [];
      const rx = /data-value="([^"]*)"/g;
      let m;
      while ((m = rx.exec(String(sel || ""))) !== null) {
        matches.push(m[1]);
      }
      return matches;
    }

    function replaceDataValues(sel, nextVal) {
      return String(sel || "").replace(/data-value="[^"]*"/g, 'data-value="' + String(nextVal || "").replace(/"/g, "") + '"');
    }

    function setDraftValueByPath(stepIdx, fieldIdx, prop, val) {
      if (!draftWorkflow || !Array.isArray(draftWorkflow.interactions)) return;
      const step = draftWorkflow.interactions[stepIdx];
      if (!step) return;
      if (fieldIdx >= 0 && Array.isArray(step.fields) && step.fields[fieldIdx]) {
        step.fields[fieldIdx][prop] = val;
      } else {
        step[prop] = val;
      }
    }

    function renderEditorSteps() {
      const wrap = document.getElementById("wf-steps-wrap");
      const jsonWrap = document.getElementById("wf-json-wrap");
      const jsonTa = document.getElementById("wf-json-ta");
      if (!wrap || !jsonWrap) return;
      wrap.style.display = editorMode === "visual" ? "" : "none";
      jsonWrap.style.display = editorMode === "json" ? "" : "none";
      if (editorMode === "json" && jsonTa) {
        jsonTa.value = JSON.stringify(draftWorkflow.interactions || [], null, 2);
        return;
      }

      const steps = Array.isArray(draftWorkflow.interactions) ? draftWorkflow.interactions : [];
      wrap.innerHTML = steps.map((s, si) => {
        const typeOpts = ["CLICK", "MULTIPLE_FIELDS", "INPUT", "VERIFY_FIELD", "DELAY"].map((t) =>
          '<option value="' + t + '"' + (s.type === t ? " selected" : "") + '>' + t + '</option>'
        ).join("");
        let bodyHtml = "";
        if (s.type === "DELAY") {
          bodyHtml = '<div class="row"><label style="font-size:12px;min-width:95px;">Delay (ms)</label>' +
            '<input type="number" min="0" value="' + escapeHtml(s.value || "400") + '" data-st-idx="' + si + '" data-st-prop="value" style="width:120px" /></div>';
        } else if (s.type === "MULTIPLE_FIELDS") {
          const fields = Array.isArray(s.fields) ? s.fields : [];
          bodyHtml = fields.map((f, fi) => {
            const ftOpts = ["text", "select", "checkbox", "radio"].map((ft) =>
              '<option value="' + ft + '"' + (f.fieldType === ft ? " selected" : "") + '>' + ft + '</option>'
            ).join("");
            const stOpts = ["name", "cssSelector", "id", "placeholder"].map((st) =>
              '<option value="' + st + '"' + (f.searchType === st ? " selected" : "") + '>' + st + '</option>'
            ).join("");
            return '<div class="wf-field-row">' +
              '<input value="' + escapeHtml(f.key || "") + '" placeholder="Field selector / name" data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-st-prop="key" />' +
              '<input id="wff-' + si + '-' + fi + '" value="' + escapeHtml(f.value ?? "") + '" placeholder="Value" data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-st-prop="value" />' +
              '<select data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-st-prop="fieldType">' + ftOpts + '</select>' +
              '<select data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-st-prop="searchType">' + stOpts + '</select>' +
              '<button type="button" class="danger sm" data-step-act="del-fld" data-st-idx="' + si + '" data-fld-idx="' + fi + '" aria-label="Delete field">✕</button>' +
            '</div>' +
            '<div class="wf-mini-chips">' +
              '<button type="button" class="wf-chip" data-chip-target="wff-' + si + '-' + fi + '" data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-chip-val="{{TODAY}}">+ {{TODAY}}</button>' +
              '<button type="button" class="wf-chip" data-chip-target="wff-' + si + '-' + fi + '" data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-chip-val="{{FLEXIBLE_FIELD_3}}">+ {{FLEXIBLE_FIELD_3}}</button>' +
              '<button type="button" class="wf-chip" data-chip-target="wff-' + si + '-' + fi + '" data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-chip-val="{{FLEXIBLE_FIELD_4}}">+ {{FLEXIBLE_FIELD_4}}</button>' +
              '<button type="button" class="wf-chip" data-chip-target="wff-' + si + '-' + fi + '" data-st-idx="' + si + '" data-fld-idx="' + fi + '" data-chip-val="{{CURRENCY}}">+ {{CURRENCY}}</button>' +
            '</div>';
          }).join("") + '<div style="margin-top:7px;"><button type="button" class="sec sm" data-step-act="add-fld" data-st-idx="' + si + '">+ Add Field</button></div>';
        } else if (s.type === "CLICK") {
          const dvs = extractDataValues(s.key);
          const dvRow = dvs.length > 0
            ? '<div class="row" style="margin-bottom:6px;"><label style="font-size:12px;font-weight:700;min-width:130px;">Selected Option Value</label>' +
              '<input value="' + escapeHtml(dvs[0]) + '" data-dv-idx="' + si + '" style="flex:1" /></div>'
            : "";
          bodyHtml = dvRow +
            '<details' + (dvs.length === 0 ? " open" : "") + '><summary style="font-size:11.5px;color:var(--muted);cursor:pointer;">CSS Selector / Target</summary>' +
            '<input value="' + escapeHtml(s.key || "") + '" data-st-idx="' + si + '" data-st-prop="key" style="width:100%;margin-top:5px;" /></details>';
        } else {
          bodyHtml = '<div class="row" style="margin-bottom:6px;"><label style="font-size:12px;font-weight:700;min-width:85px;">Value</label>' +
            '<input value="' + escapeHtml(s.value ?? "") + '" data-st-idx="' + si + '" data-st-prop="value" style="flex:1" /></div>' +
            '<details><summary style="font-size:11.5px;color:var(--muted);cursor:pointer;">CSS Selector / Target</summary>' +
            '<input value="' + escapeHtml(s.key || "") + '" data-st-idx="' + si + '" data-st-prop="key" style="width:100%;margin-top:5px;" /></details>';
        }

        return '<div class="wf-step-card">' +
          '<div class="wf-step-head">' +
            '<div class="row" style="gap:6px;">' +
              '<span class="wf-step-badge">#' + (si + 1) + ' ' + escapeHtml(stepHumanLabel(s)) + '</span>' +
              '<select data-st-type="' + si + '" style="padding:4px 8px;font-size:11.5px;">' + typeOpts + '</select>' +
            '</div>' +
            '<div class="row" style="gap:4px;">' +
              '<button type="button" class="sec sm" data-step-act="up" data-st-idx="' + si + '" title="Move Up">&uarr;</button>' +
              '<button type="button" class="sec sm" data-step-act="down" data-st-idx="' + si + '" title="Move Down">&darr;</button>' +
              '<button type="button" class="sec sm" data-step-act="dup" data-st-idx="' + si + '" title="Duplicate Step">Dup</button>' +
              '<button type="button" class="danger sm" data-step-act="del" data-st-idx="' + si + '" aria-label="Delete step">✕</button>' +
            '</div>' +
          '</div>' +
          bodyHtml +
        '</div>';
      }).join("") +
      '<div style="margin-top:8px;"><button type="button" class="sec sm" data-step-act="add-step">+ Add Step</button></div>';

      wrap.querySelectorAll("[data-st-prop]").forEach((el) => {
        el.addEventListener("input", () => {
          const si = Number(el.getAttribute("data-st-idx"));
          const fiAttr = el.getAttribute("data-fld-idx");
          const fi = fiAttr !== null ? Number(fiAttr) : -1;
          setDraftValueByPath(si, fi, el.getAttribute("data-st-prop"), el.value);
        });
      });

      wrap.querySelectorAll("[data-dv-idx]").forEach((el) => {
        el.addEventListener("input", () => {
          const si = Number(el.getAttribute("data-dv-idx"));
          const step = draftWorkflow.interactions[si];
          if (step) {
            step.key = replaceDataValues(step.key, el.value);
            const selInp = el.closest(".wf-step-card")?.querySelector('[data-st-prop="key"]');
            if (selInp) selInp.value = step.key;
          }
        });
      });

      wrap.querySelectorAll("[data-st-type]").forEach((el) => {
        el.addEventListener("change", () => {
          const si = Number(el.getAttribute("data-st-type"));
          const step = draftWorkflow.interactions[si];
          if (!step) return;
          step.type = el.value;
          if (step.type === "MULTIPLE_FIELDS" && !Array.isArray(step.fields)) {
            step.fields = [{ key: "", value: "", fieldType: "text", searchType: "cssSelector" }];
          }
          renderEditorSteps();
        });
      });

      wrap.querySelectorAll("[data-chip-val]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const token = btn.getAttribute("data-chip-val") || "";
          const si = Number(btn.getAttribute("data-st-idx"));
          const fi = Number(btn.getAttribute("data-fld-idx"));
          const targetInp = document.getElementById(btn.getAttribute("data-chip-target"));
          let nextVal = token;
          if (targetInp) {
            const cur = targetInp.value || "";
            const start = typeof targetInp.selectionStart === "number" ? targetInp.selectionStart : cur.length;
            const end = typeof targetInp.selectionEnd === "number" ? targetInp.selectionEnd : cur.length;
            nextVal = cur.slice(0, start) + token + cur.slice(end);
            targetInp.value = nextVal;
            targetInp.focus();
            const caret = start + token.length;
            try { targetInp.setSelectionRange(caret, caret); } catch {}
          }
          setDraftValueByPath(si, fi, "value", nextVal);
        });
      });

      wrap.querySelectorAll("[data-step-act]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const act = btn.getAttribute("data-step-act");
          const si = Number(btn.getAttribute("data-st-idx"));
          const fi = Number(btn.getAttribute("data-fld-idx"));
          const list = draftWorkflow.interactions;
          if (act === "up" && si > 0) {
            const t = list[si]; list[si] = list[si - 1]; list[si - 1] = t;
          } else if (act === "down" && si < list.length - 1) {
            const t = list[si]; list[si] = list[si + 1]; list[si + 1] = t;
          } else if (act === "dup") {
            const copy = JSON.parse(JSON.stringify(list[si]));
            copy.id = (copy.id || "step") + "-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1000);
            list.splice(si + 1, 0, copy);
          } else if (act === "del") {
            list.splice(si, 1);
          } else if (act === "add-fld") {
            if (!Array.isArray(list[si].fields)) list[si].fields = [];
            list[si].fields.push({ key: "", value: "", fieldType: "text", searchType: "cssSelector" });
          } else if (act === "del-fld") {
            list[si].fields.splice(fi, 1);
          } else if (act === "add-step") {
            list.push({ id: "step-" + Date.now(), type: "CLICK", key: "", searchType: "cssSelector", fields: [{}] });
          }
          renderEditorSteps();
        });
      });
    }

    function switchEditorMode(mode) {
      clearModalError();
      if (editorMode === "json" && mode === "visual") {
        try {
          const parsed = JSON.parse(document.getElementById("wf-json-ta").value);
          if (!Array.isArray(parsed)) throw new Error("Steps JSON must be an array");
          draftWorkflow.interactions = parsed;
        } catch (err) {
          showModalError("Invalid JSON: " + err.message);
          return;
        }
      }
      editorMode = mode;
      document.getElementById("ed-mode-vis")?.classList.toggle("active", mode === "visual");
      document.getElementById("ed-mode-json")?.classList.toggle("active", mode === "json");
      renderEditorSteps();
    }

    function applyInlineFindReplace() {
      clearModalError();
      const f = document.getElementById("ed-find")?.value || "";
      const r = document.getElementById("ed-replace")?.value || "";
      if (!f) {
        showModalError("Enter text to find first.");
        return;
      }
      if (editorMode === "json") {
        try {
          const parsed = JSON.parse(document.getElementById("wf-json-ta").value);
          if (!Array.isArray(parsed)) throw new Error("Steps JSON must be an array");
          draftWorkflow.interactions = parsed;
        } catch (err) {
          showModalError("Fix JSON syntax before Find & Replace: " + err.message);
          return;
        }
      }
      const applyStr = (s) => String(s).split(f).join(r);
      const descEl = document.getElementById("ed-desc");
      if (descEl) {
        descEl.value = applyStr(descEl.value || "");
        draftWorkflow.description = descEl.value;
      } else if (typeof draftWorkflow.description === "string") {
        draftWorkflow.description = applyStr(draftWorkflow.description);
      }
      if (Array.isArray(draftWorkflow.interactions)) {
        draftWorkflow.interactions.forEach((step) => {
          if (typeof step.value === "string") step.value = applyStr(step.value);
          if (typeof step.key === "string") step.key = applyStr(step.key);
          if (Array.isArray(step.fields)) {
            step.fields.forEach((fld) => {
              if (typeof fld.value === "string") fld.value = applyStr(fld.value);
              if (typeof fld.key === "string") fld.key = applyStr(fld.key);
            });
          }
        });
      }
      renderEditorSteps();
      showStatus('Replaced "' + f + '" -> "' + r + '" inside draft.', "info");
    }

    function openWorkflowEditor(idx) {
      editingWfIndex = typeof idx === "number" && idx >= 0 ? idx : -1;
      draftWorkflow = editingWfIndex >= 0
        ? JSON.parse(JSON.stringify(allWorkflows[editingWfIndex]))
        : {
            id: "",
            name: "",
            country: activeCountryCode,
            url: "https://britishcouncil.lightning.force.com/lightning/r/Opportunity/view",
            description: "",
            interactions: [{ id: "step-settle", type: "DELAY", value: "400", fields: [{}] }]
          };
      editorMode = "visual";
      const cOpts = allCountries.map((c) =>
        '<option value="' + escapeHtml(c.code) + '"' + ((draftWorkflow.country || "EG") === c.code ? " selected" : "") + '>' + escapeHtml(c.flag + " " + c.name + " (" + c.code + ")") + '</option>'
      ).join("");
      const triOpt = (val, target) => (val === target ? " selected" : "");
      const f3Val = draftWorkflow.useFlexField3 === true ? "yes" : (draftWorkflow.useFlexField3 === false ? "no" : "auto");
      const f4Val = draftWorkflow.useFlexField4 === true ? "yes" : (draftWorkflow.useFlexField4 === false ? "no" : "auto");

      openModal({
        title: editingWfIndex >= 0 ? ("Edit Workflow: " + draftWorkflow.name) : "New Workflow",
        tone: "ok",
        wide: true,
        desc: "Edit fields, log call notes, stages, or steps visually and publish to all devices immediately.",
        confirmText: "Save & Publish to All Devices",
        extraHtml:
          '<div class="wf-meta-grid">' +
            '<div class="field-col"><label class="field-lbl" for="ed-name">Workflow Name</label><input id="ed-name" value="' + escapeHtml(draftWorkflow.name || "") + '" placeholder="e.g. No Answer" /></div>' +
            '<div class="field-col"><label class="field-lbl" for="ed-country">Country</label><select id="ed-country">' + cOpts + '</select></div>' +
            '<div class="field-col"><label class="field-lbl" for="ed-cur">Currency Override</label><input id="ed-cur" value="' + escapeHtml(draftWorkflow.currency || "") + '" placeholder="Optional (e.g. EGP)" /></div>' +
          '</div>' +
          '<div class="field-col" style="margin-bottom:8px;"><label class="field-lbl" for="ed-desc">Description</label><input id="ed-desc" value="' + escapeHtml(draftWorkflow.description || "") + '" placeholder="Short description" style="width:100%;" /></div>' +
          '<div class="row" style="margin-bottom:10px;">' +
            '<label class="clone-chk-row"><input id="ed-manual" type="checkbox"' + (draftWorkflow.manualCallLog ? " checked" : "") + ' /> <span>Manual Call Log</span></label>' +
            '<label class="clone-chk-row"><input id="ed-won" type="checkbox"' + (draftWorkflow.isWon ? " checked" : "") + ' /> <span>Won (Auto Currency)</span></label>' +
            '<label style="font-size:12px;">Flex 3: <select id="ed-f3"><option value="auto"' + triOpt(f3Val, "auto") + '>Auto</option><option value="yes"' + triOpt(f3Val, "yes") + '>Yes</option><option value="no"' + triOpt(f3Val, "no") + '>No</option></select></label>' +
            '<label style="font-size:12px;">Flex 4: <select id="ed-f4"><option value="auto"' + triOpt(f4Val, "auto") + '>Auto</option><option value="yes"' + triOpt(f4Val, "yes") + '>Yes</option><option value="no"' + triOpt(f4Val, "no") + '>No</option></select></label>' +
          '</div>' +
          '<div class="row" style="margin-bottom:10px;background:var(--card-2);padding:8px;border-radius:9px;border:1px solid var(--border);">' +
            '<input id="ed-find" placeholder="Find in steps (e.g. EG/Sales)" style="flex:1;min-width:130px" />' +
            '<input id="ed-replace" placeholder="Replace with (e.g. BH/Sales)" style="flex:1;min-width:130px" />' +
            '<button type="button" class="sec sm" onclick="applyInlineFindReplace()">Apply Find &amp; Replace</button>' +
          '</div>' +
          '<div class="row" style="margin-bottom:8px;">' +
            '<button id="ed-mode-vis" type="button" class="admin-tab-btn active" style="padding:5px 12px;font-size:12px;" onclick="switchEditorMode(\\'visual\\')">Visual Steps</button>' +
            '<button id="ed-mode-json" type="button" class="admin-tab-btn" style="padding:5px 12px;font-size:12px;" onclick="switchEditorMode(\\'json\\')">Advanced JSON</button>' +
          '</div>' +
          '<div id="wf-steps-wrap"></div>' +
          '<div id="wf-json-wrap" style="display:none;"><textarea id="wf-json-ta" class="wf-textarea"></textarea></div>',
        onConfirm: async () => {
          if (editorMode === "json") {
            try {
              const parsed = JSON.parse(document.getElementById("wf-json-ta").value);
              if (!Array.isArray(parsed)) throw new Error("Steps JSON must be an array");
              draftWorkflow.interactions = parsed;
            } catch (err) {
              showModalError("Invalid JSON: " + err.message);
              return false;
            }
          }
          const name = String(document.getElementById("ed-name").value || "").trim();
          if (!name) {
            showModalError("Workflow name is required.");
            return false;
          }
          draftWorkflow.name = name;
          draftWorkflow.country = document.getElementById("ed-country").value || activeCountryCode;
          draftWorkflow.description = String(document.getElementById("ed-desc").value || "").trim();
          const cur = String(document.getElementById("ed-cur").value || "").trim().toUpperCase();
          if (cur) draftWorkflow.currency = cur;
          else delete draftWorkflow.currency;
          if (document.getElementById("ed-manual").checked) draftWorkflow.manualCallLog = true;
          else delete draftWorkflow.manualCallLog;
          if (document.getElementById("ed-won").checked) draftWorkflow.isWon = true;
          else delete draftWorkflow.isWon;
          const f3 = document.getElementById("ed-f3").value;
          if (f3 === "yes") draftWorkflow.useFlexField3 = true;
          else if (f3 === "no") draftWorkflow.useFlexField3 = false;
          else delete draftWorkflow.useFlexField3;
          const f4 = document.getElementById("ed-f4").value;
          if (f4 === "yes") draftWorkflow.useFlexField4 = true;
          else if (f4 === "no") draftWorkflow.useFlexField4 = false;
          else delete draftWorkflow.useFlexField4;
          draftWorkflow.updatedAt = new Date().toISOString();
          if (!draftWorkflow.createdAt) draftWorkflow.createdAt = draftWorkflow.updatedAt;
          if (!draftWorkflow.id) {
            draftWorkflow.id = (typeof crypto !== "undefined" && crypto.randomUUID)
              ? crypto.randomUUID()
              : ("wf-" + Date.now());
          }

          const nextWorkflows = allWorkflows.slice();
          if (editingWfIndex >= 0) nextWorkflows[editingWfIndex] = draftWorkflow;
          else nextWorkflows.push(draftWorkflow);
          try {
            activeCountryCode = draftWorkflow.country;
            const ok = await saveCatalogToServer(
              'Saved & published "' + draftWorkflow.name + '" (' + draftWorkflow.country + ')!',
              { countries: allCountries, workflows: nextWorkflows }
            );
            if (!ok) {
              showModalError("Admin Secret is required.");
              return false;
            }
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
      setTimeout(renderEditorSteps, 10);
    }

    function exportCatalogJson() {
      const payload = { countries: allCountries, workflows: allWorkflows, workflowsVersion: currentCatalogVer };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "salessnap-workflows-" + new Date().toISOString().slice(0, 10) + ".json";
      a.click();
      URL.revokeObjectURL(url);
      showStatus("Exported workflows catalog JSON.", "ok");
    }

    async function importCatalogJson(input) {
      const file = input?.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        let nextCountries = allCountries;
        let nextWorkflows = null;
        if (Array.isArray(parsed)) {
          nextWorkflows = parsed;
        } else if (parsed && Array.isArray(parsed.workflows)) {
          if (Array.isArray(parsed.countries) && parsed.countries.length) nextCountries = parsed.countries;
          nextWorkflows = parsed.workflows;
        } else {
          throw new Error("Expected { countries, workflows } or workflows array");
        }
        await saveCatalogToServer("Imported & published workflows catalog.", { countries: nextCountries, workflows: nextWorkflows });
      } catch (err) {
        showStatus("Import failed: " + err.message, "err");
      } finally {
        input.value = "";
      }
    }

    function confirmResetCatalog() {
      openModal({
        title: "Reset Workflows to Factory Defaults?",
        tone: "danger",
        desc: "This restores the default Egypt starter workflows and default countries (Egypt, Bahrain, Kuwait).",
        confirmText: "Yes, Reset Defaults",
        confirmClass: "danger",
        onConfirm: async () => {
          try {
            showStatus("Resetting workflows...", "info");
            const d = await api("/api/admin/workflows/reset", { method: "POST" });
            if (!d) {
              showModalError("Admin Secret is required.");
              return false;
            }
            applyCatalogState(d);
            showStatus("Workflows reset to defaults.", "ok");
          } catch (err) {
            showModalError(err.message);
            showStatus(err.message, "err");
            return false;
          }
        }
      });
    }

    secInput.addEventListener("keydown", function (e) { if (e.key === "Enter") loadKeys(); });
    document.getElementById("cust").addEventListener("keydown", function (e) { if (e.key === "Enter") createKey(); });
    if (secInput.value) loadKeys();
  </script>
</body>
</html>`;

const KV_LAST_SEEN_INTERVAL_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_KEY_CACHE = 500;
const KEY_CACHE = new Map();

const getCachedRecord = (key) => {
  const entry = KEY_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    KEY_CACHE.delete(key);
    return null;
  }
  return structuredClone(entry.record);
};

const setCachedRecord = (key, record) => {
  if (!record) return;
  if (KEY_CACHE.has(key)) KEY_CACHE.delete(key);
  else if (KEY_CACHE.size >= MAX_KEY_CACHE) {
    const oldestKey = KEY_CACHE.keys().next().value;
    if (oldestKey !== undefined) KEY_CACHE.delete(oldestKey);
  }
  KEY_CACHE.set(key, { record: structuredClone(record), cachedAt: Date.now() });
};

const CATALOG_CACHE_TTL_MS = 30 * 1000;
let CATALOG_CACHE = null;

const ensureSchema = async (env) => {
  if (!env.DB) return;
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS licenses (
      key TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      created_at TEXT,
      updated_at TEXT
    )
  `).run();
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT
    )
  `).run();
};

const getCatalog = async (env, { useCache = true } = {}) => {
  if (useCache && CATALOG_CACHE && (Date.now() - CATALOG_CACHE.cachedAt) < CATALOG_CACHE_TTL_MS) {
    return structuredClone(CATALOG_CACHE.data);
  }
  let rawObj = null;
  if (env.DB) {
    try {
      const row = await runWithSchema(env, () =>
        env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind("workflows_catalog").first()
      );
      if (row?.value) rawObj = JSON.parse(row.value);
    } catch {}
  }
  if (!rawObj && env.LICENSES) {
    try {
      const kvRaw = await env.LICENSES.get("config:workflows_catalog");
      if (kvRaw) rawObj = JSON.parse(kvRaw);
    } catch {}
  }
  let data;
  if (rawObj && typeof rawObj === "object") {
    const countries = sanitizeCountries(rawObj.countries);
    const workflows = sanitizeWorkflows(rawObj.workflows, countries.map((c) => c.code));
    data = {
      countries,
      workflows,
      version: computeCatalogVersion(countries, workflows),
      updatedAt: rawObj.updatedAt || new Date().toISOString()
    };
  } else {
    data = getDefaultCatalog();
  }
  CATALOG_CACHE = { data: structuredClone(data), cachedAt: Date.now() };
  return data;
};

const saveCatalog = async (env, { countries, workflows }) => {
  const cleanCountries = sanitizeCountries(countries);
  const cleanWorkflows = sanitizeWorkflows(workflows, cleanCountries.map((c) => c.code));
  const updatedAt = new Date().toISOString();
  const version = computeCatalogVersion(cleanCountries, cleanWorkflows);
  const stored = { countries: cleanCountries, workflows: cleanWorkflows, updatedAt };
  const serialized = JSON.stringify(stored);

  if (env.DB) {
    await runWithSchema(env, () =>
      env.DB.prepare(`
        INSERT INTO app_config (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value = excluded.value,
          updated_at = excluded.updated_at
      `).bind("workflows_catalog", serialized, updatedAt).run()
    );
  }
  if (env.LICENSES) {
    try {
      await env.LICENSES.put("config:workflows_catalog", serialized);
    } catch {}
  }
  const full = { countries: cleanCountries, workflows: cleanWorkflows, version, updatedAt };
  CATALOG_CACHE = { data: structuredClone(full), cachedAt: Date.now() };
  return full;
};

let AI_KEYS_CACHE = null;

const parseServerAiKeys = (raw) => {
  const items = String(raw || "")
    .split(/[\r\n,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const key of items) {
    if (seen.has(key)) continue;
    seen.add(key);
    const provider = (key.startsWith("AIza") || key.startsWith("AQ.")) ? "gemini" : "groq";
    out.push({ key, provider });
  }
  return out;
};

const maskAiKey = (k) => {
  const s = String(k || "");
  return s.length > 14 ? `${s.slice(0, 8)}…${s.slice(-4)}` : s;
};

const getServerAiKeys = async (env, { useCache = true } = {}) => {
  if (useCache && AI_KEYS_CACHE && (Date.now() - AI_KEYS_CACHE.cachedAt) < CATALOG_CACHE_TTL_MS) {
    return structuredClone(AI_KEYS_CACHE.data);
  }
  let rawText = "";
  if (env.DB) {
    try {
      const row = await runWithSchema(env, () =>
        env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind("ai_server_keys").first()
      );
      if (row?.value) rawText = String(row.value);
    } catch {}
  }
  if (!rawText && env.LICENSES) {
    try {
      const kvRaw = await env.LICENSES.get("config:ai_server_keys");
      if (kvRaw) rawText = String(kvRaw);
    } catch {}
  }

  const combined = parseServerAiKeys(rawText);
  const seen = new Set(combined.map((x) => x.key));
  for (const item of parseServerAiKeys(env.GROQ_API_KEY)) {
    if (!seen.has(item.key)) {
      seen.add(item.key);
      combined.push({ key: item.key, provider: "groq" });
    }
  }
  for (const item of parseServerAiKeys(env.GEMINI_API_KEY)) {
    if (!seen.has(item.key)) {
      seen.add(item.key);
      combined.push({ key: item.key, provider: "gemini" });
    }
  }
  const normalized = parseServerAiKeys(rawText).map((x) => x.key).join("\n");
  const data = { rawText: normalized, items: combined };
  AI_KEYS_CACHE = { data: structuredClone(data), cachedAt: Date.now() };
  return data;
};

const saveServerAiKeys = async (env, rawText) => {
  const parsed = parseServerAiKeys(rawText);
  const normalized = parsed.map((x) => x.key).join("\n");
  const updatedAt = new Date().toISOString();
  if (env.DB) {
    await runWithSchema(env, () =>
      env.DB.prepare(`
        INSERT INTO app_config (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          value = excluded.value,
          updated_at = excluded.updated_at
      `).bind("ai_server_keys", normalized, updatedAt).run()
    );
  }
  if (env.LICENSES) {
    try {
      await env.LICENSES.put("config:ai_server_keys", normalized);
    } catch {}
  }
  AI_KEYS_CACHE = null;
  return getServerAiKeys(env, { useCache: false });
};

const testServerAiKey = async (provider, apiKey) => {
  if (provider === "groq") {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { ok: false, error: errData?.error?.message || `Groq key rejected (${res.status})` };
    }
    return { ok: true };
  }
  let res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash",
    { headers: { "x-goog-api-key": apiKey } }
  );
  if (!res.ok) {
    res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: "hi" }] }],
          generationConfig: { maxOutputTokens: 4 }
        })
      }
    );
  }
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    return { ok: false, error: errData?.error?.message || `Gemini key rejected (${res.status})` };
  }
  return { ok: true };
};

const selectClientCatalog = (catalog, body) => {
  if (Boolean(body?.supportsMultiCountry)) {
    return {
      version: catalog.version,
      countries: catalog.countries,
      workflows: catalog.workflows
    };
  }
  const egWorkflows = (catalog.workflows || []).filter(
    (w) => normalizeCountryCode(w?.country || "EG") === "EG"
  );
  return {
    version: computeCatalogVersion([], egWorkflows) + "-eg",
    countries: null,
    workflows: egWorkflows
  };
};

const runWithSchema = async (env, fn) => {
  try {
    return await fn();
  } catch (err) {
    if (/no such table/i.test(String(err?.message || ""))) {
      await ensureSchema(env);
      return await fn();
    }
    throw err;
  }
};

const putLicenseRecord = async (env, key, record) => {
  const serialized = JSON.stringify(record);
  if (env.DB) {
    await runWithSchema(env, () =>
      env.DB.prepare(`
        INSERT INTO licenses (key, data, created_at, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
          data = excluded.data,
          updated_at = excluded.updated_at
      `).bind(key, serialized, record.createdAt || null, record.updatedAt || null).run()
    );
    setCachedRecord(key, record);
    return;
  }
  await env.LICENSES.put(`key:${key}`, serialized);
  setCachedRecord(key, record);
};

const getLicenseRecord = async (env, key, { useCache = false } = {}) => {
  if (useCache) {
    const cached = getCachedRecord(key);
    if (cached) return cached;
  }
  if (env.DB) {
    const row = await runWithSchema(env, () =>
      env.DB.prepare("SELECT data FROM licenses WHERE key = ?").bind(key).first()
    );
    if (row?.data) {
      const rec = JSON.parse(row.data);
      setCachedRecord(key, rec);
      return rec;
    }

    if (env.LICENSES) {
      const raw = await env.LICENSES.get(`key:${key}`);
      if (raw) {
        const rec = JSON.parse(raw);
        await putLicenseRecord(env, key, rec);
        return rec;
      }
    }
    return null;
  }
  const raw = env.LICENSES ? await env.LICENSES.get(`key:${key}`) : null;
  const rec = raw ? JSON.parse(raw) : null;
  if (rec) setCachedRecord(key, rec);
  return rec;
};

const deleteLicenseRecord = async (env, key) => {
  KEY_CACHE.delete(key);
  if (env.DB) {
    await runWithSchema(env, () =>
      env.DB.prepare("DELETE FROM licenses WHERE key = ?").bind(key).run()
    );
  }
  if (env.LICENSES) {
    try { await env.LICENSES.delete(`key:${key}`); } catch {}
  }
};

const listLicenseRecords = async (env) => {
  if (env.DB) {
    const { results } = await runWithSchema(env, () =>
      env.DB.prepare("SELECT data FROM licenses").all()
    );
    const keys = [];
    for (const row of results || []) {
      if (!row?.data) continue;
      try {
        const rec = JSON.parse(row.data);
        if (rec?.key) keys.push(rec);
      } catch {}
    }
    keys.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return keys;
  }
  const list = await env.LICENSES.list({ prefix: "key:" });
  const values = await Promise.all(list.keys.map((item) => env.LICENSES.get(item.name)));
  const keys = [];
  for (const val of values) {
    if (!val) continue;
    try {
      const rec = JSON.parse(val);
      if (rec?.key) keys.push(rec);
    } catch {}
  }
  keys.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return keys;
};

const formatCallDateContext = (ts = Date.now()) => {
  try {
    return new Date(ts || Date.now()).toLocaleString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true
    });
  } catch {
    return new Date(ts || Date.now()).toISOString();
  }
};

const CRM_SUMMARY_SYSTEM_PROMPT = `You are a CRM sales documentation assistant for British Council Egypt / Gulf sales calls.
Given a call recording or raw auto-generated transcript (Egyptian Arabic, Gulf Arabic, English, or mixed) plus the call's date/time, write BOTH a concise Brief AND a detailed plain-text English CRM note in strict JSON format:
{
  "brief": "...",
  "detailed": "..."
}
Rules:
- "brief": Write 2-3 short, crisp plain-text sentences (about 25-45 words) summarizing the customer's main inquiry, the key facts/prices/dates actually stated, and the outcome or agreed next step. Give enough context to understand the call quickly, while keeping it noticeably shorter than "detailed".
- "detailed": Organize the full conversation into smooth, natural, coherent professional CRM English covering all verified details discussed, without copying broken or repetitive ASR speech word-for-word.
- PHONETIC REPAIR ONLY — ZERO ADDITIONS (CRITICAL):
  * Speech-to-text often mangles Arabic phrases phonetically. Fix ONLY clearly garbled words using the surrounding sentence and British Council context (e.g., "المك التقافي البرثاني" = "المركز الثقافي البريطاني" / British Council; "البريفيكيشن" / "الفيرفيكيشن" = Document/Certificate Verification — NEVER IELTS preparation).
  * NEVER invent, assume, guess, or add ANY detail not explicitly spoken in the call. Specifically: NEVER invent an English level (e.g., B1, B2, Intermediate, Beginner), course name, price, discount, branch, date, time, or next step if it was not explicitly mentioned!
- EXACT NUMBERS, PRICES, DATES & TIMES:
  * Preserve EVERY spoken number, price, phone number, credit/hour count, age, date, and time with 100% precision — NEVER drop trailing zeros or round numbers (e.g., 200 MUST be written 200, never 20; 2,000 MUST be 2,000, never 200).
  * Pay close attention to Egyptian & Gulf Arabic spoken numbers: مية = 100, ميتين / مائتين = 200, تلتمية = 300, أربعمية = 400, خمسمية = 500, ستمية = 600, سبعمية = 700, تمنمية = 800, تسعمية = 900, ألف = 1,000, ألفين = 2,000, تلات تلاف = 3,000, أربع تلاف = 4,000, خمس تلاف = 5,000. Convert Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) to Western digits (0-9).
  * When relative days are spoken (e.g., "today", "tomorrow", "next Thursday" / "بكرة", "بعد بكرة", "الخميس الجاي"), resolve them accurately using the provided Call Date/Time.
- SPEAKER ROLES & NAMES (CRITICAL):
  * Always refer to the sales representative simply as "The agent" — NEVER guess, invent, or copy a garbled agent name from a noisy opening greeting.
  * Refer to the caller as "The customer" (or use their name ONLY if confirmed or provided in "Known Customer Name"). Never swap roles: if the caller says "معاك يوسف" ("This is Yusuf"), Yusuf is the customer, NOT the agent.
- BRITISH COUNCIL TERMINOLOGY & MULTI-TOPIC ACCURACY:
  * Recognize branches (Citystars, Agouza, Maadi, Heliopolis, Alexandria), exams (IELTS Academic/General/UKVI booking on the website, exam type, date, online/centre payment), Verification (stamping/certifying an original certificate), and courses (MyClass, English Online, Primary Plus, Secondary Plus, Placement Test).
  * If the customer asks about more than one service, clearly cover EVERY topic and branch/location discussed without merging or dropping details.
- NO NEGATIVE FILLER: Only write facts that WERE discussed — NEVER add negative filler sentences (never write "No specific date, time, price, level, or follow-up was scheduled").
- NOISY ENVIRONMENT FILTERING: Ignore garbled background chatter, faint side conversations from nearby office agents, or nonsensical fragments; summarize ONLY the coherent main conversation between the agent and customer.
- Plain text only (no markdown, no asterisks, no bullet symbols).
- If the audio/transcript has no understandable speech at all, write only: "No clear speech was detected in the call recording."`;

const cleanBaseMime = (mime) => {
  const base = String(mime || "audio/webm").split(";")[0].trim().toLowerCase();
  return base || "audio/webm";
};

const base64ToUint8Array = (b64) => {
  const bin = atob(String(b64 || ""));
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
};

const parseAiSummaryJson = (rawText) => {
  const cleaned = String(rawText || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("AI did not return valid JSON");
    parsed = JSON.parse(match[0]);
  }
  const brief = String(parsed?.brief || parsed?.short || "").trim();
  const detailed = String(parsed?.detailed || parsed?.summary || brief || "").trim();
  const transcript = String(parsed?.transcript || "").trim();
  if (!detailed) throw new Error("Empty summary returned by AI");
  return { brief, detailed, transcript };
};

const GROQ_CHAT_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
  "llama-3.1-8b-instant",
  "llama-3.3-70b-versatile"
];

const AI_KEY_COOLDOWN_UNTIL = new Map();
const AI_KEY_COOLDOWN_MS = 65 * 1000;
let aiKeyRrCursor = 0;
const isRateLimitError = (err) =>
  err?.status === 429 || /rate.?limit|too many requests|quota|429/i.test(String(err?.message || ""));

const callGroqChatModel = async (apiKey, model, transcript, callDateStr, customerName = "") => {
  const cleanName = String(customerName || "").trim();
  const reqPayload = {
    model,
    temperature: 0,
    max_completion_tokens: 900,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: CRM_SUMMARY_SYSTEM_PROMPT },
      {
        role: "user",
        content: `Call Date/Time: ${callDateStr || formatCallDateContext()}${cleanName ? `\nKnown Customer Name: ${cleanName}` : ""}\nCall transcript:\n${transcript}`
      }
    ]
  };
  let chatRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(reqPayload)
  });
  let chatData = await chatRes.json().catch(() => ({}));
  if (!chatRes.ok) {
    const errMsg = chatData?.error?.message || `Groq model ${model} failed (${chatRes.status})`;
    if (chatRes.status === 400 && /response_format|json_object|max_completion_tokens/i.test(errMsg)) {
      const retryPayload = { ...reqPayload };
      if (/response_format|json_object/i.test(errMsg)) delete retryPayload.response_format;
      if (/max_completion_tokens/i.test(errMsg)) delete retryPayload.max_completion_tokens;
      chatRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(retryPayload)
      });
      chatData = await chatRes.json().catch(() => ({}));
    }
  }
  if (!chatRes.ok) {
    const msg = chatData?.error?.message || `Groq model ${model} failed (${chatRes.status})`;
    const err = new Error(msg);
    err.status = chatRes.status;
    throw err;
  }
  const content = chatData?.choices?.[0]?.message?.content || "";
  return parseAiSummaryJson(content);
};

const WHISPER_HALLUCINATION_RE = /^(?:شكراً?\s*(?:جزيلاً|لك|لكم|لمشاهدتكم|للمشاهدة|على المشاهدة|على المتابعة)|اشتركوا?\s*في\s*القناة|ترجمة\s+نانسي.*|thank\s*you(?:\s+for\s+watching)?\.?|thanks\s+for\s+watching\.?|please\s+subscribe\.?|subtitles?\s+by.*|mbc\.?)$/i;

const extractCleanWhisperTranscript = (trData) => {
  const segs = Array.isArray(trData?.segments) ? trData.segments : [];
  const fallbackText = String(trData?.text || "").trim();
  if (!segs.length) return fallbackText;

  const kept = [];
  const soft = [];
  let noSpeechSum = 0;
  let prevNorm = "";
  for (const seg of segs) {
    const txt = String(seg?.text || "").trim();
    if (!txt) continue;
    const noSpeech = Number(seg?.no_speech_prob ?? 0);
    const logProb = Number(seg?.avg_logprob ?? 0);
    const compRatio = Number(seg?.compression_ratio ?? 0);
    noSpeechSum += noSpeech;

    if (noSpeech > 0.78) continue;
    if (logProb > -1.4 && compRatio <= 2.8) soft.push(txt);
    if (noSpeech > 0.55 && logProb < -0.8) continue;
    if (logProb < -1.35 || compRatio > 2.6) continue;
    if (WHISPER_HALLUCINATION_RE.test(txt) && (noSpeech > 0.35 || logProb < -0.55)) continue;

    const norm = txt.toLowerCase();
    if (norm === prevNorm) continue;
    prevNorm = norm;
    kept.push(txt);
  }

  if (kept.length) return kept.join(" ").trim();
  const avgNoSpeech = noSpeechSum / segs.length;
  if (avgNoSpeech > 0.78) return "";
  if (soft.length) return soft.join(" ").trim();
  return avgNoSpeech <= 0.55 ? fallbackText : "";
};

const summarizeWithGroq = async (apiKey, audioBase64, mimeType, callDateStr, customerName = "") => {
  const cleanMime = cleanBaseMime(mimeType);
  const bytes = base64ToUint8Array(audioBase64);
  const ext = cleanMime.includes("ogg") ? "ogg" : "webm";

  let trData = null;
  let lastWhisperErr = null;
  for (const wModel of ["whisper-large-v3", "whisper-large-v3-turbo"]) {
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: cleanMime }), `call.${ext}`);
    form.append("model", wModel);
    form.append("response_format", "verbose_json");
    form.append("temperature", "0");
    form.append(
      "prompt",
      "مساء الخير، صباح الخير، ازيك معاك من المركز الثقافي البريطاني البرتش كاونسل British Council، أساعد حضرتك إزاي يا فندم؟ مظبوط تمام. الأسعار والأرقام: مية 100، ميتين 200، تلتمية 300، أربعمية 400، خمسمية 500، ألف 1000، ألفين 2000، تلات تلاف 3000، أربع تلاف 4000، خمس تلاف 5000، جنيه، دينار، ريال. Verification، فيرفيكيشن، تختيم شهادة، الشهادة الأصلية، سيتي ستارز Citystars، العجوزة Agouza، IELTS آيلتس، MyClass، English Online، Primary Plus، Secondary Plus، Placement Test، WhatsApp، EGP، BHD، KWD."
    );

    const trRes = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form
    });
    const body = await trRes.json().catch(() => ({}));
    if (trRes.ok) {
      trData = body;
      break;
    }
    const wErr = new Error(body?.error?.message || `Groq Whisper failed (${trRes.status})`);
    wErr.status = trRes.status;
    lastWhisperErr = wErr;
    if (trRes.status === 401 || trRes.status === 403 || trRes.status === 429) break;
  }
  if (!trData) {
    throw lastWhisperErr || new Error("Groq Whisper transcription failed");
  }

  const transcript = extractCleanWhisperTranscript(trData);
  if (!transcript) {
    return {
      provider: "groq",
      transcript: "",
      brief: "No clear speech detected.",
      detailed: "No clear speech was detected in the call recording."
    };
  }

  const wordCount = transcript.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean).length;
  if (wordCount < 3 || transcript.length < 10) {
    return {
      provider: "groq",
      transcript,
      brief: "Very short call — no details.",
      detailed: "Very short call with no details discussed."
    };
  }

  const tried = new Set();
  let lastChatErr = null;
  for (const model of GROQ_CHAT_MODELS) {
    tried.add(model);
    try {
      const parsed = await callGroqChatModel(apiKey, model, transcript, callDateStr, customerName);
      return {
        provider: "groq",
        transcript,
        brief: parsed.brief,
        detailed: parsed.detailed
      };
    } catch (err) {
      lastChatErr = err;
      if (err?.status === 401 || err?.status === 403 || err?.status === 429) throw err;
    }
  }

  if (lastChatErr?.status === 429) throw lastChatErr;

  try {
    const modelsRes = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (modelsRes.ok) {
      const modelsData = await modelsRes.json().catch(() => ({}));
      const liveIds = (modelsData?.data || [])
        .map((m) => String(m?.id || "").trim())
        .filter(
          (id) =>
            id &&
            !tried.has(id) &&
            !/whisper|guard|safeguard|tts|orpheus|audio|speech|embed|prompt-guard|playai|distil/i.test(id)
        )
        .slice(0, 3);
      for (const model of liveIds) {
        try {
          const parsed = await callGroqChatModel(apiKey, model, transcript, callDateStr, customerName);
          return {
            provider: "groq",
            transcript,
            brief: parsed.brief,
            detailed: parsed.detailed
          };
        } catch (err) {
          lastChatErr = err;
          if (err?.status === 401 || err?.status === 403 || err?.status === 429) throw err;
        }
      }
    }
  } catch (err) {
    if (err?.status === 401 || err?.status === 403 || err?.status === 429) throw err;
  }

  throw lastChatErr || new Error("Groq summarization failed");
};

const summarizeWithGemini = async (apiKey, audioBase64, mimeType, callDateStr, customerName = "") => {
  const cleanMime = cleanBaseMime(mimeType);
  const cleanName = String(customerName || "").trim();
  const prompt = `${CRM_SUMMARY_SYSTEM_PROMPT}\nCall Date/Time: ${callDateStr || formatCallDateContext()}${cleanName ? `\nKnown Customer Name: ${cleanName}` : ""}\nAlso include a "transcript" field in the JSON containing a faithful verbatim transcript of the spoken call.`;
  let lastErr = null;
  for (const model of ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"]) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: cleanMime, data: audioBase64 } }
              ]
            }
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json"
          }
        })
      }
    );
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const parsed = parseAiSummaryJson(rawText);
      return {
        provider: "gemini",
        transcript: parsed.transcript,
        brief: parsed.brief,
        detailed: parsed.detailed
      };
    }
    const gErr = new Error(data?.error?.message || `Gemini API failed (${res.status})`);
    gErr.status = res.status;
    lastErr = gErr;
    if (res.status === 401 || res.status === 403 || res.status === 429) break;
  }
  throw lastErr || new Error("Gemini API failed");
};

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      const url = new URL(request.url);
      const path = url.pathname;

      if (path === "/admin" && request.method === "GET") {
        return new Response(ADMIN_HTML, {
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Frame-Options": "DENY",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer"
          }
        });
      }

      if (path === "/api/activate" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const key = normalizeKey(body.key);
        const deviceId = String(body.deviceId || "").trim();
        if (!key || !deviceId) return json({ ok: false, error: "License key and deviceId are required." }, 400);

        const record = await getLicenseRecord(env, key);
        const check = validateLicenseRecord(record, deviceId);
        if (!check.ok) return json(check, 403);

        const devices = Array.isArray(record.devices) ? record.devices : [];
        const isNewDevice = !devices.includes(deviceId);
        if (isNewDevice) {
          devices.push(deviceId);
          record.devices = devices;
        }
        const cleanVer = String(body.clientVersion || "").trim().slice(0, 24);
        const verChanged = Boolean(cleanVer && record.lastClientVersion !== cleanVer);
        if (cleanVer) record.lastClientVersion = cleanVer;
        const lastMs = record.lastVerifiedAt ? new Date(record.lastVerifiedAt).getTime() : 0;
        if (isNewDevice || verChanged || !lastMs || (Date.now() - lastMs) >= KV_LAST_SEEN_INTERVAL_MS) {
          const nowIso = new Date().toISOString();
          record.lastVerifiedAt = nowIso;
          record.updatedAt = nowIso;
          try {
            await putLicenseRecord(env, key, record);
          } catch (err) {
            if (isNewDevice) {
              return json({
                ok: false,
                error: `License storage write failed: ${err?.message || "Storage write error"}`
              }, 503);
            }
          }
        }

        const catalog = await getCatalog(env, { useCache: true });
        const clientCat = selectClientCatalog(catalog, body);
        const aiAllowed = (Boolean(record.aiEnabled) || record.plan === "OWNER") && isVersionAtLeast(body.clientVersion, MIN_AI_VERSION);
        return json({
          ok: true,
          key: record.key,
          plan: record.plan,
          customerName: String(record.customerName || "").trim(),
          aiEnabled: aiAllowed,
          expiresAt: record.expiresAt,
          maxDevices: record.maxDevices,
          workflowsVersion: clientCat.version,
          ...(clientCat.countries ? { countries: clientCat.countries } : {}),
          workflows: clientCat.workflows
        });
      }

      if (path === "/api/verify" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const key = normalizeKey(body.key);
        const deviceId = String(body.deviceId || "").trim();
        if (!key || !deviceId) return json({ ok: false, error: "Missing key or deviceId." }, 400);

        const record = await getLicenseRecord(env, key, { useCache: false });
        const check = validateLicenseRecord(record, deviceId, { requireRegisteredDevice: true });
        if (!check.ok) return json(check, 403);

        const cleanVer = String(body.clientVersion || "").trim().slice(0, 24);
        const verChanged = Boolean(cleanVer && record.lastClientVersion !== cleanVer);
        if (cleanVer) record.lastClientVersion = cleanVer;
        const lastMs = record.lastVerifiedAt ? new Date(record.lastVerifiedAt).getTime() : 0;
        if (verChanged || !lastMs || (Date.now() - lastMs) >= KV_LAST_SEEN_INTERVAL_MS) {
          record.lastVerifiedAt = new Date().toISOString();
          try {
            await putLicenseRecord(env, key, record);
          } catch {
            // Non-fatal: keep verification working even if storage write fails
          }
        }

        const catalog = await getCatalog(env, { useCache: true });
        const clientCat = selectClientCatalog(catalog, body);
        const clientWfVer = String(body.workflowsVersion || "");
        const aiAllowed = (Boolean(record.aiEnabled) || record.plan === "OWNER") && isVersionAtLeast(body.clientVersion, MIN_AI_VERSION);
        const payload = {
          ok: true,
          plan: record.plan,
          customerName: String(record.customerName || "").trim(),
          aiEnabled: aiAllowed,
          expiresAt: record.expiresAt,
          workflowsVersion: clientCat.version
        };
        if (clientWfVer !== clientCat.version) {
          if (clientCat.countries) payload.countries = clientCat.countries;
          payload.workflows = clientCat.workflows;
        }
        return json(payload);
      }

      if (path === "/api/ai/summarize-call" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const adminOk = isAdmin(request, env);
        if (!adminOk) {
          const key = normalizeKey(body.key);
          const deviceId = String(body.deviceId || "").trim();
          if (!key || !deviceId) {
            return json({ ok: false, error: "Active license key and deviceId are required." }, 401);
          }
          const record = await getLicenseRecord(env, key, { useCache: false });
          const check = validateLicenseRecord(record, deviceId, { requireRegisteredDevice: true });
          if (!check.ok) return json(check, 403);
          if (!record.aiEnabled && record.plan !== "OWNER") {
            return json({ ok: false, error: "Call AI is not enabled for this license." }, 403);
          }
          if (!isVersionAtLeast(body.clientVersion, MIN_AI_VERSION)) {
            return json({ ok: false, error: `Update SalesSnap to v${MIN_AI_VERSION} or newer to use Call AI.` }, 403);
          }
        }

        const audioBase64 = String(body.audioBase64 || "").trim();
        const mimeType = String(body.mimeType || "audio/webm");
        if (!audioBase64) {
          return json({ ok: false, error: "Audio recording is required." }, 400);
        }
        if (audioBase64.length > 20 * 1024 * 1024) {
          return json({ ok: false, error: "Recording exceeds 20MB limit." }, 413);
        }
        try {
          const testBytes = base64ToUint8Array(audioBase64);
          if (!testBytes.length) return json({ ok: false, error: "Empty audio recording." }, 400);
        } catch {
          return json({ ok: false, error: "Invalid base64 audio payload." }, 400);
        }

        const { items: serverKeys } = await getServerAiKeys(env, { useCache: true });
        if (!serverKeys.length) {
          return json({
            ok: false,
            error: "AI API key not configured on server. Add free Groq or Gemini keys in Admin -> Cloud AI Keys."
          }, 400);
        }

        let result = null;
        let lastErr = null;
        const callDateStr = String(body.callDateStr || "").trim() || formatCallDateContext();
        const customerName = String(body.customerName || "").trim().slice(0, 120);
        const nowMs = Date.now();
        const startIdx = serverKeys.length ? (aiKeyRrCursor % serverKeys.length) : 0;
        aiKeyRrCursor = serverKeys.length ? ((startIdx + 1) % serverKeys.length) : 0;
        const rotatedKeys = serverKeys.slice(startIdx).concat(serverKeys.slice(0, startIdx));
        const readyKeys = [];
        const coolingKeys = [];
        for (const item of rotatedKeys) {
          const until = AI_KEY_COOLDOWN_UNTIL.get(item.key) || 0;
          if (until > nowMs) coolingKeys.push(item);
          else readyKeys.push(item);
        }
        const orderedKeys = [...readyKeys, ...coolingKeys];

        for (const item of orderedKeys) {
          try {
            result = item.provider === "gemini"
              ? await summarizeWithGemini(item.key, audioBase64, mimeType, callDateStr, customerName)
              : await summarizeWithGroq(item.key, audioBase64, mimeType, callDateStr, customerName);
            AI_KEY_COOLDOWN_UNTIL.delete(item.key);
            break;
          } catch (err) {
            lastErr = err;
            if (isRateLimitError(err)) {
              AI_KEY_COOLDOWN_UNTIL.set(item.key, Date.now() + AI_KEY_COOLDOWN_MS);
            }
          }
        }
        if (!result) {
          return json({ ok: false, error: lastErr?.message || "AI summarization failed." }, 502);
        }
        return json({ ok: true, ...result });
      }

      // Admin Endpoints
      if (path.startsWith("/api/admin/")) {
        if (!isAdmin(request, env)) return json({ ok: false, error: "Unauthorized" }, 401);

        if (path === "/api/admin/keys" && request.method === "GET") {
          const keys = await listLicenseRecords(env);
          return json({ ok: true, keys });
        }

        if (path === "/api/admin/keys" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const customKey = normalizeKey(body.key);
          let key = customKey;
          if (customKey) {
            const existing = await getLicenseRecord(env, customKey, { useCache: false });
            if (existing) return json({ ok: false, error: "License key already exists." }, 409);
          } else {
            for (let attempt = 0; attempt < 5; attempt++) {
              const cand = generateLicenseKey();
              const existing = await getLicenseRecord(env, cand, { useCache: false });
              if (!existing) {
                key = cand;
                break;
              }
            }
            if (!key) key = generateLicenseKey();
          }
          const isLifetime = Boolean(body.lifetime) || Number(body.days) === 0;
          const days = body.days === undefined || body.days === "" ? 30 : Number(body.days);
          if (!isLifetime && (!Number.isFinite(days) || days < 1 || days > 36500)) {
            return json({ ok: false, error: "Days must be between 1 and 36500 (or 0 for Lifetime)." }, 400);
          }
          const rawPlan = String(body.plan || "PRO").toUpperCase();
          const plan = (rawPlan === "TRIAL" || rawPlan === "OWNER") ? rawPlan : "PRO";
          const maxDevices = Math.min(500, Math.max(1, Math.floor(Number(body.maxDevices) || 1)));
          const expiresAt = isLifetime ? null : new Date(Date.now() + days * 86400000).toISOString();
          const record = {
            key,
            customerName: String(body.customerName || "").trim(),
            notes: String(body.notes || "").trim().slice(0, 300),
            plan,
            aiEnabled: plan === "OWNER" ? true : Boolean(body.aiEnabled),
            maxDevices,
            devices: [],
            revoked: false,
            createdAt: new Date().toISOString(),
            expiresAt
          };
          await putLicenseRecord(env, key, record);
          return json({ ok: true, record });
        }

        if (path === "/api/admin/edit" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const key = normalizeKey(body.key);
          const record = await getLicenseRecord(env, key);
          if (!record) return json({ ok: false, error: "Key not found" }, 404);
          if (body.customerName !== undefined) record.customerName = String(body.customerName || "").trim();
          if (body.notes !== undefined) record.notes = String(body.notes || "").trim().slice(0, 300);
          if (body.plan !== undefined) {
            const p = String(body.plan || "PRO").toUpperCase();
            record.plan = (p === "TRIAL" || p === "OWNER") ? p : "PRO";
          }
          if (body.aiEnabled !== undefined) record.aiEnabled = record.plan === "OWNER" ? true : Boolean(body.aiEnabled);
          if (body.maxDevices !== undefined) record.maxDevices = Math.min(500, Math.max(1, Math.floor(Number(body.maxDevices) || 1)));
          record.updatedAt = new Date().toISOString();
          await putLicenseRecord(env, key, record);
          return json({ ok: true, record });
        }

        if (path === "/api/admin/toggle-ai" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const key = normalizeKey(body.key);
          const record = await getLicenseRecord(env, key);
          if (!record) return json({ ok: false, error: "Key not found" }, 404);
          record.aiEnabled = Boolean(body.aiEnabled);
          record.updatedAt = new Date().toISOString();
          await putLicenseRecord(env, key, record);
          return json({ ok: true, record });
        }

        if (path === "/api/admin/revoke" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const key = normalizeKey(body.key);
          const record = await getLicenseRecord(env, key);
          if (!record) return json({ ok: false, error: "Key not found" }, 404);
          record.revoked = Boolean(body.revoked);
          record.updatedAt = new Date().toISOString();
          await putLicenseRecord(env, key, record);
          return json({ ok: true, record });
        }

        if (path === "/api/admin/reset-devices" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const key = normalizeKey(body.key);
          const record = await getLicenseRecord(env, key);
          if (!record) return json({ ok: false, error: "Key not found" }, 404);
          record.devices = [];
          record.updatedAt = new Date().toISOString();
          await putLicenseRecord(env, key, record);
          return json({ ok: true, record });
        }

        if (path === "/api/admin/renew" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const key = normalizeKey(body.key);
          if (!key) return json({ ok: false, error: "License key is required." }, 400);
          const record = await getLicenseRecord(env, key);
          if (!record) return json({ ok: false, error: "Key not found" }, 404);

          const mode = String(body.mode || "delta").toLowerCase();
          if (mode === "lifetime") {
            record.expiresAt = null;
            record.revoked = false;
          } else if (mode === "date") {
            const dt = new Date(String(body.expiresAt || ""));
            if (isNaN(dt.getTime())) {
              return json({ ok: false, error: "Valid expiration date is required." }, 400);
            }
            record.expiresAt = dt.toISOString();
            if (dt.getTime() > Date.now()) record.revoked = false;
          } else if (mode === "set") {
            const days = Number(body.days);
            if (!Number.isFinite(days) || days < 0 || days > 36500) {
              return json({ ok: false, error: "Days must be between 0 and 36500." }, 400);
            }
            record.expiresAt = days === 0
              ? new Date(Date.now() - 1000).toISOString()
              : new Date(Date.now() + days * 86400000).toISOString();
            if (days > 0) record.revoked = false;
          } else {
            const days = Number(body.days);
            if (!Number.isFinite(days) || days === 0 || Math.abs(days) > 36500) {
              return json({ ok: false, error: "Enter a non-zero number of days between -36500 and +36500." }, 400);
            }
            const currentExp = record.expiresAt ? new Date(record.expiresAt).getTime() : 0;
            if (days > 0) {
              const baseTime = currentExp > Date.now() ? currentExp : Date.now();
              record.expiresAt = new Date(baseTime + days * 86400000).toISOString();
              record.revoked = false;
            } else {
              const baseTime = currentExp > 0 ? currentExp : Date.now();
              record.expiresAt = new Date(baseTime + days * 86400000).toISOString();
            }
          }

          record.updatedAt = new Date().toISOString();
          await putLicenseRecord(env, key, record);
          return json({ ok: true, record });
        }

        if (path === "/api/admin/delete" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const key = normalizeKey(body.key);
          if (!key) return json({ ok: false, error: "Key is required." }, 400);
          await deleteLicenseRecord(env, key);
          return json({ ok: true });
        }

        if (path === "/api/admin/workflows" && request.method === "GET") {
          const catalog = await getCatalog(env, { useCache: false });
          return json({
            ok: true,
            countries: catalog.countries,
            workflows: catalog.workflows,
            workflowsVersion: catalog.version,
            updatedAt: catalog.updatedAt,
            aiConfigured: {
              groq: Boolean(env.GROQ_API_KEY),
              gemini: Boolean(env.GEMINI_API_KEY)
            }
          });
        }

        if (path === "/api/admin/workflows/save" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const saved = await saveCatalog(env, {
            countries: body.countries,
            workflows: body.workflows
          });
          return json({
            ok: true,
            countries: saved.countries,
            workflows: saved.workflows,
            workflowsVersion: saved.version,
            updatedAt: saved.updatedAt
          });
        }

        if (path === "/api/admin/workflows/clone" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const catalog = await getCatalog(env, { useCache: false });
          const mode = body.mode === "single" ? "single" : "country";
          const targetCode = normalizeCountryCode(body.targetCountry || "EG");
          const targetCountryObj = catalog.countries.find((c) => c.code === targetCode);
          if (!targetCountryObj) {
            return json({ ok: false, error: `Target country "${targetCode}" not found.` }, 400);
          }

          const pairs = [];
          if (Array.isArray(body.replacements)) {
            for (const r of body.replacements) {
              if (r && r.find) pairs.push({ find: String(r.find), replace: String(r.replace ?? "") });
            }
          }
          if (body.findText) {
            pairs.push({ find: String(body.findText), replace: String(body.replaceText ?? "") });
          }

          const now = new Date().toISOString();
          let workflows = [...catalog.workflows];
          let clonedCount = 0;

          if (mode === "single") {
            const src = workflows.find((w) => w.id === body.workflowId);
            if (!src) return json({ ok: false, error: "Source workflow not found." }, 404);
            const cloned = deepApplyReplacements(src, pairs);
            cloned.id = crypto.randomUUID();
            cloned.country = targetCode;
            cloned.name = String(body.newName || src.name).trim() || src.name;
            if (!cloned.skipCurrency && (cloned.currency || cloned.isWon || /^won$/i.test(cloned.name))) {
              if (targetCountryObj.currency) cloned.currency = targetCountryObj.currency;
            }
            cloned.createdAt = now;
            cloned.updatedAt = now;
            workflows.push(cloned);
            clonedCount = 1;
          } else {
            const sourceCode = normalizeCountryCode(body.sourceCountry || "EG");
            if (Array.isArray(body.workflowIds) && body.workflowIds.length === 0) {
              return json({ ok: false, error: "Select at least one workflow to clone." }, 400);
            }
            const idFilter = Array.isArray(body.workflowIds)
              ? new Set(body.workflowIds)
              : null;
            const sources = workflows.filter((w) =>
              normalizeCountryCode(w.country) === sourceCode && (!idFilter || idFilter.has(w.id))
            );
            const overwriteExisting = Boolean(body.overwriteExisting);
            const sameCountry = sourceCode === targetCode;

            if (overwriteExisting && !sameCountry) {
              const sourceNames = new Set(sources.map((s) => String(s.name || "").trim().toLowerCase()));
              workflows = workflows.filter((w) =>
                !(normalizeCountryCode(w.country) === targetCode && sourceNames.has(String(w.name || "").trim().toLowerCase()))
              );
            }

            const existingTargetNames = new Set(
              workflows
                .filter((w) => normalizeCountryCode(w.country) === targetCode)
                .map((w) => String(w.name || "").trim().toLowerCase())
            );

            for (const src of sources) {
              const baseName = String(src.name || "").trim();
              const normName = baseName.toLowerCase();
              if (!sameCountry && !overwriteExisting && existingTargetNames.has(normName)) {
                continue;
              }
              const cloned = deepApplyReplacements(src, pairs);
              cloned.id = crypto.randomUUID();
              cloned.country = targetCode;
              cloned.name = sameCountry ? `${baseName} (Copy)` : baseName;
              if (!cloned.skipCurrency && (cloned.currency || cloned.isWon || /^won$/i.test(cloned.name))) {
                if (targetCountryObj.currency) cloned.currency = targetCountryObj.currency;
              }
              cloned.createdAt = now;
              cloned.updatedAt = now;
              workflows.push(cloned);
              existingTargetNames.add(cloned.name.toLowerCase());
              clonedCount++;
            }
          }

          const saved = await saveCatalog(env, { countries: catalog.countries, workflows });
          return json({
            ok: true,
            clonedCount,
            countries: saved.countries,
            workflows: saved.workflows,
            workflowsVersion: saved.version,
            updatedAt: saved.updatedAt
          });
        }

        if (path === "/api/admin/workflows/reset" && request.method === "POST") {
          const def = getDefaultCatalog();
          const saved = await saveCatalog(env, { countries: def.countries, workflows: def.workflows });
          return json({
            ok: true,
            countries: saved.countries,
            workflows: saved.workflows,
            workflowsVersion: saved.version,
            updatedAt: saved.updatedAt
          });
        }

        if (path === "/api/admin/ai-keys" && request.method === "GET") {
          const data = await getServerAiKeys(env, { useCache: false });
          const savedLen = parseServerAiKeys(data.rawText).length;
          return json({
            ok: true,
            keysText: data.rawText,
            count: data.items.length,
            envCount: Math.max(0, data.items.length - savedLen),
            keys: data.items.map((x, i) => ({ index: i + 1, provider: x.provider, masked: maskAiKey(x.key) }))
          });
        }

        if (path === "/api/admin/ai-keys" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const saved = await saveServerAiKeys(env, body.keys || "");
          const savedLen = parseServerAiKeys(saved.rawText).length;
          return json({
            ok: true,
            keysText: saved.rawText,
            count: saved.items.length,
            envCount: Math.max(0, saved.items.length - savedLen),
            keys: saved.items.map((x, i) => ({ index: i + 1, provider: x.provider, masked: maskAiKey(x.key) }))
          });
        }

        if (path === "/api/admin/ai-keys/test" && request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const rawInput = body.keys !== undefined ? String(body.keys) : "";
          const items = rawInput.trim()
            ? parseServerAiKeys(rawInput)
            : (await getServerAiKeys(env, { useCache: false })).items;
          if (!items.length) {
            return json({
              ok: true,
              anyValid: false,
              validCount: 0,
              totalCount: 0,
              results: [],
              message: "No keys configured to test."
            });
          }
          const results = await Promise.all(
            items.map(async (item, idx) => {
              try {
                const chk = await testServerAiKey(item.provider, item.key);
                return { index: idx + 1, provider: item.provider, masked: maskAiKey(item.key), ...chk };
              } catch (err) {
                return { index: idx + 1, provider: item.provider, masked: maskAiKey(item.key), ok: false, error: err?.message || "Failed" };
              }
            })
          );
          const okCount = results.filter((r) => r.ok).length;
          const lines = results.map((r) => {
            const lbl = r.provider === "groq" ? "Groq" : "Gemini";
            return r.ok
              ? `✓ #${r.index} ${lbl} (${r.masked}): Valid & ready`
              : `✗ #${r.index} ${lbl} (${r.masked}): ${r.error || "Rejected"}`;
          });
          return json({
            ok: true,
            anyValid: okCount > 0,
            validCount: okCount,
            totalCount: results.length,
            results,
            message: lines.join("\n")
          });
        }
      }

      return json({ ok: false, error: "Not found" }, 404);
    } catch (err) {
      return json({ ok: false, error: err?.message || "Internal server error" }, 500);
    }
  }
};

