(() => {
  if (window.__helpSeifFloatingBarLoaded) return;
  window.__helpSeifFloatingBarLoaded = true;

  const FLEX_OPTIONS_KEY = "qfeFlexibleFieldOptions";
  const FLEX_FIELD_3_KEY = "qfeFlexibleFieldValue";
  const WON_FIELD_4_KEY = "qfeFlexibleField4Value";
  const SPEED_STORAGE_KEY = "qfeDelayMultiplier";
  const ORDER_KEY = "flexiScriptOrder";
  const COUNTRIES_KEY = "qfeCountries";
  const SELECTED_COUNTRY_KEY = "qfeSelectedCountry";
  const ORDER_BY_COUNTRY_KEY = "flexiScriptOrderByCountry";
  const DEFAULT_COUNTRIES = [
    { code: "EG", name: "Egypt", flag: "🇪🇬", currency: "EGP", currencyLabel: "EGP - Egyptian Pound" },
    { code: "BH", name: "Bahrain", flag: "🇧🇭", currency: "BHD", currencyLabel: "BHD - Bahraini Dinar" },
    { code: "KW", name: "Kuwait", flag: "🇰🇼", currency: "KWD", currencyLabel: "KWD - Kuwaiti Dinar" }
  ];
  const FLOAT_ENABLED_KEY = "qfeFloatingBarEnabled";
  const FLOAT_COLLAPSED_KEY = "qfeFloatingBarCollapsed";
  const FLOAT_TOP_KEY = "qfeFloatingBarTop";
  const FLOAT_LEFT_KEY = "qfeFloatingBarLeft";
  const FLOAT_THEME_KEY = "qfeFloatingBarTheme";
  const SMS_ID_SUFFIX_KEY = "qfeSmsIdSuffix";
  const TARGET_OWNER_KEY = "qfeTargetOwnerName";
  const FLOAT_SEC_CUST_KEY = "qfeFloatSecCust";
  const FLOAT_SEC_CTRL_KEY = "qfeFloatSecCtrl";
  const FLOAT_SEC_WF_KEY = "qfeFloatSecWf";
  const FLOAT_SEC_AI_KEY = "qfeFloatSecAi";
  const CALL_SUMMARY_STATE_KEY = "qfeCallSummaryState";
  const CALL_SUMMARY_ENABLED_KEY = "qfeCallSummaryEnabled";
  const CALL_HISTORY_KEY = "qfeCallHistory";
  const ACTIVE_CUSTOMER_KEY = "qfeActiveCustomerInfo";

  // Caches so once Account Phone/Email or Opportunity SMS ID is read, it stays available
  const accountDetailsCache = new Map();
  const recordSmsIdCache = new Map();

  const FLEX_FIELD_3_SELECTOR =
    'textarea[name="Flexible_Field_3_Value__c"], input[name="Flexible_Field_3_Value__c"], [data-target-selection-name*="Flexible_Field_3_Value"] textarea, [data-target-selection-name*="Flexible_Field_3_Value"] input';
  const FLEX_FIELD_4_SELECTOR =
    'textarea[name="Flexible_Field_4_Value__c"], input[name="Flexible_Field_4_Value__c"], [data-target-selection-name*="Flexible_Field_4_Value"] textarea, [data-target-selection-name*="Flexible_Field_4_Value"] input';

  const FLEX_FIELD_3_WORKFLOWS = new Set([
    "no answer",
    "follow up",
    "will call us back",
    "not interested",
    "sent link",
  ]);

  const DEFAULT_FLEX_3_OPTIONS = [
    "LED",
    "ANR",
  ];

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const getRecordCacheKey = () => {
    const m = String(window.location.pathname || "").match(
      /\/lightning\/r\/(?:[^/]+\/)?([a-zA-Z0-9]{15,18})\b/
    );
    return m ? m[1] : String(window.location.pathname || "");
  };

  const isSalesforcePage = () => {
    const h = String(window.location.hostname || "").toLowerCase();
    return (
      h.includes("salesforce.com") ||
      h.includes("force.com") ||
      h.includes("cloudforce.com") ||
      h.includes("salesforceliveagent.com") ||
      !!document.querySelector(
        "one-record-home-flexipage2, records-lwc-detail-panel, .slds-GlobalHeader, lightning-formatted-text"
      )
    );
  };

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    try {
      const style = window.getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.opacity === "0"
      ) {
        return false;
      }
      return el.getClientRects().length > 0;
    } catch {
      return false;
    }
  };

  // Cached shadow roots list (TTL 400ms) so multiple queryAllDeep calls per extraction don't re-walk the entire DOM
  let cachedRoots = null;
  let cachedRootsTime = 0;

  const getSearchRoots = (root = document) => {
    if (root !== document) {
      const roots = [root];
      const visit = (node) => {
        try {
          const all = node.querySelectorAll ? node.querySelectorAll("*") : [];
          for (const el of all) {
            if (el.shadowRoot && el.id !== "help-seif-floating-host") {
              roots.push(el.shadowRoot);
              visit(el.shadowRoot);
            }
          }
        } catch {}
      };
      visit(root);
      return roots;
    }

    const now = Date.now();
    if (cachedRoots && now - cachedRootsTime < 400) {
      return cachedRoots;
    }
    const roots = [document];
    const visit = (node) => {
      try {
        const all = node.querySelectorAll ? node.querySelectorAll("*") : [];
        for (const el of all) {
          if (el.shadowRoot && el.id !== "help-seif-floating-host") {
            roots.push(el.shadowRoot);
            visit(el.shadowRoot);
          }
        }
      } catch {}
    };
    visit(document);
    cachedRoots = roots;
    cachedRootsTime = now;
    return roots;
  };

  const queryAllDeep = (selector, root = document) => {
    const results = [];
    const seen = new Set();
    const roots = getSearchRoots(root);
    for (const r of roots) {
      try {
        const matches = r.querySelectorAll ? r.querySelectorAll(selector) : [];
        for (const el of matches) {
          if (!seen.has(el)) {
            seen.add(el);
            results.push(el);
          }
        }
      } catch {}
    }
    return results;
  };

  const cleanText = (raw) =>
    String(raw || "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();

  const formatSmsIdWithSuffix = (rawId, suffix) => {
    const cleanId = cleanText(rawId);
    if (!cleanId) return "";
    const cleanSuffix = cleanText(suffix);
    return cleanSuffix ? `${cleanId}  ${cleanSuffix}` : cleanId;
  };

  // Broadcast live customer info updates to popup.html & persist latest Salesforce customer for ZIWO Call History
  let lastBroadcastJson = "";
  let lastPersistedCustSig = "";
  const broadcastCustomerInfoUpdate = (info) => {
    try {
      const json = JSON.stringify(info || {});
      if (json === lastBroadcastJson) return;
      lastBroadcastJson = json;
      if (info && (info.name || info.phone)) {
        const sig = `${info.name || ""}|${info.phone || ""}`;
        if (sig !== lastPersistedCustSig) {
          lastPersistedCustSig = sig;
          safeStorageSet({
            [ACTIVE_CUSTOMER_KEY]: {
              name: String(info.name || "").trim(),
              phone: String(info.phone || "").trim(),
              email: String(info.email || "").trim(),
              smsId: String(info.smsId || "").trim(),
              updatedAt: Date.now()
            }
          });
        }
      }
      if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
        chrome.runtime
          .sendMessage({ name: "customerInfoUpdated", data: info })
          .catch(() => {});
      }
    } catch {}
  };

  // Extract from Salesforce Hover Preview Stencil (.forceHighlightsPreviewStencil)
  const extractFromHoverPreviewStencils = (expectedAccountName = "") => {
    const result = { name: "", phone: "", email: "" };
    const stencils = queryAllDeep(
      ".forceHighlightsPreviewStencil, .uiPanel--preview, .forceHoverPrototype"
    );

    const sortedStencils = [
      ...stencils.filter(isVisible),
      ...stencils.filter((s) => !isVisible(s)),
    ];

    for (const stencil of sortedStencils) {
      const primaryLink = stencil.querySelector(
        ".primaryFieldWrapper .primaryField a.forceOutputLookup, h2.primaryField a, h2.highlightsH2 a, .primaryField"
      );
      let stencilName = "";
      if (primaryLink) {
        const clone = primaryLink.cloneNode(true);
        clone
          .querySelectorAll?.(".slds-assistive-text, lightning-icon, svg")
          .forEach((n) => n.remove());
        stencilName = cleanText(clone.textContent);
      }

      if (
        expectedAccountName &&
        stencilName &&
        !isVisible(stencil) &&
        stencilName.toLowerCase() !== expectedAccountName.toLowerCase()
      ) {
        continue;
      }

      let stencilPhone = "";
      let stencilEmail = "";

      const items = stencil.querySelectorAll(
        ".forceListRecordItem, .secondaryFieldGrid"
      );
      for (const item of items) {
        const lblEl = item.querySelector(".recordCellLabel, .slds-item_label");
        const detEl = item.querySelector(".recordCellDetail, .slds-item_detail");
        const label = cleanText(
          lblEl?.getAttribute("title") || lblEl?.textContent || ""
        );
        if (!detEl) continue;

        if (!stencilPhone && /Phone|Mobile|Tel|WhatsApp/i.test(label)) {
          const phoneSpan =
            detEl.querySelector(
              ".forceOutputPhone, lightning-formatted-phone, a[href^='tel:']"
            ) || detEl;
          const ph = cleanText(phoneSpan.textContent);
          if (ph && /\d{5,}/.test(ph.replace(/\D/g, ""))) {
            stencilPhone = ph;
          }
        }

        if (!stencilEmail && /Email/i.test(label)) {
          const emailAnchor =
            detEl.querySelector(
              "a.emailuiFormattedEmail, a[href^='mailto:'], .emailuiOutputEmail"
            ) || detEl;
          const href = emailAnchor.getAttribute?.("href") || "";
          const em = href.toLowerCase().startsWith("mailto:")
            ? cleanText(href.slice(7).split("?")[0])
            : cleanText(emailAnchor.textContent);
          if (em && em.includes("@")) {
            stencilEmail = em;
          }
        }
      }

      if (!stencilPhone) {
        const directPhone = stencil.querySelector(".forceOutputPhone");
        if (directPhone) {
          const ph = cleanText(directPhone.textContent);
          if (ph && /\d{5,}/.test(ph.replace(/\D/g, ""))) stencilPhone = ph;
        }
      }
      if (!stencilEmail) {
        const directEmail = stencil.querySelector(
          "a.emailuiFormattedEmail, .secondaryFieldsWrapper a[href^='mailto:']"
        );
        if (directEmail) {
          const em = cleanText(directEmail.textContent);
          if (em && em.includes("@")) stencilEmail = em;
        }
      }

      if (stencilName && (stencilPhone || stencilEmail)) {
        const prev = accountDetailsCache.get(stencilName.toLowerCase()) || {};
        accountDetailsCache.set(stencilName.toLowerCase(), {
          name: stencilName,
          phone: stencilPhone || prev.phone || "",
          email: stencilEmail || prev.email || "",
        });
      }

      if (stencilName && !result.name) result.name = stencilName;
      if (stencilPhone && !result.phone) result.phone = stencilPhone;
      if (stencilEmail && !result.email) result.email = stencilEmail;

      if (result.phone && result.email) break;
    }

    return result;
  };

  const extractCleanFieldValue = (container, type = "text") => {
    if (!container) return "";
    const valueRoot =
      container.querySelector?.(".test-id__field-value") ||
      container.querySelector?.(".slds-form-element__control") ||
      container.querySelector?.(".recordCellDetail") ||
      container;

    if (!valueRoot) return "";

    if (type === "email") {
      const mailLink =
        valueRoot.querySelector?.("a.emailuiFormattedEmail") ||
        valueRoot.querySelector?.('a[href^="mailto:"]') ||
        valueRoot.querySelector?.("emailui-formatted-email-wrapper a") ||
        valueRoot.querySelector?.("lightning-formatted-email a") ||
        valueRoot.querySelector?.("lightning-formatted-email");
      if (mailLink) {
        const href = mailLink.getAttribute?.("href") || "";
        if (href.toLowerCase().startsWith("mailto:")) {
          const fromHref = cleanText(href.slice(7).split("?")[0]);
          if (fromHref) return fromHref;
        }
        const txt = cleanText(mailLink.textContent);
        if (txt) return txt;
      }
    }

    if (type === "phone") {
      const telLink =
        valueRoot.querySelector?.(".forceOutputPhone") ||
        valueRoot.querySelector?.('a[href^="tel:"]') ||
        valueRoot.querySelector?.("lightning-formatted-phone a") ||
        valueRoot.querySelector?.("lightning-formatted-phone");
      if (telLink) {
        const txt = cleanText(telLink.textContent);
        if (txt) return txt;
        const href = telLink.getAttribute?.("href") || "";
        if (href.toLowerCase().startsWith("tel:")) {
          return cleanText(href.slice(4));
        }
      }
    }

    if (type === "name") {
      const lookupLink =
        valueRoot.querySelector?.("records-hoverable-link a") ||
        valueRoot.querySelector?.("force-lookup a") ||
        valueRoot.querySelector?.("a.forceOutputLookup") ||
        valueRoot.querySelector?.('a[href*="/lightning/r/Account/"]') ||
        valueRoot.querySelector?.('a[href*="/lightning/r/001"]') ||
        valueRoot.querySelector?.('a[href*="/lightning/r/Contact/"]') ||
        valueRoot.querySelector?.("lightning-formatted-name");
      if (lookupLink) {
        const clone = lookupLink.cloneNode(true);
        clone
          .querySelectorAll?.(".slds-assistive-text, lightning-icon, svg")
          .forEach((n) => n.remove());
        const txt = cleanText(clone.textContent);
        if (txt) return txt;
      }
    }

    const formatted =
      valueRoot.querySelector?.(
        "records-formula-output lightning-formatted-text"
      ) ||
      valueRoot.querySelector?.("lightning-formatted-text") ||
      valueRoot.querySelector?.("lightning-formatted-name") ||
      valueRoot.querySelector?.("lightning-formatted-phone") ||
      valueRoot.querySelector?.("lightning-formatted-email") ||
      valueRoot.querySelector?.(".forceOutputPhone") ||
      valueRoot.querySelector?.(".emailuiFormattedEmail") ||
      valueRoot.querySelector?.("ui-output-text") ||
      valueRoot.querySelector?.("ui-output-phone") ||
      valueRoot.querySelector?.("ui-output-email");

    if (formatted) {
      const txt = cleanText(formatted.textContent);
      if (txt) return txt;
    }

    const activeInput = valueRoot.querySelector?.(
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea'
    );
    if (activeInput && typeof activeInput.value === "string") {
      const val = cleanText(activeInput.value);
      if (val) return val;
    }

    try {
      const clone = valueRoot.cloneNode(true);
      clone
        .querySelectorAll?.(
          ".slds-assistive-text, button, lightning-button-icon, lightning-helptext, .inline-edit-trigger-icon, script, style"
        )
        .forEach((n) => n.remove());
      const txt = cleanText(clone.textContent);
      if (txt && !/^--None--$/i.test(txt)) return txt;
    } catch {}

    return "";
  };

  const extractCustomerInfo = () => {
    const info = {
      name: "",
      phone: "",
      email: "",
      smsId: "",
    };

    const recKey = getRecordCacheKey();

    const formElements = queryAllDeep(
      ".slds-form-element, records-record-layout-item, [data-target-selection-name], .forceListRecordItem"
    ).filter(isVisible);

    const fieldPairs = [];
    for (const el of formElements) {
      const labelEl =
        el.querySelector?.(".test-id__field-label") ||
        el.querySelector?.(".slds-form-element__label") ||
        el.querySelector?.(".recordCellLabel");
      const label = cleanText(
        labelEl?.getAttribute?.("title") || (labelEl ? labelEl.textContent : "")
      ).replace(/^\*\s*/, "");
      const targetAttr = String(
        el.getAttribute?.("data-target-selection-name") || ""
      );
      if (label || targetAttr) {
        fieldPairs.push({ el, label, targetAttr });
      }
    }

    // 1. Student SMS ID from Account
    for (const { el, label, targetAttr } of fieldPairs) {
      if (
        /Student\s*SMS\s*ID/i.test(label) ||
        /SMS\s*ID/i.test(label) ||
        /Student_SMS_ID|SMS_ID/i.test(targetAttr)
      ) {
        const val = extractCleanFieldValue(el, "text");
        if (val) {
          info.smsId = val;
          break;
        }
      }
    }

    if (info.smsId && recKey) {
      recordSmsIdCache.set(recKey, info.smsId);
    } else if (!info.smsId && recKey && recordSmsIdCache.has(recKey)) {
      info.smsId = recordSmsIdCache.get(recKey) || "";
    }

    // 2. Customer Name (Prioritize Account Name / Student Name / Contact Name over Opportunity Name)
    const namePriorityMatchers = [
      ({ label, targetAttr }) =>
        /^(?:Account\s*Name|Student\s*Name|Client\s*Name|Customer\s*Name)$/i.test(
          label
        ) ||
        /RecordField\.(?:Opportunity\.AccountId|Account\.Name|Contact\.Name|Lead\.Name)/i.test(
          targetAttr
        ),
      ({ label, targetAttr }) =>
        /^(?:Contact\s*Name|Full\s*Name|Person\s*Name|Primary\s*Contact|Name)$/i.test(
          label
        ) && !/Opportunity\.Name/i.test(targetAttr),
      ({ label }) =>
        /(?:Account\s*Name|Student\s*Name|Contact\s*Name)/i.test(label) &&
        !/SMS\s*ID|Owner|Created|Modified|Parent/i.test(label),
    ];

    for (const matcher of namePriorityMatchers) {
      if (info.name) break;
      for (const item of fieldPairs) {
        if (matcher(item)) {
          const val = extractCleanFieldValue(item.el, "name");
          if (val) {
            info.name = val;
            break;
          }
        }
      }
    }

    if (!info.name) {
      const accountLinks = queryAllDeep(
        'a.outputLookupLink.forceOutputLookup[data-recordid^="001"], a[href*="/lightning/r/Account/"], a[href*="/lightning/r/001"], a[href*="/lightning/r/Contact/"]'
      ).filter(isVisible);
      for (const link of accountLinks) {
        const clone = link.cloneNode(true);
        clone
          .querySelectorAll?.(".slds-assistive-text, lightning-icon, svg")
          .forEach((n) => n.remove());
        const txt = cleanText(clone.textContent);
        if (
          txt &&
          txt.length > 1 &&
          !/^(?:Accounts|Contacts|Related|Details|Show\s+more)$/i.test(txt)
        ) {
          info.name = txt;
          break;
        }
      }
    }

    // Check Hover Preview Stencils (.forceHighlightsPreviewStencil)
    const fromStencil = extractFromHoverPreviewStencils(info.name);
    if (!info.name && fromStencil.name) info.name = fromStencil.name;
    if (fromStencil.phone) info.phone = fromStencil.phone;
    if (fromStencil.email) info.email = fromStencil.email;

    // 3. Email from page fields if not already from stencil
    if (!info.email) {
      for (const { el, label, targetAttr } of fieldPairs) {
        if (/Opt\s*Out|Bounced|Template|Owner/i.test(label)) continue;
        if (/Email/i.test(label) || /Email/i.test(targetAttr)) {
          const val = extractCleanFieldValue(el, "email");
          if (val && val.includes("@")) {
            info.email = val;
            break;
          }
        }
      }
    }

    if (!info.email) {
      const emailNodes = queryAllDeep(
        'a.emailuiFormattedEmail, lightning-formatted-email, emailui-formatted-email-wrapper a, a[href^="mailto:"]'
      ).filter(isVisible);
      for (const node of emailNodes) {
        const href = node.getAttribute?.("href") || "";
        const txt = href.toLowerCase().startsWith("mailto:")
          ? cleanText(href.slice(7).split("?")[0])
          : cleanText(node.textContent);
        if (txt && txt.includes("@")) {
          info.email = txt;
          break;
        }
      }
    }

    // 4. Phone / Mobile (including "Phone 1", "Phone 2", etc., excluding Channel Source)
    if (!info.phone) {
      const phonePriorityMatchers = [
        ({ label, targetAttr }) =>
          /^(?:Phone\s*1|Phone\s*2|Mobile|Mobile\s*Phone|Phone|Student\s*Mobile|Student\s*Phone|Account\s*Phone|Contact\s*Phone|Primary\s*Phone|Phone\s*Number|Mobile\s*Number|WhatsApp)$/i.test(
            label
          ) ||
          /RecordField\.[^.]*\.(?:Phone|Phone_1__c|MobilePhone|PersonMobilePhone|Phone__c|Mobile__c)/i.test(
            targetAttr
          ),
        ({ label, targetAttr }) =>
          /(?:Mobile|Phone|Tel|WhatsApp)/i.test(label) &&
          !/Channel|Source|Opt\s*Out|Do\s*Not|Extension|Verified|Status/i.test(
            label
          ) &&
          !/Channel_Source/i.test(targetAttr),
      ];

      for (const matcher of phonePriorityMatchers) {
        if (info.phone) break;
        for (const item of fieldPairs) {
          if (matcher(item)) {
            const val = extractCleanFieldValue(item.el, "phone");
            if (val && /\d{5,}/.test(val.replace(/\D/g, ""))) {
              info.phone = val;
              break;
            }
          }
        }
      }
    }

    if (!info.phone) {
      const phoneNodes = queryAllDeep(
        '.forceOutputPhone, lightning-formatted-phone, a[href^="tel:"]'
      ).filter(isVisible);
      for (const node of phoneNodes) {
        const txt = cleanText(node.textContent);
        if (txt && /\d{5,}/.test(txt.replace(/\D/g, ""))) {
          info.phone = txt;
          break;
        }
      }
    }

    // Check cache by Account Name if phone or email is still missing
    if (info.name) {
      const key = info.name.toLowerCase();
      const cached = accountDetailsCache.get(key);
      if (cached) {
        if (!info.phone && cached.phone) info.phone = cached.phone;
        if (!info.email && cached.email) info.email = cached.email;
      }
      if (info.phone || info.email) {
        accountDetailsCache.set(key, {
          name: info.name,
          phone: info.phone || cached?.phone || "",
          email: info.email || cached?.email || "",
        });
      }
    }

    return info;
  };

  // Find scrollable containers for the active Salesforce record view
  const getScrollableRecordContainers = () => {
    const containers = [];
    const seen = new Set();

    const addIfScrollable = (el) => {
      if (!el || seen.has(el)) return;
      try {
        if (el === document.scrollingElement || el === document.documentElement) {
          if (el.scrollHeight > window.innerHeight + 30) {
            seen.add(el);
            containers.push(el);
          }
          return;
        }
        if (!isVisible(el)) return;
        const st = window.getComputedStyle(el);
        const oy = st.overflowY;
        if (
          (oy === "auto" || oy === "scroll" || oy === "overlay") &&
          el.scrollHeight > el.clientHeight + 40
        ) {
          seen.add(el);
          containers.push(el);
        }
      } catch {}
    };

    const detailNodes = queryAllDeep(
      "records-lwc-detail-panel, one-record-home-flexipage2, flexipage-record-home-template-desktop2, .record-body-container"
    ).filter(isVisible);

    for (const startNode of detailNodes) {
      let cur = startNode;
      while (cur) {
        addIfScrollable(cur);
        cur = cur.parentElement || cur.getRootNode?.()?.host || null;
      }
    }

    const commonScrollables = queryAllDeep(
      ".workspaceManager .active .scrollable, .oneWorkspace .active .scrollable, .slds-scrollable_y, . stageMain, .center-stage"
    ).filter(isVisible);
    for (const sc of commonScrollables) {
      addIfScrollable(sc);
    }

    addIfScrollable(document.scrollingElement || document.documentElement);
    return containers;
  };

  // Automatically scroll-probe the detail panel to force Salesforce to mount lazy bottom fields (like Student SMS ID), then restore scrollTop
  const autoScrollToLoadSmsId = async () => {
    let info = extractCustomerInfo();
    if (info.smsId) return info;

    const scrollables = getScrollableRecordContainers();
    if (scrollables.length === 0) return info;

    const savedPositions = scrollables.map((el) => ({
      el,
      top: el.scrollTop,
    }));

    try {
      // Step 1: scroll 60% down
      for (const { el } of savedPositions) {
        el.scrollTop = Math.round(el.scrollHeight * 0.6);
        el.dispatchEvent(new Event("scroll", { bubbles: true }));
      }
      await sleep(110);

      // Step 2: scroll 100% down to bottom of detail panel
      for (const { el } of savedPositions) {
        el.scrollTop = el.scrollHeight;
        el.dispatchEvent(new Event("scroll", { bubbles: true }));
      }

      // Poll up to 750ms for Salesforce LWC to mount the bottom fields
      const deadline = Date.now() + 750;
      while (Date.now() < deadline) {
        await sleep(75);
        info = extractCustomerInfo();
        if (info.smsId) break;
      }
    } catch {}

    // Always restore original scroll position immediately
    for (const { el, top } of savedPositions) {
      try {
        el.scrollTop = top;
        el.dispatchEvent(new Event("scroll", { bubbles: true }));
      } catch {}
    }

    return extractCustomerInfo();
  };

  // Find the Account Name lookup link on the Opportunity page
  const findAccountLookupLink = () => {
    const candidates = queryAllDeep(
      '[data-target-selection-name*="Opportunity.AccountId"] a, records-hoverable-link a[href*="/001"], records-hoverable-link a[href*="/Account/"], a.outputLookupLink.forceOutputLookup[data-recordid^="001"], a.forceOutputLookup[href*="/001"], a[href*="/lightning/r/Account/"]'
    ).filter(isVisible);
    return candidates[0] || null;
  };

  let activeAutoFetchPromise = null;

  const ensureCustomerInfoWithAutoHover = () => {
    if (activeAutoFetchPromise) return activeAutoFetchPromise;

    activeAutoFetchPromise = (async () => {
      try {
        // 1. Ensure bottom lazy fields (Student SMS ID) are mounted & read
        let info = await autoScrollToLoadSmsId();
        broadcastCustomerInfoUpdate(info);

        if (info.phone && info.email && info.smsId) {
          return info;
        }

        // 2. If Phone or Email is missing, auto-hover Account Name link
        const accountLink = findAccountLookupLink();
        if (!accountLink) return info;

        const rect = accountLink.getBoundingClientRect();
        const clientX = Math.round(rect.left + rect.width / 2);
        const clientY = Math.round(rect.top + rect.height / 2);
        const evtInit = {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: window,
          clientX,
          clientY,
        };

        const hoverWrapper = accountLink.closest(
          "records-hoverable-link, force-lookup, .outputLookupContainer"
        );
        const targets = [hoverWrapper, accountLink].filter(Boolean);

        for (const t of targets) {
          try {
            t.dispatchEvent(new PointerEvent("pointerover", evtInit));
            t.dispatchEvent(
              new PointerEvent("pointerenter", { ...evtInit, bubbles: false })
            );
            t.dispatchEvent(new MouseEvent("mouseover", evtInit));
            t.dispatchEvent(
              new MouseEvent("mouseenter", { ...evtInit, bubbles: false })
            );
            t.dispatchEvent(new MouseEvent("mousemove", evtInit));
          } catch {}
        }

        // Poll up to 2200ms for Salesforce to render .forceHighlightsPreviewStencil
        const deadline = Date.now() + 2200;
        while (Date.now() < deadline) {
          await sleep(85);
          info = extractCustomerInfo();
          if (info.phone || info.email) {
            broadcastCustomerInfoUpdate(info);
          }
          if (info.phone && info.email) break;
        }

        // Dismiss hover card cleanly AFTER data is captured
        for (const t of targets) {
          try {
            t.dispatchEvent(new PointerEvent("pointerout", evtInit));
            t.dispatchEvent(
              new PointerEvent("pointerleave", { ...evtInit, bubbles: false })
            );
            t.dispatchEvent(new MouseEvent("mouseout", evtInit));
            t.dispatchEvent(
              new MouseEvent("mouseleave", { ...evtInit, bubbles: false })
            );
          } catch {}
        }
        const closePreviewBtn = document.querySelector(
          ".uiPanel--preview button.closeBtn, .uiPanel--preview button[title='Close'], .forceHoverPrototype button.closeBtn"
        );
        if (closePreviewBtn && isVisible(closePreviewBtn)) {
          try {
            closePreviewBtn.click();
          } catch {}
        }
      } catch {}

      const finalInfo = extractCustomerInfo();
      broadcastCustomerInfoUpdate(finalInfo);
      return finalInfo;
    })().finally(() => {
      activeAutoFetchPromise = null;
    });

    return activeAutoFetchPromise;
  };

  window.__helpSeifExtractCustomerInfo = extractCustomerInfo;
  window.__helpSeifEnsureCustomerInfo = ensureCustomerInfoWithAutoHover;

  const copyTextToClipboard = async (text) => {
    const clean = String(text || "").trim();
    if (!clean) return false;
    try {
      const ta = document.createElement("textarea");
      ta.value = clean;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (ok) return true;
    } catch {}
    try {
      await navigator.clipboard.writeText(clean);
      return true;
    } catch {
      return false;
    }
  };

  // Copies each item separately into Windows Clipboard History (Win+V) in exact queue order:
  // 1st copied (bottom of Win+V): SMS ID + 2-letter suffix (e.g. "0061704516  SE")
  // 2nd copied (above ID):        Email
  // 3rd copied (above Email):     Phone
  // 4th copied (top of Win+V):    Name
  const copyCustomerQueueToClipboard = async (info, suffix, onProgress) => {
    const formattedId = formatSmsIdWithSuffix(info.smsId, suffix);
    const queue = [
      { label: "SMS ID", value: formattedId },
      { label: "Email", value: cleanText(info.email) },
      { label: "Phone", value: cleanText(info.phone) },
      { label: "Name", value: cleanText(info.name) },
    ].filter((item) => Boolean(item.value));

    if (queue.length === 0) return 0;

    let copiedCount = 0;
    for (let i = 0; i < queue.length; i++) {
      onProgress?.(i + 1, queue.length, queue[i].label);
      const ok = await copyTextToClipboard(queue[i].value);
      if (ok) copiedCount++;
      if (i < queue.length - 1) {
        await sleep(320);
      }
    }
    return copiedCount;
  };

  const applyDynamicFieldsToResource = (resource, flex3Value, wonField4Value) => {
    if (!resource || !Array.isArray(resource.interactions)) return resource;
    const normalizedName = String(resource.name || "").trim().toLowerCase();
    const cloned = JSON.parse(JSON.stringify(resource));

    const useFlex3 = typeof resource.useFlexField3 === "boolean"
      ? resource.useFlexField3
      : FLEX_FIELD_3_WORKFLOWS.has(normalizedName);
    const isWon = Boolean(resource.isWon) || normalizedName === "won";
    const useFlex4 = typeof resource.useFlexField4 === "boolean"
      ? resource.useFlexField4
      : isWon;

    if (useFlex3) {
      const chosenFlex3 = String(flex3Value ?? "").trim();
      const targetGroup =
        cloned.interactions.find(
          (step) =>
            step &&
            step.type === "MULTIPLE_FIELDS" &&
            Array.isArray(step.fields) &&
            step.fields.some((f) => /StageName/i.test(String(f?.key || "")))
        ) ||
        cloned.interactions.find(
          (step) =>
            step && step.type === "MULTIPLE_FIELDS" && Array.isArray(step.fields)
        );

      if (targetGroup && Array.isArray(targetGroup.fields)) {
        targetGroup.fields = targetGroup.fields.filter(
          (f) => !/Flexible_Field_3_Value/i.test(String(f?.key || ""))
        );
        if (chosenFlex3) {
          targetGroup.fields.push({
            key: FLEX_FIELD_3_SELECTOR,
            value: chosenFlex3,
            fieldType: "text",
            searchType: "cssSelector",
            id: "flex-field-3-dynamic",
          });
        }
      }
    }

    if (isWon) {
      for (const step of cloned.interactions) {
        if (step?.type === "CLICK" && /Close Date/i.test(String(step.key || ""))) {
          step.key =
            'button[title="Edit Stage"], button.test-id__inline-edit-trigger[title*="Stage"], [data-target-selection-name*="StageName"] button';
        }
        if (step?.type === "MULTIPLE_FIELDS" && Array.isArray(step.fields)) {
          step.fields = step.fields.filter(
            (f) =>
              !/Close[\s_-]?Date/i.test(String(f?.key || "")) &&
              f?.value !== "{{TODAY}}"
          );
        }
      }
    }

    if (useFlex4) {
      const chosenWon4 =
        String(wonField4Value || "CC").trim().toUpperCase() === "CS"
          ? "CS"
          : "CC";
      const targetGroup =
        cloned.interactions.find(
          (step) =>
            step &&
            step.type === "MULTIPLE_FIELDS" &&
            Array.isArray(step.fields) &&
            step.fields.some((f) => /StageName/i.test(String(f?.key || "")))
        ) ||
        cloned.interactions.find(
          (step) =>
            step && step.type === "MULTIPLE_FIELDS" && Array.isArray(step.fields)
        );

      if (targetGroup && Array.isArray(targetGroup.fields)) {
        targetGroup.fields = targetGroup.fields.filter(
          (f) =>
            !/Flexible_Field_4_Value/i.test(String(f?.key || "")) &&
            !/Close[\s_-]?Date/i.test(String(f?.key || "")) &&
            f?.value !== "{{TODAY}}"
        );
        targetGroup.fields.push({
          key: FLEX_FIELD_4_SELECTOR,
          value: chosenWon4,
          fieldType: "text",
          searchType: "cssSelector",
          id: "flex-field-4-won-dynamic",
        });
      }
    }

    return cloned;
  };

  const executeWorkflowByResource = async (resource) => {
    if (!resource) return;
    window.__helpSeifAborted = false;
    const storage = await chrome.storage.local.get([
      " delayTime",
      FLEX_FIELD_3_KEY,
      WON_FIELD_4_KEY,
    ]);
    const delayTime = Number(storage[" delayTime"] ?? 100);
    const flex3Value = String(storage[FLEX_FIELD_3_KEY] ?? "");
    const wonField4Value = String(storage[WON_FIELD_4_KEY] || "CC");
    const prepared = applyDynamicFieldsToResource(
      resource,
      flex3Value,
      wonField4Value
    );
    if (typeof window.__helpSeifRunParser === "function") {
      await window.__helpSeifRunParser(prepared, delayTime);
    }
  };

  // Listen for popup requests
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.name === "getCustomerInfo") {
        if (!isLicensedGlobal) {
          sendResponse({ ok: false, error: "License required" });
          return false;
        }
        (async () => {
          try {
            const info = msg.autoHover
              ? await ensureCustomerInfoWithAutoHover()
              : extractCustomerInfo();
            sendResponse({ ok: true, data: info });
          } catch (err) {
            sendResponse({ ok: false, error: String(err) });
          }
        })();
        return true;
      }
      if (msg?.name === "setFloatingBarEnabled") {
        setFloatingBarVisibility(Boolean(msg.enabled));
        sendResponse({ ok: true });
        return true;
      }
    });
  }

  // Floating Bar UI
  let hostEl = null;
  let shadow = null;
  let currentCustomerInfo = { name: "", phone: "", email: "", smsId: "" };
  let currentSmsSuffix = "SE";
  let isBarEnabledGlobal = true;
  let isLicensedGlobal = false;

  const setFloatingBarVisibility = (enabled) => {
    isBarEnabledGlobal = Boolean(enabled);
    if (!hostEl && isBarEnabledGlobal && isLicensedGlobal && isSalesforcePage()) {
      initFloatingBar();
      return;
    }
    if (hostEl) {
      hostEl.style.display = (isBarEnabledGlobal && isLicensedGlobal) ? "block" : "none";
    }
  };

  const getButtonTheme = (name) => {
    const n = String(name || "").toLowerCase();
    if (n.includes("won")) return "btn-won";
    if (n.includes("not interested")) return "btn-danger";
    if (n.includes("follow up")) return "btn-followup";
    if (n.includes("sent link")) return "btn-sentlink";
    if (n.includes("no answer")) return "btn-noanswer";
    if (n.includes("will call")) return "btn-callback";
    if (n.includes("payment")) return "btn-payment";
    if (n.includes("crm")) return "btn-crm";
    return "btn-neutral";
  };

  const initFloatingBar = async () => {
    if (!isSalesforcePage() || document.getElementById("help-seif-floating-host")) {
      return;
    }

    const state = await chrome.storage.local.get([
      FLOAT_ENABLED_KEY,
      FLOAT_COLLAPSED_KEY,
      FLOAT_TOP_KEY,
      FLOAT_LEFT_KEY,
      SPEED_STORAGE_KEY,
      FLEX_OPTIONS_KEY,
      FLEX_FIELD_3_KEY,
      WON_FIELD_4_KEY,
      SMS_ID_SUFFIX_KEY,
      TARGET_OWNER_KEY,
      FLOAT_SEC_CUST_KEY,
      FLOAT_SEC_CTRL_KEY,
      FLOAT_SEC_WF_KEY,
      FLOAT_SEC_AI_KEY,
      CALL_SUMMARY_STATE_KEY,
      CALL_SUMMARY_ENABLED_KEY,
      CALL_HISTORY_KEY,
      ORDER_KEY,
      COUNTRIES_KEY,
      SELECTED_COUNTRY_KEY,
      ORDER_BY_COUNTRY_KEY,
      FLOAT_THEME_KEY,
      "qfePauseBeforeSave",
      "qfeLicense",
      "resources",
    ]);

    let isLightTheme = state[FLOAT_THEME_KEY] === "light";
    let isReviewMode = Boolean(state.qfePauseBeforeSave);
    let isLicensed = state.qfeLicense?.status === "active";
    isLicensedGlobal = isLicensed;
    const checkAiAllowed = (lic) =>
      Boolean(lic && lic.status === "active" && (lic.plan === "OWNER" || lic.aiEnabled === true));
    let isAiAllowed = checkAiAllowed(state.qfeLicense);

    const isEnabled = state[FLOAT_ENABLED_KEY] !== false;
    isBarEnabledGlobal = isEnabled;
    let isCollapsed = Boolean(state[FLOAT_COLLAPSED_KEY]);
    const savedTop = Number(state[FLOAT_TOP_KEY]) || 110;
    const rawSavedLeft = state[FLOAT_LEFT_KEY];
    const hasSavedLeft = rawSavedLeft !== undefined && rawSavedLeft !== null && !Number.isNaN(Number(rawSavedLeft));
    const clampedLeft = hasSavedLeft
      ? Math.max(10, Math.min(window.innerWidth - 120, Number(rawSavedLeft)))
      : null;
    currentSmsSuffix =
      state[SMS_ID_SUFFIX_KEY] !== undefined
        ? String(state[SMS_ID_SUFFIX_KEY])
        : "SE";
    let currentTargetOwner =
      state[TARGET_OWNER_KEY] !== undefined
        ? String(state[TARGET_OWNER_KEY])
        : "Seif Ezz Eldin";
    let secCustCollapsed = Boolean(state[FLOAT_SEC_CUST_KEY]);
    let secCtrlCollapsed = Boolean(state[FLOAT_SEC_CTRL_KEY]);
    let secWfCollapsed = Boolean(state[FLOAT_SEC_WF_KEY]);
    const getLocal8PmBoundary = () => {
      const now = Date.now();
      const d = new Date(now);
      const today8Pm = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 20, 0, 0, 0).getTime();
      if (now >= today8Pm) return today8Pm;
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 20, 0, 0, 0).getTime();
    };
    const filterTodayCalls = (arr) => {
      if (!Array.isArray(arr)) return [];
      const b = getLocal8PmBoundary();
      return arr.filter((item) => Number(item?.endedAt || item?.startedAt || 0) >= b);
    };

    let secAiCollapsed = state[FLOAT_SEC_AI_KEY] !== undefined ? Boolean(state[FLOAT_SEC_AI_KEY]) : false;
    let callAiEnabled = state[CALL_SUMMARY_ENABLED_KEY] !== false;
    let callAiState = state[CALL_SUMMARY_STATE_KEY] || { status: "idle" };
    let callHistory = filterTodayCalls(state[CALL_HISTORY_KEY]);
    let selectedCallId = null;
    let currentFlex3Options =
      Array.isArray(state[FLEX_OPTIONS_KEY]) && state[FLEX_OPTIONS_KEY].length
        ? state[FLEX_OPTIONS_KEY].map((v) => String(v || "").trim()).filter(Boolean)
        : [...DEFAULT_FLEX_3_OPTIONS];
    let currentFlex3Value =
      state[FLEX_FIELD_3_KEY] !== undefined && String(state[FLEX_FIELD_3_KEY]).trim()
        ? String(state[FLEX_FIELD_3_KEY]).trim()
        : (currentFlex3Options[0] || "LED");
    let currentWonField4Value =
      String(state[WON_FIELD_4_KEY] || "CC").trim().toUpperCase() === "CS" ? "CS" : "CC";

    hostEl = document.createElement("div");
    hostEl.id = "help-seif-floating-host";
    hostEl.style.cssText = `
      position: fixed;
      top: ${Math.max(12, Math.min(window.innerHeight - 80, savedTop))}px;
      ${clampedLeft !== null ? `left: ${clampedLeft}px; right: auto;` : "right: 12px;"}
      z-index: 2147483646;
      display: ${isEnabled && isLicensed ? "block" : "none"};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    `;

    shadow = hostEl.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; }
        .hs-wrap {
          color: #f8fafc;
          user-select: none;
          font-size: 12px;
        }
        .hs-pill {
          display: none;
          align-items: center;
          gap: 6px;
          background: rgba(6, 9, 19, 0.97);
          border: 1px solid rgba(99, 102, 241, 0.45);
          border-radius: 999px;
          padding: 5px 8px 5px 11px;
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.65);
          backdrop-filter: blur(10px);
        }
        .hs-wrap.collapsed .hs-pill { display: inline-flex; }
        .hs-wrap.collapsed .hs-panel { display: none; }
        .hs-pill-expand {
          all: unset;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-weight: 700;
          font-size: 11.5px;
          color: #e2e8f0;
          padding-right: 4px;
        }
        .hs-pill-expand:hover { color: #a5b4fc; }
        .hs-pill-copy {
          all: unset;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: rgba(16, 185, 129, 0.2);
          border: 1px solid rgba(16, 185, 129, 0.45);
          color: #6ee7b7;
          font-size: 10.5px;
          font-weight: 700;
          padding: 3px 9px;
          border-radius: 999px;
          transition: all 0.14s ease;
        }
        .hs-pill-copy:hover {
          background: rgba(16, 185, 129, 0.32);
          color: #ecfdf5;
        }
        .hs-panel {
          width: 266px;
          background: rgba(6, 9, 19, 0.97);
          border: 1px solid rgba(148, 163, 184, 0.16);
          border-radius: 11px;
          box-shadow: 0 16px 38px rgba(0, 0, 0, 0.72);
          backdrop-filter: blur(12px);
          overflow: hidden;
        }
        .hs-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6px 8px;
          background: linear-gradient(90deg, rgba(13, 18, 32, 0.98), rgba(7, 10, 20, 0.98));
          border-bottom: 1px solid rgba(148, 163, 184, 0.12);
          cursor: grab;
        }
        .hs-header:active { cursor: grabbing; }
        .hs-brand {
          display: flex;
          align-items: center;
          gap: 5px;
          font-weight: 700;
          font-size: 11.5px;
          color: #f8fafc;
          cursor: pointer;
          padding: 2px 4px;
          border-radius: 5px;
          transition: opacity 0.12s ease;
        }
        .hs-brand:hover { opacity: 0.85; }
        .hs-header-actions {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .hs-icon-btn {
          all: unset;
          cursor: pointer;
          padding: 2px 6px;
          border-radius: 5px;
          font-size: 10px;
          font-weight: 700;
          background: rgba(23, 31, 48, 0.85);
          color: #cbd5e1;
          border: 1px solid rgba(148, 163, 184, 0.16);
          transition: all 0.12s ease;
        }
        .hs-icon-btn:hover {
          background: rgba(38, 49, 71, 0.95);
          color: #fff;
        }
        .hs-stop-btn {
          background: rgba(239, 68, 68, 0.18);
          color: #fca5a5;
          border-color: rgba(239, 68, 68, 0.4);
        }
        .hs-stop-btn:hover {
          background: rgba(239, 68, 68, 0.35);
          color: #fff;
        }
        .hs-body {
          padding: 6px;
          display: flex;
          flex-direction: column;
          gap: 6px;
          max-height: calc(100vh - 90px);
          overflow-y: auto;
        }
        .hs-card {
          background: rgba(12, 17, 30, 0.82);
          border: 1px solid rgba(148, 163, 184, 0.14);
          border-radius: 7px;
          padding: 5px 6px;
        }
        .hs-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 4px;
        }
        .hs-sec-toggle {
          all: unset;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 10px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #94a3b8;
          padding: 1px 2px;
        }
        .hs-sec-toggle:hover { color: #f8fafc; }
        .hs-sec-arrow {
          display: inline-block;
          font-size: 9px;
          transition: transform 0.15s ease;
        }
        .hs-card.sec-collapsed .hs-sec-arrow {
          transform: rotate(-90deg);
        }
        .hs-card-body {
          margin-top: 5px;
        }
        .hs-card.sec-collapsed .hs-card-body {
          display: none;
        }
        .hs-card-btns {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .hs-suffix-wrap {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          background: rgba(6, 9, 19, 0.92);
          border: 1px solid rgba(148, 163, 184, 0.22);
          border-radius: 4px;
          padding: 1px 4px;
        }
        .hs-suffix-lbl {
          font-size: 9px;
          font-weight: 700;
          color: #94a3b8;
        }
        .hs-suffix-input {
          width: 26px;
          background: transparent;
          border: none;
          color: #6ee7b7;
          font-size: 10px;
          font-weight: 800;
          text-align: center;
          text-transform: uppercase;
          outline: none;
          padding: 0;
        }
        .hs-copy-all-btn {
          all: unset;
          cursor: pointer;
          background: linear-gradient(135deg, #10b981, #059669);
          color: #ffffff;
          font-size: 10px;
          font-weight: 700;
          padding: 2px 6px;
          border-radius: 4px;
          box-shadow: 0 1px 4px rgba(16, 185, 129, 0.3);
          transition: opacity 0.12s ease;
          white-space: nowrap;
        }
        .hs-copy-all-btn:hover { opacity: 0.92; }
        .hs-refresh-btn {
          all: unset;
          cursor: pointer;
          color: #94a3b8;
          font-size: 11px;
          padding: 1px 4px;
          border-radius: 4px;
        }
        .hs-refresh-btn:hover {
          color: #f8fafc;
          background: rgba(255, 255, 255, 0.08);
        }
        .hs-info-rows {
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .hs-info-row {
          all: unset;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          padding: 2.5px 5px;
          border-radius: 4px;
          background: rgba(6, 9, 19, 0.72);
          border: 1px solid transparent;
          transition: all 0.12s ease;
        }
        .hs-info-row:hover {
          border-color: rgba(99, 102, 241, 0.45);
          background: rgba(17, 24, 39, 0.95);
        }
        .hs-info-lbl {
          font-size: 9.5px;
          font-weight: 600;
          color: #94a3b8;
          flex-shrink: 0;
          width: 42px;
        }
        .hs-info-val {
          font-size: 10.5px;
          font-weight: 600;
          color: #e2e8f0;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          flex: 1;
          text-align: right;
        }
        .hs-info-val.empty {
          color: #64748b;
          font-weight: 400;
          font-style: italic;
        }
        .hs-controls-row {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .hs-ctrl-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }
        .hs-ctrl-lbl {
          font-size: 10px;
          font-weight: 600;
          color: #cbd5e1;
          white-space: nowrap;
        }
        .hs-select, .hs-text-input {
          flex: 1;
          min-width: 0;
          background: rgba(15, 23, 42, 0.85);
          color: #f8fafc;
          border: 1px solid rgba(148, 163, 184, 0.3);
          border-radius: 4px;
          padding: 2.5px 5px;
          font-size: 10px;
          outline: none;
        }
        .hs-text-input:focus, .hs-select:focus {
          border-color: #10b981;
        }
        .hs-seg {
          display: inline-flex;
          background: rgba(6, 9, 19, 0.92);
          border: 1px solid rgba(148, 163, 184, 0.22);
          border-radius: 4px;
          padding: 1px;
          gap: 2px;
        }
        .hs-seg-btn {
          all: unset;
          cursor: pointer;
          padding: 1.5px 9px;
          border-radius: 3px;
          font-size: 10px;
          font-weight: 700;
          color: #94a3b8;
          transition: all 0.12s ease;
        }
        .hs-seg-btn.active {
          background: #10b981;
          color: #ffffff;
        }
        .hs-wf-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 4px;
        }
        .hs-wf-btn {
          all: unset;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 5px 5px;
          border-radius: 5px;
          font-size: 10.5px;
          font-weight: 700;
          line-height: 1.15;
          border: 1px solid rgba(148, 163, 184, 0.22);
          background: rgba(30, 41, 59, 0.85);
          color: #f1f5f9;
          transition: transform 0.08s ease, background 0.12s ease, border-color 0.12s ease;
        }
        .hs-wf-btn:hover {
          transform: translateY(-1px);
          border-color: rgba(165, 180, 252, 0.55);
          background: rgba(51, 65, 85, 0.95);
        }
        .hs-wf-btn:active { transform: translateY(0); }
        .hs-wf-btn.btn-won {
          background: linear-gradient(135deg, rgba(16, 185, 129, 0.25), rgba(5, 150, 105, 0.35));
          border-color: rgba(16, 185, 129, 0.55);
          color: #6ee7b7;
        }
        .hs-wf-btn.btn-won:hover {
          background: linear-gradient(135deg, rgba(16, 185, 129, 0.42), rgba(5, 150, 105, 0.52));
          color: #ecfdf5;
        }
        .hs-wf-btn.btn-followup {
          background: rgba(59, 130, 246, 0.22);
          border-color: rgba(96, 165, 250, 0.48);
          color: #bfdbfe;
        }
        .hs-wf-btn.btn-followup:hover {
          background: rgba(59, 130, 246, 0.36);
          color: #fff;
        }
        .hs-wf-btn.btn-sentlink {
          background: rgba(99, 102, 241, 0.24);
          border-color: rgba(129, 140, 248, 0.5);
          color: #c7d2fe;
        }
        .hs-wf-btn.btn-sentlink:hover {
          background: rgba(99, 102, 241, 0.4);
          color: #fff;
        }
        .hs-wf-btn.btn-noanswer {
          background: rgba(245, 158, 11, 0.2);
          border-color: rgba(251, 191, 36, 0.45);
          color: #fde68a;
        }
        .hs-wf-btn.btn-noanswer:hover {
          background: rgba(245, 158, 11, 0.34);
          color: #fff;
        }
        .hs-wf-btn.btn-callback {
          background: rgba(20, 184, 166, 0.22);
          border-color: rgba(45, 212, 191, 0.45);
          color: #99f6e4;
        }
        .hs-wf-btn.btn-callback:hover {
          background: rgba(20, 184, 166, 0.36);
          color: #fff;
        }
        .hs-wf-btn.btn-danger {
          background: rgba(239, 68, 68, 0.2);
          border-color: rgba(248, 113, 113, 0.45);
          color: #fca5a5;
        }
        .hs-wf-btn.btn-danger:hover {
          background: rgba(239, 68, 68, 0.34);
          color: #fff;
        }
        .hs-wf-btn.btn-payment {
          background: rgba(168, 85, 247, 0.22);
          border-color: rgba(192, 132, 252, 0.48);
          color: #e9d5ff;
        }
        .hs-wf-btn.btn-payment:hover {
          background: rgba(168, 85, 247, 0.36);
          color: #fff;
        }
        .hs-wf-btn.btn-crm {
          background: rgba(14, 165, 233, 0.2);
          border-color: rgba(56, 189, 248, 0.45);
          color: #bae6fd;
        }
        .hs-wf-btn.btn-crm:hover {
          background: rgba(14, 165, 233, 0.34);
          color: #fff;
        }
        .hs-wf-btn.is-running {
          outline: 2px solid #38bdf8;
          box-shadow: 0 0 12px rgba(56, 189, 248, 0.55);
          animation: hsPulse 1s ease-in-out infinite;
        }
        .hs-wf-btn.is-done {
          outline: 2px solid #22c55e;
          box-shadow: 0 0 10px rgba(34, 197, 94, 0.45);
        }
        @keyframes hsPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.03); }
        }
        .hs-review-btn {
          width: 100%;
          margin-top: 6px;
          padding: 5px 8px;
          border-radius: 7px;
          border: 1px solid rgba(148, 163, 184, 0.3);
          background: rgba(30, 41, 59, 0.7);
          color: #cbd5e1;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: space-between;
          transition: all 0.15s ease;
        }
        .hs-review-btn.is-active {
          background: rgba(245, 158, 11, 0.22);
          border-color: rgba(245, 158, 11, 0.65);
          color: #fde68a;
        }
        .hs-wrap.theme-light .hs-panel,
        .hs-wrap.theme-light .hs-pill {
          background: #FFFFFF;
          color: #17231D;
          border-color: #D5E9DE;
          box-shadow: 0 6px 20px rgba(18, 103, 71, 0.14);
        }
        .hs-wrap.theme-light .hs-pill-expand {
          color: #17231D;
        }
        .hs-wrap.theme-light .hs-pill-expand:hover {
          color: #126747;
        }
        .hs-wrap.theme-light .hs-pill-copy {
          background: #126747;
          border-color: #126747;
          color: #FFFFFF;
        }
        .hs-wrap.theme-light .hs-pill-copy:hover {
          background: #0d5037;
          border-color: #0d5037;
          color: #FFFFFF;
        }
        .hs-wrap.theme-light .hs-header {
          background: #FFFFFF;
          border-bottom-color: #E3EBE6;
        }
        .hs-wrap.theme-light .hs-brand {
          color: #17231D;
        }
        .hs-wrap.theme-light .hs-card {
          background: #FFFFFF;
          border-color: #E3EBE6;
          box-shadow: 0 1px 4px rgba(18, 103, 71, 0.04);
        }
        .hs-wrap.theme-light .hs-sec-toggle {
          color: #17231D;
        }
        .hs-wrap.theme-light .hs-ctrl-lbl {
          color: #4b5b52;
        }
        .hs-wrap.theme-light .hs-select,
        .hs-wrap.theme-light .hs-text-input,
        .hs-wrap.theme-light .hs-seg,
        .hs-wrap.theme-light .hs-info-row {
          background: #F8FAF9;
          color: #17231D;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-info-val {
          color: #17231D;
        }
        .hs-flex3-wrap {
          display: flex;
          align-items: center;
          gap: 5px;
        }
        .hs-flex3-lbl {
          font-size: 9.5px;
          font-weight: 800;
          letter-spacing: 0.04em;
          color: #94a3b8;
          text-transform: uppercase;
          flex-shrink: 0;
        }
        .hs-flex3-pills {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
          flex: 1;
        }
        .hs-flex3-btn {
          all: unset;
          cursor: pointer;
          flex: 1;
          min-width: 44px;
          text-align: center;
          padding: 4px 7px;
          border-radius: 6px;
          font-size: 10.5px;
          font-weight: 700;
          background: rgba(6, 9, 19, 0.85);
          color: #94a3b8;
          border: 1px solid rgba(148, 163, 184, 0.18);
          transition: all 0.14s ease;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .hs-flex3-btn:hover {
          color: #f8fafc;
          border-color: rgba(16, 185, 129, 0.45);
        }
        .hs-flex3-btn.active {
          background: rgba(16, 185, 129, 0.22);
          color: #6ee7b7;
          border-color: #10b981;
          box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.25);
        }
        .hs-flex-sep {
          width: 1px;
          height: 16px;
          background: rgba(148, 163, 184, 0.2);
          flex-shrink: 0;
        }
        .hs-won-seg {
          display: inline-flex;
          background: rgba(6, 9, 19, 0.85);
          border: 1px solid rgba(148, 163, 184, 0.2);
          border-radius: 6px;
          padding: 1.5px;
          gap: 1px;
          flex-shrink: 0;
        }
        .hs-won-btn {
          all: unset;
          cursor: pointer;
          padding: 2.5px 6px;
          border-radius: 4.5px;
          font-size: 9.5px;
          font-weight: 800;
          color: #94a3b8;
          transition: all 0.12s ease;
        }
        .hs-won-btn:hover {
          color: #f8fafc;
        }
        .hs-won-btn.active {
          background: #10b981;
          color: #042f2e;
        }
        .hs-wrap.theme-light .hs-flex-sep {
          background: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-won-seg {
          background: #F8FAF9;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-won-btn {
          color: #4b5b52;
        }
        .hs-wrap.theme-light .hs-won-btn.active {
          background: #126747;
          color: #FFFFFF;
        }
        .hs-wrap.theme-light .hs-flex3-lbl {
          color: #4b5b52;
        }
        .hs-wrap.theme-light .hs-flex3-btn {
          background: #F8FAF9;
          color: #4b5b52;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-flex3-btn:hover {
          color: #126747;
          border-color: #10b981;
        }
        .hs-wrap.theme-light .hs-flex3-btn.active {
          background: #10b981;
          color: #FFFFFF;
          border-color: #059669;
          box-shadow: 0 1px 4px rgba(16, 185, 129, 0.28);
        }
        .hs-wrap.theme-light .hs-suffix-wrap {
          background: #E8F5EE;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-suffix-input {
          color: #126747;
        }
        .hs-wrap.theme-light .hs-refresh-btn {
          background: #F8FAF9;
          color: #17231D;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-icon-btn,
        .hs-wrap.theme-light .hs-review-btn {
          background: #FFFFFF;
          color: #17231D;
          border-color: #E3EBE6;
        }
        .hs-wrap.theme-light .hs-icon-btn:hover,
        .hs-wrap.theme-light .hs-review-btn:hover {
          background: #E8F5EE;
          border-color: #126747;
        }
        .hs-wrap.theme-light .hs-stop-btn {
          background: #fff5f5;
          color: #c53030;
          border-color: #feb2b2;
        }
        .hs-wrap.theme-light .hs-review-btn.is-active {
          background: #fef3c7;
          color: #92400e;
          border-color: #f59e0b;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-neutral {
          background: #F8FAF9;
          color: #17231D;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-won {
          background: #ECFDF5;
          border-color: #6EE7B7;
          color: #065F46;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-won:hover { background: #D1FAE5; }
        .hs-wrap.theme-light .hs-wf-btn.btn-followup {
          background: #EFF6FF;
          border-color: #93C5FD;
          color: #1E40AF;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-followup:hover { background: #DBEAFE; }
        .hs-wrap.theme-light .hs-wf-btn.btn-sentlink {
          background: #EEF2FF;
          border-color: #A5B4FC;
          color: #3730A3;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-sentlink:hover { background: #E0E7FF; }
        .hs-wrap.theme-light .hs-wf-btn.btn-noanswer {
          background: #FFFBEB;
          border-color: #FCD34D;
          color: #92400E;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-noanswer:hover { background: #FEF3C7; }
        .hs-wrap.theme-light .hs-wf-btn.btn-callback {
          background: #F0FDFA;
          border-color: #5EEAD4;
          color: #115E59;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-callback:hover { background: #CCFBF1; }
        .hs-wrap.theme-light .hs-wf-btn.btn-danger {
          background: #FEF2F2;
          border-color: #FCA5A5;
          color: #991B1B;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-danger:hover { background: #FEE2E2; }
        .hs-wrap.theme-light .hs-wf-btn.btn-payment {
          background: #FAF5FF;
          border-color: #D8B4FE;
          color: #6B21A8;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-payment:hover { background: #F3E8FF; }
        .hs-wrap.theme-light .hs-wf-btn.btn-crm {
          background: #F0F9FF;
          border-color: #7DD3FC;
          color: #075985;
        }
        .hs-wrap.theme-light .hs-wf-btn.btn-crm:hover { background: #E0F2FE; }
        .hs-country-badge {
          all: unset;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 3px;
          font-size: 9.5px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 999px;
          background: rgba(16, 185, 129, 0.16);
          border: 1px solid rgba(16, 185, 129, 0.38);
          color: #6ee7b7;
          letter-spacing: 0.03em;
          transition: all 0.14s ease;
        }
        .hs-country-badge:hover {
          background: rgba(16, 185, 129, 0.28);
          border-color: #10b981;
          color: #ecfdf5;
        }
        .hs-wrap.theme-light .hs-country-badge {
          background: #E8F5EE;
          border-color: #B7E4CC;
          color: #126747;
        }
        .hs-wrap.theme-light .hs-country-badge:hover {
          background: #126747;
          border-color: #126747;
          color: #FFFFFF;
        }
        .hs-wf-empty {
          grid-column: 1 / -1;
          padding: 10px 8px;
          border-radius: 6px;
          border: 1px dashed rgba(148, 163, 184, 0.3);
          color: #94a3b8;
          font-size: 10.5px;
          text-align: center;
          line-height: 1.4;
        }
        .hs-wrap.theme-light .hs-wf-empty {
          border-color: #D5E9DE;
          color: #4b5b52;
          background: #F8FAF9;
        }
        .hs-ai-head-right {
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .hs-ai-status {
          font-size: 9px;
          font-weight: 800;
          padding: 1.5px 6px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.16);
          color: #94a3b8;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .hs-ai-status.is-rec {
          background: rgba(239, 68, 68, 0.22);
          color: #fca5a5;
          border: 1px solid rgba(239, 68, 68, 0.45);
          animation: hsPulse 1.1s ease-in-out infinite;
        }
        .hs-ai-status.is-proc {
          background: rgba(56, 189, 248, 0.2);
          color: #7dd3fc;
          border: 1px solid rgba(56, 189, 248, 0.4);
        }
        .hs-ai-status.is-ready {
          background: rgba(16, 185, 129, 0.2);
          color: #6ee7b7;
          border: 1px solid rgba(16, 185, 129, 0.45);
        }
        .hs-ai-status.is-err {
          background: rgba(239, 68, 68, 0.18);
          color: #fca5a5;
          border: 1px solid rgba(239, 68, 68, 0.4);
        }
        .hs-ai-toggle {
          all: unset;
          cursor: pointer;
          font-size: 9px;
          font-weight: 800;
          padding: 1.5px 6px;
          border-radius: 4px;
          border: 1px solid rgba(148, 163, 184, 0.25);
          background: rgba(15, 23, 42, 0.85);
          color: #94a3b8;
        }
        .hs-ai-toggle.is-on {
          background: rgba(16, 185, 129, 0.22);
          border-color: rgba(16, 185, 129, 0.5);
          color: #6ee7b7;
        }
        .hs-ai-body {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .hs-ai-box {
          background: rgba(6, 9, 19, 0.72);
          border: 1px solid rgba(148, 163, 184, 0.18);
          border-radius: 6px;
          padding: 5px 6px;
        }
        .hs-ai-box-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 4px;
          margin-bottom: 3px;
        }
        .hs-ai-box-lbl {
          font-size: 9.5px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: #a5b4fc;
        }
        .hs-ai-actions {
          display: inline-flex;
          align-items: center;
          gap: 3px;
        }
        .hs-ai-btn {
          all: unset;
          cursor: pointer;
          font-size: 9.5px;
          font-weight: 700;
          padding: 1.5px 5px;
          border-radius: 4px;
          background: rgba(30, 41, 59, 0.9);
          border: 1px solid rgba(148, 163, 184, 0.24);
          color: #e2e8f0;
          transition: all 0.12s ease;
        }
        .hs-ai-btn:hover {
          border-color: #10b981;
          color: #6ee7b7;
        }
        .hs-ai-btn.is-primary {
          background: rgba(16, 185, 129, 0.22);
          border-color: rgba(16, 185, 129, 0.45);
          color: #6ee7b7;
        }
        .hs-ai-text {
          font-size: 10.5px;
          line-height: 1.38;
          color: #e2e8f0;
          user-select: text;
          max-height: 76px;
          overflow-y: auto;
          white-space: pre-wrap;
          word-break: break-word;
        }
        .hs-ai-note {
          font-size: 10.5px;
          line-height: 1.35;
          color: #94a3b8;
          padding: 3px 2px;
        }
        .hs-ai-note.is-err {
          color: #fca5a5;
        }
        .hs-wrap.theme-light .hs-ai-note {
          color: #4b5b52;
        }
        .hs-wrap.theme-light .hs-ai-note.is-err {
          color: #b91c1c;
        }
        .hs-wrap.theme-light .hs-ai-status.is-proc {
          background: #E0F2FE;
          color: #0369A1;
          border-color: #7DD3FC;
        }
        .hs-ai-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 9.5px;
          color: #94a3b8;
        }
        .hs-ai-transcript summary {
          cursor: pointer;
          font-size: 9.5px;
          font-weight: 700;
          color: #94a3b8;
        }
        .hs-ai-transcript-body {
          margin-top: 4px;
          font-size: 10px;
          line-height: 1.35;
          color: #cbd5e1;
          user-select: text;
          max-height: 68px;
          overflow-y: auto;
          white-space: pre-wrap;
          background: rgba(6, 9, 19, 0.65);
          border-radius: 5px;
          padding: 4px 6px;
        }
        .hs-wrap.theme-light .hs-ai-box {
          background: #F8FAF9;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-ai-box-lbl {
          color: #126747;
        }
        .hs-wrap.theme-light .hs-ai-text {
          color: #17231D;
        }
        .hs-wrap.theme-light .hs-ai-btn {
          background: #FFFFFF;
          border-color: #D5E9DE;
          color: #17231D;
        }
        .hs-wrap.theme-light .hs-ai-btn.is-primary {
          background: #E8F5EE;
          border-color: #126747;
          color: #126747;
        }
        .hs-wrap.theme-light .hs-ai-toggle {
          background: #F8FAF9;
          border-color: #D5E9DE;
          color: #4b5b52;
        }
        .hs-wrap.theme-light .hs-ai-toggle.is-on {
          background: #E8F5EE;
          border-color: #126747;
          color: #126747;
        }
        .hs-wrap.theme-light .hs-ai-status.is-ready {
          background: #E8F5EE;
          color: #126747;
          border-color: #6EE7B7;
        }
        .hs-wrap.theme-light .hs-ai-status.is-rec {
          background: #FEE2E2;
          color: #B91C1C;
          border-color: #FCA5A5;
        }
        .hs-wrap.theme-light .hs-ai-status.is-err {
          background: #FEF2F2;
          color: #B91C1C;
          border-color: #FCA5A5;
        }
        .hs-wrap.theme-light .hs-ai-transcript-body {
          background: #F8FAF9;
          color: #17231D;
          border: 1px solid #E3EBE6;
        }
        .hs-ai-caller {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          padding: 4px 6px;
          border-radius: 5px;
          background: rgba(15, 23, 42, 0.72);
          border: 1px solid rgba(148, 163, 184, 0.16);
          font-size: 10px;
          color: #e2e8f0;
        }
        .hs-ai-caller-name {
          font-weight: 700;
          color: #6ee7b7;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .hs-ai-caller-phone {
          font-weight: 600;
          color: #cbd5e1;
          white-space: nowrap;
        }
        .hs-ai-history {
          margin-top: 2px;
        }
        .hs-ai-history > summary {
          cursor: pointer;
          font-size: 9.5px;
          font-weight: 700;
          color: #94a3b8;
          user-select: none;
        }
        .hs-ai-hist-list {
          margin-top: 4px;
          display: flex;
          flex-direction: column;
          gap: 3px;
          max-height: 118px;
          overflow-y: auto;
        }
        .hs-ai-hist-item {
          all: unset;
          box-sizing: border-box;
          display: block;
          width: 100%;
          cursor: pointer;
          padding: 4px 6px;
          border-radius: 5px;
          background: rgba(6, 9, 19, 0.72);
          border: 1px solid rgba(148, 163, 184, 0.16);
          transition: border-color 0.12s ease, background 0.12s ease;
        }
        .hs-ai-hist-item:hover {
          border-color: rgba(16, 185, 129, 0.5);
        }
        .hs-ai-hist-item.is-selected {
          border-color: #10b981;
          background: rgba(16, 185, 129, 0.14);
        }
        .hs-ai-hist-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 10px;
          font-weight: 700;
          color: #e2e8f0;
        }
        .hs-ai-hist-sub {
          font-size: 9px;
          color: #94a3b8;
          margin-top: 1px;
        }
        .hs-ai-hist-brief {
          font-size: 9.5px;
          color: #cbd5e1;
          margin-top: 2px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .hs-wrap.theme-light .hs-ai-hist-brief {
          color: #334155;
        }
        .hs-wrap.theme-light .hs-ai-caller {
          background: #F8FAF9;
          border-color: #D5E9DE;
          color: #17231D;
        }
        .hs-wrap.theme-light .hs-ai-caller-name {
          color: #126747;
        }
        .hs-wrap.theme-light .hs-ai-caller-phone {
          color: #4b5b52;
        }
        .hs-wrap.theme-light .hs-ai-hist-item {
          background: #F8FAF9;
          border-color: #D5E9DE;
        }
        .hs-wrap.theme-light .hs-ai-hist-item.is-selected {
          background: #E8F5EE;
          border-color: #126747;
        }
        .hs-wrap.theme-light .hs-ai-hist-top {
          color: #17231D;
        }
        .hs-wrap.theme-light .hs-ai-hist-sub {
          color: #4b5b52;
        }
      </style>
      <div class="hs-wrap ${isCollapsed ? "collapsed" : ""} ${isLightTheme ? "theme-light" : ""}" id="hs-wrap">
        <div class="hs-pill" id="hs-pill">
          <button class="hs-pill-expand" id="hs-expand-btn" title="Expand SalesSnap Quick Bar">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="#10b981" aria-hidden="true"><path d="M13 2L3 14h8l-2 8 10-12h-8l2-8z"/></svg>
            <span>SalesSnap</span>
          </button>
          <button class="hs-pill-copy" id="hs-pill-copy-btn" title="Copy Name, Phone, Email & SMS ID separately to Clipboard Queue">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            <span>Copy</span>
          </button>
        </div>

        <div class="hs-panel">
          <div class="hs-header" id="hs-drag-handle" title="Drag to move anywhere">
            <div class="hs-brand" id="hs-brand-collapse" title="Click to minimize to side pill">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="#10b981" aria-hidden="true"><path d="M13 2L3 14h8l-2 8 10-12h-8l2-8z"/></svg>
              <span>SalesSnap</span>
            </div>
            <div class="hs-header-actions">
              <button class="hs-icon-btn" id="hs-theme-btn" title="Toggle Light/Dark Theme"></button>
              <button class="hs-icon-btn" id="hs-speed-btn" title="Cycle execution speed (Normal / Fast / Slow)">1x</button>
              <button class="hs-icon-btn hs-stop-btn" id="hs-stop-btn" title="Stop running workflow (Esc)">
                <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
                <span>Stop</span>
              </button>
              <button class="hs-icon-btn" id="hs-collapse-btn" title="Minimize to side pill">—</button>
            </div>
          </div>

          <div class="hs-body">
            <!-- Section 1: Customer Queue -->
            <div class="hs-card ${secCustCollapsed ? "sec-collapsed" : ""}" id="hs-sec-cust">
              <div class="hs-card-head">
                <button type="button" class="hs-sec-toggle" id="hs-toggle-cust" title="Collapse / Expand Customer Queue">
                  <span class="hs-sec-arrow">▾</span>
                  <span>Customer</span>
                </button>
                <div class="hs-card-btns">
                  <div class="hs-suffix-wrap" title="Letters appended after SMS ID (e.g. SE or MY)">
                    <span class="hs-suffix-lbl">ID+</span>
                    <input type="text" class="hs-suffix-input" id="hs-id-suffix" maxlength="6" value="${currentSmsSuffix}" placeholder="SE" />
                  </div>
                  <button class="hs-refresh-btn" id="hs-refresh-info" title="Auto-load SMS ID & Account Phone/Email">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                  </button>
                  <button class="hs-copy-all-btn" id="hs-copy-all" title="Copy ID, Email, Phone, Name separately into Win+V queue">
                    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    <span>Copy All</span>
                  </button>
                </div>
              </div>
              <div class="hs-card-body">
                <div class="hs-info-rows">
                  <button class="hs-info-row" data-field="name" title="Click to copy Name only">
                    <span class="hs-info-lbl">Name</span>
                    <span class="hs-info-val empty" id="hs-val-name">—</span>
                  </button>
                  <button class="hs-info-row" data-field="phone" title="Click to copy Phone only">
                    <span class="hs-info-lbl">Phone</span>
                    <span class="hs-info-val empty" id="hs-val-phone">—</span>
                  </button>
                  <button class="hs-info-row" data-field="email" title="Click to copy Email only">
                    <span class="hs-info-lbl">Email</span>
                    <span class="hs-info-val empty" id="hs-val-email">—</span>
                  </button>
                  <button class="hs-info-row" data-field="smsId" title="Click to copy SMS ID with suffix">
                    <span class="hs-info-lbl">SMS ID</span>
                    <span class="hs-info-val empty" id="hs-val-smsId">—</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Section 2: Quick Flex 3 & Won CC/CS Selector -->
            <div class="hs-card" id="hs-sec-flex3">
              <div class="hs-flex3-wrap">
                <span class="hs-flex3-lbl">Flex 3</span>
                <div class="hs-flex3-pills" id="hs-flex3-pills"></div>
                <span class="hs-flex-sep" aria-hidden="true"></span>
                <div class="hs-won-seg" id="hs-won-seg" title="Won Field 4 Value (CC / CS)">
                  <button type="button" class="hs-won-btn ${currentWonField4Value === "CC" ? "active" : ""}" data-won-val="CC">CC</button>
                  <button type="button" class="hs-won-btn ${currentWonField4Value === "CS" ? "active" : ""}" data-won-val="CS">CS</button>
                </div>
              </div>
            </div>

            <!-- Section 3: Workflows -->
            <div class="hs-card ${secWfCollapsed ? "sec-collapsed" : ""}" id="hs-sec-wf">
              <div class="hs-card-head">
                <button type="button" class="hs-sec-toggle" id="hs-toggle-wf" title="Collapse / Expand Workflows">
                  <span class="hs-sec-arrow">▾</span>
                  <span>Workflows</span>
                </button>
                <button type="button" class="hs-country-badge" id="hs-country-badge" title="Click to switch active country">EG</button>
              </div>
              <div class="hs-card-body">
                <div class="hs-wf-grid" id="hs-wf-grid"></div>
              </div>
            </div>

            <!-- Section 4: ZIWO Call AI Summary -->
            <div class="hs-card ${secAiCollapsed ? "sec-collapsed" : ""}" id="hs-sec-ai" style="display:${isAiAllowed ? "" : "none"};">
              <div class="hs-card-head">
                <button type="button" class="hs-sec-toggle" id="hs-toggle-ai" title="Collapse / Expand Call AI Summary">
                  <span class="hs-sec-arrow">▾</span>
                  <span>Call AI</span>
                </button>
                <div class="hs-ai-head-right">
                  <span class="hs-ai-status" id="hs-ai-status">Idle</span>
                  <button type="button" class="hs-ai-toggle ${callAiEnabled ? "is-on" : ""}" id="hs-ai-toggle" title="Enable/Disable automatic ZIWO call recording & summary">${callAiEnabled ? "ON" : "OFF"}</button>
                </div>
              </div>
              <div class="hs-card-body">
                <div class="hs-ai-body" id="hs-ai-body"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.documentElement.appendChild(hostEl);

    const wrapEl = shadow.getElementById("hs-wrap");
    const expandBtn = shadow.getElementById("hs-expand-btn");
    const collapseBtn = shadow.getElementById("hs-collapse-btn");
    const pillCopyBtn = shadow.getElementById("hs-pill-copy-btn");
    const copyAllBtn = shadow.getElementById("hs-copy-all");
    const refreshBtn = shadow.getElementById("hs-refresh-info");
    const suffixInput = shadow.getElementById("hs-id-suffix");
    const speedBtn = shadow.getElementById("hs-speed-btn");
    const stopBtn = shadow.getElementById("hs-stop-btn");
    const wfGrid = shadow.getElementById("hs-wf-grid");
    const flex3PillsEl = shadow.getElementById("hs-flex3-pills");
    const dragHandle = shadow.getElementById("hs-drag-handle");

    const safeStorageSet = (data) => {
      try {
        if (!chrome?.runtime?.id) return;
        chrome.storage.local.set(data);
      } catch {}
    };

    const renderFlex3Buttons = () => {
      if (!flex3PillsEl) return;
      const list = currentFlex3Options.length ? currentFlex3Options : [...DEFAULT_FLEX_3_OPTIONS];
      flex3PillsEl.innerHTML = "";
      for (const opt of list) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hs-flex3-btn" + (opt === currentFlex3Value ? " active" : "");
        btn.textContent = opt;
        btn.title = `Set Flexible Field 3 to "${opt}"`;
        btn.addEventListener("click", () => {
          currentFlex3Value = opt;
          safeStorageSet({ [FLEX_FIELD_3_KEY]: opt });
          renderFlex3Buttons();
        });
        flex3PillsEl.appendChild(btn);
      }
    };
    renderFlex3Buttons();

    const wonSegBtns = shadow.querySelectorAll("#hs-won-seg .hs-won-btn");
    const renderWonButtons = () => {
      wonSegBtns.forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-won-val") === currentWonField4Value);
      });
    };
    wonSegBtns.forEach((b) => {
      b.addEventListener("click", () => {
        const nextVal = b.getAttribute("data-won-val") === "CS" ? "CS" : "CC";
        if (nextVal === currentWonField4Value) return;
        currentWonField4Value = nextVal;
        safeStorageSet({ [WON_FIELD_4_KEY]: nextVal });
        renderWonButtons();
      });
    });

    // Section collapse toggles
    const bindSecToggle = (btnId, secId, storageKey) => {
      const btn = shadow.getElementById(btnId);
      const sec = shadow.getElementById(secId);
      if (!btn || !sec) return;
      btn.addEventListener("click", () => {
        const nextCollapsed = !sec.classList.contains("sec-collapsed");
        sec.classList.toggle("sec-collapsed", nextCollapsed);
        safeStorageSet({ [storageKey]: nextCollapsed });
      });
    };
    bindSecToggle("hs-toggle-cust", "hs-sec-cust", FLOAT_SEC_CUST_KEY);
    bindSecToggle("hs-toggle-wf", "hs-sec-wf", FLOAT_SEC_WF_KEY);
    bindSecToggle("hs-toggle-ai", "hs-sec-ai", FLOAT_SEC_AI_KEY);

    const aiSecEl = shadow.getElementById("hs-sec-ai");
    const aiStatusEl = shadow.getElementById("hs-ai-status");
    const aiToggleBtn = shadow.getElementById("hs-ai-toggle");
    const aiBodyEl = shadow.getElementById("hs-ai-body");
    let recTimerInterval = null;

    const clearRecInterval = () => {
      if (recTimerInterval) {
        clearInterval(recTimerInterval);
        recTimerInterval = null;
      }
    };

    const fmtSec = (sec) => {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const mm = String(Math.floor(s / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      return `${mm}:${ss}`;
    };

    const runBtnAction = async (btn, fn) => {
      const prev = btn.textContent;
      btn.textContent = "…";
      try {
        const res = await fn();
        if (res === true || res?.ok) {
          btn.textContent = "✓ Done!";
        } else {
          btn.textContent = "Not found";
        }
      } catch {
        btn.textContent = "Err";
      }
      setTimeout(() => {
        btn.textContent = prev;
      }, 1200);
    };

    const buildSummaryBox = (label, textVal) => {
      const box = document.createElement("div");
      box.className = "hs-ai-box";

      const head = document.createElement("div");
      head.className = "hs-ai-box-head";
      const lbl = document.createElement("span");
      lbl.className = "hs-ai-box-lbl";
      lbl.textContent = label;

      const acts = document.createElement("div");
      acts.className = "hs-ai-actions";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "hs-ai-btn";
      copyBtn.textContent = "Copy";
      copyBtn.title = `Copy ${label} summary`;
      copyBtn.addEventListener("click", () =>
        runBtnAction(copyBtn, () => copyTextToClipboard(textVal))
      );

      const descBtn = document.createElement("button");
      descBtn.type = "button";
      descBtn.className = "hs-ai-btn is-primary";
      descBtn.textContent = "→ Desc";
      descBtn.title = "Write directly into Salesforce Opportunity Description";
      descBtn.addEventListener("click", () =>
        runBtnAction(descBtn, () => window.__helpSeifFillDescription?.(textVal))
      );

      const callBtn = document.createElement("button");
      callBtn.type = "button";
      callBtn.className = "hs-ai-btn";
      callBtn.textContent = "→ Call";
      callBtn.title = "Write directly into Salesforce Log a Call Comments";
      callBtn.addEventListener("click", () =>
        runBtnAction(callBtn, () => window.__helpSeifFillCallComments?.(textVal))
      );

      acts.appendChild(copyBtn);
      acts.appendChild(descBtn);
      acts.appendChild(callBtn);
      head.appendChild(lbl);
      head.appendChild(acts);

      const txt = document.createElement("div");
      txt.className = "hs-ai-text";
      txt.textContent = textVal || "";

      box.appendChild(head);
      box.appendChild(txt);
      return box;
    };

    const fmtClock = (ts) => {
      const n = Number(ts);
      if (!n) return "";
      try {
        return new Date(n).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      } catch {
        return "";
      }
    };

    const appendHistorySection = (todayCalls, activeId) => {
      if (!todayCalls.length) return;
      const det = document.createElement("details");
      det.className = "hs-ai-history";
      if (selectedCallId && todayCalls.some((c) => c.id === selectedCallId)) {
        det.open = true;
      }
      const sum = document.createElement("summary");
      sum.textContent = `Today's Calls (${todayCalls.length}) • resets 8:00 PM`;
      det.appendChild(sum);

      const list = document.createElement("div");
      list.className = "hs-ai-hist-list";
      for (const item of todayCalls) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = `hs-ai-hist-item${item.id === activeId ? " is-selected" : ""}`;

        const top = document.createElement("div");
        top.className = "hs-ai-hist-top";
        const dirTag = item.direction === "inbound" ? "In" : (item.direction === "outbound" ? "Out" : "Call");
        const title = document.createElement("span");
        title.style.overflow = "hidden";
        title.style.textOverflow = "ellipsis";
        title.style.whiteSpace = "nowrap";
        title.textContent = `${dirTag} • ${item.customerName || item.phone || "Unknown caller"}`;
        const tm = document.createElement("span");
        tm.style.flexShrink = "0";
        tm.textContent = fmtClock(item.endedAt || item.startedAt);
        top.appendChild(title);
        top.appendChild(tm);

        const sub = document.createElement("div");
        sub.className = "hs-ai-hist-sub";
        const subParts = [];
        if (item.customerName && item.phone) subParts.push(item.phone);
        subParts.push(fmtSec(item.durationSec));
        if (item.providerLabel) subParts.push(item.providerLabel);
        sub.textContent = subParts.join(" • ");

        row.appendChild(top);
        row.appendChild(sub);
        if (item.brief) {
          const briefPrev = document.createElement("div");
          briefPrev.className = "hs-ai-hist-brief";
          briefPrev.textContent = item.brief;
          row.appendChild(briefPrev);
        }
        row.addEventListener("click", () => {
          selectedCallId = item.id;
          renderCallAiUI();
        });
        list.appendChild(row);
      }
      det.appendChild(list);

      const clearAllRow = document.createElement("div");
      clearAllRow.style.display = "flex";
      clearAllRow.style.justifyContent = "flex-end";
      clearAllRow.style.marginTop = "4px";
      const clearHistBtn = document.createElement("button");
      clearHistBtn.type = "button";
      clearHistBtn.className = "hs-ai-btn";
      clearHistBtn.textContent = "Clear Today";
      clearHistBtn.addEventListener("click", () => {
        selectedCallId = null;
        callHistory = [];
        safeStorageSet({
          [CALL_HISTORY_KEY]: [],
          [CALL_SUMMARY_STATE_KEY]: { status: "idle", updatedAt: Date.now() }
        });
      });
      clearAllRow.appendChild(clearHistBtn);
      det.appendChild(clearAllRow);

      aiBodyEl.appendChild(det);
    };

    const renderCallAiUI = () => {
      clearRecInterval();
      if (aiSecEl) {
        aiSecEl.style.display = isAiAllowed ? "" : "none";
      }
      if (!isAiAllowed || !aiBodyEl || !aiStatusEl) return;

      if (aiToggleBtn) {
        aiToggleBtn.classList.toggle("is-on", callAiEnabled);
        aiToggleBtn.textContent = callAiEnabled ? "ON" : "OFF";
      }
      const todayCalls = filterTodayCalls(callHistory);
      if (selectedCallId && !todayCalls.some((c) => c.id === selectedCallId)) {
        selectedCallId = null;
      }

      const st = callAiState || { status: "idle" };
      const status = st.status || "idle";
      aiStatusEl.className = "hs-ai-status";
      aiBodyEl.replaceChildren();

      if (status === "recording") {
        aiStatusEl.classList.add("is-rec");
        const startedAt = Number(st.startedAt) || Date.now();
        const dirTag = st.direction === "inbound" ? "In " : (st.direction === "outbound" ? "Out " : "");
        const updateRecLabel = () => {
          const elapsed = Math.floor((Date.now() - startedAt) / 1000);
          aiStatusEl.textContent = `● REC ${dirTag}${fmtSec(elapsed)}`;
        };
        updateRecLabel();
        recTimerInterval = setInterval(updateRecLabel, 1000);
        if (st.customerName || st.phone) {
          const callerBar = document.createElement("div");
          callerBar.className = "hs-ai-caller";
          const nm = document.createElement("span");
          nm.className = "hs-ai-caller-name";
          nm.textContent = st.customerName || st.phone;
          const ph = document.createElement("span");
          ph.className = "hs-ai-caller-phone";
          ph.textContent = st.customerName && st.phone ? st.phone : "";
          callerBar.appendChild(nm);
          callerBar.appendChild(ph);
          aiBodyEl.appendChild(callerBar);
        }
        const note = document.createElement("div");
        note.className = "hs-ai-note";
        note.textContent = st.direction === "inbound"
          ? "Listening to incoming ZIWO call (you + customer)... Summary will appear when call ends."
          : "Listening to ZIWO call (you + customer)... Summary will appear when call ends.";
        aiBodyEl.appendChild(note);
        const resetRecBtn = document.createElement("button");
        resetRecBtn.type = "button";
        resetRecBtn.className = "hs-ai-btn";
        resetRecBtn.style.alignSelf = "flex-start";
        resetRecBtn.textContent = "Cancel / Reset";
        resetRecBtn.title = "Reset stuck recording state";
        resetRecBtn.addEventListener("click", () => {
          try {
            chrome.runtime.sendMessage({ name: "resetCallAiState" }, () => void chrome.runtime?.lastError);
          } catch {}
        });
        aiBodyEl.appendChild(resetRecBtn);
        appendHistorySection(todayCalls, selectedCallId);
        return;
      }

      if (status === "processing") {
        aiStatusEl.classList.add("is-proc");
        aiStatusEl.textContent = "AI Working...";
        const note = document.createElement("div");
        note.className = "hs-ai-note";
        note.textContent = "Transcribing & writing CRM summary...";
        aiBodyEl.appendChild(note);
        const resetProcBtn = document.createElement("button");
        resetProcBtn.type = "button";
        resetProcBtn.className = "hs-ai-btn";
        resetProcBtn.style.alignSelf = "flex-start";
        resetProcBtn.textContent = "Cancel / Reset";
        resetProcBtn.title = "Reset stuck processing state";
        resetProcBtn.addEventListener("click", () => {
          try {
            chrome.runtime.sendMessage({ name: "resetCallAiState" }, () => void chrome.runtime?.lastError);
          } catch {}
        });
        aiBodyEl.appendChild(resetProcBtn);
        appendHistorySection(todayCalls, selectedCallId);
        return;
      }

      if (status === "error" && !selectedCallId) {
        aiStatusEl.classList.add("is-err");
        aiStatusEl.textContent = "Error";
        const note = document.createElement("div");
        note.className = "hs-ai-note is-err";
        note.textContent = st.error || "Failed to summarize call.";
        aiBodyEl.appendChild(note);
        const optBtn = document.createElement("button");
        optBtn.type = "button";
        optBtn.className = "hs-ai-btn is-primary";
        optBtn.style.alignSelf = "flex-start";
        optBtn.textContent = "Open AI Settings";
        optBtn.addEventListener("click", () => {
          try {
            chrome.runtime.sendMessage({ name: "openExtensionOptions" }, () => void chrome.runtime?.lastError);
          } catch {}
        });
        aiBodyEl.appendChild(optBtn);
        appendHistorySection(todayCalls, selectedCallId);
        return;
      }

      const selectedHist = selectedCallId
        ? todayCalls.find((c) => c.id === selectedCallId)
        : (status === "ready" ? null : todayCalls[0] || null);
      const displayCall = selectedHist || (status === "ready" ? st : null);
      const briefText = displayCall ? (displayCall.brief || "") : "";
      const summaryText = displayCall ? (displayCall.detailed || displayCall.short || "") : "";

      if (displayCall && (summaryText || briefText)) {
        aiStatusEl.classList.add("is-ready");
        aiStatusEl.textContent = selectedHist && todayCalls[0] && selectedHist.id !== todayCalls[0].id
          ? "History"
          : "Ready";

        if (displayCall.customerName || displayCall.phone) {
          const callerBar = document.createElement("div");
          callerBar.className = "hs-ai-caller";
          const nm = document.createElement("span");
          nm.className = "hs-ai-caller-name";
          nm.textContent = displayCall.customerName || displayCall.phone;
          const ph = document.createElement("span");
          ph.className = "hs-ai-caller-phone";
          const clk = fmtClock(displayCall.endedAt || displayCall.startedAt);
          ph.textContent = [displayCall.customerName && displayCall.phone ? displayCall.phone : "", clk].filter(Boolean).join(" • ");
          callerBar.appendChild(nm);
          callerBar.appendChild(ph);
          aiBodyEl.appendChild(callerBar);
        }

        if (briefText) {
          aiBodyEl.appendChild(buildSummaryBox("Brief", briefText));
        }
        if (summaryText) {
          aiBodyEl.appendChild(buildSummaryBox("CRM Summary", summaryText));
        }

        const foot = document.createElement("div");
        foot.className = "hs-ai-foot";
        const meta = document.createElement("span");
        const provLabel = displayCall.providerLabel || (displayCall.provider === "groq" ? "Groq" : (displayCall.provider === "gemini" ? "Gemini" : "Cloud"));
        const dirLabel = displayCall.direction === "inbound" ? "Inbound • " : (displayCall.direction === "outbound" ? "Outbound • " : "");
        meta.textContent = `${dirLabel}${fmtSec(displayCall.durationSec)} • ${provLabel}`;
        const rightBtns = document.createElement("div");
        rightBtns.style.display = "inline-flex";
        rightBtns.style.gap = "4px";

        if (selectedHist && todayCalls[0] && selectedHist.id !== todayCalls[0].id) {
          const latestBtn = document.createElement("button");
          latestBtn.type = "button";
          latestBtn.className = "hs-ai-btn";
          latestBtn.textContent = "← Latest";
          latestBtn.addEventListener("click", () => {
            selectedCallId = null;
            renderCallAiUI();
          });
          rightBtns.appendChild(latestBtn);
        } else {
          const clearBtn = document.createElement("button");
          clearBtn.type = "button";
          clearBtn.className = "hs-ai-btn";
          clearBtn.textContent = "Hide";
          clearBtn.title = "Hide active summary (still saved in Today's Calls below)";
          clearBtn.addEventListener("click", () => {
            selectedCallId = null;
            safeStorageSet({ [CALL_SUMMARY_STATE_KEY]: { status: "idle", updatedAt: Date.now() } });
          });
          rightBtns.appendChild(clearBtn);
        }
        foot.appendChild(meta);
        foot.appendChild(rightBtns);
        aiBodyEl.appendChild(foot);

        if (displayCall.transcript) {
          const det = document.createElement("details");
          det.className = "hs-ai-transcript";
          const sum = document.createElement("summary");
          sum.textContent = "View Transcript";
          const body = document.createElement("div");
          body.className = "hs-ai-transcript-body";
          body.textContent = displayCall.transcript;
          det.appendChild(sum);
          det.appendChild(body);
          aiBodyEl.appendChild(det);
        }

        appendHistorySection(todayCalls, displayCall.id || todayCalls[0]?.id);
        return;
      }

      aiStatusEl.textContent = callAiEnabled ? "Idle" : "OFF";
      const idleNote = document.createElement("div");
      idleNote.className = "hs-ai-note";
      idleNote.textContent = callAiEnabled
        ? (st.note ? `${st.note} — ready for next ZIWO call.` : "Ready — starts automatically on your next ZIWO call.")
        : "Call AI is paused. Click ON above to auto-summarize ZIWO calls.";
      aiBodyEl.appendChild(idleNote);

      const settingsBtn = document.createElement("button");
      settingsBtn.type = "button";
      settingsBtn.className = "hs-ai-btn";
      settingsBtn.style.alignSelf = "flex-start";
      settingsBtn.textContent = "AI Settings";
      settingsBtn.addEventListener("click", () => {
        try {
          chrome.runtime.sendMessage({ name: "openExtensionOptions" }, () => void chrome.runtime?.lastError);
        } catch {}
      });
      aiBodyEl.appendChild(settingsBtn);
      appendHistorySection(todayCalls, null);
    };

    aiToggleBtn?.addEventListener("click", () => {
      callAiEnabled = !callAiEnabled;
      safeStorageSet({ [CALL_SUMMARY_ENABLED_KEY]: callAiEnabled });
      renderCallAiUI();
    });

    renderCallAiUI();

    // Free 2D Drag Support (horizontal + vertical anywhere on screen)
    let dragging = false;
    let didDrag = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;

    const pillEl = shadow.getElementById("hs-pill");

    const onPointerDown = (e) => {
      if (e.button !== 0) return;
      const inPill = Boolean(e.target.closest("#hs-pill"));
      if (!inPill && e.target.closest("button, input, select")) return;
      dragging = true;
      didDrag = false;
      startX = e.clientX;
      startY = e.clientY;
      const rect = hostEl.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
      if (!inPill) e.preventDefault();
    };

    const onPointerMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!didDrag && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      didDrag = true;
      const rect = hostEl.getBoundingClientRect();
      const maxLeft = Math.max(10, window.innerWidth - rect.width - 10);
      const maxTop = Math.max(10, window.innerHeight - rect.height - 10);
      const nextLeft = Math.max(10, Math.min(maxLeft, startLeft + dx));
      const nextTop = Math.max(10, Math.min(maxTop, startTop + dy));
      hostEl.style.left = `${nextLeft}px`;
      hostEl.style.right = "auto";
      hostEl.style.top = `${nextTop}px`;
    };

    const onPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      if (!didDrag) return;
      const rect = hostEl.getBoundingClientRect();
      safeStorageSet({
        [FLOAT_TOP_KEY]: Math.round(rect.top),
        [FLOAT_LEFT_KEY]: Math.round(rect.left),
      });
      setTimeout(() => { didDrag = false; }, 0);
    };

    dragHandle.addEventListener("mousedown", onPointerDown);
    if (pillEl) {
      pillEl.addEventListener("mousedown", onPointerDown);
      pillEl.addEventListener("click", (e) => {
        if (didDrag) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);
    }
    window.addEventListener("mousemove", onPointerMove);
    window.addEventListener("mouseup", onPointerUp);

    const clampHostToViewport = () => {
      if (!hostEl) return;
      const rect = hostEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (hostEl.style.left && hostEl.style.left !== "auto") {
        const maxLeft = Math.max(10, window.innerWidth - rect.width - 12);
        const clampedX = Math.max(10, Math.min(maxLeft, rect.left));
        hostEl.style.left = `${Math.round(clampedX)}px`;
        hostEl.style.right = "auto";
      }
      const maxTop = Math.max(10, window.innerHeight - rect.height - 12);
      const clampedY = Math.max(10, Math.min(maxTop, rect.top));
      hostEl.style.top = `${Math.round(clampedY)}px`;
    };

    window.addEventListener("resize", clampHostToViewport);
    requestAnimationFrame(clampHostToViewport);

    // Collapse / Expand
    const setCollapsed = (collapsed) => {
      isCollapsed = collapsed;
      wrapEl.classList.toggle("collapsed", isCollapsed);
      safeStorageSet({ [FLOAT_COLLAPSED_KEY]: isCollapsed });
      if (!isCollapsed) refreshCustomerInfoUI();
      requestAnimationFrame(clampHostToViewport);
    };

    expandBtn.addEventListener("click", () => setCollapsed(false));
    collapseBtn.addEventListener("click", () => setCollapsed(true));
    const brandCollapse = shadow.getElementById("hs-brand-collapse");
    if (brandCollapse) {
      brandCollapse.addEventListener("click", () => {
        if (!didDrag) setCollapsed(true);
      });
    }

    // Customer Info UI Refresh
    const renderCustomerInfoValues = () => {
      for (const key of ["name", "phone", "email", "smsId"]) {
        const el = shadow.getElementById(`hs-val-${key}`);
        if (!el) continue;
        const rawVal = currentCustomerInfo[key] || "";
        const displayVal =
          key === "smsId" && rawVal
            ? formatSmsIdWithSuffix(rawVal, currentSmsSuffix)
            : rawVal;
        el.textContent = displayVal || "—";
        el.classList.toggle("empty", !displayVal);
      }
    };

    const refreshCustomerInfoUI = () => {
      currentCustomerInfo = extractCustomerInfo();
      renderCustomerInfoValues();
      broadcastCustomerInfoUpdate(currentCustomerInfo);
    };

    // Suffix Input Handler
    suffixInput.addEventListener("input", () => {
      currentSmsSuffix = suffixInput.value.trim().toUpperCase();
      suffixInput.value = currentSmsSuffix;
      renderCustomerInfoValues();
      safeStorageSet({ [SMS_ID_SUFFIX_KEY]: currentSmsSuffix });
    });

    refreshBtn.addEventListener("click", async () => {
      const prevHtml = refreshBtn.innerHTML;
      refreshBtn.textContent = "…";
      currentCustomerInfo = await ensureCustomerInfoWithAutoHover();
      renderCustomerInfoValues();
      refreshBtn.innerHTML = prevHtml;
    });

    // Individual Field Click-to-Copy (copies raw value without label prefix)
    shadow.querySelectorAll(".hs-info-row").forEach((row) => {
      row.addEventListener("click", async () => {
        const field = row.getAttribute("data-field");
        if (!currentCustomerInfo[field]) {
          currentCustomerInfo = await ensureCustomerInfoWithAutoHover();
          renderCustomerInfoValues();
        } else {
          refreshCustomerInfoUI();
        }
        const rawVal = currentCustomerInfo[field] || "";
        const valToCopy =
          field === "smsId"
            ? formatSmsIdWithSuffix(rawVal, currentSmsSuffix)
            : rawVal;
        const valEl = shadow.getElementById(`hs-val-${field}`);
        if (!valToCopy) {
          if (valEl) {
            const prev = valEl.textContent;
            valEl.textContent = "Not found";
            setTimeout(() => {
              valEl.textContent = prev;
            }, 900);
          }
          return;
        }
        const ok = await copyTextToClipboard(valToCopy);
        if (ok && valEl) {
          const prev = valEl.textContent;
          valEl.textContent = "✓ Copied!";
          valEl.style.color = "#6ee7b7";
          setTimeout(() => {
            valEl.textContent = prev;
            valEl.style.color = "";
          }, 950);
        }
      });
    });

    // Copy All into Windows Clipboard Queue (1. SMS ID + Suffix -> 2. Email -> 3. Phone -> 4. Name)
    const handleCopyAll = async (btnEl) => {
      const defaultHtml = btnEl.innerHTML;
      btnEl.textContent = "Reading...";
      currentCustomerInfo = await ensureCustomerInfoWithAutoHover();
      renderCustomerInfoValues();

      const hasAny =
        currentCustomerInfo.name ||
        currentCustomerInfo.phone ||
        currentCustomerInfo.email ||
        currentCustomerInfo.smsId;

      if (!hasAny) {
        btnEl.textContent = "No Data Found";
        setTimeout(() => {
          btnEl.innerHTML = defaultHtml;
        }, 1100);
        return;
      }

      const count = await copyCustomerQueueToClipboard(
        currentCustomerInfo,
        currentSmsSuffix,
        (step, total, label) => {
          btnEl.textContent = `Copying ${step}/${total} (${label})...`;
        }
      );

      btnEl.textContent = count > 0 ? `Queued ${count} items!` : "Copy Failed";
      setTimeout(() => {
        btnEl.innerHTML = defaultHtml;
      }, 1300);
    };

    copyAllBtn.addEventListener("click", () => handleCopyAll(copyAllBtn));
    pillCopyBtn.addEventListener("click", () => handleCopyAll(pillCopyBtn));

    // Speed Button (synced with Popup qfeDelayMultiplier: 0.7 Fast, 1.0 1x, 1.5 Slow)
    const speedLabels = { 0.7: "Fast", 1: "1x", 1.5: "Slow" };
    const speedOrder = [0.7, 1, 1.5];
    let currentSpeed = Number(state[SPEED_STORAGE_KEY]) || 0.7;
    const renderSpeed = (spd) => {
      currentSpeed = speedLabels[spd] ? spd : 0.7;
      speedBtn.textContent = speedLabels[currentSpeed] || "Fast";
    };
    renderSpeed(currentSpeed);

    speedBtn.addEventListener("click", () => {
      const idx = speedOrder.indexOf(currentSpeed);
      const next = speedOrder[(idx + 1) % speedOrder.length];
      renderSpeed(next);
      safeStorageSet({ [SPEED_STORAGE_KEY]: next });
    });

    // Stop Button
    stopBtn.addEventListener("click", () => {
      window.__helpSeifAborted = true;
      window.__helpSeifFinishHud?.("stopped");
    });

    // Helper to parse resources (which may be a JSON string from @plasmohq/storage or an Array)
    const parseResourcesList = (raw) => {
      if (Array.isArray(raw)) return raw;
      if (typeof raw === "string") {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        } catch {}
      }
      return [];
    };

    let currentResourcesRaw = state.resources;
    let currentOrder = Array.isArray(state[ORDER_KEY]) ? state[ORDER_KEY] : null;
    let currentCountries = Array.isArray(state[COUNTRIES_KEY]) && state[COUNTRIES_KEY].length
      ? state[COUNTRIES_KEY]
      : DEFAULT_COUNTRIES;
    let currentCountry = String(state[SELECTED_COUNTRY_KEY] || "EG").trim().toUpperCase();
    if (!currentCountries.some((c) => String(c.code || "").toUpperCase() === currentCountry)) {
      currentCountry = String(currentCountries[0]?.code || "EG").toUpperCase();
    }
    let currentOrderByCountry = state[ORDER_BY_COUNTRY_KEY] && typeof state[ORDER_BY_COUNTRY_KEY] === "object"
      ? state[ORDER_BY_COUNTRY_KEY]
      : {};
    const countryBadgeEl = shadow.getElementById("hs-country-badge");
    if (countryBadgeEl) {
      countryBadgeEl.addEventListener("click", () => {
        if (!currentCountries || currentCountries.length < 2) return;
        const idx = currentCountries.findIndex(
          (c) => String(c.code || "").toUpperCase() === currentCountry
        );
        const nextObj = currentCountries[(idx + 1) % currentCountries.length];
        const nextCode = String(nextObj?.code || "EG").trim().toUpperCase();
        if (!nextCode || nextCode === currentCountry) return;
        currentCountry = nextCode;
        safeStorageSet({ [SELECTED_COUNTRY_KEY]: nextCode });
        renderWorkflowsGate(currentResourcesRaw, currentOrder);
      });
    }

    // Render Workflow Buttons
    const renderWorkflows = (resourcesRaw, orderList = currentOrder) => {
      const countryObj = currentCountries.find(
        (c) => String(c.code || "").toUpperCase() === currentCountry
      );
      if (countryBadgeEl) {
        countryBadgeEl.textContent = currentCountries.length > 1 ? `${currentCountry} ▾` : currentCountry;
        countryBadgeEl.title = currentCountries.length > 1
          ? `Active Country: ${countryObj?.name || currentCountry} (click to switch)`
          : `Active Country: ${countryObj?.name || currentCountry}`;
      }

      const list = parseResourcesList(resourcesRaw).filter(
        (res) => res && res.name && String(res.country || "EG").trim().toUpperCase() === currentCountry
      );
      const effectiveOrder = Array.isArray(currentOrderByCountry?.[currentCountry])
        ? currentOrderByCountry[currentCountry]
        : (currentCountry === "EG" ? orderList : null);

      if (Array.isArray(effectiveOrder) && effectiveOrder.length) {
        const keyFor = (res) => {
          const n = String(res?.name || "").trim().toLowerCase();
          if (n === "no answer") return "no-answer";
          if (n === "follow up") return "follow-up";
          if (n === "will call us back") return "will-call-us-back";
          if (n === "not interested") return "not-interested";
          if (n === "crm autofill") return "crm-autofill";
          if (n === "sent link") return "sent-link";
          if (n === "won") return "won";
          if (n === "fl payment") return "fl-payment";
          return res?.id || "";
        };
        list.sort((a, b) => {
          let idxA = effectiveOrder.indexOf(keyFor(a));
          let idxB = effectiveOrder.indexOf(keyFor(b));
          if (idxA === -1) idxA = 999;
          if (idxB === -1) idxB = 999;
          return idxA - idxB;
        });
      }
      wfGrid.innerHTML = "";
      if (list.length === 0) {
        const emptyEl = document.createElement("div");
        emptyEl.className = "hs-wf-empty";
        emptyEl.textContent = `No workflows for ${countryObj?.name || currentCountry} yet`;
        wfGrid.appendChild(emptyEl);
        return;
      }
      for (const res of list) {
        if (!res || !res.name) continue;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `hs-wf-btn ${getButtonTheme(res.name)}`;
        btn.dataset.wfName = res.name;
        btn.textContent = res.name;
        btn.title = `Run "${res.name}" (${currentCountry})`;
        btn.addEventListener("click", () => {
          executeWorkflowByResource(res);
        });
        wfGrid.appendChild(btn);
      }
    };

    const themeBtn = shadow.getElementById("hs-theme-btn");
    const reviewBtn = shadow.getElementById("hs-review-btn");
    const reviewStateEl = shadow.getElementById("hs-review-state");

    const hsSunSvg = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
    const hsMoonSvg = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

    const applyThemeUI = (light) => {
      isLightTheme = Boolean(light);
      wrapEl.classList.toggle("theme-light", isLightTheme);
      if (themeBtn) themeBtn.innerHTML = isLightTheme ? hsSunSvg : hsMoonSvg;
    };
    applyThemeUI(isLightTheme);

    const applyReviewUI = (active) => {
      isReviewMode = Boolean(active);
      if (reviewBtn) reviewBtn.classList.toggle("is-active", isReviewMode);
      if (reviewStateEl) reviewStateEl.textContent = isReviewMode ? "ON" : "OFF";
    };

    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const nextTheme = isLightTheme ? "dark" : "light";
        applyThemeUI(nextTheme === "light");
        safeStorageSet({ [FLOAT_THEME_KEY]: nextTheme });
      });
    }

    if (reviewBtn) {
      reviewBtn.addEventListener("click", () => {
        const nextReview = !isReviewMode;
        applyReviewUI(nextReview);
        safeStorageSet({ qfePauseBeforeSave: nextReview });
      });
    }

    let triggerPostWorkflowRefresh = null;

    window.addEventListener("salessnap:workflow-state", (ev) => {
      const detail = (ev && ev.detail) || {};
      const stateName = detail.state;
      const wfName = detail.name;
      const buttons = wfGrid.querySelectorAll(".hs-wf-btn");
      buttons.forEach((b) => {
        b.classList.remove("is-running", "is-done");
        if (wfName && b.dataset.wfName === wfName) {
          if (stateName === "running" || stateName === "review") {
            b.classList.add("is-running");
          } else if (stateName === "done") {
            b.classList.add("is-done");
            setTimeout(() => b.classList.remove("is-done"), 1800);
          }
        }
      });
      if (stateName === "done" || stateName === "stopped" || stateName === "review") {
        triggerPostWorkflowRefresh?.();
      }
    });

    const renderWorkflowsGate = (raw, order) => {
      if (!isLicensed) {
        wfGrid.innerHTML = `<div style="grid-column:1/-1;padding:10px;border-radius:8px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.45);color:#fde68a;font-size:11px;text-align:center;line-height:1.4;"><strong>SalesSnap Locked</strong><br/>Open the extension popup to activate your license key.</div>`;
        return;
      }
      renderWorkflows(raw, order);
    };

    renderWorkflowsGate(currentResourcesRaw, currentOrder);
    if (isLicensed) {
      refreshCustomerInfoUI();
      try {
        chrome.runtime.sendMessage({ name: "verifyLicense", force: true }, () => void chrome.runtime?.lastError);
      } catch {}
    }

    // Sync storage changes live
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.qfeLicense) {
        isLicensed = changes.qfeLicense.newValue?.status === "active";
        isLicensedGlobal = isLicensed;
        isAiAllowed = checkAiAllowed(changes.qfeLicense.newValue);
        renderCallAiUI();
        if (hostEl) {
          hostEl.style.display = (isBarEnabledGlobal && isLicensed) ? "block" : "none";
        }
        renderWorkflowsGate(currentResourcesRaw, currentOrder);
        if (isLicensed) {
          refreshCustomerInfoUI();
          scheduleInfoRefresh();
          requestAnimationFrame(clampHostToViewport);
        }
      }
      if (changes[FLOAT_THEME_KEY]) {
        applyThemeUI(changes[FLOAT_THEME_KEY].newValue === "light");
      }
      if (changes.qfePauseBeforeSave) {
        applyReviewUI(Boolean(changes.qfePauseBeforeSave.newValue));
      }
      if (changes.resources || changes[ORDER_KEY] || changes[SELECTED_COUNTRY_KEY] || changes[COUNTRIES_KEY] || changes[ORDER_BY_COUNTRY_KEY]) {
        if (changes.resources) currentResourcesRaw = changes.resources.newValue;
        if (changes[ORDER_KEY]) currentOrder = changes[ORDER_KEY].newValue;
        if (changes[COUNTRIES_KEY]) {
          const nextC = changes[COUNTRIES_KEY].newValue;
          currentCountries = Array.isArray(nextC) && nextC.length ? nextC : DEFAULT_COUNTRIES;
        }
        if (changes[SELECTED_COUNTRY_KEY]) {
          currentCountry = String(changes[SELECTED_COUNTRY_KEY].newValue || "EG").trim().toUpperCase();
        }
        if (changes[ORDER_BY_COUNTRY_KEY]) {
          const nextOrd = changes[ORDER_BY_COUNTRY_KEY].newValue;
          currentOrderByCountry = nextOrd && typeof nextOrd === "object" ? nextOrd : {};
        }
        if (!currentCountries.some((c) => String(c.code || "").toUpperCase() === currentCountry)) {
          currentCountry = String(currentCountries[0]?.code || "EG").toUpperCase();
        }
        renderWorkflowsGate(currentResourcesRaw, currentOrder);
      }
      if (changes[SPEED_STORAGE_KEY]) {
        renderSpeed(Number(changes[SPEED_STORAGE_KEY].newValue) || 0.7);
      }
      if (changes[FLOAT_ENABLED_KEY]) {
        setFloatingBarVisibility(changes[FLOAT_ENABLED_KEY].newValue !== false);
        if (isBarEnabledGlobal && isLicensed) {
          requestAnimationFrame(clampHostToViewport);
        }
      }
      if (changes[SMS_ID_SUFFIX_KEY]) {
        currentSmsSuffix = String(changes[SMS_ID_SUFFIX_KEY].newValue ?? "");
        suffixInput.value = currentSmsSuffix;
        renderCustomerInfoValues();
      }
      if (changes[FLEX_OPTIONS_KEY] || changes[FLEX_FIELD_3_KEY]) {
        if (changes[FLEX_OPTIONS_KEY]) {
          const nextOpts = changes[FLEX_OPTIONS_KEY].newValue;
          currentFlex3Options =
            Array.isArray(nextOpts) && nextOpts.length
              ? nextOpts.map((v) => String(v || "").trim()).filter(Boolean)
              : [...DEFAULT_FLEX_3_OPTIONS];
        }
        if (changes[FLEX_FIELD_3_KEY]) {
          currentFlex3Value = String(changes[FLEX_FIELD_3_KEY].newValue ?? "").trim();
        }
        renderFlex3Buttons();
      }
      if (changes[WON_FIELD_4_KEY]) {
        currentWonField4Value =
          String(changes[WON_FIELD_4_KEY].newValue || "CC").trim().toUpperCase() === "CS" ? "CS" : "CC";
        renderWonButtons();
      }
      if (changes[TARGET_OWNER_KEY]) {
        currentTargetOwner = String(changes[TARGET_OWNER_KEY].newValue ?? "");
      }
      if (changes[CALL_SUMMARY_ENABLED_KEY]) {
        callAiEnabled = changes[CALL_SUMMARY_ENABLED_KEY].newValue !== false;
        renderCallAiUI();
      }
      if (changes[CALL_SUMMARY_STATE_KEY]) {
        callAiState = changes[CALL_SUMMARY_STATE_KEY].newValue || { status: "idle" };
        if (callAiState.status === "ready" || callAiState.status === "error") {
          if (callAiState.status === "ready") selectedCallId = null;
          if (aiSecEl) {
            secAiCollapsed = false;
            aiSecEl.classList.remove("sec-collapsed");
            safeStorageSet({ [FLOAT_SEC_AI_KEY]: false });
          }
        }
        renderCallAiUI();
      }
      if (changes[CALL_HISTORY_KEY]) {
        callHistory = filterTodayCalls(changes[CALL_HISTORY_KEY].newValue);
        renderCallAiUI();
      }
    });

    // Auto-refresh Customer Info when navigating records or when hover preview opens
    let refreshTimer = null;
    let lastAutoFetchedRecordKey = "";
    let observedRecordContainer = null;

    const findRecordContainerTarget = () => {
      return (
        document.querySelector(
          "one-record-home-flexipage2, records-lwc-detail-panel, .windowViewMode-normal.active, .oneWorkspace.active, .workspaceManager"
        ) || null
      );
    };

    const scheduleInfoRefresh = () => {
      if (!isLicensed || window.__helpSeifWorkflowRunning) return;
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(async () => {
        if (!isLicensed || window.__helpSeifWorkflowRunning) return;
        bindTargetedRecordObserver();
        refreshCustomerInfoUI();
        // When a record page finishes mounting its Account Name link, auto-preload SMS ID + Phone/Email once per record
        const recKey = getRecordCacheKey();
        if (
          recKey &&
          recKey !== lastAutoFetchedRecordKey &&
          (!currentCustomerInfo.smsId ||
            !currentCustomerInfo.phone ||
            !currentCustomerInfo.email) &&
          findAccountLookupLink()
        ) {
          lastAutoFetchedRecordKey = recKey;
          currentCustomerInfo = await ensureCustomerInfoWithAutoHover();
          renderCustomerInfoValues();
        }
      }, 350);
    };
    triggerPostWorkflowRefresh = scheduleInfoRefresh;

    const recordObserver = new MutationObserver((mutations) => {
      if (!isLicensed) return;
      const hasExternalMutation = mutations.some((m) => {
        const t = m.target;
        return (
          t &&
          t.id !== "help-seif-floating-host" &&
          t.id !== "help-seif-hud" &&
          !hostEl?.contains(t)
        );
      });
      if (hasExternalMutation) {
        scheduleInfoRefresh();
      }
    });

    const bindTargetedRecordObserver = () => {
      const nextContainer = findRecordContainerTarget();
      if (nextContainer && nextContainer !== observedRecordContainer) {
        recordObserver.disconnect();
        observedRecordContainer = nextContainer;
        recordObserver.observe(nextContainer, {
          childList: true,
          subtree: true,
        });
        if (nextContainer.shadowRoot) {
          recordObserver.observe(nextContainer.shadowRoot, {
            childList: true,
            subtree: true,
          });
        }
      }
    };

    // Lightweight shallow observer on body/desktop container (subtree: false)
    // to detect hover preview panels (.uiPanel--preview, .forceHoverPrototype) and initial record mount
    const shallowRootObserver = new MutationObserver((mutations) => {
      if (!isLicensed) return;
      if (!observedRecordContainer || !observedRecordContainer.isConnected) {
        bindTargetedRecordObserver();
      }
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (
            node?.nodeType === 1 &&
            node.id !== "help-seif-floating-host" &&
            node.id !== "help-seif-hud"
          ) {
            scheduleInfoRefresh();
            return;
          }
        }
      }
    });

    bindTargetedRecordObserver();
    if (document.body) {
      shallowRootObserver.observe(document.body, {
        childList: true,
        subtree: false,
      });
    }
    const desktopRoot = document.querySelector(".desktop.container, .oneAlohaPage");
    if (desktopRoot) {
      shallowRootObserver.observe(desktopRoot, {
        childList: true,
        subtree: false,
      });
    }

    const onRouteNavigate = () => {
      if (!isLicensed) return;
      observedRecordContainer = null;
      bindTargetedRecordObserver();
      scheduleInfoRefresh();
    };
    window.addEventListener("popstate", onRouteNavigate);
    window.addEventListener("hashchange", onRouteNavigate);
    try {
      window.navigation?.addEventListener?.("navigatesuccess", onRouteNavigate);
    } catch {}
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      setTimeout(initFloatingBar, 400);
    });
  } else {
    setTimeout(initFloatingBar, 400);
  }
})();
