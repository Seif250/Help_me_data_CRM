/** SalesSnap — ZIWO Call AI Bridge (syncs qfeCallSummaryEnabled toggle and relays recorded audio to background) */
(() => {
  "use strict";

  const CALL_SUMMARY_ENABLED_KEY = "qfeCallSummaryEnabled";
  const LICENSE_KEY = "qfeLicense";

  let aiAllowed = false;
  let callSummaryPref = true;

  const checkAiLicense = (lic) =>
    Boolean(lic && lic.status === "active" && (lic.plan === "OWNER" || lic.aiEnabled === true));

  const syncRecToMainWorld = (enabled) => {
    try {
      window.postMessage(
        { source: "salessnap-ziwo", action: "SET_REC_ENABLED", enabled: Boolean(enabled) },
        window.location.origin
      );
    } catch {}
  };

  const syncEffectiveRec = () => {
    syncRecToMainWorld(aiAllowed && callSummaryPref);
  };

  const extractZiwoCallMeta = () => {
    const out = { phone: "", name: "" };
    try {
      const uiWordRe = /^(active|calling|ringing|connected|connecting|hold|on hold|mute|muted|unmute|keypad|dialpad|transfer|hang\s*up|end|answer|accept|decline|reject|ziwo|agent|available|away|busy|wrap\s*up|inbound|outbound|incoming|outgoing|call|voice|record|recording|audio|speaker|microphone|mic)$/i;
      const phoneRe = /(?:\+?\d[\d\s\-()]{6,18}\d)/;
      const nodes = document.querySelectorAll(
        'input[type="tel"], [class*="phone"], [class*="number"], [class*="caller"], [class*="callee"], [class*="contact"], [class*="dial"], [class*="call-info"], [class*="call-header"], [data-testid*="phone"], [data-testid*="caller"]'
      );

      for (const el of nodes) {
        if (!el) continue;
        const rect = typeof el.getBoundingClientRect === "function" ? el.getBoundingClientRect() : null;
        if (rect && rect.width === 0 && rect.height === 0) continue;

        const rawVal = el.tagName === "INPUT"
          ? String(el.value || "").trim()
          : String(el.innerText || el.textContent || "").trim();
        if (!rawVal || rawVal.length > 90) continue;

        if (!out.phone) {
          const m = rawVal.match(phoneRe);
          if (m) {
            const cand = m[0].trim();
            const digits = cand.replace(/\D/g, "");
            const isDateOrTimer = /^\d{4}-\d{2}-\d{2}/.test(cand) || /^\d{1,2}:\d{2}(?::\d{2})?$/.test(cand);
            if (!isDateOrTimer && digits.length >= 7 && digits.length <= 15) {
              out.phone = cand;
            }
          }
        }

        if (!out.name && el.tagName !== "INPUT") {
          for (const part of rawVal.split(/[\r\n|•]+/)) {
            const t = part.replace(/\s+/g, " ").trim();
            if (t.length < 2 || t.length > 60) continue;
            if (/\d{3,}/.test(t)) continue;
            if (uiWordRe.test(t)) continue;
            if (!/[a-zA-Z\u0600-\u06FF]/.test(t)) continue;
            out.name = t;
            break;
          }
        }

        if (out.phone && out.name) break;
      }
    } catch {}
    return out;
  };

  let activeCallMeta = { phone: "", name: "" };

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "salessnap-ziwo-rec") return;
    if (!aiAllowed) return;
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;

    if (msg.action === "RECORDING_SKIPPED") {
      activeCallMeta = { phone: "", name: "" };
      try {
        chrome.runtime.sendMessage(
          { name: "ziwoCallRecordingSkipped", reason: msg.reason },
          () => void chrome.runtime?.lastError
        );
      } catch {}
      return;
    }

    if (!callSummaryPref) return;

    if (msg.action === "RECORDING_STARTED") {
      activeCallMeta = extractZiwoCallMeta();
      try {
        chrome.runtime.sendMessage(
          {
            name: "ziwoCallRecordingStarted",
            startedAt: msg.startedAt,
            direction: msg.direction || "",
            callerPhone: activeCallMeta.phone,
            callerName: activeCallMeta.name
          },
          () => void chrome.runtime?.lastError
        );
      } catch {}
      return;
    }

    if (msg.action === "CALL_RECORDED" && msg.audioBase64) {
      const endMeta = extractZiwoCallMeta();
      const callerPhone = activeCallMeta.phone || endMeta.phone || "";
      const callerName = activeCallMeta.name || endMeta.name || "";
      activeCallMeta = { phone: "", name: "" };
      try {
        chrome.runtime.sendMessage(
          {
            name: "summarizeZiwoCall",
            audioBase64: msg.audioBase64,
            mimeType: msg.mimeType,
            durationSec: msg.durationSec,
            startedAt: msg.startedAt,
            endedAt: msg.endedAt,
            direction: msg.direction || "",
            callerPhone,
            callerName
          },
          () => {
            if (chrome.runtime?.lastError) {
              try {
                chrome.runtime.sendMessage(
                  { name: "ziwoCallRecordingSkipped", reason: "Call audio too large or relay failed" },
                  () => void chrome.runtime?.lastError
                );
              } catch {}
            }
          }
        );
      } catch {}
    }
  });

  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    chrome.storage.local.get([CALL_SUMMARY_ENABLED_KEY, LICENSE_KEY], (st) => {
      aiAllowed = checkAiLicense(st?.[LICENSE_KEY]);
      callSummaryPref = st?.[CALL_SUMMARY_ENABLED_KEY] !== false;
      syncEffectiveRec();
    });

    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area !== "local") return;
      let changed = false;
      if (changes[LICENSE_KEY]) {
        aiAllowed = checkAiLicense(changes[LICENSE_KEY].newValue);
        changed = true;
      }
      if (changes[CALL_SUMMARY_ENABLED_KEY]) {
        callSummaryPref = changes[CALL_SUMMARY_ENABLED_KEY].newValue !== false;
        changed = true;
      }
      if (changed) syncEffectiveRec();
    });
  }
})();
