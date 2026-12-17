(() => {
  "use strict";

  const OPTIONS_KEY = "qfeFlexibleFieldOptions";
  const VALUE_KEY = "qfeFlexibleFieldValue";
  const FLEX4_VALUE_KEY = "qfeFlexibleField4Value";
  const DEFAULT_FLEX4_VALUE = "CC";
  const DELAY_MULTIPLIER_KEY = "qfeDelayMultiplier";
  const ORDER_KEY = "flexiScriptOrder";
  const COUNTRIES_KEY = "qfeCountries";
  const SELECTED_COUNTRY_KEY = "qfeSelectedCountry";
  const ORDER_BY_COUNTRY_KEY = "flexiScriptOrderByCountry";
  const DEFAULT_COUNTRIES = [
    { code: "EG", name: "Egypt", flag: "🇪🇬", currency: "EGP", currencyLabel: "EGP - Egyptian Pound" },
    { code: "BH", name: "Bahrain", flag: "🇧🇭", currency: "BHD", currencyLabel: "BHD - Bahraini Dinar" },
    { code: "KW", name: "Kuwait", flag: "🇰🇼", currency: "KWD", currencyLabel: "KWD - Kuwaiti Dinar" }
  ];
  const DEFAULTS = ["LED", "ANR"];
  const LEGACY_REMOVED = new Set(["BEG 10% List", "REG 10%", "BEG T1 RES"]);

  const SPEED_PRESETS = [
    { label: "Fast", multiplier: 0.7, desc: "Fast speed (0.7x)" },
    { label: "1x", multiplier: 1.0, desc: "Normal speed (1x)" },
    { label: "Slow", multiplier: 1.5, desc: "Safe / slow speed (1.5x)" }
  ];

  // Script definitions strictly matching the design system
  const DEFAULT_DEFINITIONS = [
    {
      key: "no-answer",
      name: "No Answer",
      desc: "Log and update fields",
      defaultId: "c07fa334-c6a6-417a-ba2b-9c0a55208836",
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"></path></svg>`
    },
    {
      key: "follow-up",
      name: "Follow Up",
      desc: "Log and update fields",
      defaultId: "5312e5af-9da9-4344-81a1-0ab1e4114afd",
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M6.62 10.79a15.053 15.053 0 0 0 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>`
    },
    {
      key: "will-call-us-back",
      name: "Will Call us back",
      desc: "Log and update fields",
      defaultId: "6915604c-386b-4175-b45f-39f456fe1a7d",
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M6.62 10.79a15.053 15.053 0 0 0 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/><path d="M15 3h6v6l-2.5-2.5-4.5 4.5-1.5-1.5 4.5-4.5L15 3z" /></svg>`
    },
    {
      key: "not-interested",
      name: "Not Interested",
      desc: "Log not interested, set Closed Lost",
      defaultId: "b8d4e5a1-8b45-4c2c-9a91-6b5e2c3f7a10",
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`
    },
    {
      key: "crm-autofill",
      name: "CRM autofill",
      desc: "Fill CRM fields automatically",
      defaultId: "a6a9f57b-6127-42b8-8f94-51ad41e2e695",
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M3 5V12C3 13.66 7.03 15 12 15C16.97 15 21 13.66 21 12V5"></path><path d="M3 12V19C3 20.66 7.03 22 12 22C16.97 22 21 20.66 21 19V12"></path></svg>`
    },
    {
      key: "sent-link",
      name: "Sent Link",
      desc: "Send link, update fields and log call",
      defaultId: "b7b0f68c-7238-43c9-90a5-62be52f3f7a6",
      isHighlighted: true,
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>`
    },
    {
      key: "won",
      name: "Won",
      desc: "Set Closed Won & Flexible Field 4 (CC/CS)",
      defaultId: "d4c8e9f0-1234-4a5b-9c8d-7e6f5a4b3c21",
      isHighlighted: true,
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path><path d="M4 22h16"></path><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path></svg>`
    },
    {
      key: "fl-payment",
      name: "FL Payment",
      desc: "Process payment & update fields",
      defaultId: "f1a00000-pay1-4000-8000-000000000001",
      isHighlighted: true,
      type: "resource",
      iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>`
    }
  ];

  let toastTimeout = null;
  function showToast(message, isError = false) {
    const toast = document.getElementById("flexi-toast");
    if (!toast) return;
    if (toastTimeout) clearTimeout(toastTimeout);
    toast.textContent = message;
    toast.style.backgroundColor = isError ? "#c53030" : "#17231D";
    toast.classList.add("visible");
    toastTimeout = setTimeout(() => {
      toast.classList.remove("visible");
    }, 2200);
  }

  // 1. Initialize Flexible Field 3 Value (with inline Add / Delete option support)
  async function initFlexibleField() {
    const select = document.getElementById("qfe-flex-value");
    const addBtn = document.getElementById("qfe-flex-add");
    const delBtn = document.getElementById("qfe-flex-del");
    const inlineAddBox = document.getElementById("qfe-flex-inline-add");
    const newInput = document.getElementById("qfe-flex-new-input");
    const saveNewBtn = document.getElementById("qfe-flex-save-btn");
    const cancelNewBtn = document.getElementById("qfe-flex-cancel-btn");
    if (!select) return;

    const defaultDelHtml = delBtn ? delBtn.innerHTML : "";
    let deleteConfirmTimer = null;

    function resetDeleteConfirm() {
      if (!delBtn) return;
      if (deleteConfirmTimer) {
        clearTimeout(deleteConfirmTimer);
        deleteConfirmTimer = null;
      }
      delBtn.classList.remove("confirming");
      delBtn.innerHTML = defaultDelHtml;
    }

    async function loadOptions() {
      const stored = await chrome.storage.local.get([OPTIONS_KEY, VALUE_KEY]);
      let options = Array.isArray(stored[OPTIONS_KEY]) ? stored[OPTIONS_KEY] : [...DEFAULTS];
      const hadLegacy = options.some((o) => LEGACY_REMOVED.has(o));
      if (hadLegacy) {
        options = options.filter((o) => !LEGACY_REMOVED.has(o));
        if (!options.includes("LED")) options.unshift("LED");
        if (!options.includes("ANR")) options.push("ANR");
      }
      if (!options.length) options = [...DEFAULTS];
      let value = typeof stored[VALUE_KEY] === "string" ? stored[VALUE_KEY].trim() : DEFAULTS[0];
      if (!value || LEGACY_REMOVED.has(value)) value = DEFAULTS[0];
      if (!options.includes(value)) options.unshift(value);
      if (hadLegacy || stored[VALUE_KEY] !== value) {
        await save(options, value);
      }
      return { options, value };
    }

    async function renderOptions(options, selectedValue) {
      select.replaceChildren();
      for (const opt of options) {
        const el = document.createElement("option");
        el.value = opt;
        el.textContent = opt;
        select.appendChild(el);
      }
      select.value = selectedValue;

      const quickPills = document.getElementById("flexi-quick-flex3-pills");
      if (quickPills) {
        quickPills.replaceChildren();
        for (const opt of options) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "flexi-quick-flex3-btn" + (opt === selectedValue ? " active" : "");
          btn.textContent = opt;
          btn.title = `Set Flexible Field 3 to "${opt}"`;
          btn.addEventListener("click", async () => {
            if (opt === select.value) return;
            await chrome.storage.local.set({ [VALUE_KEY]: opt });
            await renderOptions(options, opt);
            showToast(`✓ Field 3: ${opt}`);
          });
          quickPills.appendChild(btn);
        }
      }
    }

    async function save(options, value) {
      await chrome.storage.local.set({ [OPTIONS_KEY]: options, [VALUE_KEY]: value });
    }

    async function commitNewOption() {
      if (!newInput) return;
      const newOpt = newInput.value.trim();
      if (!newOpt) {
        showToast("Please enter an option value first", true);
        newInput.focus();
        return;
      }
      const { options: current } = await loadOptions();
      if (current.includes(newOpt)) {
        showToast("Option already exists", true);
        return;
      }
      const updated = [...current, newOpt];
      await save(updated, newOpt);
      await renderOptions(updated, newOpt);
      newInput.value = "";
      if (inlineAddBox) inlineAddBox.hidden = true;
      showToast(`✓ Added: ${newOpt}`);
    }

    try {
      const { options, value } = await loadOptions();
      await renderOptions(options, value);

      select.addEventListener("change", async () => {
        resetDeleteConfirm();
        const next = select.value;
        await chrome.storage.local.set({ [VALUE_KEY]: next });
        const { options: latestOpts } = await loadOptions();
        await renderOptions(latestOpts, next);
        showToast(`✓ Field 3: ${next}`);
      });

      chrome.storage?.onChanged?.addListener((changes, area) => {
        if (area === "local" && (changes[OPTIONS_KEY] || changes[VALUE_KEY])) {
          loadOptions().then(({ options: nextOpts, value: nextVal }) => renderOptions(nextOpts, nextVal));
        }
      });

      // ➕ Open inline add form
      if (addBtn && inlineAddBox && newInput) {
        addBtn.addEventListener("click", () => {
          resetDeleteConfirm();
          const isHidden = inlineAddBox.hidden;
          inlineAddBox.hidden = !isHidden;
          if (!inlineAddBox.hidden) {
            newInput.value = "";
            newInput.focus();
          }
        });

        saveNewBtn?.addEventListener("click", commitNewOption);
        cancelNewBtn?.addEventListener("click", () => {
          newInput.value = "";
          inlineAddBox.hidden = true;
        });

        newInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitNewOption();
          } else if (e.key === "Escape") {
            e.preventDefault();
            newInput.value = "";
            inlineAddBox.hidden = true;
          }
        });
      }

      // ➖ Two-step inline delete confirmation (no blocking confirm() dialog)
      if (delBtn) {
        delBtn.addEventListener("click", async () => {
          if (inlineAddBox) inlineAddBox.hidden = true;
          const current = select.value;
          if (!current) return;
          const { options: all } = await loadOptions();
          if (all.length <= 1) {
            showToast("At least one option must remain", true);
            return;
          }

          if (!delBtn.classList.contains("confirming")) {
            delBtn.classList.add("confirming");
            delBtn.textContent = "Delete?";
            deleteConfirmTimer = setTimeout(resetDeleteConfirm, 2500);
            return;
          }

          resetDeleteConfirm();
          const updated = all.filter(o => o !== current);
          const newSelected = updated[0];
          await save(updated, newSelected);
          await renderOptions(updated, newSelected);
          showToast(`✓ Deleted: ${current}`);
        });
      }
    } catch (e) {
      console.warn("Help Seif: Flexible field init error", e);
    }
  }

  // 1b. Initialize Flexible Field 4 Value (CC / CS toggle for Won script — synced across Run tab, Setup tab & Floating Bar)
  async function initFlexibleField4() {
    const buttons = [
      document.getElementById("qfe-flex4-cc"),
      document.getElementById("qfe-flex4-cs"),
      document.getElementById("flexi-quick-flex4-cc"),
      document.getElementById("flexi-quick-flex4-cs")
    ].filter(Boolean);
    if (!buttons.length) return;

    const renderActive = (val) => {
      const normalized = String(val || DEFAULT_FLEX4_VALUE).trim().toUpperCase() === "CS" ? "CS" : "CC";
      buttons.forEach(btn => {
        const isMatch = btn.dataset.value === normalized;
        btn.classList.toggle("active", isMatch);
        btn.setAttribute("aria-pressed", isMatch ? "true" : "false");
      });
    };

    try {
      const stored = await chrome.storage.local.get([FLEX4_VALUE_KEY]);
      let currentVal = typeof stored[FLEX4_VALUE_KEY] === "string" ? stored[FLEX4_VALUE_KEY].trim().toUpperCase() : "";
      if (currentVal !== "CC" && currentVal !== "CS") {
        currentVal = DEFAULT_FLEX4_VALUE;
        await chrome.storage.local.set({ [FLEX4_VALUE_KEY]: currentVal });
      }
      renderActive(currentVal);
    } catch {
      renderActive(DEFAULT_FLEX4_VALUE);
    }

    buttons.forEach(btn => {
      btn.addEventListener("click", async () => {
        const nextVal = btn.dataset.value === "CS" ? "CS" : "CC";
        renderActive(nextVal);
        try {
          await chrome.storage.local.set({ [FLEX4_VALUE_KEY]: nextVal });
          showToast(`✓ Won Field 4: ${nextVal}`);
        } catch {}
      });
    });

    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[FLEX4_VALUE_KEY]) {
        renderActive(changes[FLEX4_VALUE_KEY].newValue);
      }
    });
  }

  // 2. Speed Preset Selector (Fast 0.7x / Normal 1.0x / Slow 1.5x)
  async function initSpeedControl() {
    const speedBtns = Array.from(document.querySelectorAll("#flexi-speed-group [data-speed]"));
    if (!speedBtns.length) return;

    let currentMult = 0.7;
    try {
      const stored = await chrome.storage.local.get([DELAY_MULTIPLIER_KEY]);
      const val = Number(stored[DELAY_MULTIPLIER_KEY]);
      if (SPEED_PRESETS.some(p => p.multiplier === val)) {
        currentMult = val;
      } else {
        await chrome.storage.local.set({ [DELAY_MULTIPLIER_KEY]: 0.7 });
      }
    } catch {}

    const renderSpeed = (mult) => {
      speedBtns.forEach((btn) => {
        const active = Number(btn.dataset.speed) === mult;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      });
    };
    renderSpeed(currentMult);

    speedBtns.forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextVal = Number(btn.dataset.speed);
        const nextPreset = SPEED_PRESETS.find((p) => p.multiplier === nextVal) || SPEED_PRESETS[0];
        currentMult = nextPreset.multiplier;
        renderSpeed(currentMult);
        try {
          await chrome.storage.local.set({ [DELAY_MULTIPLIER_KEY]: currentMult });
          showToast(`Speed: ${nextPreset.desc}`);
        } catch {}
      });
    });

    if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[DELAY_MULTIPLIER_KEY]) {
          const nextVal = Number(changes[DELAY_MULTIPLIER_KEY].newValue);
          if (SPEED_PRESETS.some(p => p.multiplier === nextVal)) {
            currentMult = nextVal;
            renderSpeed(currentMult);
          }
        }
      });
    }
  }

  // 3. Initialize Header Actions (Stop, Settings, Close)
  function initHeaderActions() {
    const stopBtn = document.getElementById("flexi-stop-btn");
    if (stopBtn) {
      stopBtn.addEventListener("click", async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab?.id) {
            chrome.tabs.sendMessage(tab.id, {
              name: "content",
              body: { type: "stop" }
            }, () => {
              void chrome.runtime?.lastError;
            });
          }
          showToast("⏹ Stop signal sent");
        } catch {
          showToast("Could not send stop signal", true);
        }
      });
    }

    const settingsBtn = document.getElementById("flexi-settings-btn");
    if (settingsBtn) {
      settingsBtn.addEventListener("click", () => {
        try {
          chrome.tabs.create({ url: chrome.runtime.getURL("/options.html#/settings/") });
        } catch (e) {
          window.open("/options.html#/settings/", "_blank");
        }
      });
    }
  }

  // 4. Close open dropdown menus on click outside
  function setupGlobalMenuCloser() {
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".flexi-menu-btn") && !e.target.closest(".flexi-dropdown-menu")) {
        document.querySelectorAll(".flexi-dropdown-menu").forEach(m => m.remove());
      }
    });
  }

  // Ensure the stored "Won" workflow never modifies Close Date
  async function sanitizeWonResourceInStorage() {
    try {
      const res = await chrome.storage.local.get(["resources"]);
      const rawRes = res?.resources;
      let list = [];
      const wasString = typeof rawRes === "string";
      if (Array.isArray(rawRes)) {
        list = rawRes;
      } else if (wasString) {
        try { list = JSON.parse(rawRes); } catch {}
      }
      if (!Array.isArray(list) || !list.length) return;
      let modified = false;
      for (const item of list) {
        if (!item) continue;
        const isWon =
          item.id === "d4c8e9f0-1234-4a5b-9c8d-7e6f5a4b3c21" ||
          String(item.name || "").trim().toLowerCase() === "won";
        if (!isWon || !Array.isArray(item.interactions)) continue;
        for (const step of item.interactions) {
          if (step?.type === "CLICK" && /Close Date/i.test(String(step.key || ""))) {
            step.key =
              'button[title="Edit Stage"], button.test-id__inline-edit-trigger[title*="Stage"], [data-target-selection-name*="StageName"] button';
            modified = true;
          }
          if (step?.type === "MULTIPLE_FIELDS" && Array.isArray(step.fields)) {
            const nextFields = step.fields.filter(
              (f) =>
                !/Close[\s_-]?Date/i.test(String(f?.key || "")) &&
                f?.value !== "{{TODAY}}"
            );
            if (nextFields.length !== step.fields.length) {
              step.fields = nextFields;
              modified = true;
            }
          }
        }
      }
      if (modified) {
        await chrome.storage.local.set({
          resources: wasString ? JSON.stringify(list) : list
        });
      }
    } catch {}
  }

  // 5. Run Script on Salesforce Tab
  async function runScript(scriptId, scriptName, playBtn, scriptType = "resource") {
    if (playBtn) {
      playBtn.classList.add("flexi-play-active");
      setTimeout(() => playBtn.classList.remove("flexi-play-active"), 600);
    }

    showToast(`▶ Running ${scriptName}...`);

    try {
      await sanitizeWonResourceInStorage();
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        showToast("No active tab found", true);
        return;
      }

      chrome.tabs.sendMessage(tab.id, {
        name: "content",
        body: {
          type: scriptType === "profile" ? "profile" : "resource",
          id: scriptId
        }
      }, () => {
        if (chrome.runtime?.lastError) {
          console.warn("Help Seif: script message note:", chrome.runtime.lastError.message);
          showToast("Open a Salesforce page or refresh the tab", true);
        }
      });
    } catch (err) {
      console.error("Help Seif: Run error", err);
      showToast("Could not send command to page", true);
    }
  }

  // 5b. Country Switcher (Popup-only, updates Popup + Floating Bar + Context Menus)
  async function initCountrySelector() {
    const pillsEl = document.getElementById("flexi-country-pills");
    const countEl = document.getElementById("flexi-country-wf-count");
    const syncBtn = document.getElementById("flexi-country-sync-btn");
    if (!pillsEl) return;

    const parseRes = (raw) => {
      if (Array.isArray(raw)) return raw;
      if (typeof raw === "string") {
        try { const p = JSON.parse(raw); if (Array.isArray(p)) return p; } catch {}
      }
      return [];
    };

    const renderCountries = async () => {
      let stored = {};
      try {
        stored = await chrome.storage.local.get([COUNTRIES_KEY, SELECTED_COUNTRY_KEY, "resources"]);
      } catch {}
      const countries = Array.isArray(stored[COUNTRIES_KEY]) && stored[COUNTRIES_KEY].length
        ? stored[COUNTRIES_KEY]
        : DEFAULT_COUNTRIES;
      let selected = String(stored[SELECTED_COUNTRY_KEY] || "EG").trim().toUpperCase();
      if (!countries.some((c) => String(c.code || "").toUpperCase() === selected)) {
        selected = String(countries[0]?.code || "EG").toUpperCase();
        try { await chrome.storage.local.set({ [SELECTED_COUNTRY_KEY]: selected }); } catch {}
      }
      const resources = parseRes(stored.resources);
      const selectedCount = resources.filter(
        (r) => String(r?.country || "EG").trim().toUpperCase() === selected
      ).length;
      if (countEl) countEl.textContent = String(selectedCount);

      pillsEl.replaceChildren();
      for (const c of countries) {
        const code = String(c.code || "EG").trim().toUpperCase();
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "flexi-country-pill" + (code === selected ? " active" : "");
        btn.setAttribute("aria-pressed", code === selected ? "true" : "false");
        btn.title = `Switch workflows to ${c.name || code}`;

        const codeSpan = document.createElement("span");
        codeSpan.className = "flexi-ccode";
        codeSpan.textContent = code;
        const nameSpan = document.createElement("span");
        nameSpan.textContent = c.name || code;

        btn.appendChild(codeSpan);
        btn.appendChild(nameSpan);

        btn.addEventListener("click", async () => {
          if (code === selected) return;
          try {
            await chrome.storage.local.set({ [SELECTED_COUNTRY_KEY]: code });
            await renderCountries();
            await initScriptRows();
            showToast(`✓ Country: ${c.name || code}`);
          } catch {}
        });
        pillsEl.appendChild(btn);
      }
    };

    await renderCountries();

    syncBtn?.addEventListener("click", async () => {
      syncBtn.disabled = true;
      try {
        const st = await chrome.storage.local.get(["qfeLicense"]);
        const isOwner = st?.qfeLicense?.plan === "OWNER";
        await new Promise((resolve) => {
          chrome.runtime.sendMessage(
            isOwner ? { name: "resetStarterResources" } : { name: "verifyLicense", force: true },
            () => {
              void chrome.runtime?.lastError;
              resolve();
            }
          );
        });
        await renderCountries();
        await initScriptRows();
        showToast("✓ Workflows synced from server");
      } catch {
        showToast("Sync failed", true);
      } finally {
        syncBtn.disabled = false;
      }
    });

    if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "local") return;
        if (changes[COUNTRIES_KEY] || changes[SELECTED_COUNTRY_KEY] || changes.resources) {
          renderCountries();
          if (changes.resources || changes[SELECTED_COUNTRY_KEY]) {
            initScriptRows();
          }
        }
      });
    }
  }

  // 6. Initialize Script Rows (Dynamically loading defaults + all user-added workflows)
  async function initScriptRows() {
    const container = document.getElementById("flexi-scripts-list");
    if (!container) return;

    await sanitizeWonResourceInStorage();

    let storedResources = [];
    let storedProfiles = [];
    let savedOrder = null;
    let selectedCountry = "EG";
    let countries = DEFAULT_COUNTRIES;
    let orderByCountry = {};
    try {
      const res = await chrome.storage.local.get([
        "resources",
        "profiles",
        ORDER_KEY,
        COUNTRIES_KEY,
        SELECTED_COUNTRY_KEY,
        ORDER_BY_COUNTRY_KEY
      ]);
      const rawRes = res?.resources;
      if (Array.isArray(rawRes)) {
        storedResources = rawRes;
      } else if (typeof rawRes === "string") {
        try { storedResources = JSON.parse(rawRes); } catch (e) {}
      }
      const rawProf = res?.profiles;
      if (Array.isArray(rawProf)) {
        storedProfiles = rawProf;
      } else if (typeof rawProf === "string") {
        try { storedProfiles = JSON.parse(rawProf); } catch (e) {}
      }
      if (Array.isArray(res?.[COUNTRIES_KEY]) && res[COUNTRIES_KEY].length) {
        countries = res[COUNTRIES_KEY];
      }
      selectedCountry = String(res?.[SELECTED_COUNTRY_KEY] || "EG").trim().toUpperCase();
      if (!countries.some((c) => String(c.code || "").toUpperCase() === selectedCountry)) {
        selectedCountry = String(countries[0]?.code || "EG").toUpperCase();
      }
      if (res?.[ORDER_BY_COUNTRY_KEY] && typeof res[ORDER_BY_COUNTRY_KEY] === "object") {
        orderByCountry = res[ORDER_BY_COUNTRY_KEY];
      }
      if (Array.isArray(orderByCountry[selectedCountry])) {
        savedOrder = orderByCountry[selectedCountry];
      } else if (selectedCountry === "EG" && Array.isArray(res?.[ORDER_KEY])) {
        savedOrder = res[ORDER_KEY];
      }
    } catch (e) {
      console.warn("Could not read resources from storage", e);
    }

    const norm = (s) => String(s || "").trim().toLowerCase();

    const countryResources = storedResources.filter(
      (r) => r && r.name && String(r.country || "EG").trim().toUpperCase() === selectedCountry
    );

    const allDefs = [];
    if (storedResources.length === 0 && selectedCountry === "EG") {
      allDefs.push(...DEFAULT_DEFINITIONS);
    } else {
      for (const r of countryResources) {
        const matchedDef = DEFAULT_DEFINITIONS.find(
          (d) => d.defaultId === r.id || norm(d.name) === norm(r.name)
        );
        if (matchedDef) {
          allDefs.push({
            ...matchedDef,
            name: r.name,
            desc: r.description || matchedDef.desc,
            defaultId: r.id
          });
        } else {
          const isPayment = /pay|fl\s*payment/i.test(r.name);
          const isWon = Boolean(r.isWon) || /\bwon\b/i.test(r.name);
          allDefs.push({
            key: r.id || `custom-${norm(r.name).replace(/\s+/g, "-")}`,
            name: r.name,
            desc: r.description || (isPayment ? "Process payment & update fields" : "Workflow"),
            defaultId: r.id,
            type: "resource",
            isCustom: true,
            isHighlighted: isPayment || isWon || /sent\s*link/i.test(r.name),
            iconSvg: isPayment
              ? `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>`
              : `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`
          });
        }
      }
    }

    for (const p of storedProfiles) {
      if (!p || !p.name) continue;
      const exists = allDefs.some(d => d.defaultId === p.id || norm(d.name) === norm(p.name));
      if (!exists) {
        allDefs.push({
          key: `prof-${p.id}`,
          name: p.name,
          desc: p.description || "Autofill profile",
          defaultId: p.id,
          type: "profile",
          isCustom: true,
          iconSvg: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`
        });
      }
    }

    let orderedDefs = [...allDefs];
    if (savedOrder && savedOrder.length) {
      orderedDefs.sort((a, b) => {
        let idxA = savedOrder.indexOf(a.key);
        let idxB = savedOrder.indexOf(b.key);
        if (idxA === -1) idxA = 999;
        if (idxB === -1) idxB = 999;
        return idxA - idxB;
      });
    }

    container.replaceChildren();

    if (orderedDefs.length === 0) {
      const countryObj = countries.find((c) => String(c.code || "").toUpperCase() === selectedCountry);
      const empty = document.createElement("div");
      empty.className = "flexi-wf-empty";
      const label = countryObj ? `${countryObj.flag || ""} ${countryObj.name || selectedCountry}` : selectedCountry;
      empty.append("No workflows configured for ");
      const b = document.createElement("b");
      b.textContent = label;
      empty.append(b, " yet.", document.createElement("br"), "Add or clone workflows from the Admin Dashboard.");
      container.appendChild(empty);
      return;
    }

    function refreshShortcutBadges() {
      const rows = container.querySelectorAll(".flexi-script-row");
      rows.forEach((r, idx) => {
        const badge = r.querySelector(".flexi-shortcut-badge");
        if (badge) {
          if (idx < 9) {
            badge.textContent = String(idx + 1);
            badge.style.display = "flex";
          } else {
            badge.style.display = "none";
          }
        }
      });
    }

    async function persistNewOrder() {
      const rows = container.querySelectorAll(".flexi-script-row");
      const currentKeys = Array.from(rows).map(r => r.dataset.key).filter(Boolean);
      refreshShortcutBadges();
      try {
        const latest = await chrome.storage.local.get([ORDER_BY_COUNTRY_KEY]);
        const nextMap = {
          ...(latest?.[ORDER_BY_COUNTRY_KEY] && typeof latest[ORDER_BY_COUNTRY_KEY] === "object"
            ? latest[ORDER_BY_COUNTRY_KEY]
            : {}),
          [selectedCountry]: currentKeys
        };
        const toSave = { [ORDER_BY_COUNTRY_KEY]: nextMap };
        if (selectedCountry === "EG") {
          toSave[ORDER_KEY] = currentKeys;
        }
        await chrome.storage.local.set(toSave);
        showToast("✓ Script order saved");
      } catch (err) {
        console.warn("Help Seif: failed to save script order", err);
      }
    }

    let draggedElement = null;

    orderedDefs.forEach((def, index) => {
      const matchedRes = countryResources.find(r => r && (
        r.id === def.defaultId || norm(r.name) === norm(def.name)
      ));
      const matchedProf = !matchedRes ? storedProfiles.find(p => p && (
        p.id === def.defaultId || norm(p.name) === norm(def.name)
      )) : null;

      const activeId = matchedRes?.id || matchedProf?.id || def.defaultId;
      const scriptType = def.type || (matchedProf ? "profile" : "resource");

      const row = document.createElement("div");
      row.className = `flexi-script-row${def.isHighlighted ? " flexi-row-highlight" : ""}`;
      row.dataset.key = def.key;
      row.dataset.scriptId = activeId;
      row.dataset.scriptName = def.name;
      row.dataset.scriptType = scriptType;
      row.setAttribute("draggable", "true");
      row.setAttribute("role", "button");
      row.setAttribute("tabindex", "0");
      row.title = `Click to run ${def.name} (Shortcut: ${index < 9 ? index + 1 : "-"} • Drag to reorder)`;

      const left = document.createElement("div");
      left.className = "flexi-row-left";

      const dragHandle = document.createElement("div");
      dragHandle.className = "flexi-drag-handle";
      dragHandle.title = "Drag to reorder";
      dragHandle.setAttribute("aria-label", "Drag to reorder");
      dragHandle.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><circle cx="8" cy="6" r="1.7"></circle><circle cx="16" cy="6" r="1.7"></circle><circle cx="8" cy="12" r="1.7"></circle><circle cx="16" cy="12" r="1.7"></circle><circle cx="8" cy="18" r="1.7"></circle><circle cx="16" cy="18" r="1.7"></circle></svg>`;

      const iconBox = document.createElement("div");
      iconBox.className = "flexi-row-icon";
      iconBox.innerHTML = def.iconSvg;

      const infoBox = document.createElement("div");
      infoBox.className = "flexi-row-info";

      const title = document.createElement("div");
      title.className = "flexi-row-title";
      title.textContent = def.name;

      const desc = document.createElement("div");
      desc.className = "flexi-row-desc";
      desc.textContent = def.desc;

      infoBox.appendChild(title);
      infoBox.appendChild(desc);

      left.appendChild(dragHandle);
      left.appendChild(iconBox);
      left.appendChild(infoBox);

      const actions = document.createElement("div");
      actions.className = "flexi-row-actions";

      const shortcutBadge = document.createElement("span");
      shortcutBadge.className = "flexi-shortcut-badge";
      if (index < 9) {
        shortcutBadge.textContent = String(index + 1);
      } else {
        shortcutBadge.style.display = "none";
      }

      const playHint = document.createElement("span");
      playHint.className = "flexi-play-hint";
      playHint.setAttribute("aria-hidden", "true");
      playHint.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>`;

      actions.appendChild(shortcutBadge);
      actions.appendChild(playHint);

      row.appendChild(left);
      row.appendChild(actions);

      const triggerRowRun = () => {
        runScript(activeId, def.name, row, scriptType);
      };

      row.addEventListener("click", (e) => {
        if (e.target.closest(".flexi-drag-handle")) return;
        triggerRowRun();
      });

      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          triggerRowRun();
        }
      });

      // --- Drag and Drop Event Listeners ---
      row.addEventListener("dragstart", (e) => {
        draggedElement = row;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", def.key);
        setTimeout(() => {
          row.classList.add("flexi-dragging");
        }, 0);
      });

      row.addEventListener("dragend", () => {
        row.classList.remove("flexi-dragging");
        container.querySelectorAll(".flexi-script-row").forEach(r => {
          r.classList.remove("flexi-drag-over-top", "flexi-drag-over-bottom");
        });
        draggedElement = null;
      });

      row.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (!draggedElement || draggedElement === row) return;

        const rect = row.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (e.clientY < midY) {
          row.classList.add("flexi-drag-over-top");
          row.classList.remove("flexi-drag-over-bottom");
        } else {
          row.classList.add("flexi-drag-over-bottom");
          row.classList.remove("flexi-drag-over-top");
        }
      });

      row.addEventListener("dragleave", (e) => {
        if (!row.contains(e.relatedTarget)) {
          row.classList.remove("flexi-drag-over-top", "flexi-drag-over-bottom");
        }
      });

      row.addEventListener("drop", async (e) => {
        e.preventDefault();
        row.classList.remove("flexi-drag-over-top", "flexi-drag-over-bottom");
        if (!draggedElement || draggedElement === row) return;

        const rect = row.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (e.clientY < midY) {
          container.insertBefore(draggedElement, row);
        } else {
          container.insertBefore(draggedElement, row.nextSibling);
        }

        await persistNewOrder();
      });

      container.appendChild(row);
    });
  }

  // 7. Customer Info Copy Card & Floating Bar Toggle
  const FLOAT_ENABLED_KEY = "qfeFloatingBarEnabled";

  async function initFloatingBarToggle() {
    const toggleBtn = document.getElementById("flexi-float-toggle-btn");
    if (!toggleBtn) return;

    let isEnabled = true;
    try {
      const stored = await chrome.storage.local.get(FLOAT_ENABLED_KEY);
      isEnabled = stored[FLOAT_ENABLED_KEY] !== false;
    } catch {}

    const renderToggle = () => {
      toggleBtn.classList.toggle("active", isEnabled);
      toggleBtn.title = isEnabled
        ? "Floating Quick-Action Bar is ON (click to hide)"
        : "Floating Quick-Action Bar is OFF (click to show)";
    };
    renderToggle();

    toggleBtn.addEventListener("click", async () => {
      isEnabled = !isEnabled;
      renderToggle();
      try {
        await chrome.storage.local.set({ [FLOAT_ENABLED_KEY]: isEnabled });
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab?.id) {
          chrome.tabs.sendMessage(tab.id, {
            name: "setFloatingBarEnabled",
            enabled: isEnabled,
          }).catch(() => {});
        }
        showToast(isEnabled ? "Floating Bar enabled" : "Floating Bar hidden");
      } catch {}
    });
  }

  const SMS_ID_SUFFIX_KEY = "qfeSmsIdSuffix";
  const SUFFIX_CUSTOMIZED_KEY = "qfeSuffixCustomized";
  const OWNER_CUSTOMIZED_KEY = "qfeOwnerCustomized";

  const deriveInitialsFromName = (rawName) => {
    const parts = String(rawName || "")
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/[^A-Za-z0-9]/g, ""))
      .filter(Boolean);
    if (!parts.length) return "";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  };

  const formatSmsIdWithSuffix = (rawId, suffix) => {
    const cleanId = String(rawId || "").trim();
    if (!cleanId) return "";
    const cleanSuffix = String(suffix || "").trim();
    return cleanSuffix ? `${cleanId}  ${cleanSuffix}` : cleanId;
  };

  async function initCustomerInfoCard() {
    const copyAllBtn = document.getElementById("flexi-cust-copy-all");
    const refreshBtn = document.getElementById("flexi-cust-refresh");
    const suffixInput = document.getElementById("flexi-id-suffix");
    const rows = document.querySelectorAll(".flexi-cust-row");
    if (!copyAllBtn || !rows.length) return;

    let currentInfo = { name: "", phone: "", email: "", smsId: "" };
    let currentSuffix = "";

    try {
      const stored = await chrome.storage.local.get([SMS_ID_SUFFIX_KEY, "qfeLicense"]);
      if (stored[SMS_ID_SUFFIX_KEY] !== undefined) {
        currentSuffix = String(stored[SMS_ID_SUFFIX_KEY]).trim().toUpperCase();
      } else if (stored?.qfeLicense?.customerName) {
        currentSuffix = deriveInitialsFromName(stored.qfeLicense.customerName);
      }
    } catch {}

    if (suffixInput) {
      suffixInput.value = currentSuffix;
      suffixInput.addEventListener("input", async () => {
        currentSuffix = suffixInput.value.trim().toUpperCase();
        suffixInput.value = currentSuffix;
        updateUI(currentInfo);
        try {
          await chrome.storage.local.set({
            [SMS_ID_SUFFIX_KEY]: currentSuffix,
            [SUFFIX_CUSTOMIZED_KEY]: true
          });
        } catch {}
      });
    }

    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[SMS_ID_SUFFIX_KEY]) {
        currentSuffix = String(changes[SMS_ID_SUFFIX_KEY].newValue || "").trim().toUpperCase();
        if (suffixInput && document.activeElement !== suffixInput) {
          suffixInput.value = currentSuffix;
        }
        updateUI(currentInfo);
      }
    });

    const updateUI = (info) => {
      currentInfo = info || { name: "", phone: "", email: "", smsId: "" };
      for (const key of ["name", "phone", "email", "smsId"]) {
        const el = document.getElementById(`flexi-cust-${key}`);
        if (!el) continue;
        const rawVal = String(currentInfo[key] || "").trim();
        const displayVal =
          key === "smsId" && rawVal
            ? formatSmsIdWithSuffix(rawVal, currentSuffix)
            : rawVal;
        el.textContent = displayVal || "—";
        el.classList.toggle("is-empty", !displayVal);
      }
    };

    const fetchFromActiveTab = async (autoHover = false) => {
      try {
        const licSt = await chrome.storage.local.get("qfeLicense");
        if (licSt?.qfeLicense?.status !== "active") return;
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id || !tab.url || /^(?:chrome|edge|about):/i.test(tab.url)) {
          return;
        }
        let res = null;
        try {
          res = await chrome.tabs.sendMessage(tab.id, {
            name: "getCustomerInfo",
            autoHover,
          });
        } catch {
          try {
            await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              files: ["salesforce-floating-bar.js"],
            });
            res = await chrome.tabs.sendMessage(tab.id, {
              name: "getCustomerInfo",
              autoHover,
            });
          } catch {}
        }
        if (res?.ok && res.data) {
          updateUI(res.data);
        }
      } catch {}
    };

    refreshBtn?.addEventListener("click", async () => {
      const prevHtml = refreshBtn.innerHTML;
      refreshBtn.textContent = "…";
      await fetchFromActiveTab(true);
      refreshBtn.innerHTML = prevHtml;
      showToast("Customer data refreshed");
    });

    rows.forEach((row) => {
      row.addEventListener("click", async () => {
        const field = row.getAttribute("data-cust-field");
        if (!currentInfo[field]) {
          await fetchFromActiveTab(true);
        } else {
          await fetchFromActiveTab(false);
        }
        const rawVal = String(currentInfo[field] || "").trim();
        const valToCopy =
          field === "smsId"
            ? formatSmsIdWithSuffix(rawVal, currentSuffix)
            : rawVal;
        if (!valToCopy) {
          showToast(`No ${field} found on this page`);
          return;
        }
        try {
          await navigator.clipboard.writeText(valToCopy);
          row.classList.add("is-copied");
          setTimeout(() => row.classList.remove("is-copied"), 850);
          showToast(`✓ Copied: ${valToCopy}`);
        } catch {
          showToast("Failed to copy to clipboard");
        }
      });
    });

    // Copy All separately into Windows Clipboard History (Win+V):
    // 1st copied (bottom of Win+V): SMS ID + Suffix (e.g. "0061704516  SE")
    // 2nd copied (above ID):        Email
    // 3rd copied (above Email):     Phone
    // 4th copied (top of Win+V):    Name
    copyAllBtn.addEventListener("click", async () => {
      const defaultHtml = copyAllBtn.innerHTML;
      copyAllBtn.textContent = "Reading...";
      await fetchFromActiveTab(true);

      const formattedId = formatSmsIdWithSuffix(currentInfo.smsId, currentSuffix);
      const queue = [
        { label: "SMS ID", value: formattedId },
        { label: "Email", value: String(currentInfo.email || "").trim() },
        { label: "Phone", value: String(currentInfo.phone || "").trim() },
        { label: "Name", value: String(currentInfo.name || "").trim() },
      ].filter((item) => Boolean(item.value));

      if (queue.length === 0) {
        copyAllBtn.innerHTML = defaultHtml;
        showToast("No customer info found on active tab");
        return;
      }

      try {
        for (let i = 0; i < queue.length; i++) {
          copyAllBtn.textContent = `Copying ${i + 1}/${queue.length}...`;
          await navigator.clipboard.writeText(queue[i].value);
          if (i < queue.length - 1) {
            await new Promise((r) => setTimeout(r, 320));
          }
        }
        copyAllBtn.textContent = `Queued ${queue.length}!`;
        showToast(`Queued ${queue.length} items to Win+V (Name on top, ID on bottom)`);
        setTimeout(() => {
          copyAllBtn.innerHTML = defaultHtml;
        }, 1200);
      } catch {
        copyAllBtn.innerHTML = defaultHtml;
        showToast("Failed to copy to clipboard");
      }
    });

    // Listen for live updates pushed from salesforce-floating-bar.js while popup is open
    if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg?.name === "customerInfoUpdated" && msg.data) {
          updateUI(msg.data);
        }
      });
    }

    // Fetch immediately on popup open (and auto-scroll + auto-hover if smsId/phone/email missing)
    await fetchFromActiveTab(false);
    if (!currentInfo.phone || !currentInfo.email || !currentInfo.smsId) {
      await fetchFromActiveTab(true);
    }
  }

  // 8. Owner Skip Control & Collapsible Sections + Grid/List View Toggle
  const TARGET_OWNER_KEY = "qfeTargetOwnerName";
  const POPUP_SEC_CUST_KEY = "qfePopupSecCustCollapsed";
  const POPUP_SEC_FIELDS_KEY = "qfePopupSecFieldsCollapsed";
  const POPUP_SEC_WF_KEY = "qfePopupSecWfCollapsed";
  const POPUP_GRID_MODE_KEY = "qfePopupGridMode";

  async function initOwnerSkipControl() {
    const ownerInput = document.getElementById("qfe-owner-skip-input");
    if (!ownerInput) return;

    try {
      const st = await chrome.storage.local.get([TARGET_OWNER_KEY, "qfeLicense"]);
      if (st[TARGET_OWNER_KEY] !== undefined) {
        ownerInput.value = String(st[TARGET_OWNER_KEY]);
      } else if (st?.qfeLicense?.customerName) {
        const autoName = String(st.qfeLicense.customerName).trim();
        ownerInput.value = autoName;
        if (autoName) await chrome.storage.local.set({ [TARGET_OWNER_KEY]: autoName });
      } else {
        ownerInput.value = "";
      }
    } catch {}

    ownerInput.addEventListener("input", async () => {
      const val = ownerInput.value.trim();
      try {
        await chrome.storage.local.set({
          [TARGET_OWNER_KEY]: val,
          [OWNER_CUSTOMIZED_KEY]: true
        });
      } catch {}
    });

    if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[TARGET_OWNER_KEY] && document.activeElement !== ownerInput) {
          ownerInput.value = String(changes[TARGET_OWNER_KEY].newValue || "");
        }
      });
    }
  }

  async function initCollapsibleSectionsAndViewMode() {
    const sections = [
      {
        btnId: "flexi-sec-cust-toggle",
        secId: "flexi-customer-card",
        key: POPUP_SEC_CUST_KEY,
        defaultCollapsed: false,
      },
      {
        btnId: "flexi-sec-fields-toggle",
        secId: "flexi-field-card",
        key: POPUP_SEC_FIELDS_KEY,
        defaultCollapsed: false,
      },
      {
        btnId: "flexi-sec-wf-toggle",
        secId: "flexi-wf-section",
        key: POPUP_SEC_WF_KEY,
        defaultCollapsed: false,
      },
    ];

    let stored = {};
    try {
      stored = await chrome.storage.local.get([
        POPUP_SEC_CUST_KEY,
        POPUP_SEC_FIELDS_KEY,
        POPUP_SEC_WF_KEY,
        POPUP_GRID_MODE_KEY,
      ]);
    } catch {}

    for (const { btnId, secId, key, defaultCollapsed } of sections) {
      const btn = document.getElementById(btnId);
      const sec = document.getElementById(secId);
      if (!btn || !sec) continue;

      const isCollapsed =
        stored[key] !== undefined ? Boolean(stored[key]) : defaultCollapsed;
      sec.classList.toggle("is-collapsed", isCollapsed);
      btn.setAttribute("aria-expanded", String(!isCollapsed));

      btn.addEventListener("click", async () => {
        const nextCollapsed = !sec.classList.contains("is-collapsed");
        sec.classList.toggle("is-collapsed", nextCollapsed);
        btn.setAttribute("aria-expanded", String(!nextCollapsed));
        try {
          await chrome.storage.local.set({ [key]: nextCollapsed });
        } catch {}
      });
    }

    const viewToggleBtn = document.getElementById("flexi-wf-view-toggle");
    const scriptsList = document.getElementById("flexi-scripts-list");
    if (viewToggleBtn && scriptsList) {
      let isGrid =
        stored[POPUP_GRID_MODE_KEY] !== undefined
          ? Boolean(stored[POPUP_GRID_MODE_KEY])
          : true;

      const gridIcon = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`;
      const listIcon = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>`;

      const renderViewMode = () => {
        scriptsList.classList.toggle("is-compact-grid", isGrid);
        viewToggleBtn.innerHTML = isGrid ? listIcon : gridIcon;
        viewToggleBtn.title = isGrid ? "Switch to Full List view" : "Switch to 2-Column Compact Grid";
      };
      renderViewMode();

      viewToggleBtn.addEventListener("click", async () => {
        isGrid = !isGrid;
        renderViewMode();
        try {
          await chrome.storage.local.set({ [POPUP_GRID_MODE_KEY]: isGrid });
        } catch {}
      });
    }
  }

  // 9. Keyboard shortcuts (1-9 to run script, C to Copy All, S to Stop) inside Popup
  function setupKeyboardShortcuts() {
    document.addEventListener("keydown", (e) => {
      const tag = (e.target?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.key >= "1" && e.key <= "9") {
        const index = Number(e.key) - 1;
        const rows = document.querySelectorAll("#flexi-scripts-list .flexi-script-row");
        const targetRow = rows[index];
        if (targetRow) {
          e.preventDefault();
          targetRow.click();
        }
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        document.getElementById("flexi-cust-copy-all")?.click();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        document.getElementById("flexi-stop-btn")?.click();
      }
    });
  }

  // 10. Theme Toggle (Light / Dark)
  const THEME_KEY = "qfeTheme";
  async function initThemeControl() {
    const themeBtn = document.getElementById("flexi-theme-btn");
    const sunIcon = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
    const moonIcon = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
    const applyTheme = (theme) => {
      const isDark = theme === "dark";
      document.body.classList.toggle("theme-dark", isDark);
      if (themeBtn) {
        themeBtn.innerHTML = isDark ? sunIcon : moonIcon;
        themeBtn.title = isDark ? "Switch to Light mode" : "Switch to Dark mode";
      }
    };
    let current = "light";
    try {
      const st = await chrome.storage.local.get(THEME_KEY);
      if (st[THEME_KEY] === "dark") current = "dark";
    } catch {}
    applyTheme(current);
    themeBtn?.addEventListener("click", async () => {
      current = document.body.classList.contains("theme-dark") ? "light" : "dark";
      applyTheme(current);
      try { await chrome.storage.local.set({ [THEME_KEY]: current }); } catch {}
    });
  }

  // 11. Review Before Save Toggle
  const REVIEW_MODE_KEY = "qfePauseBeforeSave";
  async function initReviewModeControl() {
    const btn = document.getElementById("qfe-review-toggle");
    if (!btn) return;
    const render = (isOn) => {
      btn.classList.toggle("is-on", Boolean(isOn));
      btn.textContent = isOn ? "On" : "Off";
      btn.setAttribute("aria-checked", isOn ? "true" : "false");
    };
    let isOn = false;
    try {
      const st = await chrome.storage.local.get(REVIEW_MODE_KEY);
      isOn = Boolean(st[REVIEW_MODE_KEY]);
    } catch {}
    render(isOn);
    btn.addEventListener("click", async () => {
      isOn = !isOn;
      render(isOn);
      try {
        await chrome.storage.local.set({ [REVIEW_MODE_KEY]: isOn });
        showToast(isOn ? "Review Before Save: On" : "Review Before Save: Off");
      } catch {}
    });
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[REVIEW_MODE_KEY]) {
        isOn = Boolean(changes[REVIEW_MODE_KEY].newValue);
        render(isOn);
      }
    });
  }

  // 12. Popup 2-Tab Navigation (Run / Fields & Options)
  function initPopupTabs() {
    const tabBtns = document.querySelectorAll("#flexi-tabs .flexi-tab-btn");
    const runPane = document.getElementById("flexi-pane-run");
    const setupPane = document.getElementById("flexi-pane-setup");
    if (!tabBtns.length || !runPane || !setupPane) return;

    const activateTab = (tabName) => {
      const isRun = tabName !== "setup";
      runPane.hidden = !isRun;
      setupPane.hidden = isRun;
      tabBtns.forEach((btn) => {
        const active = btn.dataset.tab === (isRun ? "run" : "setup");
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      });
    };

    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => activateTab(btn.dataset.tab));
    });
    activateTab("run");
  }

  // License Gate Controller
  function initLicenseGate() {
    const popupEl = document.getElementById("flexi-popup");
    const keyInput = document.getElementById("flexi-license-input");
    const activateBtn = document.getElementById("flexi-activate-btn");
    const errorEl = document.getElementById("flexi-license-error");
    const badgeEl = document.getElementById("flexi-license-badge");
    const verBadgeEl = document.getElementById("flexi-version-badge");
    const deactivateBtn = document.getElementById("flexi-deactivate-btn");
    let cachedApiUrl = "";

    try {
      const mfVer = chrome.runtime?.getManifest?.()?.version;
      if (verBadgeEl && mfVer) verBadgeEl.textContent = `v${mfVer}`;
    } catch {}

    const applyLicenseUI = (lic, fallbackKey = "") => {
      const active = lic?.status === "active";
      if (popupEl) popupEl.classList.toggle("is-locked", !active);
      if (!active && errorEl && lic?.error) {
        errorEl.textContent = lic.error;
      }
      if (!active && keyInput && !keyInput.value) {
        const savedKey = String(lic?.key || fallbackKey || "").trim();
        if (savedKey) keyInput.value = savedKey;
      }
      if (lic?.apiUrl) cachedApiUrl = lic.apiUrl;
      if (badgeEl && active) {
        let label = lic.plan || "PRO";
        let isSoon = false;
        if (lic.expiresAt) {
          const days = Math.max(0, Math.ceil((new Date(lic.expiresAt).getTime() - Date.now()) / 86400000));
          label += ` · ${days}d`;
          isSoon = days <= 3;
        }
        badgeEl.textContent = label;
        badgeEl.classList.toggle("is-expiring", isSoon);
      }
    };

    badgeEl?.addEventListener("click", () => {
      badgeEl.disabled = true;
      chrome.runtime.sendMessage({ name: "verifyLicense", force: true }, (res) => {
        badgeEl.disabled = false;
        if (res && res.ok) {
          applyLicenseUI(res.license);
          initCountrySelector();
          initScriptRows();
          showToast("✓ License & workflows synced");
        } else if (res && res.ok === false) {
          applyLicenseUI({ status: "locked", error: res.error });
        }
      });
    });

    chrome.storage.local.get(["qfeLicense", "qfeApiUrl", "qfeLastLicenseKey"], (st) => {
      if (st?.qfeApiUrl) cachedApiUrl = st.qfeApiUrl;
      const savedKey = st?.qfeLicense?.key || st?.qfeLastLicenseKey || "";
      applyLicenseUI(st?.qfeLicense, savedKey);
      if (savedKey) {
        chrome.runtime.sendMessage({ name: "verifyLicense", force: true }, (res) => {
          if (res && res.ok) {
            applyLicenseUI(res.license, savedKey);
          } else if (res && res.ok === false) {
            applyLicenseUI({ ...(st?.qfeLicense || {}), key: savedKey, status: "locked", error: res.error }, savedKey);
          }
        });
      }
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.qfeLicense) {
        applyLicenseUI(changes.qfeLicense.newValue);
        if (changes.qfeLicense.newValue?.status === "active") {
          initCountrySelector();
          initScriptRows();
        }
      }
    });

    const submitActivation = () => {
      const key = (keyInput?.value || "").trim();
      if (!key) {
        if (errorEl) errorEl.textContent = "Please enter your license key.";
        keyInput?.focus();
        return;
      }
      if (errorEl) errorEl.textContent = "";
      if (activateBtn) {
        activateBtn.disabled = true;
        activateBtn.textContent = "Activating...";
      }
      chrome.runtime.sendMessage(
        { name: "activateLicense", body: { key, ...(cachedApiUrl ? { apiUrl: cachedApiUrl } : {}) } },
        (res) => {
          if (activateBtn) {
            activateBtn.disabled = false;
            activateBtn.textContent = "Activate License";
          }
          if (!res?.ok) {
            if (errorEl) errorEl.textContent = res?.error || "Activation failed.";
            return;
          }
          if (keyInput) keyInput.value = "";
          applyLicenseUI(res.license);
          initCountrySelector();
          initScriptRows();
          showToast("✓ SalesSnap activated");
        }
      );
    };

    activateBtn?.addEventListener("click", submitActivation);
    keyInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitActivation();
      }
    });

    deactivateBtn?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ name: "deactivateLicense" }, () => {
        applyLicenseUI(null);
        showToast("License locked on this device");
      });
    });
  }

  async function initActiveTabStatus() {
    const el = document.getElementById("flexi-tab-status");
    if (!el) return;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const url = String(tab?.url || "").toLowerCase();
      const isSf = /salesforce\.com|force\.com|cloudforce\.com|salesforceliveagent\.com/.test(url);
      el.textContent = isSf ? "Salesforce Ready" : "Not on Salesforce";
      el.className = "flexi-tab-status " + (isSf ? "is-ready" : "is-away");
      el.title = isSf
        ? "Connected to active Salesforce tab"
        : "Switch to a Salesforce Opportunity tab to run workflows";
    } catch {}
  }

  // Single-execution bootstrap guard (fixes double event listener registration)
  let isBooted = false;
  function boot() {
    if (isBooted) return;
    isBooted = true;
    initThemeControl();
    initLicenseGate();
    initActiveTabStatus();
    initFlexibleField();
    initFlexibleField4();
    initOwnerSkipControl();
    initReviewModeControl();
    initCollapsibleSectionsAndViewMode();
    initSpeedControl();
    initFloatingBarToggle();
    initCustomerInfoCard();
    initHeaderActions();
    initPopupTabs();
    setupGlobalMenuCloser();
    initCountrySelector();
    initScriptRows();
    setupKeyboardShortcuts();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
