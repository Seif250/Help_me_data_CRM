/** SalesSnap — External Popup Controller for Isolated Safe Mode vs Legacy Global Cookie/DNR Mode */
(() => {
  "use strict";

  const LEGACY_MODE_KEY = "legacyGlobalCookieMode";
  const ZIWO_AUTO_HANGUP_KEY = "qfeZiwoAutoHangup";

  const initModeToggle = () => {
    const cardEl = document.getElementById("flexi-mode-card");
    const badgeEl = document.getElementById("flexi-mode-badge");
    const legacyBtn = document.getElementById("btn-legacy-mode");
    const safeBtn = document.getElementById("btn-safe-mode");
    const toastEl = document.getElementById("flexi-mode-toast");
    const versionBadge = document.getElementById("flexi-version-badge");
    const hideBtn = document.getElementById("btn-hide-mode-card");
    const ziwoToggleBtn = document.getElementById("btn-ziwo-hangup-toggle");

    if (!cardEl || !badgeEl || !legacyBtn || !safeBtn || !toastEl) return;

    let toastTimer = null;
    let secretClicks = 0;
    let secretTimer = null;

    const toggleSecretCard = (forceShow) => {
      const nextHidden = typeof forceShow === "boolean" ? !forceShow : !cardEl.hidden;
      cardEl.hidden = nextHidden;
      if (!nextHidden) {
        try {
          cardEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } catch {}
      }
    };

    if (versionBadge) {
      versionBadge.addEventListener("click", () => {
        secretClicks += 1;
        if (secretTimer) clearTimeout(secretTimer);
        if (secretClicks >= 5) {
          secretClicks = 0;
          toggleSecretCard();
          return;
        }
        secretTimer = setTimeout(() => {
          secretClicks = 0;
        }, 1800);
      });
    }

    if (hideBtn) {
      hideBtn.addEventListener("click", () => toggleSecretCard(false));
    }

    document.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.shiftKey && String(e.key || "").toLowerCase() === "l") {
        e.preventDefault();
        toggleSecretCard();
      }
    });

    if (!window.__salesSnapZiwoShortcutAttached) {
      window.__salesSnapZiwoShortcutAttached = true;
      let isTogglingZiwo = false;

      window.addEventListener(
        "keydown",
        (e) => {
          if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
          const isZ = e.code === "KeyZ" || String(e.key || "").toLowerCase() === "z";
          if (!isZ) return;

          e.preventDefault();
          e.stopImmediatePropagation();

          if (isTogglingZiwo || typeof chrome === "undefined" || !chrome.storage?.local) return;
          isTogglingZiwo = true;

          try {
            chrome.storage.local.get([ZIWO_AUTO_HANGUP_KEY], (st) => {
              if (chrome.runtime?.lastError) {
                isTogglingZiwo = false;
                return;
              }
              const next = !Boolean(st?.[ZIWO_AUTO_HANGUP_KEY]);
              try {
                chrome.storage.local.set({ [ZIWO_AUTO_HANGUP_KEY]: next }, () => {
                  void chrome.runtime?.lastError;
                  isTogglingZiwo = false;
                });
              } catch {
                isTogglingZiwo = false;
              }
            });
          } catch {
            isTogglingZiwo = false;
          }
        },
        true
      );
    }

    const triggerPop = (btn) => {
      btn.classList.remove("is-pop");
      void btn.offsetWidth;
      btn.classList.add("is-pop");
    };

    const showModeToast = (isLegacy) => {
      if (toastTimer) clearTimeout(toastTimer);
      toastEl.hidden = false;
      toastEl.textContent = isLegacy
        ? "⚠️ Legacy Bug Mode Activated!"
        : "✅ Safe Isolated Mode Restored!";
      toastEl.className = "flexi-mode-toast " + (isLegacy ? "is-legacy" : "is-safe");
      void toastEl.offsetWidth;
      toastEl.classList.add("is-show");
      toastTimer = setTimeout(() => {
        toastEl.hidden = true;
        toastEl.classList.remove("is-show");
      }, 3200);
    };

    const renderModeUI = (isLegacy) => {
      const legacyOn = Boolean(isLegacy);

      cardEl.classList.toggle("is-legacy", legacyOn);
      cardEl.classList.toggle("is-safe", !legacyOn);

      badgeEl.textContent = legacyOn ? "Legacy (Bug ON)" : "Isolated (Safe)";
      badgeEl.classList.toggle("is-legacy", legacyOn);
      badgeEl.classList.toggle("is-safe", !legacyOn);

      legacyBtn.classList.toggle("is-active", legacyOn);
      legacyBtn.classList.toggle("is-inactive", !legacyOn);
      legacyBtn.setAttribute("aria-pressed", String(legacyOn));

      safeBtn.classList.toggle("is-active", !legacyOn);
      safeBtn.classList.toggle("is-inactive", legacyOn);
      safeBtn.setAttribute("aria-pressed", String(!legacyOn));
    };

    const setMode = (enabled, clickedBtn) => {
      if (clickedBtn) triggerPop(clickedBtn);
      legacyBtn.disabled = true;
      safeBtn.disabled = true;

      const finish = (nextState) => {
        renderModeUI(nextState);
        showModeToast(nextState);
        legacyBtn.disabled = false;
        safeBtn.disabled = false;
      };

      try {
        chrome.runtime.sendMessage(
          { action: "SET_LEGACY_MODE", enabled: Boolean(enabled) },
          (res) => {
            if (chrome.runtime.lastError || !res?.ok) {
              chrome.storage.local.set({ [LEGACY_MODE_KEY]: Boolean(enabled) }, () => {
                finish(Boolean(enabled));
              });
              return;
            }
            finish(Boolean(res.legacyGlobalCookieMode));
          }
        );
      } catch {
        finish(Boolean(enabled));
      }
    };

    legacyBtn.addEventListener("click", () => setMode(true, legacyBtn));
    safeBtn.addEventListener("click", () => setMode(false, safeBtn));

    // Load persisted mode on popup open
    try {
      chrome.storage.local.get([LEGACY_MODE_KEY], (stored) => {
        const isLegacy = Boolean(stored?.[LEGACY_MODE_KEY]);
        renderModeUI(isLegacy);
        if (isLegacy) toggleSecretCard(true);
      });
      chrome.storage.onChanged?.addListener((changes, area) => {
        if (area === "local" && changes[LEGACY_MODE_KEY]) {
          renderModeUI(Boolean(changes[LEGACY_MODE_KEY].newValue));
        }
      });
    } catch {
      renderModeUI(false);
    }

    if (ziwoToggleBtn) {
      let ziwoEnabled = false;
      const renderZiwoUI = (on) => {
        ziwoEnabled = Boolean(on);
        ziwoToggleBtn.classList.toggle("is-on", ziwoEnabled);
        ziwoToggleBtn.textContent = ziwoEnabled ? "ON" : "OFF";
        ziwoToggleBtn.setAttribute("aria-checked", ziwoEnabled ? "true" : "false");
      };

      try {
        chrome.storage.local.get([ZIWO_AUTO_HANGUP_KEY], (stored) => {
          renderZiwoUI(Boolean(stored?.[ZIWO_AUTO_HANGUP_KEY]));
        });
        chrome.storage.onChanged?.addListener((changes, area) => {
          if (area === "local" && changes[ZIWO_AUTO_HANGUP_KEY]) {
            renderZiwoUI(Boolean(changes[ZIWO_AUTO_HANGUP_KEY].newValue));
          }
        });
      } catch {
        renderZiwoUI(false);
      }

      ziwoToggleBtn.addEventListener("click", () => {
        const next = !ziwoEnabled;
        renderZiwoUI(next);
        try {
          chrome.storage.local.set({ [ZIWO_AUTO_HANGUP_KEY]: next });
        } catch {}
        if (toastTimer) clearTimeout(toastTimer);
        toastEl.hidden = false;
        toastEl.textContent = next
          ? "📞 ZIWO Auto Hangup (Instant): ON"
          : "📞 ZIWO Auto Hangup (Instant): OFF";
        toastEl.className = "flexi-mode-toast " + (next ? "is-safe" : "is-legacy");
        void toastEl.offsetWidth;
        toastEl.classList.add("is-show");
        toastTimer = setTimeout(() => {
          toastEl.hidden = true;
          toastEl.classList.remove("is-show");
        }, 2400);
      });
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initModeToggle);
  } else {
    initModeToggle();
  }
})();
