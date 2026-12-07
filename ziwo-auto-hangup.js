/** SalesSnap — ZIWO Auto Fail Bridge (syncs qfeZiwoAutoHangup toggle to MAIN world hook) */
(() => {
  "use strict";

  const ZIWO_AUTO_HANGUP_KEY = "qfeZiwoAutoHangup";

  const syncToMainWorld = (enabled) => {
    try {
      window.postMessage(
        { source: "salessnap-ziwo", action: "SET_ENABLED", enabled: Boolean(enabled) },
        "*"
      );
    } catch {}
  };

  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    chrome.storage.local.get([ZIWO_AUTO_HANGUP_KEY], (st) => {
      syncToMainWorld(Boolean(st?.[ZIWO_AUTO_HANGUP_KEY]));
    });

    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area === "local" && changes[ZIWO_AUTO_HANGUP_KEY]) {
        syncToMainWorld(Boolean(changes[ZIWO_AUTO_HANGUP_KEY].newValue));
      }
    });

    if (!window.__salesSnapZiwoShortcutAttached) {
      window.__salesSnapZiwoShortcutAttached = true;
      let isToggling = false;

      window.addEventListener(
        "keydown",
        (e) => {
          if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
          const isZ = e.code === "KeyZ" || String(e.key || "").toLowerCase() === "z";
          if (!isZ) return;

          e.preventDefault();
          e.stopImmediatePropagation();

          if (isToggling) return;
          isToggling = true;

          try {
            chrome.storage.local.get([ZIWO_AUTO_HANGUP_KEY], (st) => {
              if (chrome.runtime?.lastError) {
                isToggling = false;
                return;
              }
              const next = !Boolean(st?.[ZIWO_AUTO_HANGUP_KEY]);
              syncToMainWorld(next);
              try {
                chrome.storage.local.set({ [ZIWO_AUTO_HANGUP_KEY]: next }, () => {
                  void chrome.runtime?.lastError;
                  isToggling = false;
                });
              } catch {
                isToggling = false;
              }
            });
          } catch {
            isToggling = false;
          }
        },
        true
      );
    }
  }
})();
