/** SalesSnap — Pure Vanilla JS Background Service Worker with License Verification */
(() => {
  "use strict";

  const STORAGE_KEY = "resources";
  const COUNTRIES_KEY = "qfeCountries";
  const SELECTED_COUNTRY_KEY = "qfeSelectedCountry";
  const CALL_SUMMARY_STATE_KEY = "qfeCallSummaryState";
  const CALL_SUMMARY_ENABLED_KEY = "qfeCallSummaryEnabled";
  const CALL_HISTORY_KEY = "qfeCallHistory";
  const ACTIVE_CUSTOMER_KEY = "qfeActiveCustomerInfo";
  const DAILY_RESET_ALARM = "salessnap_daily_call_reset";
  const AI_API_KEY_STORAGE = "qfeAiApiKey";
  const AI_PROVIDER_STORAGE = "qfeAiProvider";
  const ADMIN_SECRET_KEY = "qfeAdminSecret";
  const LICENSE_KEY = "qfeLicense";
  const DEVICE_ID_KEY = "qfeDeviceId";
  const DEFAULT_API_URL = "https://salessnap-license-api.seif12300656.workers.dev";
  const VERIFY_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes for periodic sync; page load also checks immediately
  const DEFAULT_COUNTRIES = [
    { code: "EG", name: "Egypt", flag: "🇪🇬", currency: "EGP", currencyLabel: "EGP - Egyptian Pound" },
    { code: "BH", name: "Bahrain", flag: "🇧🇭", currency: "BHD", currencyLabel: "BHD - Bahraini Dinar" },
    { code: "KW", name: "Kuwait", flag: "🇰🇼", currency: "KWD", currencyLabel: "KWD - Kuwaiti Dinar" }
  ];

  const fetchWithTimeout = async (url, options = {}, timeoutMs = 45000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      if (err?.name === "AbortError") {
        throw new Error(`Request timed out (${Math.round(timeoutMs / 1000)}s)`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  const parseStoredList = (raw) => {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      } catch { }
    }
    return [];
  };

  const sortByUpdatedDesc = (arr) =>
    [...(arr || [])].sort((a, b) => {
      const ta = a?.updatedAt ? new Date(a.updatedAt).getTime() : 0;
      const tb = b?.updatedAt ? new Date(b.updatedAt).getTime() : 0;
      return tb - ta;
    });

  const getOrCreateDeviceId = async () => {
    const data = await chrome.storage.local.get([DEVICE_ID_KEY]);
    if (data?.[DEVICE_ID_KEY]) return data[DEVICE_ID_KEY];
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    await chrome.storage.local.set({ [DEVICE_ID_KEY]: id });
    return id;
  };

  const cleanApiUrl = (url) => String(url || DEFAULT_API_URL).trim().replace(/\/+$/, "");

  const formatCallDateContext = (ts = Date.now()) => {
    try {
      return new Date(ts || Date.now()).toLocaleString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true
      });
    } catch {
      return new Date(ts || Date.now()).toISOString();
    }
  };

  const CRM_SUMMARY_SYSTEM_PROMPT = `You are a CRM sales documentation assistant for British Council Egypt / Gulf sales calls.
Given a call recording or raw auto-generated transcript (Egyptian Arabic, Gulf Arabic, English, or mixed) plus the call's date/time, write BOTH a concise Brief AND a detailed plain-text English CRM note in strict JSON format:
{
  "brief": "...",
  "detailed": "..."
}
Rules:
- "brief": Write 2-3 short, crisp plain-text sentences (about 25-45 words) summarizing the customer's main inquiry, the key facts/prices/dates actually stated, and the outcome or agreed next step. Give enough context to understand the call quickly, while keeping it noticeably shorter than "detailed".
- "detailed": Organize the full conversation into smooth, natural, coherent professional CRM English covering all verified details discussed, without copying broken or repetitive ASR speech word-for-word.
- PHONETIC REPAIR ONLY — ZERO ADDITIONS (CRITICAL):
  * Speech-to-text often mangles Arabic phrases phonetically. Fix ONLY clearly garbled words using the surrounding sentence and British Council context (e.g., "المك التقافي البرثاني" = "المركز الثقافي البريطاني" / British Council; "البريفيكيشن" / "الفيرفيكيشن" = Document/Certificate Verification — NEVER IELTS preparation).
  * NEVER invent, assume, guess, or add ANY detail not explicitly spoken in the call. Specifically: NEVER invent an English level (e.g., B1, B2, Intermediate, Beginner), course name, price, discount, branch, date, time, or next step if it was not explicitly mentioned!
- EXACT NUMBERS, PRICES, DATES & TIMES:
  * Preserve EVERY spoken number, price, phone number, credit/hour count, age, date, and time with 100% precision — NEVER drop trailing zeros or round numbers (e.g., 200 MUST be written 200, never 20; 2,000 MUST be 2,000, never 200).
  * Pay close attention to Egyptian & Gulf Arabic spoken numbers: مية = 100, ميتين / مائتين = 200, تلتمية = 300, أربعمية = 400, خمسمية = 500, ستمية = 600, سبعمية = 700, تمنمية = 800, تسعمية = 900, ألف = 1,000, ألفين = 2,000, تلات تلاف = 3,000, أربع تلاف = 4,000, خمس تلاف = 5,000. Convert Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) to Western digits (0-9).
  * When relative days are spoken (e.g., "today", "tomorrow", "next Thursday" / "بكرة", "بعد بكرة", "الخميس الجاي"), resolve them accurately using the provided Call Date/Time.
- SPEAKER ROLES & NAMES (CRITICAL):
  * Always refer to the sales representative simply as "The agent" — NEVER guess, invent, or copy a garbled agent name from a noisy opening greeting.
  * Refer to the caller as "The customer" (or use their name ONLY if confirmed or provided in "Known Customer Name"). Never swap roles: if the caller says "معاك يوسف" ("This is Yusuf"), Yusuf is the customer, NOT the agent.
- BRITISH COUNCIL TERMINOLOGY & MULTI-TOPIC ACCURACY:
  * Recognize branches (Citystars, Agouza, Maadi, Heliopolis, Alexandria), exams (IELTS Academic/General/UKVI booking on the website, exam type, date, online/centre payment), Verification (stamping/certifying an original certificate), and courses (MyClass, English Online, Primary Plus, Secondary Plus, Placement Test).
  * If the customer asks about more than one service, clearly cover EVERY topic and branch/location discussed without merging or dropping details.
- NO NEGATIVE FILLER: Only write facts that WERE discussed — NEVER add negative filler sentences (never write "No specific date, time, price, level, or follow-up was scheduled").
- NOISY ENVIRONMENT FILTERING: Ignore garbled background chatter, faint side conversations from nearby office agents, or nonsensical fragments; summarize ONLY the coherent main conversation between the agent and customer.
- Plain text only (no markdown, no asterisks, no bullet symbols).
- If the audio/transcript has no understandable speech at all, write only: "No clear speech was detected in the call recording."`;

  const cleanBaseMime = (mime) => String(mime || "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";

  const base64ToUint8Array = (b64) => {
    const bin = atob(String(b64 || ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };

  const getLast8PmBoundary = (nowMs = Date.now()) => {
    const d = new Date(nowMs);
    const today8Pm = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 20, 0, 0, 0).getTime();
    if (nowMs >= today8Pm) return today8Pm;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 20, 0, 0, 0).getTime();
  };

  const getNext8PmTimestamp = (nowMs = Date.now()) => {
    const d = new Date(nowMs);
    const today8Pm = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 20, 0, 5, 0).getTime();
    if (nowMs + 10000 < today8Pm) return today8Pm;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 20, 0, 5, 0).getTime();
  };

  const scheduleDailyCallResetAlarm = () => {
    try {
      if (typeof chrome !== "undefined" && chrome.alarms?.create) {
        chrome.alarms.create(DAILY_RESET_ALARM, { when: getNext8PmTimestamp() });
      }
    } catch {}
  };

  const pruneDailyCallData = async ({ forceClear = false } = {}) => {
    try {
      const boundary = getLast8PmBoundary();
      const stored = await chrome.storage.local.get([CALL_HISTORY_KEY, CALL_SUMMARY_STATE_KEY]);
      const rawHist = Array.isArray(stored?.[CALL_HISTORY_KEY]) ? stored[CALL_HISTORY_KEY] : [];
      const nextHist = forceClear
        ? []
        : rawHist
            .filter((item) => Number(item?.endedAt || item?.startedAt || 0) >= boundary)
            .slice(0, 100);

      const toSave = {};
      if (forceClear ? rawHist.length > 0 : nextHist.length !== rawHist.length) {
        toSave[CALL_HISTORY_KEY] = nextHist;
      }

      const curState = stored?.[CALL_SUMMARY_STATE_KEY];
      if (curState) {
        const ts = Number(curState.endedAt || curState.updatedAt || curState.startedAt || 0);
        const isActiveStatus = curState.status === "recording" || curState.status === "processing";
        const isStuckActive = isActiveStatus && ts > 0 && (Date.now() - ts) > 45 * 60 * 1000;
        const isStale = forceClear || isStuckActive || (!isActiveStatus && curState.status !== "idle" && ts > 0 && ts < boundary);
        if (isStale) {
          toSave[CALL_SUMMARY_STATE_KEY] = {
            status: "idle",
            note: forceClear ? "Daily call log reset at 8:00 PM" : "",
            updatedAt: Date.now()
          };
        }
      }

      if (Object.keys(toSave).length > 0) {
        await chrome.storage.local.set(toSave);
      }
      return nextHist;
    } catch {
      return [];
    }
  };

  const digitsOnly = (s) => String(s || "").replace(/\D/g, "");

  const resolveCallIdentity = ({ callerPhone, callerName, sfCustomer }) => {
    const cleanCallerPhone = String(callerPhone || "").trim();
    const cleanCallerName = String(callerName || "").trim();
    const sfAgeMs = sfCustomer?.updatedAt ? (Date.now() - Number(sfCustomer.updatedAt)) : Infinity;
    const sfFresh = sfCustomer && sfAgeMs < 20 * 60 * 1000;
    const sfName = sfFresh ? String(sfCustomer.name || "").trim() : "";
    const sfPhone = sfFresh ? String(sfCustomer.phone || "").trim() : "";

    const phone = cleanCallerPhone || sfPhone || "";

    let phoneMismatch = false;
    let nameMatches = !cleanCallerPhone;
    if (cleanCallerPhone && sfPhone) {
      const a = digitsOnly(cleanCallerPhone);
      const b = digitsOnly(sfPhone);
      const tailLen = Math.min(7, a.length, b.length);
      if (tailLen >= 7 && a.slice(-tailLen) === b.slice(-tailLen)) {
        nameMatches = true;
      } else if (tailLen >= 7) {
        phoneMismatch = true;
      }
    }

    const customerName = (sfName && nameMatches)
      ? sfName
      : (cleanCallerName || (!phoneMismatch && sfFresh && sfAgeMs < 10 * 60 * 1000 ? sfName : "") || "");

    return { customerName, phone };
  };

  const parseAiSummaryJson = (rawText) => {
    const cleaned = String(rawText || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .trim()
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const match = cleaned.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("AI did not return valid JSON");
      parsed = JSON.parse(match[0]);
    }
    const brief = String(parsed?.brief || parsed?.short || "").trim();
    const detailed = String(parsed?.detailed || parsed?.summary || brief || "").trim();
    const transcript = String(parsed?.transcript || "").trim();
    if (!detailed) throw new Error("Empty summary returned by AI");
    return { brief, detailed, transcript };
  };

  const GROQ_CHAT_MODELS = [
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
    "qwen/qwen3.8-27b",
    "llama-3.1-8b-instant",
    "llama-3.3-70b-versatile"
  ];

  const callGroqChatModel = async (apiKey, model, transcript, callDateStr, customerName = "") => {
    const cleanName = String(customerName || "").trim();
    const reqPayload = {
      model,
      temperature: 0,
      max_completion_tokens: 900,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: CRM_SUMMARY_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Call Date/Time: ${callDateStr || formatCallDateContext()}${cleanName ? `\nKnown Customer Name: ${cleanName}` : ""}\nCall transcript:\n${transcript}`
        }
      ]
    };
    let chatRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(reqPayload)
    });
    let chatData = await chatRes.json().catch(() => ({}));
    if (!chatRes.ok) {
      const errMsg = chatData?.error?.message || `Groq model ${model} failed (${chatRes.status})`;
      if (chatRes.status === 400 && /response_format|json_object|max_completion_tokens/i.test(errMsg)) {
        const retryPayload = { ...reqPayload };
        if (/response_format|json_object/i.test(errMsg)) delete retryPayload.response_format;
        if (/max_completion_tokens/i.test(errMsg)) delete retryPayload.max_completion_tokens;
        chatRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(retryPayload)
        });
        chatData = await chatRes.json().catch(() => ({}));
      }
    }
    if (!chatRes.ok) {
      const msg = chatData?.error?.message || `Groq model ${model} failed (${chatRes.status})`;
      const err = new Error(msg);
      err.status = chatRes.status;
      throw err;
    }
    const content = chatData?.choices?.[0]?.message?.content || "";
    return parseAiSummaryJson(content);
  };

  const WHISPER_HALLUCINATION_RE = /^(?:شكراً?\s*(?:جزيلاً|لك|لكم|لمشاهدتكم|للمشاهدة|على المشاهدة|على المتابعة)|اشتركوا?\s*في\s*القناة|ترجمة\s+نانسي.*|thank\s*you(?:\s+for\s+watching)?\.?|thanks\s+for\s+watching\.?|please\s+subscribe\.?|subtitles?\s+by.*|mbc\.?)$/i;

  const extractCleanWhisperTranscript = (trData) => {
    const segs = Array.isArray(trData?.segments) ? trData.segments : [];
    const fallbackText = String(trData?.text || "").trim();
    if (!segs.length) return fallbackText;

    const kept = [];
    const soft = [];
    let noSpeechSum = 0;
    let prevNorm = "";
    for (const seg of segs) {
      const txt = String(seg?.text || "").trim();
      if (!txt) continue;
      const noSpeech = Number(seg?.no_speech_prob ?? 0);
      const logProb = Number(seg?.avg_logprob ?? 0);
      const compRatio = Number(seg?.compression_ratio ?? 0);
      noSpeechSum += noSpeech;

      if (noSpeech > 0.78) continue;
      if (logProb > -1.4 && compRatio <= 2.8) soft.push(txt);
      if (noSpeech > 0.55 && logProb < -0.8) continue;
      if (logProb < -1.35 || compRatio > 2.6) continue;
      if (WHISPER_HALLUCINATION_RE.test(txt) && (noSpeech > 0.35 || logProb < -0.55)) continue;

      const norm = txt.toLowerCase();
      if (norm === prevNorm) continue;
      prevNorm = norm;
      kept.push(txt);
    }

    if (kept.length) return kept.join(" ").trim();
    const avgNoSpeech = noSpeechSum / segs.length;
    if (avgNoSpeech > 0.78) return "";
    if (soft.length) return soft.join(" ").trim();
    return avgNoSpeech <= 0.55 ? fallbackText : "";
  };

  const summarizeDirectWithGroq = async (apiKey, audioBase64, mimeType, callDateStr, customerName = "") => {
    const cleanMime = cleanBaseMime(mimeType);
    const bytes = base64ToUint8Array(audioBase64);
    const ext = cleanMime.includes("ogg") ? "ogg" : "webm";

    let trData = null;
    let lastWhisperErr = null;
    for (const wModel of ["whisper-large-v3", "whisper-large-v3-turbo"]) {
      const form = new FormData();
      form.append("file", new Blob([bytes], { type: cleanMime }), `call.${ext}`);
      form.append("model", wModel);
      form.append("response_format", "verbose_json");
      form.append("temperature", "0");
      form.append(
        "prompt",
        "مساء الخير، صباح الخير، ازيك معاك من المركز الثقافي البريطاني البرتش كاونسل British Council، أساعد حضرتك إزاي يا فندم؟ مظبوط تمام. الأسعار والأرقام: مية 100، ميتين 200، تلتمية 300، أربعمية 400، خمسمية 500، ألف 1000، ألفين 2000، تلات تلاف 3000، أربع تلاف 4000، خمس تلاف 5000، جنيه، دينار، ريال. Verification، فيرفيكيشن، تختيم شهادة، الشهادة الأصلية، سيتي ستارز Citystars، العجوزة Agouza، IELTS آيلتس، MyClass، English Online، Primary Plus، Secondary Plus، Placement Test، WhatsApp، EGP، BHD، KWD."
      );

      const trRes = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form
      });
      const body = await trRes.json().catch(() => ({}));
      if (trRes.ok) {
        trData = body;
        break;
      }
      const wErr = new Error(body?.error?.message || `Groq Whisper failed (${trRes.status})`);
      wErr.status = trRes.status;
      lastWhisperErr = wErr;
      if (trRes.status === 401 || trRes.status === 403) break;
    }
    if (!trData) {
      throw lastWhisperErr || new Error("Groq Whisper transcription failed");
    }

    const transcript = extractCleanWhisperTranscript(trData);
    if (!transcript) {
      return {
        provider: "groq",
        transcript: "",
        brief: "No clear speech detected.",
        detailed: "No clear speech was detected in the call recording."
      };
    }

    const wordCount = transcript.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean).length;
    if (wordCount < 3 || transcript.length < 10) {
      return {
        provider: "groq",
        transcript,
        brief: "Very short call — no details.",
        detailed: "Very short call with no details discussed."
      };
    }

    const tried = new Set();
    let lastChatErr = null;
    for (const model of GROQ_CHAT_MODELS) {
      tried.add(model);
      try {
        const parsed = await callGroqChatModel(apiKey, model, transcript, callDateStr, customerName);
        return { provider: "groq", transcript, brief: parsed.brief, detailed: parsed.detailed };
      } catch (err) {
        lastChatErr = err;
        if (err?.status === 401 || err?.status === 403 || err?.status === 429) throw err;
      }
    }

    try {
      const modelsRes = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (modelsRes.ok) {
        const modelsData = await modelsRes.json().catch(() => ({}));
        const liveIds = (modelsData?.data || [])
          .map((m) => String(m?.id || "").trim())
          .filter(
            (id) =>
              id &&
              !tried.has(id) &&
              !/whisper|guard|safeguard|tts|orpheus|audio|speech|embed|prompt-guard|playai|distil/i.test(id)
          )
          .slice(0, 3);
        for (const model of liveIds) {
          try {
            const parsed = await callGroqChatModel(apiKey, model, transcript, callDateStr, customerName);
            return { provider: "groq", transcript, brief: parsed.brief, detailed: parsed.detailed };
          } catch (err) {
            lastChatErr = err;
          }
        }
      }
    } catch {}

    throw lastChatErr || new Error("Groq summarization failed");
  };

  const summarizeDirectWithGemini = async (apiKey, audioBase64, mimeType, callDateStr, customerName = "") => {
    const cleanMime = cleanBaseMime(mimeType);
    const cleanName = String(customerName || "").trim();
    const prompt = `${CRM_SUMMARY_SYSTEM_PROMPT}\nCall Date/Time: ${callDateStr || formatCallDateContext()}${cleanName ? `\nKnown Customer Name: ${cleanName}` : ""}\nAlso include a "transcript" field in the JSON containing a faithful verbatim transcript of the spoken call.`;
    let lastErr = null;
    for (const model of ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"]) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: cleanMime, data: audioBase64 } }
                ]
              }
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json"
            }
          })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const parsed = parseAiSummaryJson(rawText);
        return { provider: "gemini", transcript: parsed.transcript, brief: parsed.brief, detailed: parsed.detailed };
      }
      const gErr = new Error(data?.error?.message || `Gemini API failed (${res.status})`);
      gErr.status = res.status;
      lastErr = gErr;
      if (res.status === 401 || res.status === 403) break;
    }
    throw lastErr || new Error("Gemini API failed");
  };

  const detectKeyProvider = (apiKey) => {
    const k = String(apiKey || "").trim();
    if (!k) return "";
    if (k.startsWith("gsk_")) return "groq";
    if (k.startsWith("AIza") || k.startsWith("AQ.")) return "gemini";
    return "groq";
  };

  const parseApiKeys = (raw) => {
    const items = String(raw || "")
      .split(/[\r\n,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const key of items) {
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ key, provider: detectKeyProvider(key) });
    }
    return out;
  };

  const buildKeyAttemptPlan = (pref, rawKeys) => {
    const p = String(pref || "auto").toLowerCase();
    if (p === "server") return [];
    const all = parseApiKeys(rawKeys);
    if (p === "groq") {
      return all
        .filter((item) => item.provider === "groq")
        .map((item, idx) => ({ ...item, provider: "groq", index: idx + 1 }));
    }
    if (p === "gemini") {
      return all
        .filter((item) => item.provider === "gemini")
        .map((item, idx) => ({ ...item, provider: "gemini", index: idx + 1 }));
    }
    return all.map((item, idx) => ({ ...item, index: idx + 1 }));
  };

  const getClientVersion = () => {
    try {
      return chrome.runtime?.getManifest?.().version || "1.19.0";
    } catch {
      return "1.19.0";
    }
  };

  const isAiAllowedForLicense = (lic) =>
    Boolean(lic && lic.status === "active" && (lic.plan === "OWNER" || lic.aiEnabled === true));

  const handleSummarizeZiwoCall = async ({ audioBase64, mimeType, durationSec, startedAt, endedAt, direction, callerPhone, callerName } = {}) => {
    const cleanDirection = direction === "inbound" ? "inbound" : (direction === "outbound" ? "outbound" : "");
    let identity = { customerName: "", phone: "" };
    try {
      await pruneDailyCallData();
      const ctxStored = await chrome.storage.local.get([
        AI_API_KEY_STORAGE,
        AI_PROVIDER_STORAGE,
        LICENSE_KEY,
        ACTIVE_CUSTOMER_KEY
      ]);
      if (!isAiAllowedForLicense(ctxStored?.[LICENSE_KEY])) {
        return { ok: false, error: "Call AI is not enabled for your license." };
      }
      identity = resolveCallIdentity({
        callerPhone,
        callerName,
        sfCustomer: ctxStored?.[ACTIVE_CUSTOMER_KEY]
      });

      const processingStartedAt = Date.now();
      await chrome.storage.local.set({
        [CALL_SUMMARY_STATE_KEY]: {
          status: "processing",
          startedAt: startedAt || processingStartedAt,
          endedAt: endedAt || processingStartedAt,
          durationSec: Number(durationSec) || 0,
          direction: cleanDirection,
          customerName: identity.customerName,
          phone: identity.phone,
          updatedAt: processingStartedAt
        }
      });

      const rawKeys = ctxStored?.[AI_API_KEY_STORAGE];
      const pref = String(ctxStored?.[AI_PROVIDER_STORAGE] || "auto").toLowerCase();
      const keyAttempts = buildKeyAttemptPlan(pref, rawKeys);

      let result = null;
      const errors = [];
      const callDateStr = formatCallDateContext(endedAt || startedAt || Date.now());

      for (const attempt of keyAttempts) {
        try {
          const out = attempt.provider === "gemini"
            ? await summarizeDirectWithGemini(attempt.key, audioBase64, mimeType, callDateStr, identity.customerName)
            : await summarizeDirectWithGroq(attempt.key, audioBase64, mimeType, callDateStr, identity.customerName);
          const baseName = attempt.provider === "groq" ? "Groq" : "Gemini";
          result = {
            ...out,
            providerLabel: keyAttempts.length > 1 ? `${baseName} #${attempt.index}` : baseName
          };
          break;
        } catch (err) {
          const baseName = attempt.provider === "groq" ? "Groq" : "Gemini";
          errors.push(`#${attempt.index} (${baseName}): ${err?.message || "Failed"}`);
        }
      }

      if (!result && (pref === "auto" || pref === "server")) {
        const lic = ctxStored?.[LICENSE_KEY];
        if (lic?.key && lic?.status === "active") {
          try {
            const deviceId = await getOrCreateDeviceId();
            const baseUrl = cleanApiUrl(lic.apiUrl);
            const res = await fetchWithTimeout(`${baseUrl}/api/ai/summarize-call`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                key: lic.key,
                deviceId,
                clientVersion: getClientVersion(),
                callDateStr,
                customerName: identity.customerName,
                audioBase64,
                mimeType
              })
            }, 60000);
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data?.ok) {
              throw new Error(data?.error || `AI server failed (${res.status})`);
            }
            result = {
              provider: data.provider || "server",
              providerLabel: "Cloud",
              transcript: data.transcript || "",
              brief: data.brief || data.short || "",
              detailed: data.detailed || data.short || ""
            };
          } catch (err) {
            errors.push(`Cloud: ${err?.message || "Failed"}`);
          }
        }
      }

      if (!result) {
        if (errors.length) {
          throw new Error(errors.join(" | "));
        }
        throw new Error("Activate your license or add free Groq/Gemini keys in Settings.");
      }

      const callId = `call-${endedAt || Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const historyEntry = {
        id: callId,
        customerName: identity.customerName,
        phone: identity.phone,
        direction: cleanDirection,
        durationSec: Number(durationSec) || 0,
        startedAt: startedAt || Date.now(),
        endedAt: endedAt || Date.now(),
        brief: result.brief || "",
        detailed: result.detailed,
        transcript: result.transcript || "",
        provider: result.provider || "auto",
        providerLabel: result.providerLabel || ""
      };

      // Re-read latest history & active state to avoid clobbering a concurrent recording or 8:00 PM reset
      const latestSt = await chrome.storage.local.get([CALL_HISTORY_KEY, CALL_SUMMARY_STATE_KEY]);
      const latestHist = Array.isArray(latestSt?.[CALL_HISTORY_KEY]) ? latestSt[CALL_HISTORY_KEY] : [];
      const boundary = getLast8PmBoundary();
      const entryTs = Number(historyEntry.endedAt || historyEntry.startedAt || 0);
      const nextHistory = [
        ...(entryTs >= boundary ? [historyEntry] : []),
        ...latestHist.filter((item) => item?.id !== callId && Number(item?.endedAt || item?.startedAt || 0) >= boundary)
      ].slice(0, 100);

      const readyState = {
        id: callId,
        status: "ready",
        brief: result.brief || "",
        detailed: result.detailed,
        transcript: result.transcript || "",
        provider: result.provider || "auto",
        providerLabel: result.providerLabel || "",
        durationSec: Number(durationSec) || 0,
        startedAt: startedAt || Date.now(),
        endedAt: endedAt || Date.now(),
        direction: cleanDirection,
        customerName: identity.customerName,
        phone: identity.phone,
        updatedAt: Date.now()
      };

      const latestState = latestSt?.[CALL_SUMMARY_STATE_KEY];
      const toSave = { [CALL_HISTORY_KEY]: nextHistory };
      if (latestState?.status === "recording") {
        // Keep active recording state intact, update prevSummary so ready summary is preserved
        toSave[CALL_SUMMARY_STATE_KEY] = { ...latestState, prevSummary: readyState };
      } else {
        toSave[CALL_SUMMARY_STATE_KEY] = readyState;
      }
      await chrome.storage.local.set(toSave);
      return { ok: true, state: readyState };
    } catch (err) {
      const errState = {
        status: "error",
        error: err?.message || "Failed to summarize call",
        durationSec: Number(durationSec) || 0,
        startedAt: startedAt || Date.now(),
        endedAt: endedAt || Date.now(),
        direction: cleanDirection,
        customerName: identity.customerName,
        phone: identity.phone,
        updatedAt: Date.now()
      };
      try {
        const latestSt = await chrome.storage.local.get([CALL_SUMMARY_STATE_KEY]);
        if (latestSt?.[CALL_SUMMARY_STATE_KEY]?.status !== "recording") {
          await chrome.storage.local.set({ [CALL_SUMMARY_STATE_KEY]: errState });
        }
      } catch {}
      return { ok: false, error: errState.error };
    }
  };

  const testSingleKey = async (provider, apiKey) => {
    if (provider === "groq") {
      const res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return { ok: false, error: errData?.error?.message || `Groq key rejected (${res.status})` };
      }
      return { ok: true };
    }
    let res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash",
      { headers: { "x-goog-api-key": apiKey } }
    );
    if (!res.ok) {
      res = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "hi" }] }],
            generationConfig: { maxOutputTokens: 4 }
          })
        }
      );
    }
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { ok: false, error: errData?.error?.message || `Gemini key rejected (${res.status})` };
    }
    return { ok: true };
  };

  const testAiConnection = async () => {
    try {
      const stored = await chrome.storage.local.get([AI_API_KEY_STORAGE, AI_PROVIDER_STORAGE, LICENSE_KEY]);
      if (!isAiAllowedForLicense(stored?.[LICENSE_KEY])) {
        return { ok: false, error: "Call AI is not enabled for your license." };
      }
      const rawKeys = stored?.[AI_API_KEY_STORAGE];
      const pref = String(stored?.[AI_PROVIDER_STORAGE] || "auto").toLowerCase();

      const checkCloudServer = async () => {
        const lic = stored?.[LICENSE_KEY];
        if (!lic?.key) return { ok: false, error: "No active license for Cloud Server." };
        const deviceId = await getOrCreateDeviceId();
        const baseUrl = cleanApiUrl(lic.apiUrl);
        const res = await fetchWithTimeout(`${baseUrl}/api/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: lic.key, deviceId, clientVersion: getClientVersion() })
        }, 12000);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok) {
          return { ok: false, error: data?.error || `Cloud Server unreachable (${res.status})` };
        }
        if (!data.aiEnabled && data.plan !== "OWNER") {
          return { ok: false, error: "Call AI is not enabled for your license on the server." };
        }
        return { ok: true, message: "✓ SalesSnap Cloud Server AI connected & license verified." };
      };

      if (pref === "server") {
        return await checkCloudServer();
      }

      const keyAttempts = buildKeyAttemptPlan(pref, rawKeys);
      if (!keyAttempts.length) {
        if (pref === "auto") {
          return await checkCloudServer();
        }
        return {
          ok: false,
          error: pref === "groq"
            ? "No Groq keys (gsk_...) found. Add a Groq key or switch AI Provider to Auto Failover."
            : pref === "gemini"
              ? "No Gemini keys (AIza... / AQ....) found. Add a Gemini key or switch AI Provider to Auto Failover."
              : "Add at least one Groq (gsk_...) or Gemini (AQ.... / AIza...) key first."
        };
      }

      const results = await Promise.all(
        keyAttempts.map(async (attempt) => {
          try {
            const check = await testSingleKey(attempt.provider, attempt.key);
            return { ...attempt, ...check };
          } catch (err) {
            return { ...attempt, ok: false, error: err?.message || "Request failed" };
          }
        })
      );

      let okCount = 0;
      const lines = results.map((r) => {
        const label = r.provider === "groq" ? "Groq" : "Gemini";
        if (r.ok) {
          okCount++;
          return `✓ #${r.index} ${label}: Valid & ready`;
        }
        return `✗ #${r.index} ${label}: ${r.error || "Rejected"}`;
      });

      if (okCount === 0) {
        return { ok: false, error: lines.join("\n") };
      }
      return { ok: true, message: lines.join("\n") };
    } catch (err) {
      return { ok: false, error: err?.message || "Connection test failed" };
    }
  };

  const activateLicense = async ({ key, apiUrl }) => {
    const cleanKey = String(key || "").trim().toUpperCase();
    const baseUrl = cleanApiUrl(apiUrl);
    if (!cleanKey) return { ok: false, error: "Please enter a license key." };

    const deviceId = await getOrCreateDeviceId();
    try {
      const res = await fetch(`${baseUrl}/api/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: cleanKey,
          deviceId,
          supportsMultiCountry: true,
          clientVersion: getClientVersion()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || `Activation failed (${res.status})` };
      }

      const licenseState = {
        key: data.key || cleanKey,
        status: "active",
        plan: data.plan || "PRO",
        aiEnabled: Boolean(data.aiEnabled),
        expiresAt: data.expiresAt || null,
        apiUrl: baseUrl,
        workflowsVersion: data.workflowsVersion || null,
        lastVerifiedAt: Date.now()
      };

      const storedBefore = await chrome.storage.local.get([SELECTED_COUNTRY_KEY]);
      const toSave = { [LICENSE_KEY]: licenseState };
      const nextCountries = Array.isArray(data.countries) && data.countries.length > 0
        ? data.countries
        : DEFAULT_COUNTRIES;
      toSave[COUNTRIES_KEY] = nextCountries;
      const curCountry = String(storedBefore?.[SELECTED_COUNTRY_KEY] || "").trim().toUpperCase();
      if (!curCountry || !nextCountries.some((c) => String(c?.code || "").toUpperCase() === curCountry)) {
        toSave[SELECTED_COUNTRY_KEY] = String(nextCountries[0]?.code || "EG").toUpperCase();
      }
      if (Array.isArray(data.workflows)) {
        toSave[STORAGE_KEY] = JSON.stringify(data.workflows);
      }
      await chrome.storage.local.set(toSave);
      scheduleMenuRebuild();
      return { ok: true, license: licenseState };
    } catch (err) {
      return { ok: false, error: `Network error: ${err?.message || "Cannot reach license server"}` };
    }
  };

  const verifyLicense = async (force = false) => {
    const stored = await chrome.storage.local.get([LICENSE_KEY]);
    const lic = stored?.[LICENSE_KEY];
    if (!lic || !lic.key || lic.status !== "active") {
      return { ok: false, status: "locked" };
    }

    if (lic.expiresAt && Date.now() > new Date(lic.expiresAt).getTime()) {
      await chrome.storage.local.set({
        [LICENSE_KEY]: { ...lic, status: "locked", error: "License expired" }
      });
      await chrome.storage.local.remove([STORAGE_KEY]);
      scheduleMenuRebuild();
      return { ok: false, error: "License expired" };
    }

    if (!force && typeof lic.aiEnabled === "boolean" && lic.lastVerifiedAt && Date.now() - lic.lastVerifiedAt < VERIFY_INTERVAL_MS) {
      return { ok: true, license: lic };
    }

    const deviceId = await getOrCreateDeviceId();
    const baseUrl = cleanApiUrl(lic.apiUrl);
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: lic.key,
          deviceId,
          workflowsVersion: lic.workflowsVersion || null,
          supportsMultiCountry: true,
          clientVersion: getClientVersion()
        })
      }, 15000);
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403 || (res.status < 500 && data?.ok === false)) {
        await chrome.storage.local.set({
          [LICENSE_KEY]: { ...lic, status: "locked", error: data?.error || "License invalid" }
        });
        await chrome.storage.local.remove([STORAGE_KEY]);
        scheduleMenuRebuild();
        return { ok: false, error: data?.error || "License invalid" };
      }
      if (res.ok && data?.ok) {
        const updated = {
          ...lic,
          plan: data.plan || lic.plan,
          aiEnabled: Boolean(data.aiEnabled),
          expiresAt: "expiresAt" in data ? (data.expiresAt || null) : lic.expiresAt,
          workflowsVersion: data.workflowsVersion || lic.workflowsVersion || null,
          lastVerifiedAt: Date.now(),
          error: null
        };
        const toSave = { [LICENSE_KEY]: updated };
        const hasNewCountries = Array.isArray(data.countries) && data.countries.length > 0;
        const hasNewWorkflows = Array.isArray(data.workflows);
        if (hasNewCountries) {
          toSave[COUNTRIES_KEY] = data.countries;
          const stCountry = await chrome.storage.local.get([SELECTED_COUNTRY_KEY]);
          const curCode = String(stCountry?.[SELECTED_COUNTRY_KEY] || "").trim().toUpperCase();
          if (!curCode || !data.countries.some((c) => String(c?.code || "").toUpperCase() === curCode)) {
            toSave[SELECTED_COUNTRY_KEY] = String(data.countries[0]?.code || "EG").toUpperCase();
          }
        }
        if (hasNewWorkflows) {
          toSave[STORAGE_KEY] = JSON.stringify(data.workflows);
        }
        await chrome.storage.local.set(toSave);
        if (hasNewWorkflows || hasNewCountries) scheduleMenuRebuild();
        return { ok: true, license: updated };
      }
    } catch {
      // Offline grace: keep current active state if temporarily unreachable
    }
    return { ok: true, license: lic };
  };

  const syncOwnerCloudWorkflows = async (secret) => {
    const cleanSecret = String(secret || "").trim();
    if (!cleanSecret) return { ok: false, error: "Please enter your Admin Secret first." };
    const stored = await chrome.storage.local.get([LICENSE_KEY, SELECTED_COUNTRY_KEY]);
    const lic = stored?.[LICENSE_KEY];
    if (!lic || lic.status !== "active" || lic.plan !== "OWNER") {
      return { ok: false, error: "Owner license required for cloud catalog sync." };
    }
    const baseUrl = cleanApiUrl(lic.apiUrl);
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/admin/workflows`, {
        method: "GET",
        headers: { "x-admin-secret": cleanSecret }
      }, 15000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || `Cloud sync failed (${res.status})` };
      }
      const nextCountries = Array.isArray(data.countries) && data.countries.length
        ? data.countries
        : DEFAULT_COUNTRIES;
      const nextWorkflows = Array.isArray(data.workflows) ? data.workflows : [];
      const curCountry = String(stored?.[SELECTED_COUNTRY_KEY] || "").trim().toUpperCase();
      const validCountry = nextCountries.some((c) => String(c?.code || "").toUpperCase() === curCountry)
        ? curCountry
        : String(nextCountries[0]?.code || "EG").toUpperCase();
      await chrome.storage.local.set({
        [ADMIN_SECRET_KEY]: cleanSecret,
        [COUNTRIES_KEY]: nextCountries,
        [SELECTED_COUNTRY_KEY]: validCountry,
        [STORAGE_KEY]: JSON.stringify(nextWorkflows)
      });
      scheduleMenuRebuild();
      return {
        ok: true,
        workflowsCount: nextWorkflows.length,
        countriesCount: nextCountries.length
      };
    } catch (err) {
      return { ok: false, error: err?.message || "Network error during cloud sync." };
    }
  };

  const deactivateLicense = async () => {
    await chrome.storage.local.remove([
      LICENSE_KEY,
      STORAGE_KEY,
      ADMIN_SECRET_KEY,
      CALL_HISTORY_KEY,
      CALL_SUMMARY_STATE_KEY,
      ACTIVE_CUSTOMER_KEY
    ]);
    scheduleMenuRebuild();
    return { ok: true };
  };

  // Context menus
  const ROOT_ID = "salessnap_root";
  const PROFILES_ID = "salessnap_profiles";
  const RESOURCES_ID = "salessnap_resources";
  const FILL_FIELD_ID = "salessnap_fill_field";
  const PROFILE_PREFIX = "salessnap_profile_item_";
  const RESOURCE_PREFIX = "salessnap_resource_item_";
  const FIELD_PREFIX = "salessnap_field_item_";
  const FIELD_SEP = "__FIELD__";

  let menuRebuildTimer = null;
  let menuRebuildGen = 0;
  const rebuildContextMenus = async () => {
    if (!chrome.contextMenus) return;
    const gen = ++menuRebuildGen;
    try {
      const data = await chrome.storage.local.get(["resources", "profiles", LICENSE_KEY, SELECTED_COUNTRY_KEY]);
      if (gen !== menuRebuildGen) return;
      if (data?.[LICENSE_KEY]?.status !== "active") {
        chrome.contextMenus.removeAll(() => void chrome.runtime?.lastError);
        return;
      }
      const selectedCountry = String(data?.[SELECTED_COUNTRY_KEY] || "EG").trim().toUpperCase();
      // Preserve exact Admin / stored array order rather than sorting by updatedAt
      const resources = parseStoredList(data?.resources).filter(
        (r) => String(r?.country || "EG").trim().toUpperCase() === selectedCountry
      );
      const profiles = sortByUpdatedDesc(parseStoredList(data?.profiles));

      const items = [
        { id: ROOT_ID, title: "SalesSnap", contexts: ["all"] },
        { id: RESOURCES_ID, parentId: ROOT_ID, title: "Workflows", contexts: ["all"] },
        { id: PROFILES_ID, parentId: ROOT_ID, title: "Profiles", contexts: ["all"] },
        { id: FILL_FIELD_ID, parentId: ROOT_ID, title: "Fill this field", contexts: ["editable"] }
      ];

      for (const r of resources) {
        if (!r?.id || !r?.name) continue;
        items.push({ id: `${RESOURCE_PREFIX}${r.id}`, parentId: RESOURCES_ID, title: r.name, contexts: ["all"] });
      }

      for (const p of profiles) {
        if (!p?.id || !p?.name) continue;
        items.push({ id: `${PROFILE_PREFIX}${p.id}`, parentId: PROFILES_ID, title: p.name, contexts: ["all"] });
        if (Array.isArray(p.fields) && p.fields.length) {
          const fpId = `salessnap_fill_profile_${p.id}`;
          items.push({ id: fpId, parentId: FILL_FIELD_ID, title: p.name, contexts: ["editable"] });
          for (const f of p.fields) {
            if (!f?.key) continue;
            items.push({
              id: `${FIELD_PREFIX}${p.id}${FIELD_SEP}${encodeURIComponent(f.key)}`,
              parentId: fpId,
              title: f.key,
              contexts: ["editable"]
            });
          }
        }
      }

      chrome.contextMenus.removeAll(() => {
        if (gen !== menuRebuildGen) return;
        for (const item of items) {
          chrome.contextMenus.create(item, () => void chrome.runtime?.lastError);
        }
      });
    } catch { }
  };

  const scheduleMenuRebuild = () => {
    if (menuRebuildTimer) clearTimeout(menuRebuildTimer);
    menuRebuildTimer = setTimeout(rebuildContextMenus, 250);
  };

  if (typeof chrome !== "undefined" && chrome.runtime) {
    scheduleDailyCallResetAlarm();
    pruneDailyCallData();

    chrome.alarms?.onAlarm?.addListener((alarm) => {
      if (alarm?.name === DAILY_RESET_ALARM) {
        pruneDailyCallData({ forceClear: true });
        scheduleDailyCallResetAlarm();
      }
    });

    chrome.runtime.onInstalled?.addListener(() => {
      verifyLicense(true);
      scheduleMenuRebuild();
      scheduleDailyCallResetAlarm();
      pruneDailyCallData();
    });
    chrome.runtime.onStartup?.addListener(() => {
      verifyLicense(true);
      scheduleMenuRebuild();
      scheduleDailyCallResetAlarm();
      pruneDailyCallData();
    });
    chrome.tabs?.onUpdated?.addListener(async (_tabId, changeInfo, tab) => {
      if (changeInfo.status === "complete" && tab?.active) {
        verifyLicense(false);
      }
    });
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && (changes.resources || changes.profiles || changes[LICENSE_KEY] || changes[SELECTED_COUNTRY_KEY] || changes[COUNTRIES_KEY])) {
        scheduleMenuRebuild();
      }
    });
    chrome.contextMenus?.onClicked?.addListener(async (info, tab) => {
      const id = String(info.menuItemId || "");
      let body = null;
      if (id.startsWith(FIELD_PREFIX)) {
        const [profileId, rawKey] = id.slice(FIELD_PREFIX.length).split(FIELD_SEP);
        body = { type: "fill-field", profileId, fieldKey: decodeURIComponent(rawKey || "") };
      } else if (id.startsWith(RESOURCE_PREFIX)) {
        body = { type: "resource", id: id.slice(RESOURCE_PREFIX.length) };
      } else if (id.startsWith(PROFILE_PREFIX)) {
        body = { type: "profile", id: id.slice(PROFILE_PREFIX.length) };
      }
      if (!body) return;
      try {
        let targetTabId = tab?.id;
        if (typeof targetTabId !== "number") {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          targetTabId = activeTab?.id;
        }
        if (typeof targetTabId === "number") {
          chrome.tabs.sendMessage(targetTabId, { name: "content", body }, () => void chrome.runtime?.lastError);
        }
      } catch { }
    });

    chrome.runtime.onConnect?.addListener((port) => {
      if (!port || port.name !== "salessnap-bg-timer") return;
      const timers = new Map();
      const tabId = port.sender?.tab?.id;
      let workflowActive = false;
      let shouldRestoreDiscardable = false;

      const restoreDiscardable = () => {
        if (!shouldRestoreDiscardable || typeof tabId !== "number" || !chrome.tabs?.update) return;
        shouldRestoreDiscardable = false;
        try {
          chrome.tabs.update(tabId, { autoDiscardable: true }, () => void chrome.runtime?.lastError);
        } catch {}
      };

      port.onMessage.addListener((msg) => {
        if (!msg || typeof msg !== "object") return;
        if (msg.action === "SET_TIMER") {
          const id = msg.id;
          const ms = Math.max(0, Math.min(60000, Number(msg.ms) || 0));
          if (timers.has(id)) {
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
          const handle = setTimeout(() => {
            timers.delete(id);
            try {
              port.postMessage({ action: "TIMER_FIRED", id });
            } catch {}
          }, ms);
          timers.set(id, handle);
          return;
        }
        if (msg.action === "CLEAR_TIMER") {
          const id = msg.id;
          if (timers.has(id)) {
            clearTimeout(timers.get(id));
            timers.delete(id);
          }
          return;
        }
        if (msg.action === "WORKFLOW_START") {
          workflowActive = true;
          if (typeof tabId === "number" && chrome.tabs?.get && chrome.tabs?.update) {
            try {
              chrome.tabs.get(tabId, (tab) => {
                if (chrome.runtime?.lastError || !tab || !workflowActive) return;
                if (tab.autoDiscardable !== false) {
                  shouldRestoreDiscardable = true;
                  chrome.tabs.update(tabId, { autoDiscardable: false }, () => void chrome.runtime?.lastError);
                }
              });
            } catch {}
          }
          return;
        }
        if (msg.action === "WORKFLOW_END") {
          workflowActive = false;
          restoreDiscardable();
        }
      });

      port.onDisconnect.addListener(() => {
        for (const handle of timers.values()) {
          clearTimeout(handle);
        }
        timers.clear();
        if (workflowActive) {
          workflowActive = false;
          restoreDiscardable();
        }
      });
    });

    chrome.runtime.onMessage?.addListener((msg, _sender, sendResponse) => {
      if (!msg) return false;
      const safeSend = (promise) => {
        Promise.resolve(promise)
          .then(sendResponse)
          .catch((err) => sendResponse({ ok: false, error: err?.message || "Unexpected error" }));
        return true;
      };
      if (msg.name === "activateLicense") {
        return safeSend(activateLicense(msg.body || {}));
      }
      if (msg.name === "verifyLicense") {
        return safeSend(verifyLicense(Boolean(msg.force)));
      }
      if (msg.name === "deactivateLicense") {
        return safeSend(deactivateLicense());
      }
      if (msg.name === "syncOwnerCloudWorkflows") {
        return safeSend(syncOwnerCloudWorkflows(msg.secret));
      }
      if (msg.name === "resetStarterResources") {
        return safeSend(
          chrome.storage.local.get([LICENSE_KEY]).then((st) => {
            const lic = st?.[LICENSE_KEY];
            if (!lic?.key) {
              return { ok: false, error: "License required" };
            }
            return activateLicense({ key: lic.key, apiUrl: lic.apiUrl }).then((r) => ({
              ok: Boolean(r?.ok),
              error: r?.error
            }));
          })
        );
      }
      if (msg.name === "resetCallAiState") {
        return safeSend(
          chrome.storage.local
            .set({
              [CALL_SUMMARY_STATE_KEY]: {
                status: "idle",
                note: "Reset manually",
                updatedAt: Date.now()
              }
            })
            .then(() => ({ ok: true }))
        );
      }
      if (msg.name === "ziwoCallRecordingStarted") {
        return safeSend(
          chrome.storage.local
            .get([CALL_SUMMARY_STATE_KEY, ACTIVE_CUSTOMER_KEY, LICENSE_KEY])
            .then((st) => {
              if (!isAiAllowedForLicense(st?.[LICENSE_KEY])) return { ok: false };
              const cur = st?.[CALL_SUMMARY_STATE_KEY];
              const prevReady = cur?.status === "ready" ? cur : (cur?.prevSummary || null);
              const idInfo = resolveCallIdentity({
                callerPhone: msg.callerPhone,
                callerName: msg.callerName,
                sfCustomer: st?.[ACTIVE_CUSTOMER_KEY]
              });
              return chrome.storage.local
                .set({
                  [CALL_SUMMARY_STATE_KEY]: {
                    status: "recording",
                    startedAt: msg.startedAt || Date.now(),
                    direction: msg.direction === "inbound" ? "inbound" : (msg.direction === "outbound" ? "outbound" : ""),
                    customerName: idInfo.customerName,
                    phone: idInfo.phone,
                    updatedAt: Date.now(),
                    ...(prevReady ? { prevSummary: prevReady } : {})
                  }
                })
                .then(() => ({ ok: true }));
            })
        );
      }
      if (msg.name === "ziwoCallRecordingSkipped") {
        return safeSend(
          chrome.storage.local.get([CALL_SUMMARY_STATE_KEY]).then((st) => {
            const cur = st?.[CALL_SUMMARY_STATE_KEY];
            if (cur?.status !== "recording") return { ok: true };
            if (cur.prevSummary) {
              return chrome.storage.local
                .set({ [CALL_SUMMARY_STATE_KEY]: cur.prevSummary })
                .then(() => ({ ok: true }));
            }
            return chrome.storage.local
              .set({
                [CALL_SUMMARY_STATE_KEY]: {
                  status: "idle",
                  note: msg.reason || "Call too short",
                  updatedAt: Date.now()
                }
              })
              .then(() => ({ ok: true }));
          })
        );
      }
      if (msg.name === "summarizeZiwoCall") {
        return safeSend(handleSummarizeZiwoCall(msg));
      }
      if (msg.name === "testAiConnection") {
        return safeSend(testAiConnection());
      }
      if (msg.name === "openExtensionOptions") {
        try {
          if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
          else chrome.tabs.create({ url: chrome.runtime.getURL("/options.html") });
        } catch {}
        sendResponse({ ok: true });
        return false;
      }
      return false;
    });
  }
})();
