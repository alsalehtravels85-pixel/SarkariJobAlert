(() => {
  "use strict";

  const cfg = window.SJA_CONFIG || {};
  const configured =
    cfg.SUPABASE_URL &&
    cfg.SUPABASE_ANON_KEY &&
    cfg.SUPABASE_URL.startsWith("https://") &&
    !cfg.SUPABASE_URL.includes("PASTE_") &&
    !cfg.SUPABASE_ANON_KEY.includes("PASTE_");

  const supabase =
    configured && window.supabase
      ? window.supabase.createClient(
          cfg.SUPABASE_URL,
          cfg.SUPABASE_ANON_KEY
        )
      : null;

  const $ = (s, root = document) => root.querySelector(s);

  const grid = $("#jobGrid");
  const count = $("#resultCount");
  const detailDialog = $("#detailDialog");
  const adminDialog = $("#adminDialog");

  let allJobs = [];
  let activeCategory = "All";
  let searchTerm = "";
  let currentUser = null;
  let editingId = null;
  let showAllJobs = false;

  function displayCategory(value) {
    const category = String(value || "").trim();

    const normalized = category.toLocaleLowerCase("hi-IN").replace(/\s+/g, " ").trim();
    if (["all", "सभी अपडेट", "सभी"].includes(normalized)) return "All";
    if (["latest jobs", "vacancy", "jobs", "भर्ती", "नौकरी", "सरकारी नौकरी"].includes(normalized)) {
      return "Vacancy";
    }
    if (["latest update", "latest updates", "update", "महत्वपूर्ण अपडेट", "नवीनतम अपडेट", "लेटेस्ट अपडेट", "अपडेट"].includes(normalized)) {
      return "Latest Update";
    }
    if (["results", "result", "answer key", "परिणाम", "रिजल्ट", "उत्तर कुंजी"].includes(normalized)) {
      return "Result";
    }
    if (["admit card", "admit cards", "प्रवेश पत्र", "एडमिट कार्ड", "प्रवेश-पत्र"].includes(normalized)) {
      return "Admit Card";
    }
    return category || "Vacancy";
  }

  if ($("#year")) $("#year").textContent = new Date().getFullYear();

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  }

  const legacySectionHeadings = [
    "Important Dates","Important Details","Important Information","Important Instructions",
    "Recruitment Details","Vacancy Details","Post Details","Post-wise vacancies","Key Details",
    "Educational Qualification","Eligibility Criteria","Age Limit","Age Relaxation",
    "Application Fee","Application Fees","Fee Structure","Selection Process","Exam Pattern",
    "Exam Schedule","Exam Details","How to Apply","How to Download","How to Download Admit Card",
    "How to Check Result","Result Overview","Result Details","Result Status","Result Date",
    "Important Links","Official Links","Important Note","Salary Details","Application Process",
    "महत्वपूर्ण तिथियां","महत्वपूर्ण तिथियाँ","महत्वपूर्ण विवरण","महत्वपूर्ण जानकारी",
    "भर्ती का विवरण","भर्ती का संक्षिप्त विवरण","कुल पद","पदों का विवरण","शैक्षणिक योग्यता",
    "आयु सीमा","आवेदन शुल्क","चयन प्रक्रिया","आवेदन कैसे करें","कैसे आवेदन करें",
    "कैसे डाउनलोड करें","कैसे देखें","कैसे जांचें","परिणाम कैसे देखें","परिणाम की स्थिति",
    "परीक्षा विवरण","परीक्षा कार्यक्रम","उम्मीदवारों के लिए जरूरी सलाह",
    "उम्मीदवारों के लिए जरूरी कदम","परिणाम किन पदों के लिए जारी हुआ है",
    "मुख्य सूची में श्रेणीवार उम्मीदवार","UPSC CSE Mains Result 2026 की मुख्य जानकारी",
    "IBPS RRB PO Admit Card 2026 की मुख्य जानकारी","रोल नंबर और नाम वाली सूची में क्या अंतर है",
    "कॉल लेटर कैसे डाउनलोड करें","कॉल लेटर में कौन-सी जानकारी जाँचें",
    "परीक्षा केंद्र पर जाने से पहले तैयारी","Information Handout और Scribe Guidelines",
    "UPSC Mains Result 2026 कैसे देखें","यदि सूची में आपका रोल नंबर मिल जाता है",
    "यदि सूची में रोल नंबर नहीं मिलता है","कट-ऑफ और अंक से जुड़ी जानकारी",
    "उपलब्ध reported details – अभी final न मानें"
  ];

  function normalizeDescriptionText(value) {
    let raw = String(value || "").replace(/\r\n?/g, "\n").replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\\r/g, "\n").trim();
    if (!raw.includes("\n")) {
      raw = raw.replace(/\s+(#{1,4}\s+)/g, "\n\n$1");
      for (const heading of legacySectionHeadings) {
        const re = new RegExp("\\s+(" + escapeRegExp(heading) + ")(\\s*[:：–—-]\\s*)", "gi");
        raw = raw.replace(re, "\n\n$1$2\n");
      }
      const standalone = [
        "UPSC CSE Mains Result 2026 की मुख्य जानकारी",
        "IBPS RRB PO Admit Card 2026 की मुख्य जानकारी",
        "रोल नंबर और नाम वाली सूची में क्या अंतर है",
        "कॉल लेटर कैसे डाउनलोड करें",
        "कॉल लेटर में कौन-सी जानकारी जाँचें",
        "परीक्षा केंद्र पर जाने से पहले तैयारी",
        "Information Handout और Scribe Guidelines",
        "UPSC Mains Result 2026 कैसे देखें",
        "यदि सूची में आपका रोल नंबर मिल जाता है",
        "यदि सूची में रोल नंबर नहीं मिलता है",
        "कट-ऑफ और अंक से जुड़ी जानकारी"
      ];
      for (const heading of standalone) {
        const re = new RegExp("\\s+(" + escapeRegExp(heading) + ")(?=\\s)", "gi");
        raw = raw.replace(re, "\n\n$1\n");
      }
      raw = raw.replace(/\s+(•)\s+/g, "\n$1 ");
      raw = raw.replace(/\s+-\s+(?=[A-Zअ-ह][^:：]{1,65}[:：])/g, "\n- ");
      raw = raw.replace(/\s+(?=\d{1,2}[.)]\s+[A-Zअ-ह])/g, "\n");
      raw = raw.replace(/(?<=[.!?।])\s+(?=(?:[A-Zअ-ह][A-Za-zअ-ह0-9 &()/–—-]{2,65})\s*[:：])/g, "\n\n");
    }
    return raw.replace(/\n{3,}/g, "\n\n").trim();
  }

  // Keep the established crawlable job URL as the canonical/share URL.
  // Missing static pages are served through the /jobs/* Pages fallback below.
  function jobDetailPath(job) {
    const id = String(job?.id || "").trim();
    if (!id) return "/";
    const slug = String(job?.title || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70) || "update";
    return `/jobs/${slug}-${id}.html`;
  }

  function formatDate(value) {
    if (!value) return "अधिसूचना के अनुसार";

    const date = new Date(
      value + (String(value).length === 10 ? "T00:00:00" : "")
    );

    if (Number.isNaN(date.getTime())) return String(value);

    return date.toLocaleDateString("hi-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  }

  function isExpired(job) {
    return job.last_date &&
      new Date(job.last_date + "T23:59:59") < new Date();
  }

  function isNewJob(job) {
    if (!job.created_at) return false;

    const created = new Date(job.created_at).getTime();

    return Number.isFinite(created) &&
      Date.now() - created >= 0 &&
      Date.now() - created < 3 * 24 * 60 * 60 * 1000;
  }

  const demoJobs = [];


  // Homepage live ticker: latest published jobs + School & Exam Guide articles.
  const TICKER_CACHE_KEY = "sja_latest_govt_updates_v3";
  const tickerTrack = document.getElementById("sjaBreakingTrack");

  function tickerCategoryHindi(value) {
    if (value === "study_guide") return "एग्जाम गाइड";
    const c = displayCategory(value);
    if (c === "Admit Card") return "एडमिट कार्ड";
    if (c === "Result") return "रिजल्ट";
    if (c === "Latest Update") return "लेटेस्ट अपडेट";
    return "सरकारी भर्ती";
  }

  function escapeTicker(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[ch]));
  }

  function paintTicker(items) {
    if (!tickerTrack) return;
    const valid = (Array.isArray(items) ? items : [items]).filter(item => item?.title);
    if (!valid.length) return;
    const makeLinks = () => valid.map(item => {
      const isGuide = item.ticker_type === "study_guide";
      const href = isGuide
        ? `education.html#article-${encodeURIComponent(item.id)}`
        : jobDetailPath(item);
      return `<a href="${href}" aria-label="Open ${escapeTicker(item.title)}">${escapeTicker(tickerCategoryHindi(isGuide ? "study_guide" : item.category))}: ${escapeTicker(item.title)}</a>`;
    }).join("");
    tickerTrack.innerHTML = makeLinks() + makeLinks();
  }

  function readTickerCache() {
    try {
      const raw = localStorage.getItem(TICKER_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  async function refreshGovernmentTicker() {
    const cached = readTickerCache();
    if (cached?.length) paintTicker(cached);
    if (!supabase) return;
    try {
      const [jobsResult, guidesResult] = await Promise.all([
        supabase.from("jobs")
          .select("id,title,category,created_at")
          .eq("status", "published")
          .order("created_at", { ascending: false })
          .limit(5),
        supabase.from("school_articles")
          .select("id,title,article_type,published_at")
          .eq("status", "published")
          .eq("article_type", "study_guide")
          .order("published_at", { ascending: false })
          .limit(5)
      ]);

      if (jobsResult.error) throw jobsResult.error;
      // School & Exam Guide is a separate table; if its table/policy is unavailable,
      // keep the job ticker working rather than hiding all updates.
      const jobs = (jobsResult.data || []).filter(item => item?.title)
        .map(item => ({ ...item, ticker_type: "job" }));
      const guides = guidesResult.error ? [] : (guidesResult.data || [])
        .filter(item => item?.title)
        .map(item => ({ ...item, category: "study_guide", ticker_type: "study_guide" }));
      const latest = [...jobs, ...guides]
        .sort((a, b) => new Date(b.published_at || b.created_at || 0) - new Date(a.published_at || a.created_at || 0))
        .slice(0, 5);

      if (latest.length) {
        try { localStorage.setItem(TICKER_CACHE_KEY, JSON.stringify(latest)); } catch (_) {}
        paintTicker(latest);
      }
    } catch (error) {
      console.warn("Government updates ticker refresh skipped:", error);
    }
  }

  refreshGovernmentTicker();
  window.setInterval(refreshGovernmentTicker, 5 * 60 * 1000);

  function toast(message) {
    // Admin dialog is a browser top-layer element. Keep the diagnostic inside it
    // so it remains visible while the modal is open and after adminRoot rerenders.
    const adminStatus = $("#adminPushStatus");
    if (adminStatus && adminDialog?.open) {
      adminStatus.hidden = false;
      adminStatus.textContent = message;
      adminStatus.style.display = "block";
    }

    let el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      document.body.appendChild(el);
    } else if (el.parentElement !== document.body) {
      document.body.appendChild(el);
    }

    Object.assign(el.style, {
      position: "fixed",
      left: "50%",
      bottom: "24px",
      transform: "translateX(-50%)",
      zIndex: "99999",
      maxWidth: "min(92vw, 560px)",
      padding: "12px 18px",
      borderRadius: "10px",
      background: "#172033",
      color: "#fff",
      boxShadow: "0 8px 28px rgba(0,0,0,.25)",
      fontSize: "14px",
      lineHeight: "1.45",
      display: "block",
      opacity: "1"
    });

    el.textContent = message;
    el.classList.add("show");
    clearTimeout(el._sjaToastTimer);
    el._sjaToastTimer = setTimeout(() => {
      el.classList.remove("show");
      el.style.display = "none";
    }, 7000);
    el.style.display = "block";
  }

  const publishedFallback = [{"id":"7cd56509-8530-49f2-a252-588aeeb25d45","title":"SSC JE 2026 Paper-I Telecommunication Answer Key: Response Sheet and Objection Window","category":"Result","department":"कर्मचारी चयन आयोग (SSC), भारत सरकार","qualification":"","result_status":"अस्थायी उत्तर कुंजी, प्रतिक्रिया-पत्रक और आपत्ति की अवधि 11 दिसंबर 2026, शाम 6 बजे समाप्त हुई। यह अंतिम परिणाम नहीं है।","created_at":"2026-12-11 03:28:01.464162+00","path":"/jobs/ssc-je-2026-paper-i-telecommunication-answer-key-response-sheet-and-ob-7cd56509-8530-49f2-a252-588aeeb25d45.html","cutoff_details":null,"result_url":null,"merit_list_url":null,"notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/AnswerKeys/JE_Telecommunication_tentative_answer%20key_09122026.pdf"},{"id":"f3defc55-c4b3-4fce-88e3-4d360e6af0f2","title":"DSSSB MTS & JE Recruitment 2026","category":"Vacancy","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB)","qualification":"पदवार शैक्षणिक योग्यता तथा आवश्यक/वांछनीय अनुभव की शर्तें विज्ञापन में अलग-अलग दी गई हैं। आवेदन से पहले विज्ञापन संख्या 06/2026 में अपने पद की पूरी योग्यता अवश्य मिलाएँ।","result_status":null,"created_at":"2026-12-10 17:14:43.997056+00","path":"/jobs/dsssb-mts-je-recruitment-2026-f3defc55-c4b3-4fce-88e3-4d360e6af0f2.html"},{"id":"b43713e6-01a0-421e-86fe-76dfab9ed201","title":"DSSSB Draft Answer Key 2026 21 Post Codes के लिए Objection Schedule जारी","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB)","qualification":"","result_status":"प्रारंभिक उत्तर कुंजी पर आपत्ति की समय-सारणी जारी; 21 पद कोड शामिल। 15 नवंबर 2026 के बाद की आपत्ति अवधियाँ: 21/26, 26/26, 23/26 और 16/26 के लिए 16–20 नवंबर; 34/26 के लिए 22–26 नवंबर; 27/26 के लिए 24–28 नवंबर; 28/26, 30/26, 29/26, 22/26, 25/26 और 24/26 के लिए 28 नवंबर–2 दिसंबर; 41/26, 71/25 और 72/25 के लिए 8–12 दिसंबर 2026।","created_at":"2026-12-10 10:32:57.135172+00","path":"/jobs/dsssb-draft-answer-key-2026-21-post-codes-objection-schedule-b43713e6-01a0-421e-86fe-76dfab9ed201.html"},{"id":"2b5b1a6c-d075-40cf-a3d3-3b6cb6e2c4f4","title":"UPSC EPFO APFC Recruitment Test 2026: Exam Schedule and Important Instructions","category":"Latest Update","department":"संघ लोक सेवा आयोग (UPSC) – कर्मचारी भविष्य निधि संगठन (EPFO)","qualification":"यह परीक्षा पहले से आवेदन कर चुके उम्मीदवारों के लिए है। मूल भर्ती विज्ञापन में निर्धारित शैक्षणिक पात्रता लागू होगी।","result_status":null,"created_at":"2026-12-10 03:30:15.118046+00","path":"/jobs/upsc-epfo-apfc-recruitment-test-2026-exam-schedule-and-important-instr-2b5b1a6c-d075-40cf-a3d3-3b6cb6e2c4f4.html"},{"id":"f7132e84-bac9-453d-ad0c-71b3411924cb","title":"UPSC Advertisement 14/2026: 8 Specialist Grade-III and Specialist Grade-II Posts","category":"Vacancy","department":"संघ लोक सेवा आयोग (UPSC) – स्वास्थ्य एवं परिवार कल्याण मंत्रालय तथा नई दिल्ली नगरपालिका परिषद (NDMC)","qualification":"पद 1: मेडिकल बैक्टीरियोलॉजी या मेडिकल माइक्रोबायोलॉजी में एमडी/डीएनबी, अथवा विज्ञापन में निर्दिष्ट एमबीबीएस, एमएससी, पीएचडी/डीएससी की शैक्षणिक संयोजन-शर्तें; पहली स्नातकोत्तर उपाधि के बाद संबंधित क्षेत्र में 3 वर्ष का अनुभव। पद 2: मान्य चिकित्सा योग्यता के साथ रेडियो-डायग्नोसिस में एमडी या डीएमआरडी/दो वर्षीय समकक्ष डिप्लोमा; स्नातकोत्तर उपाधि के बाद 3 वर्ष या डिप्लोमा के बाद 5 वर्ष का अनुभव।","result_status":null,"created_at":"2026-12-09 03:35:49.765501+00","path":"/jobs/upsc-advertisement-14-2026-8-specialist-grade-iii-and-specialist-grade-f7132e84-bac9-453d-ad0c-71b3411924cb.html"},{"id":"90a27087-6142-41a0-ac58-396de0083c02","title":"SBI Rajbhasha Adhikari Recruitment 2026: 21 Specialist Cadre Officer Posts","category":"Vacancy","department":"भारतीय स्टेट बैंक (SBI)","qualification":"मान्यता प्राप्त विश्वविद्यालय से विज्ञापन में दिए गए भाषा-संयोजन के अनुसार स्नातकोत्तर उपाधि तथा स्नातकोत्तर के बाद कम-से-कम 1 वर्ष का पूर्णकालिक हिंदी-अंग्रेज़ी अनुवाद अनुभव","result_status":null,"created_at":"2026-12-08 03:26:42.090441+00","path":"/jobs/sbi-rajbhasha-adhikari-recruitment-2026-21-specialist-cadre-officer-po-90a27087-6142-41a0-ac58-396de0083c02.html"},{"id":"1987c360-461f-471c-a429-412c9dc12abb","title":"SSC CPO Paper-II Answer Key 2025: Response Sheet and Objection Window","category":"Result","department":"कर्मचारी चयन आयोग (SSC)","qualification":"","result_status":"अस्थायी उत्तर कुंजी और प्रतिक्रिया-पत्रक जारी; आपत्ति की अंतिम समय-सीमा 7 दिसंबर 2026 शाम 6 बजे।","created_at":"2026-12-07 03:27:29.420282+00","path":"/jobs/ssc-cpo-paper-ii-answer-key-2025-response-sheet-and-objection-window-1987c360-461f-471c-a429-412c9dc12abb.html"},{"id":"a3f06560-d69f-475c-82f7-cc3ebb680714","title":"CSIR Recruitment 2026: 29 Security Officer, Security Assistant, Junior Hindi Translator, Driver and MTS Posts","category":"Vacancy","department":"वैज्ञानिक तथा औद्योगिक अनुसंधान परिषद, विज्ञान एवं प्रौद्योगिकी मंत्रालय, भारत सरकार","qualification":"सुरक्षा अधिकारी: अधिसूचना में निर्धारित पूर्व सैनिक कनिष्ठ कमीशंड अधिकारी अथवा समकक्ष अर्धसैनिक पद और सुरक्षा अनुभव। सुरक्षा सहायक: निर्धारित पूर्व सैनिक अथवा समकक्ष सेवा-पद और कम से कम 5 वर्ष का सुरक्षा अनुभव। कनिष्ठ हिंदी अनुवादक: निर्धारित हिंदी-अंग्रेजी विषय संयोजन में स्नातकोत्तर उपाधि तथा अनुवाद डिप्लोमा/प्रमाणपत्र या 2 वर्ष का संबंधित अनुभव। चालक: दसवीं उत्तीर्ण, हल्के और भारी मोटर वाहन का वैध लाइसेंस, वाहन तकनीक का ज्ञान और कम से कम 3 वर्ष का वाहन चलाने का अनुभव। बहुकार्य कर्मचारी: दसवीं या समकक्ष उत्तीर्ण। पदवार पूरी शर्तें आधिकारिक विज्ञापन में देखें।","result_status":null,"created_at":"2026-12-06 03:27:51.542451+00","path":"/jobs/csir-recruitment-2026-29-security-officer-security-assistant-junior-hi-a3f06560-d69f-475c-82f7-cc3ebb680714.html"},{"id":"91393a61-acaf-46a1-87b4-4077a48dba1c","title":"UP Police SI Recruitment 2026","category":"Vacancy","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड (UPPRPB)","qualification":"मान्यता प्राप्त विश्वविद्यालय से स्नातक उपाधि अथवा समकक्ष योग्यता।","result_status":null,"created_at":"2026-12-05 07:29:07.401724+00","path":"/jobs/up-police-si-recruitment-2026-91393a61-acaf-46a1-87b4-4077a48dba1c.html"},{"id":"8ae47f08-f451-4c36-937f-b7444687b471","title":"SBI Specialist Cadre Officer Interview Schedule 2026 – Investment Specialist (Advt. CRPD/SCO/2026-27/23)","category":"Latest Update","department":"भारतीय स्टेट बैंक (SBI)","qualification":"","result_status":null,"created_at":"2026-12-05 03:29:43.743443+00","path":"/jobs/sbi-specialist-cadre-officer-interview-schedule-2026-investment-specia-8ae47f08-f451-4c36-937f-b7444687b471.html"},{"id":"9b8354b0-a96f-4265-b164-e4580db28a1c","title":"RBI Grade A Officer Recruitment 2026 – 40 पद, 24 दिसंबर तक आवेदन","category":"Vacancy","department":"भारतीय रिज़र्व बैंक सेवा बोर्ड (RBISB)","qualification":"मान्यता प्राप्त विश्वविद्यालय से किसी भी विषय में स्नातक उपाधि, कम-से-कम 55% कुल अंकों के साथ; अनुसूचित जाति/अनुसूचित जनजाति/दिव्यांग उम्मीदवारों के लिए 45% (जहाँ पद उनके लिए आरक्षित हो), अथवा किसी भी विषय में स्नातकोत्तर उपाधि (उत्तीर्ण)। शैक्षणिक योग्यता की गणना 01 दिसंबर 2026 के अनुसार होगी।","result_status":null,"created_at":"2026-12-04 15:13:56.785566+00","path":"/jobs/rbi-grade-a-officer-recruitment-2026-40-24-9b8354b0-a96f-4265-b164-e4580db28a1c.html"},{"id":"8e3e2162-abf1-4c68-9545-0d8f1a5f6dbb","title":"UPSC CDS Examination I 2027 – 451 पद","category":"Vacancy","department":"संघ लोक सेवा आयोग","qualification":"भारतीय सैन्य अकादमी (IMA): मान्यता प्राप्त विश्वविद्यालय से स्नातक उपाधि। भारतीय नौसेना अकादमी (INA): इंजीनियरिंग में स्नातक उपाधि। वायु सेना अकादमी (AFA): स्नातक उपाधि के साथ 10+2 स्तर पर भौतिकी और गणित, अथवा इंजीनियरिंग में स्नातक। अंतिम वर्ष के उम्मीदवार अधिसूचना की शर्तों के अधीन पात्र हैं।","result_status":null,"created_at":"2026-12-03 03:37:01.556686+00","path":"/jobs/upsc-cds-examination-i-2027-451-8e3e2162-abf1-4c68-9545-0d8f1a5f6dbb.html"},{"id":"d4bf52c8-0a27-4cec-af94-fcd0cf463f7b","title":"UPSC NDA & NA Examination I 2027 – 394 पद","category":"Vacancy","department":"संघ लोक सेवा आयोग","qualification":"सेना शाखा: 12वीं उत्तीर्ण या 12वीं में अध्ययनरत। नौसेना अकादमी और वायु सेना शाखा के लिए 12वीं में भौतिकी, रसायन विज्ञान और गणित आवश्यक हैं। 11वीं के विद्यार्थी पात्र नहीं हैं।","result_status":null,"created_at":"2026-12-03 03:37:01.556686+00","path":"/jobs/upsc-nda-na-examination-i-2027-394-d4bf52c8-0a27-4cec-af94-fcd0cf463f7b.html"},{"id":"c41aab56-2397-45b5-8428-3bc57dde2950","title":"DSSSB PGT English Female Result 2026 – Post Code 06/25, 28 Provisionally Nominated","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB) / शिक्षा निदेशालय, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"","result_status":"28 उम्मीदवारों को अस्थायी रूप से नामांकन के लिए अनुशंसित किया गया और 8 उम्मीदवारों को प्रतीक्षा सूची में रखा गया। अंतिम नियुक्ति संबंधित विभाग द्वारा सत्यापन के अधीन है।","created_at":"2026-12-02 03:39:06.039089+00","path":"/jobs/dsssb-pgt-english-female-result-2026-post-code-06-25-28-provisionally--c41aab56-2397-45b5-8428-3bc57dde2950.html"},{"id":"950df7ea-52b3-4a3d-a744-f16eda97d060","title":"DSSSB Advertisement 04/2026 Corrigendum – Revised Vacancies for Four Delhi Court Posts","category":"Latest Update","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), नीति एवं योजना शाखा, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"","result_status":null,"created_at":"2026-12-02 03:39:06.039089+00","path":"/jobs/dsssb-advertisement-04-2026-corrigendum-revised-vacancies-for-four-del-950df7ea-52b3-4a3d-a744-f16eda97d060.html"},{"id":"61d43c18-b591-4be3-a05c-54eea344ab3b","title":"DSSSB Personal Assistant Skill Test Result 2026 – Post Code 66/24, E-Dossier Till 15 December","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB) / दिल्ली राज्य औद्योगिक एवं अवसंरचना विकास निगम लिमिटेड (DSIIDC)","qualification":"","result_status":"शॉर्टहैंड कौशल परीक्षा में 9 उम्मीदवार सफल हुए और 9 उम्मीदवारों को ई-डोज़ियर जमा करने के लिए सूचीबद्ध किया गया (अनारक्षित-5, अन्य पिछड़ा वर्ग-4)। ई-डोज़ियर जमा करने की अवधि 01 दिसंबर से 15 दिसंबर 2026 है। अंतिम चयन दस्तावेज़ सत्यापन के अधीन रहेगा।","created_at":"2026-12-02 03:39:06.039089+00","path":"/jobs/dsssb-personal-assistant-skill-test-result-2026-post-code-66-24-e-doss-61d43c18-b591-4be3-a05c-54eea344ab3b.html"},{"id":"6bc99050-3ac9-4e40-b0b2-d96e07acba7a","title":"CMAT 2027 Registration Open – Regular Deadline 20 December","category":"Latest Update","department":"राष्ट्रीय परीक्षा एजेंसी (NTA), शिक्षा मंत्रालय / अखिल भारतीय तकनीकी शिक्षा परिषद (AICTE)","qualification":"","result_status":null,"created_at":"2026-12-01 03:41:30.521982+00","path":"/jobs/cmat-2027-registration-open-regular-deadline-20-december-6bc99050-3ac9-4e40-b0b2-d96e07acba7a.html"},{"id":"aeac85cc-f43c-4b54-8b81-bf0f4f86a768","title":"Indian Air Force AFCAT 01/2027 Recruitment – Flying & Ground Duty","category":"Vacancy","department":"भारतीय वायु सेना (IAF), रक्षा मंत्रालय","qualification":"शाखा-वार पात्रता: फ्लाइंग शाखा के लिए 10+2 में भौतिकी और गणित के साथ मान्यता प्राप्त 3 वर्षीय स्नातक उपाधि या 4 वर्षीय बीई/बीटेक अथवा समकक्ष मार्ग आवश्यक है। ग्राउंड ड्यूटी तकनीकी शाखा के लिए 10+2 में भौतिकी और गणित के साथ निर्धारित अभियांत्रिकी/प्रौद्योगिकी योग्यता या अधिसूचना में दिया गया एमएससी इलेक्ट्रॉनिक्स तथा बीएससी भौतिकी का विकल्प आवश्यक है। ग्राउंड ड्यूटी गैर-तकनीकी शाखा में वेपन सिस्टम, प्रशासन एवं लॉजिस्टिक्स, लेखा, शिक्षा और मौसम विज्ञान के अनुसार अलग-अलग स्नातक/स्नातकोत्तर तथा विषय-संबंधी शर्तें हैं। सटीक डिग्री और विषय-शर्तों के लिए आधिकारिक अधिसूचना का पैरा 5.3 देखें।","result_status":null,"created_at":"2026-12-01 03:41:30.521982+00","path":"/jobs/indian-air-force-afcat-01-2027-recruitment-flying-ground-duty-aeac85cc-f43c-4b54-8b81-bf0f4f86a768.html"},{"id":"3fa94cd3-0b6a-488b-a043-0139920f2c33","title":"UPSC Assistant Professor Commerce Result 2026 Andaman Nicobar 3 Recommended Candidates","category":"Result","department":"संघ लोक सेवा आयोग (UPSC) / अंडमान एवं निकोबार प्रशासन","qualification":"","result_status":"अनुशंसित उम्मीदवारों की सूची और अंतिम भर्ती परिणाम जारी।","created_at":"2026-11-30 03:28:14.527629+00","path":"/jobs/upsc-assistant-professor-commerce-result-2026-andaman-nicobar-3-recomm-3fa94cd3-0b6a-488b-a043-0139920f2c33.html"},{"id":"78aeffbb-2167-42fa-9117-b895666b9af4","title":"Joint CSIR UGC NET December 2026 Subject-wise Exam Schedule 19, 22 और 27 दिसंबर","category":"Latest Update","department":"राष्ट्रीय परीक्षा एजेंसी (NTA) / Joint CSIR-UGC NET","qualification":"","result_status":null,"created_at":"2026-11-30 03:27:47.820061+00","path":"/jobs/joint-csir-ugc-net-december-2026-subject-wise-exam-schedule-19-22-27-78aeffbb-2167-42fa-9117-b895666b9af4.html"},{"id":"a92bcf28-e930-4412-92ca-d18f4cc428f6","title":"UPPSC Civil Judge (Junior Division) Recruitment 2026: 365 पद, 21 दिसंबर तक आवेदन","category":"Vacancy","department":"उत्तर प्रदेश लोक सेवा आयोग (UPPSC), प्रयागराज / उत्तर प्रदेश न्यायिक सेवा","qualification":"मान्यता प्राप्त विश्वविद्यालय से एलएल.बी. उपाधि; उच्च न्यायालय के अधीनस्थ न्यायालयों में वकालत करने का अधिकार रखने वाला अधिवक्ता; विज्ञापन की तारीख तक कम-से-कम एक वर्ष का विधिक अभ्यास; देवनागरी लिपि में हिंदी का ज्ञान। विस्तृत शर्तें मूल अधिसूचना में देखें।","result_status":null,"created_at":"2026-11-26 02:36:20.850572+00","path":"/jobs/uppsc-civil-judge-junior-division-recruitment-2026-365-21-a92bcf28-e930-4412-92ca-d18f4cc428f6.html"},{"id":"9021bc79-e9a1-45ac-8a56-7b7e4541c1da","title":"Kerala PSC 2027 Exam Programme: Finalised Schedule and Confirmation Dates","category":"Latest Update","department":"केरल लोक सेवा आयोग","qualification":"","result_status":null,"created_at":"2026-11-25 19:06:59.53727+00","path":"/jobs/kerala-psc-2027-exam-programme-finalised-schedule-and-confirmation-dat-9021bc79-e9a1-45ac-8a56-7b7e4541c1da.html"},{"id":"0a7f009a-8975-42d7-a886-acb4437881f2","title":"SBI Specialist Cadre Officer Recruitment 2026-27: Selection Process Updated (Corrigendum)","category":"Latest Update","department":"SBI Careers","qualification":"","result_status":null,"created_at":"2026-11-25 19:03:57.731054+00","path":"/jobs/sbi-specialist-cadre-officer-recruitment-2026-27-selection-process-upd-0a7f009a-8975-42d7-a886-acb4437881f2.html"},{"id":"0bd90d3a-05f8-4ccf-aea4-58ea250c8f7b","title":"Kerala PSC Women Civil Excise Officer (Trainee), Idukki: Medical Certificate Notice (2nd NCA - Muslim)","category":"Latest Update","department":"केरल लोक सेवा आयोग","qualification":"","result_status":null,"created_at":"2026-11-25 18:54:23.987426+00","path":"/jobs/kerala-psc-women-civil-excise-officer-trainee-idukki-medical-certifica-0bd90d3a-05f8-4ccf-aea4-58ea250c8f7b.html"},{"id":"162986a2-fb2a-4df6-9754-9ae2bf559330","title":"SSC CHSL Tier I Exam City Intimation 2026 परीक्षा शहर देखें, Admit Card अपडेट","category":"Latest Update","department":"कर्मचारी चयन आयोग (SSC), Government of India","qualification":"लागू नहीं","result_status":null,"created_at":"2026-11-24 02:39:20.327998+00","path":"/jobs/ssc-chsl-tier-i-exam-city-intimation-2026-admit-card-162986a2-fb2a-4df6-9754-9ae2bf559330.html"},{"id":"8a5d19c7-582f-4a89-a00a-b44613e577f4","title":"DSSSB Exam Date 15 दिसंबर 2026 Post Codes 32/26, 33/26 और 45/26","category":"Latest Update","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), Government of NCT of Delhi","qualification":"लागू नहीं","result_status":null,"created_at":"2026-11-24 02:39:20.327998+00","path":"/jobs/dsssb-exam-date-15-2026-post-codes-32-26-33-26-45-26-8a5d19c7-582f-4a89-a00a-b44613e577f4.html"},{"id":"05006e3f-6d39-42a5-a511-61333ba2fbcb","title":"SSC GD Constable 2026 PET/PST Date Clash प्रभावित उम्मीदवार Rescheduling के लिए ई मेल करें","category":"Latest Update","department":"कर्मचारी चयन आयोग (SSC) / केंद्रीय रिज़र्व पुलिस बल (CRPF), शारीरिक दक्षता/मानक परीक्षण संचालन प्राधिकरण","qualification":"","result_status":null,"created_at":"2026-11-24 02:39:20.327998+00","path":"/jobs/ssc-gd-constable-2026-pet-pst-date-clash-rescheduling-05006e3f-6d39-42a5-a511-61333ba2fbcb.html"},{"id":"653d98cb-81b2-4f3a-9bce-6e251c07d7da","title":"DSSSB PGT English Male Result 2026 64 Provisionally Nominated, 17 Waiting List","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), शिक्षा निदेशालय, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","result_status":"64 उम्मीदवारों को अस्थायी रूप से नामांकन के लिए अनुशंसित और 17 उम्मीदवारों को प्रतीक्षा सूची में रखा गया। भर्ती प्रक्रिया बंद है; प्रतीक्षा सूची 17.11.2027 तक वैध है। परिणाम विभागीय पात्रता/दस्तावेज़ सत्यापन और लंबित न्यायिक मामलों के अधीन है।","created_at":"2026-11-23 02:37:51.221429+00","path":"/jobs/dsssb-pgt-english-male-result-2026-64-provisionally-nominated-17-waiti-653d98cb-81b2-4f3a-9bce-6e251c07d7da.html"},{"id":"9358d002-3015-4af2-8efe-ee21ef0b578d","title":"DSSSB Special Education Teacher Result 2026 80 उम्मीदवार E Dossier के लिए शॉर्टलिस्ट","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), शिक्षा निदेशालय, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","result_status":"14.03.2026 की लिखित परीक्षा में 2,965 उम्मीदवार उपस्थित; 80 उम्मीदवार e-dossier के लिए provisionally shortlisted। OARS पर marks उपलब्ध। e-dossier window: 20.11.2026 से 04.12.2026। यह अंतिम चयन नहीं है।","created_at":"2026-11-23 02:37:38.047863+00","path":"/jobs/dsssb-special-education-teacher-result-2026-80-e-dossier-9358d002-3015-4af2-8efe-ee21ef0b578d.html"},{"id":"22e62dd7-ffc9-4a4f-b4b6-7e84f7c3b288","title":"DSSSB Junior Engineer Electrical/Mechanical Result 2026 115 उम्मीदवार E Dossier के लिए शॉर्टलिस्ट","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), दिल्ली जल बोर्ड (DJB), राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","result_status":"द्वितीय चरण की परीक्षा 05.07.2026 में 521 उम्मीदवार उपस्थित हुए; 115 उम्मीदवार ई-डोज़ियर के लिए अस्थायी रूप से सूचीबद्ध किए गए। OARS पर अंक उपलब्ध हैं। ई-डोज़ियर जमा करने की अवधि 23.11.2026 से 07.12.2026 थी और अब समाप्त हो चुकी है। यह अंतिम चयन नहीं है।","created_at":"2026-11-23 02:37:28.055043+00","path":"/jobs/dsssb-junior-engineer-electrical-mechanical-result-2026-115-e-dossier-22e62dd7-ffc9-4a4f-b4b6-7e84f7c3b288.html"},{"id":"67c5712d-a84b-4a77-b8d5-d642c3c3fbed","title":"DSSSB Motor Vehicle Inspector Result 2026 62 उम्मीदवार E Dossier के लिए शॉर्टलिस्ट","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), परिवहन विभाग, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","result_status":"द्वितीय चरण की परीक्षा में 179 उम्मीदवार उपस्थित हुए; 62 उम्मीदवारों को ई-डोज़ियर जमा करने के लिए अस्थायी रूप से सूचीबद्ध किया गया। OARS पर अंक उपलब्ध हैं। ई-डोज़ियर जमा करने की अवधि 26.11.2026 से 10.12.2026 थी और अब समाप्त हो चुकी है। यह अंतिम चयन नहीं है।","created_at":"2026-11-23 02:37:17.215415+00","path":"/jobs/dsssb-motor-vehicle-inspector-result-2026-62-e-dossier-67c5712d-a84b-4a77-b8d5-d642c3c3fbed.html"},{"id":"f8c0ce7b-ddcc-4875-b9bf-528bd08cc2c2","title":"FMGE October 2026 Result और Pass Certificate Schedule 1 दिसंबर से 9 जनवरी तक वितरण","category":"Result","department":"राष्ट्रीय आयुर्विज्ञान परीक्षा बोर्ड (NBEMS), स्वास्थ्य एवं परिवार कल्याण मंत्रालय, भारत सरकार","qualification":"लागू नहीं","result_status":"FMGE अक्टूबर 2026 का परिणाम 10-11-2026 को घोषित हुआ। व्यक्तिगत अंक-पत्र 20-11-2026 से/उसके बाद जारी होकर जारी होने की तारीख से 6 महीने तक डाउनलोड किया जा सकेगा। 20-11-2026 की अलग सूचना के अनुसार सफल उम्मीदवारों के उत्तीर्णता प्रमाणपत्र NBEMS कार्यालय, PSP Area, Sector-09, Dwarka, New Delhi में 01-12-2026 से 09-01-2027 तक व्यक्तिगत प्रवेश पर्ची में दिए गए दिन और समय पर स्वयं उपस्थित होकर दिए जाएँगे। मूल दस्तावेज़, मुद्रित प्रवेश पर्ची और पहचान/बायोमेट्रिक/Face ID/Aadhaar सत्यापन आवश्यक है। निर्धारित समय पर प्रमाणपत्र न लेने पर संशोधित कार्यक्रम के लिए NBEMS की पूर्व अनुमति आवश्यक होगी; छूटी हुई समय-सीमा वाले उम्मीदवार 09-01-2027 के बाद अनुरोध करें। प्रमाणपत्र प्राप्त करने की अंतिम सीमा 10-05-2027 है; इसके बाद उम्मीदवारी/परिणाम रद्द माना जाएगा।","created_at":"2026-11-21 03:42:27.31066+00","path":"/jobs/fmge-october-2026-result-pass-certificate-schedule-1-9-f8c0ce7b-ddcc-4875-b9bf-528bd08cc2c2.html"},{"id":"e41d87a8-22c2-44a9-bc6e-2b564b26b49e","title":"Invest UP GM & AGM Recruitment 2026 Chemical और Electronic Manufacturing के 4 पद, 14 दिसंबर तक आवेदन","category":"Vacancy","department":"इन्वेस्ट यूपी, उत्तर प्रदेश सरकार – औद्योगिक विकास विभाग","qualification":"महाप्रबंधक (रसायन): रसायन/यांत्रिक अभियांत्रिकी में बी.टेक./बी.ई., अथवा विपणन/विदेश व्यापार/लोक नीति/अंतरराष्ट्रीय व्यवसाय में एमबीए/पीजीडीबीएम; कुल 10–12 वर्ष का पेशेवर अनुभव, जिसमें रसायन/औषधि निवेश प्रोत्साहन, क्षेत्र विकास या नीति निर्माण में कम-से-कम 5 वर्ष। सहायक महाप्रबंधक (रसायन): समान शैक्षणिक विकल्प; कुल 5–6 वर्ष का अनुभव, जिसमें कम-से-कम 3 वर्ष रसायन/औषधि निवेश प्रोत्साहन में। महाप्रबंधक (इलेक्ट्रॉनिक विनिर्माण): इलेक्ट्रॉनिक्स या संबंधित क्षेत्र में बी.टेक./बी.ई., अथवा विपणन/विदेश व्यापार/अंतरराष्ट्रीय व्यवसाय/लोक नीति में एमबीए/पीजीडीबीएम; कुल 10–12 वर्ष का अनुभव, जिसमें इलेक्ट्रॉनिक्स विनिर्माण निवेश प्रोत्साहन, सेमीकंडक्टर निर्माण, पीसीबी संयोजन या इलेक्ट्रॉनिक घटक उत्पादन में कम-से-कम 5 वर्ष। सहायक महाप्रबंधक (इलेक्ट्रॉनिक विनिर्माण): समान शैक्षणिक विकल्प; कुल 5–6 वर्ष का अनुभव, जिसमें कम-से-कम 3 वर्ष इलेक्ट्रॉनिक्स विनिर्माण निवेश प्रोत्साहन में।","result_status":null,"created_at":"2026-11-21 03:36:45.48046+00","path":"/jobs/invest-up-gm-agm-recruitment-2026-chemical-electronic-manufacturing-4--e41d87a8-22c2-44a9-bc6e-2b564b26b49e.html"},{"id":"8dd53c4a-6297-406c-a6cf-1d38015d2c28","title":"SGPGIMS Specialist Medical Officer Grade II General Medicine Backlog Result 2026 जारी","category":"Result","department":"संजय गांधी स्नातकोत्तर आयुर्विज्ञान संस्थान (SGPGIMS), Lucknow – General Hospital","qualification":"लागू नहीं","result_status":"29 अक्टूबर 2026 को हुई चयन प्रक्रिया के अंतर्गत विशेषज्ञ चिकित्सा अधिकारी ग्रेड-II (सामान्य चिकित्सा) का अस्थायी परिणाम जारी हुआ। डॉ. मनोज कुमार (अनुसूचित जाति) को अस्थायी रूप से चयनित किया गया। नियुक्ति-पत्र ईमेल से भेजा जाएगा; पत्र जारी होने के 30 दिनों के भीतर कार्यभार ग्रहण करना होगा। वैध जाति प्रमाणपत्र, चिकित्सा परीक्षण और दस्तावेज़ सत्यापन लागू होंगे।","created_at":"2026-11-21 03:30:23.676804+00","path":"/jobs/sgpgims-specialist-medical-officer-grade-ii-general-medicine-backlog-r-8dd53c4a-6297-406c-a6cf-1d38015d2c28.html"},{"id":"300229b1-f3f7-4457-86c3-aa4bf547b2f8","title":"SBI PO 2026 Main Result जारी, 1 दिसंबर से Interview; Call Letter जल्द","category":"Result","department":"भारतीय स्टेट बैंक (SBI), केंद्रीय भर्ती एवं पदोन्नति विभाग","qualification":"लागू नहीं","result_status":"मुख्य परीक्षा का परिणाम पीडीएफ भारतीय स्टेट बैंक के आधिकारिक वर्तमान रिक्ति पृष्ठ पर उपलब्ध है। साक्षात्कार 01 दिसंबर 2026 से शुरू होंगे। साक्षात्कार प्रवेश-पत्र डाउनलोड करने का लिंक शीघ्र उपलब्ध कराया जाना है।","created_at":"2026-11-21 03:30:23.676804+00","path":"/jobs/sbi-po-2026-main-result-1-interview-call-letter-300229b1-f3f7-4457-86c3-aa4bf547b2f8.html"},{"id":"1e71189f-bdec-40d6-a91d-b9df544f9e25","title":"UPSC Civil Services Main 2026 Personality Test Schedule 2,526 उम्मीदवारों का इंटरव्यू","category":"Latest Update","department":"संघ लोक सेवा आयोग (UPSC), Government of India","qualification":"उल्लेख नहीं","result_status":null,"created_at":"2026-11-21 03:30:23.676804+00","path":"/jobs/upsc-civil-services-main-2026-personality-test-schedule-2-526-1e71189f-bdec-40d6-a91d-b9df544f9e25.html"},{"id":"c6c31a64-ca88-4375-8109-a44af34ca57f","title":"SSC CHSL 2025 Tier II Final Answer Key, Response Sheet और Marks जारी","category":"Result","department":"कर्मचारी चयन आयोग (SSC), Government of India","qualification":"लागू नहीं","result_status":"संयुक्त उच्चतर माध्यमिक स्तर परीक्षा 2025 के Tier-II का अंतिम परिणाम 7 अक्टूबर 2026 को घोषित हुआ था। अंतिम उत्तर कुंजी, उम्मीदवार की प्रतिक्रिया-पत्रक और योग्य/अयोग्य उम्मीदवारों के अंक 17 नवंबर 2026 रात 11 बजे से 16 दिसंबर 2026 रात 11 बजे तक पंजीकृत पहचान संख्या और पासवर्ड से उपलब्ध हैं। निर्धारित अवधि के बाद ये दस्तावेज़ उपलब्ध नहीं रहेंगे।","created_at":"2026-11-21 03:29:31.516902+00","path":"/jobs/ssc-chsl-2025-tier-ii-final-answer-key-response-sheet-marks-c6c31a64-ca88-4375-8109-a44af34ca57f.html"},{"id":"b459083e-3e6d-467a-adc1-c6637306f2b8","title":"UP Police Constable Driver Driving Test 2026 936 अभ्यर्थियों का कार्यक्रम","category":"Latest Update","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड (UPPRPB)","qualification":"इस सूचना में नई शैक्षणिक योग्यता निर्धारित नहीं की गई है; यह पहले से भर्ती प्रक्रिया में शामिल 936 पात्र अभ्यर्थियों की चालक दक्षता परीक्षा का कार्यक्रम है।","result_status":null,"created_at":"2026-11-21 02:33:50.413994+00","path":"/jobs/up-police-constable-driver-driving-test-2026-936-b459083e-3e6d-467a-adc1-c6637306f2b8.html"},{"id":"be32d131-3707-4254-a606-2c6813c06452","title":"UGC NET December 2026 Subject wise Exam Schedule 14 से 21 दिसंबर तक परीक्षा","category":"Latest Update","department":"राष्ट्रीय परीक्षा एजेंसी (NTA), विश्वविद्यालय अनुदान आयोग (UGC), शिक्षा मंत्रालय, भारत सरकार","qualification":"उल्लेख नहीं","result_status":null,"created_at":"2026-11-20 02:40:22.663268+00","path":"/jobs/ugc-net-december-2026-subject-wise-exam-schedule-14-21-be32d131-3707-4254-a606-2c6813c06452.html"},{"id":"b32739eb-4105-44d5-9c05-1d0a1168de87","title":"JKSSB AGC Grade II / Barber Grade III Result 2026 & Final Answer Key जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","result_status":"परिणाम और अंक-पत्रक जारी; कोई आपत्ति प्राप्त नहीं होने के कारण अस्थायी उत्तर कुंजी को अंतिम माना गया है। दस्तावेज़ सत्यापन की समय-सारणी अलग से जारी होगी।","created_at":"2026-11-18 02:44:56.516772+00","path":"/jobs/jkssb-agc-grade-ii-barber-grade-iii-result-2026-final-answer-key-b32739eb-4105-44d5-9c05-1d0a1168de87.html"},{"id":"50f7f730-e95a-4d87-9418-ed566f065904","title":"JKSSB Junior Theatre Technician Result 2026 & Final Answer Key जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","result_status":"परिणाम और अंक-पत्रक तथा अंतिम उत्तर कुंजी जारी; दो प्रश्नों के उत्तर संशोधित किए गए हैं। दस्तावेज़ सत्यापन की समय-सारणी अलग से जारी होगी।","created_at":"2026-11-18 02:44:56.516772+00","path":"/jobs/jkssb-junior-theatre-technician-result-2026-final-answer-key-50f7f730-e95a-4d87-9418-ed566f065904.html"},{"id":"d971c7da-9998-4ee8-a03a-7e5b30747c7d","title":"JKSSB CSSD Attendant Result 2026 & Final Answer Key जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","result_status":"परिणाम और अंक-पत्रक तथा संशोधित/अंतिम उत्तर कुंजी जारी; एक प्रश्न के उत्तर में संशोधन किया गया। दस्तावेज़ सत्यापन की समय-सारणी अलग से जारी होगी।","created_at":"2026-11-18 02:44:56.516772+00","path":"/jobs/jkssb-cssd-attendant-result-2026-final-answer-key-d971c7da-9998-4ee8-a03a-7e5b30747c7d.html"},{"id":"5faa356d-de56-468f-b4bf-5343138e0706","title":"JKSSB Foreman Horticulture Provisional Selection List 2026 1 पद की सूची जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), Horticulture Department","qualification":"लागू नहीं","result_status":"प्रारंभिक चयन सूची जारी; यह आपत्तियों और लंबित मामलों के अंतिम निर्णय के अधीन है।","created_at":"2026-11-18 02:44:56.516772+00","path":"/jobs/jkssb-foreman-horticulture-provisional-selection-list-2026-1-5faa356d-de56-468f-b4bf-5343138e0706.html"},{"id":"610d0f89-ccf9-4887-adb3-032ca4a85960","title":"JKSSB Health Educator Result 2026 & Final Answer Key Score Sheet जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","result_status":"स्वास्थ्य शिक्षक पद के परिणाम और अंतिम उत्तर कुंजी जारी। अस्थायी उत्तर कुंजी पर 15 आपत्तियाँ प्राप्त हुई थीं। दस्तावेज़ सत्यापन के लिए विचाराधीन उम्मीदवारों को अलग सूचना से बुलाया जाएगा; यह अंतिम चयन सूची नहीं है।","created_at":"2026-11-18 02:44:56.516772+00","path":"/jobs/jkssb-health-educator-result-2026-final-answer-key-score-sheet-610d0f89-ccf9-4887-adb3-032ca4a85960.html"},{"id":"0507fb2f-fa7a-418b-9c44-abe57829ef43","title":"AIIMS INI CET January 2027 Result 2026 क्वालिफाइड उम्मीदवारों की सूची जारी","category":"Result","department":"अखिल भारतीय आयुर्विज्ञान संस्थान (AIIMS), New Delhi","qualification":"लागू नहीं","result_status":"अस्थायी रूप से योग्य उम्मीदवारों की सूची जारी हुई है; इसे अंतिम सीट आवंटन न समझें।","created_at":"2026-11-18 02:40:22.234912+00","path":"/jobs/aiims-ini-cet-january-2027-result-2026-0507fb2f-fa7a-418b-9c44-abe57829ef43.html"},{"id":"b928dcb0-3dae-48bf-a387-1f22a7a90032","title":"UPPSC TGT Home Science Result 2026 218 अभ्यर्थियों की औपबंधिक चयन सूची जारी","category":"Result","department":"उत्तर प्रदेश लोक सेवा आयोग (UPPSC), Prayagraj","qualification":"लागू नहीं","result_status":"समूह-1 की अस्थायी चयन सूची जारी; दस्तावेज़ सत्यापन और न्यायालय के निर्णय के अधीन।","created_at":"2026-11-18 02:38:20.737273+00","path":"/jobs/uppsc-tgt-home-science-result-2026-218-b928dcb0-3dae-48bf-a387-1f22a7a90032.html"},{"id":"42241d1f-978f-4cb2-995b-ab627029e8fd","title":"UP Police Constable Normalised Marks 2026 15 दिसंबर तक स्कोर देखें","category":"Latest Update","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड (UPPRPB), Lucknow","qualification":"लागू नहीं","result_status":"सभी परीक्षा में सम्मिलित अभ्यर्थियों के Normalised Marks देखने का लिंक 16-11-2026 से 15-12-2026 तक उपलब्ध; लॉगिन के बाद score पंजीकृत ई-मेल पर भेजा जाएगा।","created_at":"2026-11-17 02:28:44.557512+00","path":"/jobs/up-police-constable-normalised-marks-2026-15-42241d1f-978f-4cb2-995b-ab627029e8fd.html"},{"id":"60eaa9a3-9ec3-476d-baca-07e5127bf7be","title":"UPPSC Assistant Teacher TGT Sanskrit Result 2026 182 अभ्यर्थियों की औपबंधिक चयन सूची जारी","category":"Result","department":"उत्तर प्रदेश लोक सेवा आयोग (UPPSC), Prayagraj","qualification":"लागू नहीं","result_status":"समूह-1 संस्कृत की अस्थायी सूची: पुरुष शाखा 90 और महिला शाखा 92 उम्मीदवार। दस्तावेज़ सत्यापन लंबित है। समूह-2/3 का अंतिम परिणाम द्वितीय प्रश्नपत्र के बाद जारी होगा।","created_at":"2026-11-16 03:36:53.928833+00","path":"/jobs/uppsc-assistant-teacher-tgt-sanskrit-result-2026-182-60eaa9a3-9ec3-476d-baca-07e5127bf7be.html"},{"id":"cd073c29-aaf0-49de-ad31-1e66c71d361a","title":"JKSSB Junior Engineer Mechanical Recruitment 2026 127 पद, आवेदन तिथि स्थगित","category":"Vacancy","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB) / Public Works (R&B) Department","qualification":"सरकारी मान्यता प्राप्त संस्थान से मैकेनिकल इंजीनियरिंग में 3 वर्षीय डिप्लोमा, अथवा मैकेनिकल इंजीनियरिंग में डिग्री, अथवा एएमआईई के सेक्शन A और B उत्तीर्ण।","result_status":null,"created_at":"2026-11-16 03:23:34.9976+00","path":"/jobs/jkssb-junior-engineer-mechanical-recruitment-2026-127-cd073c29-aaf0-49de-ad31-1e66c71d361a.html"},{"id":"99a2deeb-2b59-44ae-8ac6-1696e8e6df02","title":"APPSC Group II Recruitment 2026 720 पदों पर भर्ती, 11 दिसंबर तक आवेदन","category":"Vacancy","department":"आंध्र प्रदेश लोक सेवा आयोग (APPSC), आंध्र प्रदेश सरकार","qualification":"अधिकांश पदों के लिए मान्यता प्राप्त विश्वविद्यालय से स्नातक उपाधि; एएसओ वित्त, एएसओ विधि, लेखाकार पदों और निषेध एवं आबकारी उप-निरीक्षक के लिए पद-कोड के अनुसार विशेष योग्यता/शारीरिक मानक लागू।","result_status":null,"created_at":"2026-11-16 03:19:16.301297+00","path":"/jobs/appsc-group-ii-recruitment-2026-720-11-99a2deeb-2b59-44ae-8ac6-1696e8e6df02.html"},{"id":"105f7a6b-40e2-42ec-bc99-3108621a47a9","title":"DSSSB Assistant Librarian Urdu Academy Result 2026 Post Code 34/25 में 1 चयन, 1 वेटिंग","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB) / उर्दू अकादमी","qualification":"लागू नहीं — यह भर्ती परिणाम अपडेट है; मूल विज्ञापन 02/25 के अनुसार पात्रता जाँची गई थी।","result_status":"सूचना 1073 दिनांक 09.11.2026: 1 उम्मीदवार अस्थायी रूप से नामांकन के लिए अनुशंसित और 1 उम्मीदवार प्रतीक्षा सूची में; प्रतीक्षा सूची 08.11.2027 तक वैध।","created_at":"2026-11-15 03:35:54.108662+00","path":"/jobs/dsssb-assistant-librarian-urdu-academy-result-2026-post-code-34-25-1-1-105f7a6b-40e2-42ec-bc99-3108621a47a9.html"},{"id":"5d661c0e-34eb-40b6-b5ae-f505ad858b4a","title":"HSSC Forest Ranger & Deputy Ranger Final Result 2026 Category wise Cutoff जारी","category":"Result","department":"हरियाणा कर्मचारी चयन आयोग (HSSC) / हरियाणा वन विभाग","qualification":"लागू नहीं — यह Forest Department भर्ती का अंतिम परिणाम है।","result_status":"22.10.2026 को वन रेंजर श्रेणी 102 और उप वन रेंजर श्रेणी 295 के अंतिम परिणाम घोषित; श्रेणीवार अनुक्रमांक और कट-ऑफ जारी; लंबित न्यायालयीन मामलों के अंतिम आदेशों के अधीन।","created_at":"2026-11-15 03:35:54.108662+00","path":"/jobs/hssc-forest-ranger-deputy-ranger-final-result-2026-category-wise-cutof-5d661c0e-34eb-40b6-b5ae-f505ad858b4a.html"},{"id":"bab817aa-7415-4a35-8beb-7042ca7cf180","title":"HSSC Group 25 Revised Result 2026 10 पद कोड की संशोधित आवंटन सूची और कटऑफ","category":"Result","department":"हरियाणा कर्मचारी चयन आयोग (HSSC) / हरियाणा के विभिन्न विभाग","qualification":"लागू नहीं — यह Group-25 भर्ती का संशोधित अंतिम परिणाम है।","result_status":"28.10.2026 का संशोधित अंतिम परिणाम: 12 आवंटन परिवर्तन, 2 श्रेणी परिवर्तन और 3 उम्मीदवार हटाए गए; शेष परिणाम 23.10.2026 के अनुसार यथावत।","created_at":"2026-11-15 03:35:54.108662+00","path":"/jobs/hssc-group-25-revised-result-2026-10-bab817aa-7415-4a35-8beb-7042ca7cf180.html"},{"id":"bd77a64c-8ef9-4095-b1d1-f012cf39f30d","title":"AIIMS NCI Jhajjar Superintending Engineer Recruitment 2026 Deputation पर 1 पद","category":"Vacancy","department":"अखिल भारतीय आयुर्विज्ञान संस्थान (AIIMS), राष्ट्रीय कैंसर संस्थान (NCI), झज्जर","qualification":"Civil Engineering में degree और feeder grade में 5 वर्ष की नियमित सेवा। CPWD के Superintending Engineer (Civil) या Executive Engineer (Civil), अथवा अन्य केंद्रीय engineering departments/केंद्रीय statutory या autonomous bodies के समकक्ष अधिकारी पात्रता शर्तों के अधीन विचारणीय। AIIMS के Executive Engineer को 5 वर्ष की नियमित सेवा पर departmental promotion के रूप में विचार किया जा सकता है।","result_status":null,"created_at":"2026-11-15 03:09:51.239918+00","path":"/jobs/aiims-nci-jhajjar-superintending-engineer-recruitment-2026-deputation--bd77a64c-8ef9-4095-b1d1-f012cf39f30d.html"},{"id":"e57a6242-1c0e-478d-bc67-fa17e623b4e3","title":"UP Police SI 2020 21 Supplementary Final Result 2026 203 अभ्यर्थी चयनित","category":"Result","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड","qualification":"लागू नहीं — यह 2020-21 सीधी भर्ती का पूरक अंतिम चयन परिणाम है।","result_status":"पूरक अंतिम चयन परिणाम जारी; 212 अभ्यर्थी PET-योग्य, 203 चयनित (200 SI नागरिक पुलिस और 3 PAC प्लाटून कमांडर); 9 अभ्यर्थी normalized cut-off से कम अंक के कारण चयनित नहीं।","created_at":"2026-11-15 02:49:14.475023+00","path":"/jobs/up-police-si-2020-21-supplementary-final-result-2026-203-e57a6242-1c0e-478d-bc67-fa17e623b4e3.html"},{"id":"92b5ba65-5e52-4437-843d-ed9dc99d4b10","title":"UP SDMA Internship 2026-27: 27 सीटें, ₹10,000 मासिक स्टाइपेंड","category":"Vacancy","department":"उत्तर प्रदेश राज्य आपदा प्रबंधन प्राधिकरण (UP SDMA)","qualification":"आपदा प्रबंधन, पर्यावरण विज्ञान/इंजीनियरिंग, इंजीनियरिंग/आर्किटेक्चर, अर्बन प्लानिंग, मेडिकल एवं पब्लिक हेल्थ, कृषि/वनस्पति विज्ञान, पृथ्वी विज्ञान/भूविज्ञान/भूगोल, डेटा साइंस/AI/ML/GIS, लोक प्रशासन, मास कम्युनिकेशन/पत्रकारिता में Graduation या Post-Graduation कर रहे अथवा हाल में पूर्ण करने वाले विद्यार्थी। पूर्ण डिग्री विज्ञापन की तारीख से एक वर्ष के भीतर होनी चाहिए।","result_status":null,"created_at":"2026-11-15 02:49:14.475023+00","path":"/jobs/up-sdma-internship-2026-27-27-10-000-92b5ba65-5e52-4437-843d-ed9dc99d4b10.html"},{"id":"efb18424-22c2-4e4c-8a5a-4b95580e5062","title":"Supreme Court Junior Court Assistant Admit Card 2026 Download Link जारी","category":"Admit Card","department":"भारत का सर्वोच्च न्यायालय, Recruitment Cell","qualification":"लागू नहीं — यह कनिष्ठ न्यायालय सहायक परीक्षा 2026 के प्रवेश-पत्र का अपडेट है।","result_status":null,"created_at":"2026-11-15 02:49:14.475023+00","path":"/jobs/supreme-court-junior-court-assistant-admit-card-2026-download-link-efb18424-22c2-4e4c-8a5a-4b95580e5062.html"},{"id":"7c591dcc-18d2-484e-8840-752ac9655fb6","title":"DSSSB Forest Guard Tier I Result 2026, Post Code 41/25","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड, Government of NCT of Delhi","qualification":"लागू नहीं","result_status":"प्रथम चरण के अंकों की घोषणा। परीक्षा में उपस्थित 17,762 उम्मीदवारों में से 572 उम्मीदवारों को शारीरिक दक्षता परीक्षण (PET) के लिए सूचीबद्ध किया गया।","created_at":"2026-11-14 03:15:00.99277+00","path":"/jobs/dsssb-forest-guard-tier-i-result-2026-post-code-41-25-7c591dcc-18d2-484e-8840-752ac9655fb6.html"},{"id":"0e493b3d-2dc9-4b02-850c-edfe4b18e4d4","title":"DSSSB Welfare Officer Main Result 2026, Post Code 801/23","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड, महिला एवं बाल विकास विभाग तथा समाज कल्याण विभाग, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","result_status":"संशोधित अस्थायी सूची: 63 उम्मीदवार नामांकित। महिला एवं बाल विकास में 27 और समाज कल्याण में 36। यह नियुक्ति-पत्र नहीं है।","created_at":"2026-11-14 03:15:00.99277+00","path":"/jobs/dsssb-welfare-officer-main-result-2026-post-code-801-23-0e493b3d-2dc9-4b02-850c-edfe4b18e4d4.html","result_date":"2026-12-11","cutoff_details":"महिला एवं बाल विकास और समाज कल्याण की अलग श्रेणीवार कट-ऑफ संशोधित PDF के पृष्ठ 6 पर है।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/revised_801_23_compressed.pdf","merit_list_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/revised_801_23_compressed.pdf#page=2","notification_url":"https://dsssb.delhi.gov.in/node/74995"},{"id":"2f5eaa36-aea4-458f-ad57-b770f05fca86","title":"Northern Railway Apprentice Recruitment 2026 4,651 प्रशिक्षण स्लॉट, 10वीं और ITI पात्रता","category":"Vacancy","department":"रेलवे भर्ती प्रकोष्ठ, उत्तर रेलवे, रेल मंत्रालय","qualification":"मान्यता प्राप्त बोर्ड से 10वीं कक्षा में कम से कम 50 प्रतिशत कुल अंक और संबंधित ट्रेड में NCVT या SCVT से मान्य ITI प्रमाणपत्र। 10वीं और ITI दोनों योग्यताएं 06 नवंबर 2026 तक पूरी होनी चाहिए। परिणाम प्रतीक्षित उम्मीदवार पात्र नहीं हैं।","result_status":null,"created_at":"2026-11-13 02:32:33.061538+00","path":"/jobs/northern-railway-apprentice-recruitment-2026-4-651-10-iti-2f5eaa36-aea4-458f-ad57-b770f05fca86.html"},{"id":"85154c46-cb21-4d21-af37-86d88a8e9288","title":"AIIMS CRE 5 PST Result 2026 Group Code 28 और 53 की सूची जारी","category":"Result","department":"अखिल भारतीय आयुर्विज्ञान संस्थान (AIIMS), New Delhi","qualification":"लागू नहीं","result_status":"जारी। समूह कोड 28 के सहायक सुरक्षा अधिकारी तथा समूह कोड 53 के अग्निशमन तकनीशियन और सुरक्षा-सह-अग्निशमन सहायक पदों के लिए अलग-अलग शारीरिक मानक परीक्षण (PST) परिणाम दस्तावेज़ उपलब्ध हैं।","created_at":"2026-11-13 02:32:33.061538+00","path":"/jobs/aiims-cre-5-pst-result-2026-group-code-28-53-85154c46-cb21-4d21-af37-86d88a8e9288.html"},{"id":"c787feb2-a45a-450c-baf4-62811c3c7e1b","title":"UPSC Civil Services Mains Result 2026 जारी, रोल नंबर और नाम से परिणाम देखें","category":"Result","department":"संघ लोक सेवा आयोग (UPSC)","qualification":"लागू नहीं","result_status":"UPSC ने 5 नवंबर 2026 को Civil Services (Main) Examination 2026 का Written Result और Written Result (with name) दोनों दस्तावेज अपलोड किए। आगे की Personality Test प्रक्रिया के लिए आयोग की अगली सूचना देखें।","created_at":"2026-11-12 02:42:26.542724+00","path":"/jobs/upsc-civil-services-mains-result-2026-c787feb2-a45a-450c-baf4-62811c3c7e1b.html"},{"id":"d197d370-6141-4d47-ba4d-17279ce9aa1e","title":"IBPS RRB PO Admit Card 2026 जारी, Officer Scale I प्रारंभिक परीक्षा का कॉल लेटर डाउनलोड करें","category":"Admit Card","department":"बैंकिंग कार्मिक चयन संस्थान (IBPS)","qualification":"लागू नहीं","result_status":null,"created_at":"2026-11-12 02:42:26.542724+00","path":"/jobs/ibps-rrb-po-admit-card-2026-officer-scale-i-d197d370-6141-4d47-ba4d-17279ce9aa1e.html"},{"id":"7d774f2a-0243-40f4-b995-c7878ef4a1f0","title":"CBSE DRQ Result 2026 Superintendent, Junior Accountant और Junior Assistant की चयन सूची जारी","category":"Result","department":"केंद्रीय माध्यमिक शिक्षा बोर्ड (CBSE)","qualification":"लागू नहीं","result_status":"5 नवंबर 2026 को Superintendent, Junior Accountant और Junior Assistant पदों के लिए अस्थायी चयन सूची जारी। दस्तावेज सत्यापन 17 नवंबर 2026, सुबह 10 बजे। नियुक्ति दस्तावेज और पात्रता सत्यापन के अधीन।","created_at":"2026-11-12 02:42:26.542724+00","path":"/jobs/cbse-drq-result-2026-superintendent-junior-accountant-junior-assistant-7d774f2a-0243-40f4-b995-c7878ef4a1f0.html"},{"id":"a505fb3b-9926-40f6-940f-36c5f0353bf0","title":"UPSSSC BCG Technician Result 2026 76 Candidates Shortlisted, Document Upload Link Active","category":"Result","department":"उत्तर प्रदेश अधीनस्थ सेवा चयन आयोग (UPSSSC), Lucknow","qualification":"लागू नहीं","result_status":"घोषित। विज्ञापन संख्या: 10-परीक्षा/2024। मुख्य परीक्षा की तारीख: 30 जून 2026। दस्तावेज़ परीक्षण के लिए सूचीबद्ध उम्मीदवार: 76। स्थिति: अभिलेख परीक्षण के लिए अर्ह।","created_at":"2026-11-06 17:07:44.729689+00","path":"/jobs/upsssc-bcg-technician-result-2026-76-candidates-shortlisted-document-u-a505fb3b-9926-40f6-940f-36c5f0353bf0.html"},{"id":"3603a99c-11cd-4000-91e0-7fc8fdeecb57","title":"BPSC 71st CCE Mains Result 2026 3,392 Candidates Qualified","category":"Result","department":"बिहार लोक सेवा आयोग (BPSC)","qualification":"लागू नहीं","result_status":"घोषित। कुल रिक्तियाँ: 1,298। अगले चरण के लिए सफल उम्मीदवार: 3,392।","created_at":"2026-11-06 11:08:43.210596+00","path":"/jobs/bpsc-71st-cce-mains-result-2026-3-392-candidates-qualified-3603a99c-11cd-4000-91e0-7fc8fdeecb57.html"},{"id":"33b3dd29-d03a-4bdb-80a5-490466c67dba","title":"SSC JHT, JT, Senior Translator & Hindi Pradhyapak Result 2025 532 Candidates Provisionally Recommended","category":"Result","department":"कर्मचारी चयन आयोग (SSC)","qualification":"लागू नहीं","result_status":"प्रथम चरण की अस्थायी आवंटन सूची (FRTA) जारी। अस्थायी रूप से अनुशंसित उम्मीदवारों की कुल संख्या: 532।","created_at":"2026-11-06 05:34:52.107385+00","path":"/jobs/ssc-jht-jt-senior-translator-hindi-pradhyapak-result-2025-532-candidat-33b3dd29-d03a-4bdb-80a5-490466c67dba.html"},{"id":"70f71ee7-b0d6-4abe-b759-373b8b42adea","title":"DSSSB Computer Lab IT Assistant Result 2026","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB)","qualification":"लागू नहीं","result_status":"परिणाम जारी","created_at":"2026-10-30 04:52:53.352863+00","path":"/jobs/dsssb-computer-lab-it-assistant-result-2026-70f71ee7-b0d6-4abe-b759-373b8b42adea.html"},{"id":"afbf99d5-9b53-4208-a2e3-6a2554d6f69e","title":"SSC SI Delhi Police and CAPF PET/PST Result 2025","category":"Result","department":"कर्मचारी चयन आयोग (SSC), भारत सरकार","qualification":"मूल भर्ती अधिसूचना के अनुसार","result_status":"PET/PST परिणाम 29 अक्टूबर 2026 को घोषित; आधिकारिक नोटिस के अनुसार शॉर्टलिस्ट उम्मीदवार अगले चरण Paper-II के लिए पात्र हैं।","created_at":"2026-10-30 04:42:31.682886+00","path":"/jobs/ssc-si-delhi-police-and-capf-pet-pst-result-2025-afbf99d5-9b53-4208-a2e3-6a2554d6f69e.html"}];
  function usePublishedFallback() {
    allJobs = publishedFallback;
    renderJobs();
  }
  async function loadJobs() {
    if (!supabase) {
      usePublishedFallback();
      return;
    }

    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("SarkariJobAlert jobs query failed:", error);
      usePublishedFallback();
      return;
    }

    allJobs = data?.length ? data : publishedFallback;
    renderJobs();
    openSharedJobFromUrl();
  }

  function renderJobs() {
    if (!grid || !count) return;

    // Keep the pre-rendered homepage cards filterable if the live database
    // request is unavailable. This prevents a category click from blanking
    // the existing static job list.
    if (!allJobs.length) {
      const staticCards = Array.from(grid.querySelectorAll(".job-card"));
      if (staticCards.length) {
        let visibleCount = 0;
        staticCards.forEach(card => {
          const rawCategory = card.querySelector(".tag")?.textContent || "";
          const categoryMatches = activeCategory === "All" ||
            displayCategory(rawCategory) === activeCategory;
          const textMatches = !searchTerm ||
            (card.textContent || "").toLocaleLowerCase("hi-IN").includes(searchTerm);
          const visible = categoryMatches && textMatches;
          card.hidden = !visible;
          card.style.display = visible ? "" : "none";
          if (visible) visibleCount++;
        });
        count.textContent = `${visibleCount} अपडेट`;
        const heading = $("#listingHeading");
        if (heading) heading.textContent = activeCategory === "All"
          ? "नवीनतम अपडेट"
          : ({"Vacancy":"भर्ती","Latest Update":"महत्वपूर्ण अपडेट","Result":"परिणाम","Admit Card":"प्रवेश पत्र"}[activeCategory] || activeCategory);
        const more = $("#showMoreJobs");
        if (more) more.hidden = true;
        return;
      }
    }

    const filtered = allJobs.filter(job => {
      const category = displayCategory(job.category);

      const categoryMatches =
        activeCategory === "All" ||
        category === activeCategory;

      const text = [
        job.title,
        job.department,
        job.qualification,
        job.result_status
      ].filter(Boolean).join(" ").toLowerCase();

      return categoryMatches && text.includes(searchTerm);
    });

    count.textContent =
      `${filtered.length} अपडेट`;

    const heading = $("#listingHeading");

    if (heading) {
      heading.textContent =
        activeCategory === "All" ? "नवीनतम अपडेट" : ({"Vacancy":"भर्ती", "Latest Update":"महत्वपूर्ण अपडेट", "Result":"परिणाम", "Admit Card":"प्रवेश पत्र"}[activeCategory] || activeCategory);
    }

    const visible = (showAllJobs || activeCategory !== "All" || searchTerm) ? filtered : filtered.slice(0, 8);
    const more = $("#showMoreJobs");

    if (more) {
      more.hidden = filtered.length <= 8 || showAllJobs || activeCategory !== "All" || !!searchTerm;
      more.textContent =
        `View More`;
    }

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <strong>आपकी खोज से मेल खाता कोई अपडेट नहीं मिला।</strong>
          <br>
          <span>खोज का शब्द बदलें या कुछ समय बाद फिर देखें।</span>
        </div>`;
      return;
    }

    grid.innerHTML = visible.map(job => {
      const category = displayCategory(job.category);

      let label1;
      let value1;
      let label2;
      let value2;
      let mainUrl;
      let buttonText;

      if (category === "Latest Update") {
        label1 = "अपडेट";
        value1 = job.vacancies || "आधिकारिक अपडेट";
        label2 = "सूचना की तारीख";
        value2 = job.notification_date ? formatDate(job.notification_date) : "तारीख की पुष्टि नहीं हुई";
        mainUrl = job.notification_url;
        buttonText = "आधिकारिक सूचना ↗";
      } else if (category === "Admit Card") {
        label1 = "परीक्षा की तारीख";
        value1 = formatDate(job.exam_date);

        label2 = "प्रवेश पत्र जारी होने की तारीख";
        value2 = formatDate(job.admit_card_release_date);

        mainUrl = job.admit_card_url;
        buttonText = "प्रवेश पत्र डाउनलोड करें ↗";
      } else if (category === "Result") {
        label1 = "परिणाम की तारीख";
        value1 = formatDate(job.result_date);

        label2 = "परिणाम की स्थिति";
        value2 = job.result_status || "आधिकारिक परिणाम देखें";

        mainUrl = job.result_url;
        buttonText = "परिणाम देखें ↗";
      } else {
        label1 = "रिक्त पद";
        value1 = job.vacancies || "अधिसूचना देखें";

        label2 = "आवेदन की अंतिम तारीख";
        value2 = formatDate(job.last_date);

        mainUrl = job.apply_url;
        buttonText = String(job.apply_url || "").startsWith("mailto:") ? "ईमेल से आवेदन भेजें ↗" : "ऑनलाइन आवेदन करें ↗";
      }

      // Dedicated crawlable detail page, generated by the static SEO workflow.
      const detailUrl = job.path || jobDetailPath(job);

      return `
        <article class="job-card">
          <div class="card-top">
            <span class="tag">${escapeHtml(({"Vacancy":"भर्ती","Latest Update":"महत्वपूर्ण अपडेट","Admit Card":"प्रवेश पत्र","Result":"परिणाम"}[category] || category))}</span>
            <span class="status-tag">
              ${isExpired(job) ? "अंतिम तारीख बीत गई" : "विवरण देखें"}
            </span>
          </div>

          <h3>
            <a class="job-title-link" href="${detailUrl}">${escapeHtml(job.title)}</a>
            ${isNewJob(job) ? ' <span class="new-badge">NEW</span>' : ""}
          </h3>

          <p class="department">
            ${escapeHtml(job.department || "विभाग का नाम उपलब्ध नहीं")}
          </p>

          <div class="card-meta">
            <div class="meta-item">
              <small>${escapeHtml(label1)}</small>
              <strong>${escapeHtml(value1)}</strong>
            </div>

            <div class="meta-item">
              <small>${escapeHtml(label2)}</small>
              <strong>${escapeHtml(value2)}</strong>
            </div>
          </div>

          <div class="card-actions">
  <button class="details-btn"
          data-detail="${escapeHtml(job.id)}">
    पूरी जानकारी देखें
  </button>

  ${
    mainUrl
      ? `<a class="apply-btn"
            href="${escapeHtml(mainUrl)}"
            target="_blank"
            rel="noopener noreferrer">
           ${buttonText}
         </a>`
      : `<button class="apply-btn"
                 data-detail="${escapeHtml(job.id)}">
           अपडेट देखें
         </button>`
  }

  <button type="button"
          class="share-btn"
          data-share-job="${escapeHtml(job.id)}">
    ↗ साझा करें
  </button>


</div>
        </article>`;
    }).join("");
  }

  function showDetails(id) {
    const job = allJobs.find(item => String(item.id) === String(id));
    if (!job) return;

    const category = displayCategory(job.category);
    const facts = [];
    const links = [];
    let hiddenUnclearFields = 0;

    // Keep the original notice language. Do not translate source facts.
    const hindi = true;
    const L = hindi ? {
      total: "कुल पद", qualification: "योग्यता", noticeDate: "अधिसूचना की तारीख",
      lastDate: "आवेदन की अंतिम तारीख",
      fees: "आवेदन शुल्क", age: "आयु सीमा", selection: "चयन प्रक्रिया",
      notification: "आधिकारिक अधिसूचना", apply: "ऑनलाइन आवेदन",
      examDate: "परीक्षा की तारीख", admitDate: "प्रवेश पत्र जारी होने की तारीख",
      downloadAdmit: "प्रवेश पत्र डाउनलोड करें", resultDate: "परिणाम की तारीख",
      resultStatus: "परिणाम की स्थिति", checkResult: "परिणाम देखें",
      cutoff: "कट-ऑफ विवरण", merit: "मेरिट सूची", department: "विभाग की जानकारी उपलब्ध नहीं",
      complete: "पूरी जानकारी", verify: "आधिकारिक अधिसूचना में जाँचें",
      unavailable: "विस्तृत जानकारी अभी उपलब्ध नहीं है। कृपया आधिकारिक अधिसूचना देखें।",
      badText: "इस पोस्ट की कुछ जानकारी मूल सूचना से साफ़ नहीं पढ़ी जा सकी। सही जानकारी के लिए आधिकारिक अधिसूचना देखें।",
      dates: "आवेदन करने से पहले तारीखों और लिंक की पुष्टि आधिकारिक वेबसाइट पर करें।"
    } : {
      total: "Total Vacancies", qualification: "Qualification", noticeDate: "Notification Date",
      lastDate: "Last Date to Apply", fees: "Application Fees",
      age: "Age Limit", selection: "Selection Process", notification: "Official Notification",
      apply: "Apply Online", examDate: "Exam Date", admitDate: "Admit Card Release Date",
      downloadAdmit: "Download Admit Card", resultDate: "Result Date", resultStatus: "Result Status",
      checkResult: "Check Result", cutoff: "Cut-off Details", merit: "Merit List",
      department: "Department not specified", complete: "Complete Details",
      verify: "Check official notification", unavailable: "Detailed information is not available yet. Please check the official notification.",
      badText: "Some details could not be read clearly from the original notice. Please open the official notification to verify them.",
      dates: "Verify dates and links on the official website before applying."
    };

    function readableValue(value) {
      if (value === null || value === undefined || value === "") return "";
      const text = String(value).replace(/\s+/g, " ").trim();
      const broken = /[�\uFFFD]|Ã.|Â.|â€|â€™|â€œ|\bpage\s+\d+\s+of\s+\d+\b|\bfor the post\b/i.test(text);
      if (broken) {
        hiddenUnclearFields++;
        return L.verify;
      }
      return text;
    }

    function readableDescription(value) {
      const raw = normalizeDescriptionText(value);
      if (!raw) return L.unavailable;

      // Descriptions may contain intentional HTML formatting. Render only a
      // small safe allow-list instead of showing HTML tags as visible text.
      const template = document.createElement("template");
      if (/<\s*[a-z][^>]*>/i.test(raw)) {
        template.innerHTML = raw;
      } else {
        // Admin descriptions are stored as clean plain text. Detect standalone
        // section headings and bullet lines without HTML/Markdown syntax.
        const lines = raw.split("\n");
        const output = [];
        let listOpen = false;
        const closeList = () => {
          if (listOpen) output.push("</ul>");
          listOpen = false;
        };
        const inlineFormat = value => {
          let safe = escapeHtml(value);
          const markdownLinks = [];
          safe = safe.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => {
            const token = "__SJA_LINK_" + markdownLinks.length + "__";
            markdownLinks.push('<a href="' + url + '" target="_blank" rel="noopener noreferrer nofollow">' + label + "</a>");
            return token;
          });
          safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
          safe = safe.replace(/(https?:\/\/[^\s<]+)/g, url => {
            const clean = url.replace(/[),.;!?।]+$/, "");
            const tail = url.slice(clean.length);
            return '<a href="' + clean + '" target="_blank" rel="noopener noreferrer nofollow">' + clean + "</a>" + tail;
          });
          safe = safe.replace(/__SJA_LINK_(\d+)__/g, (_, index) => markdownLinks[Number(index)] || "");
          return safe;
        };
        let firstContentLine = true;
        for (const sourceLine of lines) {
          const line = sourceLine.trim();
          if (!line || /^#{1,4}$/.test(line) || /^[-–—_]{2,}$/.test(line)) { closeList(); continue; }
          const bullet = line.match(/^[•-]\s*(.+)$/);
          if (bullet && !/^[-–—_]+$/.test(bullet[1].trim())) {
            if (!listOpen) { output.push("<ul>"); listOpen = true; }
            output.push(`<li>${inlineFormat(bullet[1])}</li>`);
            firstContentLine = false;
            continue;
          }
          closeList();
          const looksLikeHeading = line.length <= 95 &&
            (/[:：–—-]$/.test(line) || (!/[.!?।,:;]$/.test(line) && (firstContentLine || line.length <= 75)));
          const markdownHeading = line.match(/^#{1,4}\s+(.+)$/);
          if (markdownHeading) output.push(`<h2>${inlineFormat(markdownHeading[1])}</h2>`);
          else if (looksLikeHeading) output.push(`<h2>${inlineFormat(line)}</h2>`);
          else output.push(`<p>${inlineFormat(line)}</p>`);
          firstContentLine = false;
        }
        closeList();
        template.innerHTML = output.join("");
      }

      // SEO metadata belongs in the page head, not in the visible article.
      template.content.querySelectorAll("p,div").forEach(node => {
        if (/^SEO\s*Meta\s*Description\s*:/i.test(node.textContent.trim())) {
          node.remove();
        }
      });

      const allowed = new Set(["P","H2","H3","H4","UL","OL","LI","STRONG","B","EM","I","BR","BLOCKQUOTE","A"]);
      const blocked = new Set(["SCRIPT","STYLE","IFRAME","OBJECT","EMBED","SVG","MATH","FORM","INPUT","BUTTON","VIDEO","AUDIO"]);
      function renderSafe(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.nodeValue || "";
          if (/[�\uFFFD]|Ã.|Â.|â€|â€™|â€œ|\bpage\s+\d+\s+of\s+\d+\b/i.test(text) ||
              /This automatically collected entry is saved as a draft/i.test(text)) return "";
          return escapeHtml(text);
        }
        if (node.nodeType !== Node.ELEMENT_NODE || blocked.has(node.tagName)) return "";
        const children = Array.from(node.childNodes).map(renderSafe).join("");
        if (!allowed.has(node.tagName)) return children;
        const tag = node.tagName.toLowerCase();
        if (tag === "br") return "<br>";
        if (tag === "a") {
          const href = node.getAttribute("href") || "";
          try {
            const url = new URL(href, window.location.href);
            if (url.protocol === "https:" || url.protocol === "http:") {
              return `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer nofollow">${children}</a>`;
            }
          } catch (_) {}
          return children;
        }
        return `<${tag}>${children}</${tag}>`;
      }

      const html = Array.from(template.content.childNodes).map(renderSafe).join("").trim();
      return html || L.badText;
    }

    function addFact(label, value, mode = "") {
      if (value === null || value === undefined || value === "") return;
      value = readableValue(value);
      if (!value) return;
      let content = escapeHtml(value);
      if (mode === "cutoff") {
        const scores = [];
        const other = [];
        for (const part of value.split(";")) {
          const cell = part.trim().match(/^(UR|OBC|SC|ST|EWS|ExSM)\s*:?\s+(\d+(?:\.\d+)?)(?=\s|\(|$)(.*)$/i);
          if (!cell) {
            if (part.trim()) other.push(part.trim());
            continue;
          }
          scores.push([cell[1], cell[2]]);
          if (cell[3].trim()) other.push(cell[3].trim());
        }
        if (scores.length >= 2) {
          content = '<dl class="detail-scores">' + scores.map(([group, marks]) =>
            '<div><dt>' + escapeHtml(group) + '</dt><dd>' + escapeHtml(marks) + '</dd></div>'
          ).join("") + '</dl>' + (other.length ? '<p class="detail-score-note">' + escapeHtml(other.join("; ")) + '</p>' : "");
        }
      }
      facts.push('<div class="detail-fact' + (mode ? ' detail-fact-wide' : '') +
        (mode === "date-line" ? ' detail-fact-date-line' : '') + '"><dt>' +
        escapeHtml(label) + '</dt><dd>' + content + '</dd></div>');
    }

    function addLink(label, url, primary = false, allowMail = false) {
      if (!url) return;
      try {
        const target = new URL(url, window.location.href);
        if (!["https:", "http:"].includes(target.protocol) &&
            !(allowMail && target.protocol === "mailto:")) return;
        links.push('<a class="detail-action' + (primary ? ' detail-action-primary' : '') +
          '" href="' + escapeHtml(target.href) + '" target="_blank" rel="noopener noreferrer">' +
          escapeHtml(label) + ' <span aria-hidden="true">↗</span></a>');
      } catch (_) {}
    }

    if (category === "Latest Update") {
      addFact(L.noticeDate, formatDate(job.notification_date));
      addFact("अपडेट का प्रकार", job.vacancies, "wide");
      addLink(L.notification, job.notification_url, true);
    }

    if (category === "Vacancy") {
      addFact(L.total, job.vacancies);
      addFact(L.lastDate, formatDate(job.last_date));
      addFact(L.qualification, job.qualification, "wide");
      addFact(L.noticeDate, formatDate(job.notification_date));
      addFact(L.fees, job.fees);
      addFact(L.age, job.age_limit);
      addFact(L.selection, job.selection_process, "wide");
      addLink(String(job.apply_url || "").startsWith("mailto:") ? "ईमेल से आवेदन भेजें" : L.apply, job.apply_url, true, true);
      addLink(L.notification, job.notification_url);
    }

    if (category === "Admit Card") {
      addFact(L.examDate, formatDate(job.exam_date));
      addFact(L.admitDate, formatDate(job.admit_card_release_date));
      addLink(L.downloadAdmit, job.admit_card_url, true);
      addLink(L.notification, job.notification_url);
    }

    if (category === "Result") {
      addFact(L.resultDate, formatDate(job.result_date), "date-line");
      addFact(L.resultStatus, job.result_status || "आधिकारिक सूचना देखें", "wide");
      addFact(L.cutoff, job.cutoff_details || job.cutoff || "", "cutoff");
      addLink(L.checkResult, job.result_url, true);
      addLink(L.merit, job.merit_list_url);
      addLink(L.notification, job.notification_url);
    }

    let fullPath = jobDetailPath(job);
    try {
      const publishedPath = new URL(job.path || fullPath, window.location.origin);
      if (publishedPath.origin === window.location.origin && publishedPath.pathname.startsWith("/jobs/")) fullPath = publishedPath.pathname;
    } catch (_) {}

    $("#detailCategory").textContent = category;
    const scroll = $("#detailContent");
    const heading = '<header class="detail-hero"><h2 class="detail-title" id="detailTitle">' +
      escapeHtml(job.title) + '</h2><p class="detail-dept">' + escapeHtml(job.department || L.department) +
      '</p></header>';
    const actions = '<nav class="detail-action-bar" aria-label="पोस्ट के लिंक">' + links.join("") +
      '<a class="detail-action detail-action-full" href="' + escapeHtml(fullPath) + '">पूरा लेख पढ़ें <span aria-hidden="true">→</span></a></nav>';
    const overview = facts.length ? '<section class="detail-overview" aria-labelledby="detailOverviewTitle">' +
      '<h3 id="detailOverviewTitle">एक नज़र में</h3><dl class="detail-facts">' + facts.join("") + '</dl></section>' : "";
    scroll.innerHTML = heading + actions + overview +
      '<details class="detail-expand"><summary>यहीं विस्तार से पढ़ें</summary><div class="detail-copy">' +
      readableDescription(job.description) + '</div></details>' +
      (hiddenUnclearFields ? '<p class="detail-quality-note">' + L.badText + '</p>' : '') +
      '<p class="tiny-note">' + L.dates + '</p>';

    updateJobSeo(job);
    if (!detailDialog.open) detailDialog.showModal();
    scroll.scrollTop = 0;
  }

  function updateJobSeo(job) {
    if (!job) return;
    const modalUrl = new URL(window.location.href);
    modalUrl.searchParams.set("job", String(job.id));
    modalUrl.hash = "";
    window.history.replaceState({}, "", modalUrl.toString());

    // Canonical is the clean static detail URL, never the duplicate query URL.
    const canonicalUrl = new URL(jobDetailPath(job), window.location.origin);
    const title = `${job.title} | Sarkari-JobAlert.com`;
    document.title = title;

    const descriptionSource = String(job.description || `${job.title} की पूरी जानकारी, योग्यता, महत्वपूर्ण तिथियां और आधिकारिक आवेदन लिंक देखें।`);
    const descriptionText = document.createElement("div");
    descriptionText.innerHTML = descriptionSource;
    let description = (descriptionText.textContent || descriptionText.innerText || descriptionSource)
      .replace(/^SEO\s*Meta\s*Description\s*:\s*/i, "")
      .replace(/\s+/g, " ").trim();
    if (description.length > 155) description = description.slice(0, 152).trimEnd() + "...";

    let descriptionTag = document.querySelector('meta[name="description"]');
    if (!descriptionTag) {
      descriptionTag = document.createElement("meta");
      descriptionTag.name = "description";
      document.head.appendChild(descriptionTag);
    }
    descriptionTag.content = description;

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl.toString();

    const setMeta = (selector, value) => {
      let tag = document.querySelector(selector);
      if (!tag) {
        tag = document.createElement("meta");
        const match = selector.match(/\[(name|property)="([^"]+)"\]/);
        if (match) tag.setAttribute(match[1], match[2]);
        document.head.appendChild(tag);
      }
      tag.setAttribute("content", value);
    };
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[property="og:url"]', canonicalUrl.toString());
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', description);

    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    robots.content = "index,follow,max-image-preview:large";
  }

  function resetHomeSeo() {
    document.title = "सरकारी नौकरी अलर्ट — भर्ती, प्रवेश पत्र और परीक्षा परिणाम";
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = "https://sarkari-jobalert.com/";
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = "सरकारी नौकरी, प्रवेश पत्र, परीक्षा परिणाम और उत्तर कुंजी की सत्यापित जानकारी सरल हिंदी में प्राप्त करें।";
    const homeTitle = "सरकारी नौकरी अलर्ट — भर्ती, प्रवेश पत्र और परीक्षा परिणाम";
    const homeDescription = "सरकारी नौकरी, प्रवेश पत्र, परीक्षा परिणाम और उत्तर कुंजी की सत्यापित जानकारी सरल हिंदी में प्राप्त करें।";
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = homeTitle;
    const ogDescription = document.querySelector('meta[property="og:description"]');
    if (ogDescription) ogDescription.content = homeDescription;
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.content = "https://sarkari-jobalert.com/";
    const twitterTitle = document.querySelector('meta[name="twitter:title"]');
    if (twitterTitle) twitterTitle.content = homeTitle;
    const twitterDescription = document.querySelector('meta[name="twitter:description"]');
    if (twitterDescription) twitterDescription.content = homeDescription;
    const url = new URL(window.location.href);
    url.searchParams.delete("job");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }

function openSharedJobFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get("job");
  const pathMatch = window.location.pathname.match(
    /-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.html$/i
  );
  const jobId = queryId || (pathMatch ? pathMatch[1] : null);

  if (!jobId) return;

  const job = allJobs.find(
    item => String(item.id) === String(jobId)
  );

  // Existing static pages remain untouched. If a static page is missing,
  // Cloudflare Pages serves index.html at the same URL and this opens its job.
  if (job) showDetails(jobId);
}
  function getJobShareData(id) {
  const job = allJobs.find(item => String(item.id) === String(id));
  if (!job) return null;
  const shareUrl = new URL(jobDetailPath(job), window.location.origin).toString();
  const message = `${job.title}\n${job.department || ""}\nश्रेणी: ${{"Vacancy":"भर्ती","Latest Update":"महत्वपूर्ण अपडेट","Admit Card":"प्रवेश पत्र","Result":"परिणाम"}[displayCategory(job.category)] || displayCategory(job.category)}\nपूरी जानकारी: ${shareUrl}`;
  return { job, title: job.title, text: message, url: shareUrl };
}

function posterText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = String(text || "").split(/\s+/);
  let line = "", lines = [];
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
    else line = test;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/[.…]*$/, "…"); }
  lines.forEach((item, i) => ctx.fillText(item, x, y + i * lineHeight));
  return lines.length;
}

