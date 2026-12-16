/** SalesSnap — ZIWO Auto Fail Bridge (syncs qfeZiwoAutoHangup toggle to MAIN world hook) */
(() => {
  "use strict";

  const ZIWO_AUTO_HANGUP_KEY = "qfeZiwoAutoHangup";
  const CALL_SUMMARY_ENABLED_KEY = "qfeCallSummaryEnabled";

  const syncToMainWorld = (enabled) => {
    try {
      window.postMessage(
        { source: "salessnap-ziwo", action: "SET_ENABLED", enabled: Boolean(enabled) },
        "*"
      );
    } catch {}
  };

  const syncRecToMainWorld = (enabled) => {
    try {
      window.postMessage(
        { source: "salessnap-ziwo", action: "SET_REC_ENABLED", enabled: Boolean(enabled) },
        "*"
      );
    } catch {}
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "salessnap-ziwo-rec") return;
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;

    if (msg.action === "RECORDING_STARTED") {
      try {
        chrome.runtime.sendMessage(
          { name: "ziwoCallRecordingStarted", startedAt: msg.startedAt, direction: msg.direction || "" },
          () => void chrome.runtime?.lastError
        );
      } catch {}
      return;
    }

    if (msg.action === "RECORDING_SKIPPED") {
      try {
        chrome.runtime.sendMessage(
          { name: "ziwoCallRecordingSkipped", reason: msg.reason },
          () => void chrome.runtime?.lastError
        );
      } catch {}
      return;
    }

    if (msg.action === "CALL_RECORDED" && msg.audioBase64) {
      try {
        chrome.runtime.sendMessage(
          {
            name: "summarizeZiwoCall",
            audioBase64: msg.audioBase64,
            mimeType: msg.mimeType,
            durationSec: msg.durationSec,
            startedAt: msg.startedAt,
            endedAt: msg.endedAt,
            direction: msg.direction || ""
          },
          () => void chrome.runtime?.lastError
        );
      } catch {}
    }
  });

  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    chrome.storage.local.get([ZIWO_AUTO_HANGUP_KEY, CALL_SUMMARY_ENABLED_KEY], (st) => {
      syncToMainWorld(Boolean(st?.[ZIWO_AUTO_HANGUP_KEY]));
      syncRecToMainWorld(st?.[CALL_SUMMARY_ENABLED_KEY] !== false);
    });

    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[ZIWO_AUTO_HANGUP_KEY]) {
        syncToMainWorld(Boolean(changes[ZIWO_AUTO_HANGUP_KEY].newValue));
      }
      if (changes[CALL_SUMMARY_ENABLED_KEY]) {
        syncRecToMainWorld(changes[CALL_SUMMARY_ENABLED_KEY].newValue !== false);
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
