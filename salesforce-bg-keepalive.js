/** SalesSnap — MAIN-world Background Keep-Alive Hook (keeps Salesforce rAF/timers/visibility active during backgrounded workflows) */
(() => {
  "use strict";
  if (window.__salesSnapBgKeepAliveLoaded) return;
  window.__salesSnapBgKeepAliveLoaded = true;

  const hiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, "hidden");
  const visStateDesc = Object.getOwnPropertyDescriptor(Document.prototype, "visibilityState");
  const nativeHiddenGetter = hiddenDesc && typeof hiddenDesc.get === "function" ? hiddenDesc.get : null;
  const nativeVisStateGetter = visStateDesc && typeof visStateDesc.get === "function" ? visStateDesc.get : null;
  const nativeHasFocus = typeof Document.prototype.hasFocus === "function" ? Document.prototype.hasFocus : null;
  const nativeRAF = typeof window.requestAnimationFrame === "function" ? window.requestAnimationFrame.bind(window) : null;
  const nativeCAF = typeof window.cancelAnimationFrame === "function" ? window.cancelAnimationFrame.bind(window) : null;
  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeClearTimeout = window.clearTimeout.bind(window);

  let active = false;
  let rafSeq = 1000000000;
  const pendingRafs = new Map();
  let rafTickRequested = false;
  let timerSeq = 1000000000;
  const pendingTimers = new Map();

  const isTrulyHidden = () => {
    try {
      return nativeHiddenGetter ? Boolean(nativeHiddenGetter.call(document)) : false;
    } catch {
      return false;
    }
  };

  const requestBgRafTick = () => {
    if (rafTickRequested) return;
    rafTickRequested = true;
    try {
      window.postMessage({ source: "salessnap-bg-main", action: "REQUEST_RAF" }, "*");
    } catch {}
  };

  const moveNativeRafsToBg = () => {
    if (!isTrulyHidden() || pendingRafs.size === 0) return;
    let moved = false;
    for (const entry of pendingRafs.values()) {
      if (entry.nativeId !== null) {
        try {
          if (nativeCAF) nativeCAF(entry.nativeId);
        } catch {}
        entry.nativeId = null;
        moved = true;
      }
    }
    if (moved || pendingRafs.size > 0) {
      requestBgRafTick();
    }
  };

  try {
    if (hiddenDesc && hiddenDesc.configurable && nativeHiddenGetter) {
      Object.defineProperty(Document.prototype, "hidden", {
        configurable: true,
        enumerable: hiddenDesc.enumerable,
        get() {
          return active ? false : nativeHiddenGetter.call(this);
        }
      });
    }
  } catch {}

  try {
    if (visStateDesc && visStateDesc.configurable && nativeVisStateGetter) {
      Object.defineProperty(Document.prototype, "visibilityState", {
        configurable: true,
        enumerable: visStateDesc.enumerable,
        get() {
          return active ? "visible" : nativeVisStateGetter.call(this);
        }
      });
    }
  } catch {}

  try {
    if (nativeHasFocus) {
      Document.prototype.hasFocus = function () {
        return active ? true : nativeHasFocus.call(this);
      };
    }
  } catch {}

  try {
    if (nativeRAF && nativeCAF) {
      window.requestAnimationFrame = function (cb) {
        if (!active || typeof cb !== "function") {
          return nativeRAF(cb);
        }
        const id = rafSeq++;
        if (isTrulyHidden()) {
          pendingRafs.set(id, { cb, nativeId: null });
          requestBgRafTick();
          return id;
        }
        const nativeId = nativeRAF((ts) => {
          if (!pendingRafs.has(id)) return;
          pendingRafs.delete(id);
          cb(ts);
        });
        pendingRafs.set(id, { cb, nativeId });
        return id;
      };

      window.cancelAnimationFrame = function (id) {
        if (pendingRafs.has(id)) {
          const entry = pendingRafs.get(id);
          if (entry && entry.nativeId !== null) {
            nativeCAF(entry.nativeId);
          }
          pendingRafs.delete(id);
          return;
        }
        nativeCAF(id);
      };
    }
  } catch {}

  try {
    window.setTimeout = function (fn, delayMs, ...args) {
      if (active && isTrulyHidden() && typeof fn === "function") {
        const ms = Math.max(0, Number(delayMs) || 0);
        if (ms <= 5000) {
          const id = timerSeq++;
          pendingTimers.set(id, { fn, args });
          try {
            window.postMessage({ source: "salessnap-bg-main", action: "SET_TIMER", id, ms }, "*");
          } catch {}
          return id;
        }
      }
      return nativeSetTimeout(fn, delayMs, ...args);
    };

    window.clearTimeout = function (id) {
      if (pendingTimers.has(id)) {
        pendingTimers.delete(id);
        try {
          window.postMessage({ source: "salessnap-bg-main", action: "CLEAR_TIMER", id }, "*");
        } catch {}
        return;
      }
      return nativeClearTimeout(id);
    };
  } catch {}

  const onVisibilityGuard = (e) => {
    if (!active) return;
    moveNativeRafsToBg();
    e.stopImmediatePropagation();
  };

  try {
    document.addEventListener("visibilitychange", onVisibilityGuard, true);
    document.addEventListener("webkitvisibilitychange", onVisibilityGuard, true);
    window.addEventListener("visibilitychange", onVisibilityGuard, true);
    window.addEventListener(
      "blur",
      (e) => {
        if (!active) return;
        if (e.target === window || e.target === document) {
          e.stopImmediatePropagation();
        }
      },
      true
    );
  } catch {}

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "salessnap-bg-iso") return;

    if (msg.action === "SET_ACTIVE") {
      active = Boolean(msg.active);
      if (active) {
        moveNativeRafsToBg();
      } else {
        rafTickRequested = false;
        if (pendingRafs.size > 0 && nativeRAF) {
          for (const [id, entry] of pendingRafs.entries()) {
            if (entry.nativeId === null) {
              entry.nativeId = nativeRAF((ts) => {
                if (!pendingRafs.has(id)) return;
                pendingRafs.delete(id);
                entry.cb(ts);
              });
            }
          }
        }
      }
      return;
    }

    if (msg.action === "FIRE_RAF") {
      rafTickRequested = false;
      const toRun = [];
      for (const [id, entry] of pendingRafs.entries()) {
        if (entry.nativeId === null) {
          toRun.push([id, entry]);
        }
      }
      for (const [id] of toRun) {
        pendingRafs.delete(id);
      }
      const now = performance.now();
      for (const [, entry] of toRun) {
        try {
          entry.cb(now);
        } catch (err) {
          nativeSetTimeout(() => {
            throw err;
          }, 0);
        }
      }
      return;
    }

    if (msg.action === "FIRE_TIMER") {
      const entry = pendingTimers.get(msg.id);
      if (!entry) return;
      pendingTimers.delete(msg.id);
      try {
        entry.fn.apply(window, entry.args);
      } catch (err) {
        nativeSetTimeout(() => {
          throw err;
        }, 0);
      }
    }
  });
})();