async function createJobSharePoster(job) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080; canvas.height = 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Poster image could not be created.");
  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, "#062a52"); bg.addColorStop(.48, "#075ca8"); bg.addColorStop(1, "#082b55");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1350);
  const glow = ctx.createRadialGradient(850, 130, 20, 850, 130, 650);
  glow.addColorStop(0, "rgba(27,214,190,.28)"); glow.addColorStop(1, "rgba(27,214,190,0)");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 1080, 780);
  const rail = ctx.createLinearGradient(0, 0, 0, 1350);
  rail.addColorStop(0, "#20c878"); rail.addColorStop(.5, "#20b8d1"); rail.addColorStop(1, "#7c5cff");
  ctx.fillStyle = rail; ctx.fillRect(0, 0, 16, 1350); ctx.fillRect(1064, 0, 16, 1350);
  ctx.strokeStyle = "rgba(255,255,255,.42)"; ctx.lineWidth = 3; ctx.strokeRect(38, 38, 1004, 1274);

  // Very light repeated website watermark across the full poster.
  ctx.save(); ctx.translate(540, 680); ctx.rotate(-Math.PI / 5);
  ctx.textAlign = "center"; ctx.fillStyle = "rgba(255,255,255,.055)";
  ctx.font = "bold 54px Arial";
  for (let y = -900; y <= 900; y += 175) ctx.fillText("SARKARI-JOBALERT.COM", 0, y);
  ctx.restore(); ctx.textAlign = "left";

  ctx.fillStyle = "#fff"; ctx.font = "bold 48px Arial";
  ctx.fillText("सरकारी नौकरी अलर्ट", 78, 112);
  ctx.fillStyle = "#c8f7e8"; ctx.font = "bold 23px Arial";
  ctx.fillText("सरकारी नौकरी के नवीनतम अपडेट", 80, 154);

  const badge = ctx.createLinearGradient(0, 0, 360, 0);
  badge.addColorStop(0, "#17c878"); badge.addColorStop(1, "#0b9eae");
  ctx.fillStyle = badge; ctx.beginPath(); ctx.roundRect(78, 198, 330, 62, 18); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "bold 26px Arial";
  ctx.fillText(String(displayCategory(job.category) || "VACANCY").toUpperCase(), 101, 239);

  ctx.fillStyle = "#fff"; ctx.font = "bold 57px Arial";
  const titleLines = posterText(ctx, job.title || "सरकारी नौकरी अपडेट", 80, 350, 920, 68, 3);
  const deptY = 350 + titleLines * 68 + 20;
  ctx.fillStyle = "#cceaff"; ctx.font = "bold 29px Arial";
  posterText(ctx, job.department || "संबंधित विभाग", 82, deptY, 915, 38, 2);

  const rows = [
    ["कुल रिक्त पद", job.vacancies || "अधिसूचना के अनुसार"],
    ["अंतिम तारीख", formatDate(job.last_date) || "अधिसूचना देखें"],
    ["योग्यता", job.qualification || "अधिसूचना के अनुसार"],
    ["आयु सीमा", job.age_limit || "अधिसूचना के अनुसार"],
    ["आवेदन शुल्क", job.fees || job.application_fee || "अधिसूचना देखें"]
  ];
  let y = Math.max(550, deptY + 95);
  rows.forEach((pair, i) => {
    const rowY = y + i * 124;
    const grad = ctx.createLinearGradient(78, rowY, 1002, rowY + 100);
    grad.addColorStop(0, i % 2 ? "rgba(20,190,190,.28)" : "rgba(60,120,255,.30)");
    grad.addColorStop(1, "rgba(255,255,255,.12)");
    ctx.fillStyle = grad; ctx.beginPath(); ctx.roundRect(78, rowY, 924, 104, 17); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.2)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "#b8f4df"; ctx.font = "bold 22px Arial"; ctx.fillText(pair[0], 105, rowY + 37);
    ctx.fillStyle = "#fff"; ctx.font = "bold 30px Arial";
    let value = String(pair[1]); while (ctx.measureText(value).width > 650 && value.length > 12) value = value.slice(0, -3) + "…";
    ctx.fillText(value, 105, rowY + 78);
  });

  const footerY = Math.min(1225, y + rows.length * 124 + 22);
  ctx.fillStyle = "#d4f5ff"; ctx.font = "bold 25px Arial";
  ctx.fillText("आधिकारिक अधिसूचना और आवेदन लिंक", 80, footerY);
  ctx.fillStyle = "#fff"; ctx.font = "bold 30px Arial";
  ctx.fillText("SARKARI-JOBALERT.COM", 80, footerY + 48);
  ctx.fillStyle = "#c9e8ff"; ctx.font = "20px Arial";
  ctx.fillText("आधिकारिक अधिसूचना पढ़ने के बाद ही आवेदन करें।", 80, footerY + 84);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Poster export failed.");
  const safe = String(job.title || "Job").replace(/[^a-z0-9]+/gi, "-").slice(0, 45);
  return new File([blob], `SarkariJobAlert-${safe}.png`, { type: "image/png" });
}

