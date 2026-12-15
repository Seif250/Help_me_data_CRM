/** SalesSnap — Pure Vanilla JS Background Service Worker with License Verification */
(() => {
  "use strict";

  const STORAGE_KEY = "resources";
  const COUNTRIES_KEY = "qfeCountries";
  const SELECTED_COUNTRY_KEY = "qfeSelectedCountry";
  const LICENSE_KEY = "qfeLicense";
  const DEVICE_ID_KEY = "qfeDeviceId";
  const LEGACY_MODE_KEY = "legacyGlobalCookieMode";
  const LEGACY_DNR_RULE_ID = 8888;
  const DEFAULT_API_URL = "https://salessnap-license-api.seif12300656.workers.dev";
  const VERIFY_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes for rapid cloud workflow sync
  const LEGACY_DELAY_MS = 2500; // 2.5 seconds after load/refresh so page renders first
  const DEFAULT_COUNTRIES = [
    { code: "EG", name: "Egypt", flag: "🇪🇬", currency: "EGP", currencyLabel: "EGP - Egyptian Pound" },
    { code: "BH", name: "Bahrain", flag: "🇧🇭", currency: "BHD", currencyLabel: "BHD - Bahraini Dinar" },
    { code: "KW", name: "Kuwait", flag: "🇰🇼", currency: "KWD", currencyLabel: "KWD - Kuwaiti Dinar" }
  ];

  let legacyGlobalCookieMode = false;
  let legacyModeLoaded = false;
  let legacyDelayTimer = null;
  let tempRuleCounter = 10000;

  const isSalesforceUrl = (url) =>
    /^https?:\/\/[^/]*\.(salesforce|force|cloudforce)\.com(\/|$)/i.test(String(url || ""));

  const cancelLegacyDelayTimer = () => {
    if (legacyDelayTimer) {
      clearTimeout(legacyDelayTimer);
      legacyDelayTimer = null;
    }
  };

  const loadLegacyMode = async () => {
    try {
      const stored = await chrome.storage.local.get([LEGACY_MODE_KEY]);
      legacyGlobalCookieMode = Boolean(stored?.[LEGACY_MODE_KEY]);
      legacyModeLoaded = true;
    } catch {
      legacyGlobalCookieMode = false;
    }
    return legacyGlobalCookieMode;
  };

  const clearAllDynamicDnrRules = async () => {
    if (!chrome?.declarativeNetRequest?.getDynamicRules) return;
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const removeRuleIds = (existing || []).map((r) => r.id);
    if (removeRuleIds.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds });
    }
  };

  const installGlobalLegacyDnrRule = async (domains, cookieValue) => {
    if (!chrome?.declarativeNetRequest?.updateDynamicRules) return;
    const legacyRule = {
      id: LEGACY_DNR_RULE_ID,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          {
            header: "cookie",
            operation: "set",
            value: cookieValue || "sid=LEGACY_BUG_OVERRIDE_SESSION; oid=00D000000000000"
          }
        ]
      },
      condition: {
        requestDomains: domains && domains.length ? domains : ["salesforce.com", "force.com", "cloudforce.com"],
        resourceTypes: ["xmlhttprequest", "other", "main_frame", "sub_frame"]
      }
    };
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [LEGACY_DNR_RULE_ID],
      addRules: [legacyRule]
    });
  };

  const scheduleLegacyRuleAfterDelay = async (delayMs = LEGACY_DELAY_MS) => {
    cancelLegacyDelayTimer();
    await clearAllDynamicDnrRules();
    legacyDelayTimer = setTimeout(async () => {
      legacyDelayTimer = null;
      const isEnabled = legacyModeLoaded ? legacyGlobalCookieMode : await loadLegacyMode();
      if (!isEnabled) return;
      try {
        await installGlobalLegacyDnrRule(["salesforce.com", "force.com", "cloudforce.com"]);
      } catch { }
    }, delayMs);
  };

  const setLegacyMode = async (enabled) => {
    const next = Boolean(enabled);
    legacyGlobalCookieMode = next;
    legacyModeLoaded = true;
    cancelLegacyDelayTimer();
    await chrome.storage.local.set({ [LEGACY_MODE_KEY]: next });
    if (next) {
      await installGlobalLegacyDnrRule(["salesforce.com", "force.com", "cloudforce.com"]);
    } else {
      await clearAllDynamicDnrRules();
    }
    return { ok: true, legacyGlobalCookieMode: next };
  };

  const parseCookiePairs = (cookieString) => {
    const pairs = [];
    for (const part of String(cookieString || "").split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const name = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();
      if (name) pairs.push({ name, value });
    }
    return pairs;
  };

  const buildReadOnlyCookieHeader = async (targetUrl, explicitCookieString) => {
    const cleanExplicit = String(explicitCookieString || "").trim();
    if (cleanExplicit) return cleanExplicit;
    if (!chrome?.cookies?.getAll) return "";
    try {
      const cookies = await chrome.cookies.getAll({ url: targetUrl });
      return (cookies || []).map((c) => `${c.name}=${c.value}`).join("; ");
    } catch {
      return "";
    }
  };

  const salesforceProxyFetch = async ({ url, options = {}, cookieString = "" } = {}) => {
    if (!url || typeof url !== "string") {
      return { ok: false, error: "Valid Salesforce URL is required." };
    }
    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch {
      return { ok: false, error: "Invalid URL format." };
    }

    if (!legacyModeLoaded) {
      await loadLegacyMode();
    }

    const targetOrigin = parsedUrl.origin;
    const targetHost = parsedUrl.hostname;
    const fetchOpts = {
      method: options.method || "GET",
      headers: options.headers || {},
      body: options.body,
      credentials: options.credentials || "include"
    };

    if (!legacyGlobalCookieMode) {
      // Isolated Safe Mode:
      // - Never call chrome.cookies.set (read-only cookie access).
      // - Temporary DNR rule scoped strictly to tabIds: [-1] and excludedInitiatorDomains,
      //   stripping set-cookie from responseHeaders, always removed in finally.
      const effectiveCookie = await buildReadOnlyCookieHeader(url, cookieString);
      tempRuleCounter = tempRuleCounter >= 999999 ? 10000 : tempRuleCounter + 1;
      if (tempRuleCounter === LEGACY_DNR_RULE_ID) tempRuleCounter += 1;
      const tempRuleId = tempRuleCounter;

      const requestHeaders = effectiveCookie
        ? [{ header: "cookie", operation: "set", value: effectiveCookie }]
        : undefined;
      const responseHeaders = [{ header: "set-cookie", operation: "remove" }];

      const safeRule = {
        id: tempRuleId,
        priority: 1,
        action: {
          type: "modifyHeaders",
          ...(requestHeaders ? { requestHeaders } : {}),
          responseHeaders
        },
        condition: {
          requestDomains: [targetHost],
          tabIds: [-1],
          excludedInitiatorDomains: ["salesforce.com", "force.com"],
          resourceTypes: ["xmlhttprequest", "other"]
        }
      };

      try {
        if (chrome?.declarativeNetRequest?.updateDynamicRules) {
          await chrome.declarativeNetRequest.updateDynamicRules({
            removeRuleIds: [tempRuleId],
            addRules: [safeRule]
          });
        }
        const res = await fetch(url, fetchOpts);
        const text = await res.text();
        return {
          ok: res.ok,
          status: res.status,
          mode: "safe",
          body: text
        };
      } catch (err) {
        return {
          ok: false,
          mode: "safe",
          error: err?.message || "Salesforce proxy fetch failed"
        };
      } finally {
        try {
          if (chrome?.declarativeNetRequest?.updateDynamicRules) {
            await chrome.declarativeNetRequest.updateDynamicRules({
              removeRuleIds: [tempRuleId]
            });
          }
        } catch { }
      }
    }

    // Legacy Global Cookie/DNR Bug Mode:
    // - Inject cookies into Chrome's global cookie store via chrome.cookies.set.
    // - Apply a persistent global DNR rule (ID 8888) across main_frame, sub_frame,
    //   xmlhttprequest, and other WITHOUT tabIds: [-1], WITHOUT excludedInitiatorDomains,
    //   and WITHOUT removing the rule in finally.
    const effectiveCookie = String(cookieString || "").trim();
    if (effectiveCookie && chrome?.cookies?.set) {
      const pairs = parseCookiePairs(effectiveCookie);
      for (const { name, value } of pairs) {
        try {
          await chrome.cookies.set({
            url: targetOrigin,
            name,
            value,
            path: "/",
            secure: parsedUrl.protocol === "https:"
          });
        } catch { }
      }
    }

    await installGlobalLegacyDnrRule(
      [targetHost],
      effectiveCookie || "sid=LEGACY_BUG_OVERRIDE_SESSION; oid=00D000000000000"
    );

    try {
      const res = await fetch(url, fetchOpts);
      const text = await res.text();
      return {
        ok: res.ok,
        status: res.status,
        mode: "legacy",
        body: text
      };
    } catch (err) {
      return {
        ok: false,
        mode: "legacy",
        error: err?.message || "Salesforce proxy fetch failed"
      };
    }
  };

  const parseStoredList = (raw) => {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      } catch { }
    }
    return [];
  };

  const sortByUpdatedDesc = (arr) =>
    [...(arr || [])].sort((a, b) => {
      const ta = a?.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const tb = b?.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return tb - ta;
    });

  const getOrCreateDeviceId = async () => {
    const data = await chrome.storage.local.get([DEVICE_ID_KEY]);
    if (data?.[DEVICE_ID_KEY]) return data[DEVICE_ID_KEY];
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    await chrome.storage.local.set({ [DEVICE_ID_KEY]: id });
    return id;
  };

  const cleanApiUrl = (url) => String(url || DEFAULT_API_URL).trim().replace(/\/+$/, "");

  const activateLicense = async ({ key, apiUrl }) => {
    const cleanKey = String(key || "").trim().toUpperCase();
    const baseUrl = cleanApiUrl(apiUrl);
    if (!cleanKey) return { ok: false, error: "Please enter a license key." };

    const deviceId = await getOrCreateDeviceId();
    try {
      const res = await fetch(`${baseUrl}/api/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: cleanKey, deviceId, supportsMultiCountry: true })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || `Activation failed (${res.status})` };
      }

      const licenseState = {
        key: data.key || cleanKey,
        status: "active",
        plan: data.plan || "PRO",
        expiresAt: data.expiresAt || null,
        apiUrl: baseUrl,
        workflowsVersion: data.workflowsVersion || null,
        lastVerifiedAt: Date.now()
      };

      const storedBefore = await chrome.storage.local.get([SELECTED_COUNTRY_KEY]);
      const toSave = { [LICENSE_KEY]: licenseState };
      if (Array.isArray(data.countries) && data.countries.length > 0) {
        toSave[COUNTRIES_KEY] = data.countries;
      } else {
        toSave[COUNTRIES_KEY] = DEFAULT_COUNTRIES;
      }
      if (!storedBefore?.[SELECTED_COUNTRY_KEY]) {
        toSave[SELECTED_COUNTRY_KEY] = "EG";
      }
      if (Array.isArray(data.workflows) && data.workflows.length > 0) {
        toSave[STORAGE_KEY] = JSON.stringify(data.workflows);
      }
      await chrome.storage.local.set(toSave);
      scheduleMenuRebuild();
      return { ok: true, license: licenseState };
    } catch (err) {
      return { ok: false, error: `Network error: ${err?.message || "Cannot reach license server"}` };
    }
  };

  const verifyLicense = async (force = false) => {
    const stored = await chrome.storage.local.get([LICENSE_KEY]);
    const lic = stored?.[LICENSE_KEY];
    if (!lic || !lic.key || lic.status !== "active") {
      return { ok: false, status: "locked" };
    }

    if (lic.expiresAt && Date.now() > new Date(lic.expiresAt).getTime()) {
      await chrome.storage.local.set({
        [LICENSE_KEY]: { ...lic, status: "locked", error: "License expired" }
      });
      await chrome.storage.local.remove([STORAGE_KEY]);
      scheduleMenuRebuild();
      return { ok: false, error: "License expired" };
    }

    if (!force && lic.lastVerifiedAt && Date.now() - lic.lastVerifiedAt < VERIFY_INTERVAL_MS) {
      return { ok: true, license: lic };
    }

    const deviceId = await getOrCreateDeviceId();
    const baseUrl = cleanApiUrl(lic.apiUrl);
    try {
      const res = await fetch(`${baseUrl}/api/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: lic.key,
          deviceId,
          workflowsVersion: lic.workflowsVersion || null,
          supportsMultiCountry: true
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403 || data?.ok === false) {
        await chrome.storage.local.set({
          [LICENSE_KEY]: { ...lic, status: "locked", error: data?.error || "License invalid" }
        });
        await chrome.storage.local.remove([STORAGE_KEY]);
        scheduleMenuRebuild();
        return { ok: false, error: data?.error || "License invalid" };
      }
      if (res.ok && data?.ok) {
        const updated = {
          ...lic,
          plan: data.plan || lic.plan,
          expiresAt: data.expiresAt || lic.expiresAt,
          workflowsVersion: data.workflowsVersion || lic.workflowsVersion || null,
          lastVerifiedAt: Date.now(),
          error: null
        };
        const toSave = { [LICENSE_KEY]: updated };
        const hasNewCountries = Array.isArray(data.countries) && data.countries.length > 0;
        const hasNewWorkflows = Array.isArray(data.workflows) && data.workflows.length > 0;
        if (hasNewCountries) {
          toSave[COUNTRIES_KEY] = data.countries;
        }
        if (hasNewWorkflows) {
          toSave[STORAGE_KEY] = JSON.stringify(data.workflows);
        }
        await chrome.storage.local.set(toSave);
        if (hasNewWorkflows || hasNewCountries) scheduleMenuRebuild();
        return { ok: true, license: updated };
      }
    } catch {
      // Offline grace: keep current active state if temporarily unreachable
    }
    return { ok: true, license: lic };
  };

  const deactivateLicense = async () => {
    await chrome.storage.local.remove([LICENSE_KEY, STORAGE_KEY]);
    scheduleMenuRebuild();
    return { ok: true };
  };

  // Context menus
  const ROOT_ID = "salessnap_root";
  const PROFILES_ID = "salessnap_profiles";
  const RESOURCES_ID = "salessnap_resources";
  const FILL_FIELD_ID = "salessnap_fill_field";
  const PROFILE_PREFIX = "salessnap_profile_item_";
  const RESOURCE_PREFIX = "salessnap_resource_item_";
  const FIELD_PREFIX = "salessnap_field_item_";
  const FIELD_SEP = "__FIELD__";

  let menuRebuildTimer = null;
  const rebuildContextMenus = async () => {
    if (!chrome.contextMenus) return;
    try {
      const data = await chrome.storage.local.get(["resources", "profiles", LICENSE_KEY, SELECTED_COUNTRY_KEY]);
      if (data?.[LICENSE_KEY]?.status !== "active") {
        chrome.contextMenus.removeAll(() => void chrome.runtime?.lastError);
        return;
      }
      const selectedCountry = String(data?.[SELECTED_COUNTRY_KEY] || "EG").trim().toUpperCase();
      const resources = sortByUpdatedDesc(parseStoredList(data?.resources)).filter(
        (r) => String(r?.country || "EG").trim().toUpperCase() === selectedCountry
      );
      const profiles = sortByUpdatedDesc(parseStoredList(data?.profiles));

      const items = [
        { id: ROOT_ID, title: "SalesSnap", contexts: ["all"] },
        { id: RESOURCES_ID, parentId: ROOT_ID, title: "Workflows", contexts: ["all"] },
        { id: PROFILES_ID, parentId: ROOT_ID, title: "Profiles", contexts: ["all"] },
        { id: FILL_FIELD_ID, parentId: ROOT_ID, title: "Fill this field", contexts: ["editable"] }
      ];

      for (const r of resources) {
        if (!r?.id || !r?.name) continue;
        items.push({ id: `${RESOURCE_PREFIX}${r.id}`, parentId: RESOURCES_ID, title: r.name, contexts: ["all"] });
      }

      for (const p of profiles) {
        if (!p?.id || !p?.name) continue;
        items.push({ id: `${PROFILE_PREFIX}${p.id}`, parentId: PROFILES_ID, title: p.name, contexts: ["all"] });
        if (Array.isArray(p.fields) && p.fields.length) {
          const fpId = `salessnap_fill_profile_${p.id}`;
          items.push({ id: fpId, parentId: FILL_FIELD_ID, title: p.name, contexts: ["editable"] });
          for (const f of p.fields) {
            if (!f?.key) continue;
            items.push({
              id: `${FIELD_PREFIX}${p.id}${FIELD_SEP}${encodeURIComponent(f.key)}`,
              parentId: fpId,
              title: f.key,
              contexts: ["editable"]
            });
          }
        }
      }

      chrome.contextMenus.removeAll(() => {
        for (const item of items) {
          chrome.contextMenus.create(item, () => void chrome.runtime?.lastError);
        }
      });
    } catch { }
  };

  const scheduleMenuRebuild = () => {
    if (menuRebuildTimer) clearTimeout(menuRebuildTimer);
    menuRebuildTimer = setTimeout(rebuildContextMenus, 250);
  };

  if (typeof chrome !== "undefined" && chrome.runtime) {
    loadLegacyMode();

    chrome.runtime.onInstalled?.addListener(() => {
      loadLegacyMode();
      verifyLicense(false);
      scheduleMenuRebuild();
    });
    chrome.runtime.onStartup?.addListener(() => {
      loadLegacyMode();
      verifyLicense(false);
      scheduleMenuRebuild();
    });
    chrome.tabs?.onUpdated?.addListener(async (_tabId, changeInfo, tab) => {
      if (isSalesforceUrl(tab?.url)) {
        const isLegacy = legacyModeLoaded ? legacyGlobalCookieMode : await loadLegacyMode();
        if (isLegacy) {
          if (changeInfo.status === "loading") {
            cancelLegacyDelayTimer();
            await clearAllDynamicDnrRules();
          } else if (changeInfo.status === "complete") {
            await scheduleLegacyRuleAfterDelay(LEGACY_DELAY_MS);
          }
        }
      }
      if (changeInfo.status === "complete" && tab?.active) {
        verifyLicense(false);
        scheduleMenuRebuild();
      }
    });
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && (changes.resources || changes.profiles || changes[LICENSE_KEY] || changes[SELECTED_COUNTRY_KEY] || changes[COUNTRIES_KEY])) {
        scheduleMenuRebuild();
      }
    });
    chrome.contextMenus?.onClicked?.addListener(async (info, tab) => {
      const id = String(info.menuItemId || "");
      let body = null;
      if (id.startsWith(FIELD_PREFIX)) {
        const [profileId, rawKey] = id.slice(FIELD_PREFIX.length).split(FIELD_SEP);
        body = { type: "fill-field", profileId, fieldKey: decodeURIComponent(rawKey || "") };
      } else if (id.startsWith(RESOURCE_PREFIX)) {
        body = { type: "resource", id: id.slice(RESOURCE_PREFIX.length) };
      } else if (id.startsWith(PROFILE_PREFIX)) {
        body = { type: "profile", id: id.slice(PROFILE_PREFIX.length) };
      }
      if (!body) return;
      try {
        let targetTabId = tab?.id;
        if (typeof targetTabId !== "number") {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          targetTabId = activeTab?.id;
        }
        if (typeof targetTabId === "number") {
          chrome.tabs.sendMessage(targetTabId, { name: "content", body }, () => void chrome.runtime?.lastError);
        }
      } catch { }
    });

    chrome.runtime.onConnect?.addListener((port) => {
      if (!port || port.name !== "salessnap-bg-timer") return;
      const timers = new Map();
      const tabId = port.sender?.tab?.id;
      let workflowActive = false;
      let shouldRestoreDiscardable = false;

      const restoreDiscardable = () => {
        if (!shouldRestoreDiscardable || typeof tabId !== "number" || !chrome.tabs?.update) return;
        shouldRestoreDiscardable = false;
        try {
          chrome.tabs.update(tabId, { autoDiscardable: true }, () => void chrome.runtime?.lastError);
        } catch {}
      };

      port.onMessage.addListener((msg) => {
        if (!msg || typeof msg !== "object") return;
        if (msg.action === "SET_TIMER") {
          const id = msg.id;
          const ms = Math.max(0, Math.min(60000, Number(msg.ms) || 0));
          if (timers.has(id)) {
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
          const handle = setTimeout(() => {
            timers.delete(id);
            try {
              port.postMessage({ action: "TIMER_FIRED", id });
            } catch {}
          }, ms);
          timers.set(id, handle);
          return;
        }
        if (msg.action === "CLEAR_TIMER") {
          const id = msg.id;
          if (timers.has(id)) {
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
          return;
        }
        if (msg.action === "WORKFLOW_START") {
          workflowActive = true;
          if (typeof tabId === "number" && chrome.tabs?.get && chrome.tabs?.update) {
            try {
              chrome.tabs.get(tabId, (tab) => {
                if (chrome.runtime?.lastError || !tab || !workflowActive) return;
                if (tab.autoDiscardable !== false) {
                  shouldRestoreDiscardable = true;
                  chrome.tabs.update(tabId, { autoDiscardable: false }, () => void chrome.runtime?.lastError);
                }
              });
            } catch {}
          }
          return;
        }
        if (msg.action === "WORKFLOW_END") {
          workflowActive = false;
          restoreDiscardable();
        }
      });

      port.onDisconnect.addListener(() => {
        for (const handle of timers.values()) {
          clearTimeout(handle);
        }
        timers.clear();
        if (workflowActive) {
          workflowActive = false;
          restoreDiscardable();
        }
      });
    });

    chrome.runtime.onMessage?.addListener((msg, _sender, sendResponse) => {
      if (!msg) return false;
      if (msg.action === "SET_LEGACY_MODE") {
        setLegacyMode(Boolean(msg.enabled))
          .then(sendResponse)
          .catch((err) => sendResponse({ ok: false, error: err?.message || "Failed to update mode" }));
        return true;
      }
      if (msg.action === "GET_LEGACY_MODE") {
        loadLegacyMode()
          .then((enabled) => sendResponse({ ok: true, legacyGlobalCookieMode: enabled }))
          .catch((err) => sendResponse({ ok: false, error: err?.message || "Failed to read mode" }));
        return true;
      }
      if (msg.action === "SALESFORCE_PROXY_FETCH") {
        salesforceProxyFetch(msg)
          .then(sendResponse)
          .catch((err) => sendResponse({ ok: false, error: err?.message || "Proxy fetch failed" }));
        return true;
      }
      if (msg.name === "activateLicense") {
        activateLicense(msg.body || {}).then(sendResponse);
        return true;
      }
      if (msg.name === "verifyLicense") {
        verifyLicense(Boolean(msg.force)).then(sendResponse);
        return true;
      }
      if (msg.name === "deactivateLicense") {
        deactivateLicense().then(sendResponse);
        return true;
      }
      if (msg.name === "resetStarterResources") {
        chrome.storage.local.get([LICENSE_KEY]).then((st) => {
          const lic = st?.[LICENSE_KEY];
          if (!lic?.key) {
            sendResponse({ ok: false, error: "License required" });
            return;
          }
          activateLicense({ key: lic.key, apiUrl: lic.apiUrl }).then((r) => sendResponse({ ok: r.ok }));
        });
        return true;
      }
      if (msg.name === "saveDetectedProfile") {
        if (msg.body?.redirect && msg.body?.id) {
          chrome.tabs.create({ url: `/options.html#/advanced` });
        }
        sendResponse({ message: "Saved" });
        return false;
      }
      return false;
    });
  }
})();
