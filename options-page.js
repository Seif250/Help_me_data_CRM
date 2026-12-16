(() => {
  const statusEl = document.getElementById("opt-lic-status");
  const planEl = document.getElementById("opt-lic-plan");
  const expEl = document.getElementById("opt-lic-exp");
  const syncBtn = document.getElementById("opt-sync-btn");
  const lockBtn = document.getElementById("opt-lock-btn");
  const msgEl = document.getElementById("opt-msg");
  const ownerSyncBox = document.getElementById("opt-owner-sync");
  const adminSecretInput = document.getElementById("opt-admin-secret");
  const ownerSyncBtn = document.getElementById("opt-owner-sync-btn");

  const showMsg = (txt, isErr = false) => {
    if (!msgEl) return;
    msgEl.textContent = txt;
    msgEl.style.color = isErr ? "#f87171" : "#34d399";
  };

  const render = (lic) => {
    const active = lic?.status === "active";
    if (statusEl) {
      statusEl.textContent = active ? "Active" : "Locked";
      statusEl.className = `badge ${active ? "ok" : "bad"}`;
    }
    if (planEl) planEl.textContent = active ? (lic.plan || "PRO") : "-";
    if (expEl) expEl.textContent = active && lic.expiresAt ? lic.expiresAt.slice(0, 10) : "-";
    if (ownerSyncBox) {
      ownerSyncBox.hidden = !(active && lic?.plan === "OWNER");
    }
  };

  chrome.storage.local.get(["qfeLicense", "qfeAdminSecret"], (st) => {
    render(st?.qfeLicense);
    if (adminSecretInput && st?.qfeAdminSecret) {
      adminSecretInput.value = st.qfeAdminSecret;
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.qfeLicense) render(changes.qfeLicense.newValue);
  });

  ownerSyncBtn?.addEventListener("click", () => {
    const secret = String(adminSecretInput?.value || "").trim();
    if (!secret) {
      showMsg("Please enter your Admin Secret first.", true);
      return;
    }
    showMsg("Syncing cloud workflows...");
    chrome.runtime.sendMessage({ name: "syncOwnerCloudWorkflows", secret }, (res) => {
      if (res?.ok) {
        showMsg(`✓ Synced ${res.workflowsCount || 0} workflows across ${res.countriesCount || 0} countries.`);
      } else {
        showMsg(res?.error || "Cloud sync failed", true);
      }
    });
  });

  syncBtn?.addEventListener("click", () => {
    showMsg("Syncing workflows from server...");
    chrome.runtime.sendMessage({ name: "resetStarterResources" }, (res) => {
      if (res?.ok) showMsg("✓ Workflows synced from server.");
      else showMsg("Activate your license in the popup first.", true);
    });
  });

  lockBtn?.addEventListener("click", () => {
    chrome.runtime.sendMessage({ name: "deactivateLicense" }, () => {
      showMsg("Extension locked on this device.");
    });
  });

  // ZIWO Call AI Summary Settings
  const aiEnabledEl = document.getElementById("opt-ai-enabled");
  const aiProviderEl = document.getElementById("opt-ai-provider");
  const aiKeyEl = document.getElementById("opt-ai-key");
  const aiSaveBtn = document.getElementById("opt-ai-save-btn");
  const aiTestBtn = document.getElementById("opt-ai-test-btn");
  const aiMsgEl = document.getElementById("opt-ai-msg");

  const showAiMsg = (txt, isErr = false) => {
    if (!aiMsgEl) return;
    aiMsgEl.textContent = txt;
    aiMsgEl.style.color = isErr ? "#f87171" : "#34d399";
  };

  chrome.storage.local.get(["qfeCallSummaryEnabled", "qfeAiProvider", "qfeAiApiKey"], (st) => {
    if (aiEnabledEl) aiEnabledEl.checked = st?.qfeCallSummaryEnabled !== false;
    if (aiProviderEl) aiProviderEl.value = st?.qfeAiProvider || "auto";
    if (aiKeyEl && st?.qfeAiApiKey) aiKeyEl.value = st.qfeAiApiKey;
  });

  const saveAiSettings = async () => {
    await chrome.storage.local.set({
      qfeCallSummaryEnabled: aiEnabledEl ? Boolean(aiEnabledEl.checked) : true,
      qfeAiProvider: aiProviderEl ? aiProviderEl.value : "auto",
      qfeAiApiKey: aiKeyEl ? String(aiKeyEl.value || "").trim() : ""
    });
  };

  aiSaveBtn?.addEventListener("click", async () => {
    await saveAiSettings();
    showAiMsg("✓ AI settings saved.");
  });

  aiTestBtn?.addEventListener("click", async () => {
    await saveAiSettings();
    showAiMsg("Testing AI connection...");
    chrome.runtime.sendMessage({ name: "testAiConnection" }, (res) => {
      if (res?.ok) showAiMsg(res.message || "✓ Connection OK!");
      else showAiMsg(res?.error || "Test failed", true);
    });
  });
})();