async function shareJobImage(data) {
  const file = await createJobSharePoster(data.job);
  const shareData = { title: data.title || "Sarkari Job Alert", text: data.text, files: [file] };
  if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share(shareData);
    return;
  }
  const blobUrl = URL.createObjectURL(file);
  const a = document.createElement("a"); a.href = blobUrl; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
  if (navigator.share) await navigator.share({ title: data.title, text: data.text, url: data.url });
  else window.open("https://wa.me/?text=" + encodeURIComponent(data.text), "_blank", "noopener,noreferrer");
}

document.addEventListener("click", async event => {
  const shareButton = event.target.closest("[data-share-job]");
  if (shareButton) {
    const data = getJobShareData(shareButton.dataset.shareJob);
    if (!data) return;
    const original = shareButton.textContent;
    shareButton.disabled = true;
    shareButton.textContent = "तैयार हो रहा है…";
    try { await shareJobImage(data); }
    catch (error) {
      if (error?.name !== "AbortError") {
        console.error("Job share failed:", error);
        alert("पोस्टर साझा नहीं हो सका। कृपया दोबारा कोशिश करें।");
      }
    } finally {
      shareButton.disabled = false;
      shareButton.textContent = original;
    }
    return;
  }
  const detailButton = event.target.closest("[data-detail]");
  if (detailButton) showDetails(detailButton.dataset.detail);
});

  $("#detailClose")?.addEventListener("click", () => {
    detailDialog.close();
  });

  detailDialog?.addEventListener("close", () => {
    if (new URLSearchParams(window.location.search).has("job")) {
      resetHomeSeo();
    }
  });

  $("#searchBtn")?.addEventListener("click", () => {
    searchTerm = $("#searchInput").value.trim().toLowerCase();
    showAllJobs = false;
    renderJobs();
  });

  $("#searchInput")?.addEventListener("input", () => {
    searchTerm = $("#searchInput").value.trim().toLowerCase();
    showAllJobs = false;
    renderJobs();
  });

  const moreBtn = $("#showMoreJobs");

  if (moreBtn) {
    moreBtn.addEventListener("click", () => {
      showAllJobs = true;
      renderJobs();
    });
  }

  function selectHomepageCategory(value, sourceButton = null) {
    activeCategory = displayCategory(value);
    searchTerm = "";
    showAllJobs = false;
    const searchInput = $("#searchInput");
    if (searchInput) searchInput.value = "";

    document.querySelectorAll(".cat").forEach(item => {
      item.classList.toggle("active", displayCategory(item.dataset.category) === activeCategory ||
        (activeCategory === "All" && item.dataset.category === "All"));
    });
    document.querySelectorAll(".nav-link[data-category]").forEach(item => {
      item.classList.toggle("nav-working-active", item === sourceButton);
    });
    renderJobs();
    $("#updates")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  document.querySelectorAll(".cat[data-category]").forEach(button => {
    button.addEventListener("click", () => selectHomepageCategory(button.dataset.category));
  });

  document.querySelectorAll(".nav-link[data-category]").forEach(button => {
    button.addEventListener("click", () => selectHomepageCategory(button.dataset.category, button));
  });

  document.querySelector('.main-nav a[href="./"], .main-nav a[href="/"]')?.addEventListener("click", event => {
    event.preventDefault();
    activeCategory = "All";
    searchTerm = "";
    showAllJobs = false;
    const searchInput = $("#searchInput");
    if (searchInput) searchInput.value = "";
    document.querySelectorAll(".cat").forEach(item => item.classList.toggle("active", item.dataset.category === "All"));
    document.querySelectorAll(".nav-link[data-category]").forEach(item => item.classList.remove("nav-working-active"));
    renderJobs();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  const adminCloseButton = $("#adminClose");
  if (adminCloseButton && adminDialog) {
    adminCloseButton.addEventListener("click", () => adminDialog.close());
  }

  const publicLoginForm = $("#loginForm");
  if (publicLoginForm) publicLoginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const message = $("#loginMessage");
    message.textContent = "";

    if (!supabase) {
      message.textContent =
        "व्यवस्थापक लॉगिन अभी उपलब्ध नहीं है। कृपया बाद में कोशिश करें।";
      return;
    }

    const email = $("#adminEmail").value.trim();
    const password = $("#adminPassword").value;

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      message.textContent =
        "लॉगिन नहीं हो सका। ईमेल और पासवर्ड जाँचकर दोबारा कोशिश करें।";
      return;
    }

    currentUser = data.user;
    await renderAdmin();
  });

  async function renderAdmin(page = 0) {
    const pageSize = 30;
    const from = page * pageSize;
    const [listResult, totalResult, publishedResult, draftResult] = await Promise.all([
      supabase.from("jobs")
        .select("id,title,category,status,department,created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1),
      supabase.from("jobs").select("id", { count: "exact", head: true }),
      supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "published"),
      supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "draft")
    ]);
    const { data, error } = listResult;

    if (error) {
      $("#adminRoot").innerHTML = `
        <h2>Dashboard load nahi hua</h2>
        <p>Database schema/RLS policy check karein.
        ${escapeHtml(error.message)}</p>`;
      return;
    }

    const jobs = data || [];
    const totalJobs = totalResult.count ?? listResult.count ?? jobs.length;
    const totalPages = Math.max(1, Math.ceil(totalJobs / pageSize));

    $("#adminRoot").innerHTML = `
      <div class="admin-panel-head">
        <div>
          <p class="eyebrow">SARKARI JOB ALERT • CONTENT CONTROL</p>
          <h2>Admin Control Center</h2>
          <p class="tiny-note">
            Logged in: ${escapeHtml(currentUser?.email || "Admin")}
          </p>
        </div>

        <div class="admin-actions">
          <button class="small-btn primary" id="newJob">+ Add Update</button>
          <button class="small-btn" id="logoutBtn">Logout</button>
        </div>
      </div>

      <div class="admin-stats">
        <div class="stat">
          <strong>${totalResult.count ?? totalJobs}</strong><span>Total posts</span>
        </div>
        <div class="stat">
          <strong>${publishedResult.count ?? 0}</strong>
          <span>Published</span>
        </div>
        <div class="stat">
          <strong>${draftResult.count ?? 0}</strong>
          <span>Drafts</span>
        </div>
      </div>

      <form id="jobForm" class="editor-form" hidden>
        <input type="hidden" id="jobId">

        <label>Post Title *
          <input id="jobTitle" required maxlength="180">
        </label>

        <label>Department / Board
          <input id="jobDepartment" maxlength="180">
        </label>

        <label>Category *
          <select id="jobCategory">
            <option value="Vacancy">Vacancy</option>
            <option value="Latest Update">Latest Update</option>
            <option value="Admit Card">Admit Card</option>
            <option value="Result">Result</option>
          </select>
        </label>

        <div id="vacancyFields" class="category-fields full">
          <div class="category-fields-title">Vacancy Details</div>

          <div class="category-fields-grid">
            <label>Vacancies / Update
              <input id="jobVacancies" maxlength="80">
            </label>

            <label>Notification Date
              <input id="jobNotificationDate" type="date">
            </label>

            <label>Last Date to Apply
              <input id="jobLastDate" type="date">
            </label>

            <label>Qualification
              <input id="jobQualification" maxlength="180">
            </label>

            <label>Application Fees
              <input id="jobFees" maxlength="180">
            </label>

            <label>Age Limit
              <input id="jobAge" maxlength="180">
            </label>

            <label>Selection Process
              <input id="jobSelection" maxlength="180">
            </label>

            <label>Apply Online URL
              <input id="jobApply" type="url">
            </label>
          </div>
        </div>

        <div id="latestUpdateFields" class="category-fields full" hidden>
          <div class="category-fields-title">Latest Update Details</div>
          <div class="category-fields-grid">
            <label>Update Type / Short Summary
              <input id="jobUpdateSummary" maxlength="180" placeholder="PET/PST date clash notice">
            </label>
            <label>Notification Date
              <input id="jobUpdateDate" type="date">
            </label>
          </div>
        </div>

        <div id="admitCardFields" class="category-fields full" hidden>
          <div class="category-fields-title">Admit Card Details</div>

          <div class="category-fields-grid">
            <label>Exam Date
              <input id="jobExamDate" type="date">
            </label>

            <label>Admit Card Release Date
              <input id="jobAdmitReleaseDate" type="date">
            </label>

            <label class="full">Download Admit Card URL
              <input id="jobAdmitUrl" type="url">
            </label>
          </div>
        </div>

        <div id="resultFields" class="category-fields full" hidden>
          <div class="category-fields-title">Result Details</div>

          <div class="category-fields-grid">
            <label>Result Declaration Date
              <input id="jobResultDate" type="date">
            </label>

            <label>Result Status
              <input id="jobResultStatus" maxlength="120"
                     placeholder="Declared / Soon / Scorecard available">
            </label>

            <label class="full">Result Check URL
              <input id="jobResultUrl" type="url">
            </label>

            <label>Cut-off Details
              <input id="jobCutoff" maxlength="500">
            </label>

            <label>Merit List URL
              <input id="jobMeritUrl" type="url">
            </label>
          </div>
        </div>

        <label class="full">Official Notification PDF / URL
          <input id="jobNotification" type="url">
        </label>

        <label class="full">Complete Details
          <textarea id="jobDescription" maxlength="10000" minlength="80" required placeholder="Verified vacancy / admit card / result details yahan likhein..."></textarea>
        </label>

        <label>Status
          <select id="jobStatus">
            <option value="draft">Draft (not public)</option>
            <option value="published">Published (public)</option>
          </select>
        </label>

        <div class="editor-actions full">
          <button class="small-btn primary" type="submit">Save Update</button>
          <button class="small-btn" type="button" id="cancelEdit">Cancel</button>
        </div>

        <p id="saveMessage" class="form-message full"></p>
      </form>

      <div class="admin-tools">
        <input id="adminSearch" type="search"
               placeholder="Search title / department...">

        <select id="adminFilter">
          <option value="all">All posts</option>
          <option value="draft">Drafts only</option>
          <option value="published">Published only</option>
        </select>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table" id="adminList">
          <thead><tr><th>Post / Department</th><th>Category</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
          ${jobs.length ? jobs.map(j => `
            <tr class="admin-row" data-search="${escapeHtml((j.title + " " + (j.department || "")).toLowerCase())}" data-status="${escapeHtml(j.status)}">
              <td class="admin-post-cell"><strong>${escapeHtml(j.title)}</strong><small>${escapeHtml(j.department || "Department not added")}</small></td>
              <td><span class="admin-category">${escapeHtml(displayCategory(j.category))}</span></td>
              <td><span class="admin-status ${j.status === "published" ? "is-published" : "is-draft"}">${j.status === "published" ? "● Published" : "● Draft"}</span></td>
              <td><div class="admin-item-actions">
                <button class="small-btn" data-edit="${escapeHtml(j.id)}">Edit</button>
                <button class="small-btn" data-toggle="${escapeHtml(j.id)}" data-status="${escapeHtml(j.status)}">${j.status === "published" ? "Unpublish" : "Publish"}</button>
                <button class="small-btn danger-btn" data-delete="${escapeHtml(j.id)}">Delete</button>
              </div></td>
            </tr>`).join("") : '<tr><td colspan="4" class="admin-empty">Is page par koi post nahi hai.</td></tr>'}
          </tbody>
        </table>
      </div>
      <div class="admin-pagination">
        <span>Showing ${jobs.length ? from + 1 : 0}–${from + jobs.length} of ${totalJobs} posts</span>
        <div><button class="small-btn" id="adminPrev" ${page <= 0 ? "disabled" : ""}>← Previous</button>
        <b>Page ${page + 1} / ${totalPages}</b>
        <button class="small-btn" id="adminNext" ${page + 1 >= totalPages ? "disabled" : ""}>Next →</button></div>
      </div>
    `;

    $("#newJob").onclick = () => openEditor();

    $("#cancelEdit").onclick = () => {
      $("#jobForm").hidden = true;
      editingId = null;
    };

    $("#logoutBtn").onclick = async () => {
      await supabase.auth.signOut();
      currentUser = null;
      $("#adminRoot").innerHTML = loginMarkup();
    };

    $("#jobForm").onsubmit = saveJob;

    $("#jobCategory").addEventListener("change", updateCategoryFields);

    $("#adminRoot").querySelectorAll("[data-edit]").forEach(button => {
      button.onclick = async () => {
        button.disabled = true;
        button.textContent = "Loading…";
        const { data: fullJob, error: editError } = await supabase
          .from("jobs").select("*").eq("id", button.dataset.edit).single();
        button.disabled = false;
        button.textContent = "Edit";
        if (editError || !fullJob) { toast("Post load nahi hui: " + (editError?.message || "Not found")); return; }
        openEditor(fullJob);
      };
    });

    $("#adminRoot").querySelectorAll("[data-toggle]").forEach(button => {
      button.onclick = () => {
        changeStatus(
          button.dataset.toggle,
          button.dataset.status === "published" ? "draft" : "published"
        );
      };
    });

    $("#adminRoot").querySelectorAll("[data-delete]").forEach(button => {
      button.onclick = () => deleteJob(button.dataset.delete);
    });

    const filter = () => {
      const term = ($("#adminSearch").value || "").trim().toLowerCase();
      const state = $("#adminFilter").value || "all";

      $("#adminList").querySelectorAll(".admin-row").forEach(item => {
        item.hidden = !((!term || item.dataset.search.includes(term)) &&
          (state === "all" || item.dataset.status === state));
      });
    };

    $("#adminSearch").addEventListener("input", filter);
    $("#adminFilter").addEventListener("change", filter);
    $("#adminPrev").onclick = () => renderAdmin(page - 1);
    $("#adminNext").onclick = () => renderAdmin(page + 1);
  }

  function updateCategoryFields() {
    const category = $("#jobCategory")?.value || "Vacancy";

    $("#vacancyFields").hidden = category !== "Vacancy";
    $("#latestUpdateFields").hidden = category !== "Latest Update";
    $("#admitCardFields").hidden = category !== "Admit Card";
    $("#resultFields").hidden = category !== "Result";
  }

  function loginMarkup() {
    return `
      <div class="admin-login-head">
        <span class="brand-mark">SA</span>
        <h2>Admin Dashboard</h2>
        <p>Private access for site owner</p>
      </div>

      <form id="loginForm" class="admin-form">
        <label>Email
          <input id="adminEmail" type="email"
                 autocomplete="username" required>
        </label>

        <label>Password
          <input id="adminPassword" type="password"
                 autocomplete="current-password" required>
        </label>

        <button type="submit" class="primary-btn">Secure Login</button>
        <p id="loginMessage" class="form-message"></p>
      </form>

    `;
  }

  function openEditor(job = null) {
    editingId = job?.id || null;

    const form = $("#jobForm");
    form.hidden = false;

    const values = {
      jobId: job?.id || "",
      jobTitle: job?.title || "",
      jobDepartment: job?.department || "",
      jobCategory: displayCategory(job?.category || "Vacancy"),

      jobVacancies: job?.vacancies || "",
      jobNotificationDate: job?.notification_date || "",
      jobUpdateSummary: job?.category === "Latest Update" ? (job?.vacancies || "") : "",
      jobUpdateDate: job?.category === "Latest Update" ? (job?.notification_date || "") : "",
      jobLastDate: job?.last_date || "",
      jobQualification: job?.qualification || "",
      jobFees: job?.fees || "",
      jobAge: job?.age_limit || "",
      jobSelection: job?.selection_process || "",
      jobApply: job?.apply_url || "",

      jobExamDate: job?.exam_date || "",
      jobAdmitReleaseDate: job?.admit_card_release_date || "",
      jobAdmitUrl: job?.admit_card_url || "",

      jobResultDate: job?.result_date || "",
      jobResultStatus: job?.result_status || "",
      jobResultUrl: job?.result_url || "",
      jobCutoff: job?.cutoff_details || job?.cutoff || "",
      jobMeritUrl: job?.merit_list_url || "",

      jobNotification: job?.notification_url || "",
      jobDescription: job?.description || "",
      jobStatus: job?.status || "draft"
    };

    Object.entries(values).forEach(([id, value]) => {
      const element = $("#" + id);
      if (element) element.value = value;
    });

    updateCategoryFields();

    form.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  async function sendPublishNotification(jobId) {
    try {
      const cfg = window.SJA_CONFIG || {};
      if (!cfg.PUSH_WORKER_URL || cfg.PUSH_WORKER_URL.includes("REPLACE-WITH")) {
        toast("Push error: PUSH_WORKER_URL config missing");
        return;
      }
      const { data, error: sessionError } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (sessionError || !token) {
        toast("Push error: Admin login session nahi mila. Logout/login karke dobara try karein.");
        return;
      }
      const response = await fetch(cfg.PUSH_WORKER_URL.replace(/\/$/, "") + "/notify", {
        method: "POST",
        headers: { "content-type": "application/json", "authorization": "Bearer " + token },
        body: JSON.stringify({ jobId: String(jobId) })
      });
      const responseText = await response.text();
      let result = {};
      try {
        result = responseText ? JSON.parse(responseText) : {};
      } catch {
        result = { detail: responseText.slice(0, 700) };
      }

      if (!response.ok) {
        const reason = result.error || result.detail || result.message || "Worker error";
        const stage = result.stage ? " [" + result.stage + "]" : "";
        toast("Push failed (" + response.status + ")" + stage + ": " + reason);
        console.error("Push Worker error:", response.status, result);
        return;
      }
      if (result.sent > 0) {
        toast("Notification sent: " + result.sent + " device(s)");
      } else if (result.duplicate) {
        toast("Push skipped: is job ki notification pehle bheji ja chuki hai.");
      } else {
        toast("Push not sent: " + (result.message || "No subscribed devices"));
      }
      console.log("Push Worker result:", result);
    } catch (e) {
      console.warn("Push notification request failed:", e);
      toast("Push request failed: " + (e.message || "Network/CORS error"));
    }
  }

  async function saveJob(event) {
    event.preventDefault();

    const message = $("#saveMessage");
    message.textContent = "";

    const category = $("#jobCategory").value;
    const descriptionText = $("#jobDescription").value.trim();
    if (descriptionText.length < 80) {
      message.textContent = "Complete Details mein kam se kam 80 characters ki useful, post-specific description likhein.";
      $("#jobDescription").focus();
      return;
    }

    const data = {
      title: $("#jobTitle").value.trim(),
      department: $("#jobDepartment").value.trim() || "Not specified",
      category,

      vacancies:
        category === "Vacancy"
          ? ($("#jobVacancies").value.trim() || "")
          : category === "Latest Update"
            ? ($("#jobUpdateSummary").value.trim() || "")
            : "",

      qualification:
        category === "Vacancy"
          ? ($("#jobQualification").value.trim() || "")
          : "",

      notification_date:
        category === "Vacancy"
          ? ($("#jobNotificationDate").value || null)
          : category === "Latest Update"
            ? ($("#jobUpdateDate").value || null)
            : null,

      last_date:
        category === "Vacancy"
          ? ($("#jobLastDate").value || null)
          : null,

      fees:
        category === "Vacancy"
          ? ($("#jobFees").value.trim() || "")
          : "",

      age_limit:
        category === "Vacancy"
          ? ($("#jobAge").value.trim() || "")
          : "",

      selection_process:
        category === "Vacancy"
          ? ($("#jobSelection").value.trim() || "")
          : "",

      apply_url:
        category === "Vacancy"
          ? ($("#jobApply").value.trim() || null)
          : null,

      exam_date:
        category === "Admit Card"
          ? ($("#jobExamDate").value || null)
          : null,

      admit_card_release_date:
        category === "Admit Card"
          ? ($("#jobAdmitReleaseDate").value || null)
          : null,

      admit_card_url:
        category === "Admit Card"
          ? ($("#jobAdmitUrl").value.trim() || null)
          : null,

      result_date:
        category === "Result"
          ? ($("#jobResultDate").value || null)
          : null,

      result_status:
        category === "Result"
          ? ($("#jobResultStatus").value.trim() || "आधिकारिक अधिसूचना देखें")
          : null,

      result_url:
        category === "Result"
          ? ($("#jobResultUrl").value.trim() || null)
          : null,

      cutoff_details:
        category === "Result"
          ? ($("#jobCutoff").value.trim() || null)
          : null,

      merit_list_url:
        category === "Result"
          ? ($("#jobMeritUrl").value.trim() || null)
          : null,

      notification_url:
        $("#jobNotification").value.trim() || null,

      description:
        $("#jobDescription").value.trim(),

      status:
        $("#jobStatus").value,

      updated_at:
        new Date().toISOString()
    };

    let result;

    try {
      result = editingId
        ? await supabase
            .from("jobs")
            .update(data)
            .eq("id", editingId)
            .select("id")
            .maybeSingle()
        : await supabase
            .from("jobs")
            .insert({
              ...data,
              created_by: currentUser.id
            })
            .select("id")
            .single();
    } catch (error) {
      message.textContent =
        "Save failed: " + (error?.message || String(error));
      return;
    }

    if (result.error) {
      message.textContent =
        "Save failed: " + result.error.message +
        ". Database columns aur NOT NULL constraints check karein.";
      return;
    }

    if (editingId && !result.data) {
      message.textContent =
        "Update nahi hua. RLS policy ya record ID check karein.";
      return;
    }

    toast(editingId ? "Changes saved" : "New update saved");

    if (data.status === "published" && result.data?.id) {
      await sendPublishNotification(result.data.id);
    }

    await loadJobs();
    await renderAdmin();
  }

  async function changeStatus(id, status) {
    const { data, error } = await supabase
      .from("jobs")
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      toast("Publish/Unpublish failed: " + error.message);
      return;
    }

    if (!data) {
      toast("Status nahi badla. RLS policy ya record ID check karein.");
      return;
    }

    toast(
      status === "published"
        ? "Post published"
        : "Post draft mein chali gayi"
    );

    if (status === "published") {
      await sendPublishNotification(data.id || id);
    }

    await loadJobs();
    await renderAdmin();
  }

  async function deleteJob(id) {
    if (!confirm("Kya aap is post ko permanently delete karna chahte hain?")) {
      return;
    }

    const { data, error } = await supabase
      .from("jobs")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      toast("Delete failed: " + error.message);
      return;
    }

    if (!data) {
      toast("Delete nahi hua. RLS policy ya record ID check karein.");
      return;
    }

    toast("Post deleted");

    await loadJobs();
    await renderAdmin();
  }

  usePublishedFallback();
  loadJobs().catch(() => usePublishedFallback());
})();