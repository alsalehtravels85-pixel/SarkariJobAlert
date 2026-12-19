/* Optional browser job alerts. Never prompt on page load. */
(() => {
  "use strict";
  const section = document.getElementById("jobNotificationsOptIn");
  const button = document.getElementById("enableJobNotifications");
  const status = document.getElementById("pushNotificationStatus");
  if (!section || !button || !status || !isSecureContext ||
      !("Notification" in window) || !("serviceWorker" in navigator) ||
      !("PushManager" in window)) return;

  const say = message => { status.textContent = message; };
  const subscriptionKey = "sjaJobAlertsOptedIn";
  const optInLabel = button.textContent;
  const optInAria = button.getAttribute("aria-label");
  let subscribedHere = false;
  let inFlight = false;

  function syncOptIn() {
    if (inFlight) return;
    let saved = false;
    try { saved = localStorage.getItem(subscriptionKey) === "1"; } catch (_) {}
    if (Notification.permission !== "granted") {
      if (saved) {
        try { localStorage.removeItem(subscriptionKey); } catch (_) {}
      }
      if (subscribedHere || saved || section.hidden) {
        button.textContent = optInLabel;
        button.setAttribute("aria-label", optInAria);
        button.disabled = false;
        say("");
      }
      subscribedHere = false;
    }
    section.hidden = Notification.permission === "granted" && (subscribedHere || saved);
  }

  const sdkRoot = "https://www.gstatic.com/firebasejs/10.13.2/";
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(() => finish(false), 12000);
      function finish(ok) {
        clearTimeout(timeout);
        script.onload = script.onerror = null;
        if (ok) resolve();
        else { script.remove(); reject(new Error("Push dependency could not load")); }
      }
      script.onload = () => finish(true);
      script.onerror = () => finish(false);
      script.src = src;
      document.head.append(script);
    });
  }

  function waitUntilActive(registration) {
    if (registration.active) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const worker = registration.installing || registration.waiting;
      if (!worker) { reject(new Error("Missing service worker")); return; }
      const timeout = setTimeout(() => finish(false), 15000);
      function finish(ok) {
        clearTimeout(timeout);
        worker.removeEventListener("statechange", onState);
        if (ok) resolve(); else reject(new Error("Service worker not active"));
      }
      function onState() {
        if (registration.active?.state === "activated" || worker.state === "activated") finish(true);
        else if (worker.state === "redundant") finish(false);
      }
      worker.addEventListener("statechange", onState);
      onState();
    });
  }

  button.addEventListener("click", async event => {
    if (!event.isTrusted || inFlight || section.hidden) return;
    const blocked = "इस साइट की सूचनाएँ बंद हैं। ब्राउज़र की साइट सेटिंग में अनुमति दें, फिर यहाँ दबाएँ।";
    inFlight = true;
    button.disabled = true;
    let subscribed = false;
    try {
      // Call synchronously from the real click, before any network waits.
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission() : Notification.permission;
      if (permission === "denied") { say(blocked); return; }
      if (permission !== "granted") { say("अलर्ट चालू नहीं किए गए। जब चाहें फिर से दबाएँ।"); return; }

      say("अलर्ट चालू हो रहे हैं…");
      const cfg = window.SJA_CONFIG || {};
      if (!window.supabase || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
        throw new Error("Push database config unavailable");
      }
      if (!window.SJA_FIREBASE_CONFIG) await loadScript("/firebase-config.js?v=20261219-verified-project");
      if (!window.firebase?.initializeApp) await loadScript(sdkRoot + "firebase-app-compat.js");
      if (!window.firebase?.messaging) await loadScript(sdkRoot + "firebase-messaging-compat.js");
      if (!await window.firebase.messaging.isSupported()) {
        say("इस ब्राउज़र में नौकरी अलर्ट उपलब्ध नहीं हैं।");
        return;
      }
      const fc = window.SJA_FIREBASE_CONFIG;
      if (!fc?.projectId || !window.SJA_VAPID_PUBLIC_KEY) throw new Error("Push config unavailable");
      if (!window.firebase.apps.length) window.firebase.initializeApp(fc);
      const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js", {
        scope: "/",
        updateViaCache: "none"
      });
      await waitUntilActive(registration);

      const token = await window.firebase.messaging().getToken({
        vapidKey: window.SJA_VAPID_PUBLIC_KEY,
        serviceWorkerRegistration: registration
      });
      if (!token) throw new Error("Push token unavailable");

      const db = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
      const { error } = await db.from("push_subscriptions").insert({ token });
      if (error && error.code !== "23505") throw error;

      subscribed = true;
      subscribedHere = true;
      try { localStorage.setItem(subscriptionKey, "1"); } catch (_) {}
      button.textContent = "✓ नौकरी अलर्ट चालू हैं";
      button.setAttribute("aria-label", "नौकरी अलर्ट चालू हैं");
      say("इन्हें ब्राउज़र की साइट सेटिंग से बंद कर सकते हैं।");
    } catch (_) {
      say(Notification.permission === "denied" ? blocked : "अलर्ट चालू नहीं हो पाए। थोड़ी देर बाद फिर से दबाएँ।");
    } finally {
      inFlight = false;
      button.disabled = subscribed;
      if (subscribed) setTimeout(syncOptIn, 1000);
    }
  });

  syncOptIn();
  window.addEventListener("focus", syncOptIn);
  window.addEventListener("pageshow", syncOptIn);
  window.addEventListener("storage", event => { if (event.key === subscriptionKey) syncOptIn(); });
})();
