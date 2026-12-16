/** SalesSnap — ZIWO Call AI Bridge (syncs qfeCallSummaryEnabled toggle and relays recorded audio to background) */
(() => {
  "use strict";

  const CALL_SUMMARY_ENABLED_KEY = "qfeCallSummaryEnabled";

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
    chrome.storage.local.get([CALL_SUMMARY_ENABLED_KEY], (st) => {
      syncRecToMainWorld(st?.[CALL_SUMMARY_ENABLED_KEY] !== false);
    });

    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes[CALL_SUMMARY_ENABLED_KEY]) {
        syncRecToMainWorld(changes[CALL_SUMMARY_ENABLED_KEY].newValue !== false);
      }
    });
  }
})();
