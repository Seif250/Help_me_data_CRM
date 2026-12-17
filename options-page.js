(() => {
  "use strict";

  const statusEl = document.getElementById("opt-lic-status");
  const custRowEl = document.getElementById("opt-lic-cust-row");
  const custEl = document.getElementById("opt-lic-cust");
  const planEl = document.getElementById("opt-lic-plan");
  const expEl = document.getElementById("opt-lic-exp");
  const syncBtn = document.getElementById("opt-sync-btn");
  const lockBtn = document.getElementById("opt-lock-btn");
  const msgEl = document.getElementById("opt-msg");
  const aiCardEl = document.getElementById("opt-ai-card");
  const aiOwnerAdvEl = document.getElementById("opt-ai-owner-adv");
  const themeBtn = document.getElementById("opt-theme-btn");

  const sunSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const moonSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  const applyTheme = (theme) => {
    const isDark = theme === "dark";
    document.body.classList.toggle("theme-dark", isDark);
    if (themeBtn) {
      themeBtn.innerHTML = isDark ? sunSvg : moonSvg;
      themeBtn.title = isDark ? "Switch to Light mode" : "Switch to Dark mode";
    }
  };

  themeBtn?.addEventListener("click", () => {
    const next = document.body.classList.contains("theme-dark") ? "light" : "dark";
    applyTheme(next);
    chrome.storage.local.set({ qfeTheme: next });
  });

  const showMsg = (txt, isErr = false) => {
    if (!msgEl) return;
    msgEl.textContent = txt;
    msgEl.style.color = isErr ? "var(--danger)" : "var(--accent)";
  };

  const render = (lic) => {
    const active = lic?.status === "active";
    if (statusEl) {
      statusEl.textContent = active ? "Active" : "Locked";
      statusEl.className = `badge ${active ? "ok" : "bad"}`;
    }
    const custName = active ? String(lic?.customerName || "").trim() : "";
    if (custRowEl && custEl) {
      custRowEl.hidden = !custName;
      custEl.textContent = custName || "-";
    }
    if (planEl) planEl.textContent = active ? (lic.plan || "PRO") : "-";
    if (expEl) expEl.textContent = active ? (lic.expiresAt ? lic.expiresAt.slice(0, 10) : "Lifetime") : "-";
    if (aiCardEl) {
      aiCardEl.hidden = !(active && (lic?.plan === "OWNER" || lic?.aiEnabled === true));
    }
    if (aiOwnerAdvEl) {
      aiOwnerAdvEl.hidden = !(active && lic?.plan === "OWNER");
    }
  };

  chrome.storage.local.get(["qfeLicense", "qfeTheme"], (st) => {
    applyTheme(st?.qfeTheme === "light" ? "light" : "dark");
    render(st?.qfeLicense);
    if (st?.qfeLicense?.status === "active") {
      try {
        chrome.runtime.sendMessage({ name: "verifyLicense", force: true }, () => void chrome.runtime?.lastError);
      } catch {}
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.qfeLicense) render(changes.qfeLicense.newValue);
    if (changes.qfeTheme) applyTheme(changes.qfeTheme.newValue === "light" ? "light" : "dark");
  });

  syncBtn?.addEventListener("click", () => {
    syncBtn.disabled = true;
    showMsg("Syncing workflows from server...");
    chrome.runtime.sendMessage({ name: "resetStarterResources" }, (res) => {
      syncBtn.disabled = false;
      if (chrome.runtime?.lastError) {
        showMsg(chrome.runtime.lastError.message || "Sync failed", true);
        return;
      }
      if (res?.ok) showMsg("✓ Workflows synced from server.");
      else showMsg(res?.error || "Activate your license in the popup first.", true);
    });
  });

  // Two-step confirmation for Lock Device (prevents accidental lockout)
  let lockConfirmTimer = null;
  const defaultLockHtml = lockBtn ? lockBtn.innerHTML : "";
  const resetLockBtn = () => {
    if (!lockBtn) return;
    if (lockConfirmTimer) {
      clearTimeout(lockConfirmTimer);
      lockConfirmTimer = null;
    }
    lockBtn.classList.remove("confirming");
    lockBtn.innerHTML = defaultLockHtml;
  };

  lockBtn?.addEventListener("click", () => {
    if (!lockBtn.classList.contains("confirming")) {
      lockBtn.classList.add("confirming");
      lockBtn.textContent = "Click again to confirm Lock";
      lockConfirmTimer = setTimeout(resetLockBtn, 4000);
      return;
    }
    resetLockBtn();
    lockBtn.disabled = true;
    chrome.runtime.sendMessage({ name: "deactivateLicense" }, () => {
      lockBtn.disabled = false;
      showMsg("Extension locked on this device.");
    });
  });

  // ZIWO Call AI Summary Settings
  const aiEnabledEl = document.getElementById("opt-ai-enabled");
  const aiProviderEl = document.getElementById("opt-ai-provider");
  const aiKeyEl = document.getElementById("opt-ai-key");
  const aiRevealBtn = document.getElementById("opt-ai-reveal-btn");
  const aiKeysPreviewEl = document.getElementById("opt-ai-keys-preview");
  const aiSaveBtn = document.getElementById("opt-ai-save-btn");
  const aiTestBtn = document.getElementById("opt-ai-test-btn");
  const aiMsgEl = document.getElementById("opt-ai-msg");

  const showAiMsg = (txt, isErr = false) => {
    if (!aiMsgEl) return;
    aiMsgEl.textContent = txt;
    aiMsgEl.style.color = isErr ? "var(--danger)" : "var(--accent)";
  };

  aiRevealBtn?.addEventListener("click", () => {
    if (!aiKeyEl) return;
    const isMasked = aiKeyEl.classList.toggle("is-masked");
    aiRevealBtn.textContent = isMasked ? "Show Keys" : "Hide Keys";
    aiRevealBtn.setAttribute("aria-pressed", String(!isMasked));
  });

  const parseKeysForPreview = (raw) => {
    const items = String(raw || "")
      .split(/[\r\n,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const key of items) {
      if (seen.has(key)) continue;
      seen.add(key);
      const provider = (key.startsWith("AIza") || key.startsWith("AQ.")) ? "Gemini" : "Groq";
      const masked = key.length > 14 ? `${key.slice(0, 8)}…${key.slice(-4)}` : key;
      out.push({ key, provider, masked });
    }
    return out;
  };

  const renderKeysPreview = () => {
    if (!aiKeysPreviewEl) return;
    const list = parseKeysForPreview(aiKeyEl ? aiKeyEl.value : "");
    if (!list.length) {
      aiKeysPreviewEl.textContent = "No personal keys set (will use Cloud Server if available).";
      aiKeysPreviewEl.style.color = "var(--muted)";
      return;
    }
    aiKeysPreviewEl.style.color = "var(--accent)";
    const summary = list.map((item, idx) => `#${idx + 1} ${item.provider} (${item.masked})`).join(" → ");
    aiKeysPreviewEl.textContent = `Failover order (${list.length}): ${summary}`;
  };

  chrome.storage.local.get(["qfeCallSummaryEnabled", "qfeAiProvider", "qfeAiApiKey"], (st) => {
    if (aiEnabledEl) aiEnabledEl.checked = st?.qfeCallSummaryEnabled !== false;
    if (aiProviderEl) aiProviderEl.value = st?.qfeAiProvider || "auto";
    if (aiKeyEl && st?.qfeAiApiKey) aiKeyEl.value = st.qfeAiApiKey;
    renderKeysPreview();
  });

  aiKeyEl?.addEventListener("input", renderKeysPreview);

  aiEnabledEl?.addEventListener("change", async () => {
    const enabled = Boolean(aiEnabledEl.checked);
    await chrome.storage.local.set({ qfeCallSummaryEnabled: enabled });
    showAiMsg(enabled ? "✓ Call AI auto-summary enabled." : "Call AI auto-summary paused.");
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.qfeCallSummaryEnabled && aiEnabledEl) {
      aiEnabledEl.checked = changes.qfeCallSummaryEnabled.newValue !== false;
    }
  });

  const saveAiSettings = async () => {
    const normalizedKeys = parseKeysForPreview(aiKeyEl ? aiKeyEl.value : "")
      .map((item) => item.key)
      .join("\n");
    if (aiKeyEl) aiKeyEl.value = normalizedKeys;
    renderKeysPreview();
    await chrome.storage.local.set({
      qfeCallSummaryEnabled: aiEnabledEl ? Boolean(aiEnabledEl.checked) : true,
      qfeAiProvider: aiProviderEl ? aiProviderEl.value : "auto",
      qfeAiApiKey: normalizedKeys
    });
  };

  aiSaveBtn?.addEventListener("click", async () => {
    aiSaveBtn.disabled = true;
    try {
      await saveAiSettings();
      showAiMsg("✓ AI settings saved.");
    } finally {
      aiSaveBtn.disabled = false;
    }
  });

  aiTestBtn?.addEventListener("click", async () => {
    aiTestBtn.disabled = true;
    try {
      await saveAiSettings();
      showAiMsg("Testing AI connection...");
      chrome.runtime.sendMessage({ name: "testAiConnection" }, (res) => {
        aiTestBtn.disabled = false;
        if (chrome.runtime?.lastError) {
          showAiMsg(chrome.runtime.lastError.message || "Test failed", true);
          return;
        }
        if (res?.ok) showAiMsg(res.message || "✓ Connection OK!");
        else showAiMsg(res?.error || "Test failed", true);
      });
    } catch {
      aiTestBtn.disabled = false;
      showAiMsg("Test failed", true);
    }
  });
})();
