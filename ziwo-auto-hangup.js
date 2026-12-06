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
  }
})();
