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
    const mapped = window.SJA_JOB_URLS?.[id];
    if (typeof mapped === "string" && /^\/jobs\/[a-z0-9-]+(?:\.html)?$/.test(mapped) && mapped.replace(/\.html$/, "").endsWith("-" + id)) return mapped.replace(/\.html$/, "");
    const slug = String(job?.title || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 70) || "update";
    return `/jobs/${slug}-${id}`;
  }

  const districtCourtReengagementId = "29bd3ccf-4041-4321-b53b-73dc925d5b75";
  const offlineCourtFormIds = new Set([
    "4a15e688-e785-49a6-9d0b-7061b37152fe",
    "516ac01d-273d-481d-a684-2dd247b33341"
  ]);
  const districtCourtDeadlines = "बिजनौर 31 दिसंबर 2026; पीलीभीत 2 जनवरी 2027; इटावा 5 जनवरी 2027; बाराबंकी 10 जनवरी 2027; सिद्धार्थनगर 12 जनवरी 2027";
  function isDistrictCourtRecruitment(job) {
    return String(job.id) === districtCourtReengagementId;
  }
  function hasDistrictDeadlines(job) {
    return isDistrictCourtRecruitment(job) || String(job.description || "").split("\n", 1)[0].includes("आवेदन की अंतिम तारीख जिले के अनुसार अलग है।");
  }
  function hasOfflineCourtForm(job) {
    return offlineCourtFormIds.has(String(job.id)) && !!job.apply_url && job.apply_url === job.notification_url;
  }
  function vacancyActionLabel(job, normalLabel) {
    if (isDistrictCourtRecruitment(job)) return "जिलेवार अधिसूचनाएँ";
    if (String(job.id) === "91393a61-acaf-46a1-87b4-4077a48dba1c" && job.apply_url === "https://uppbpb.gov.in/Home/Notice") return "भर्ती सूचना / आवेदन लिंक";
    if (hasOfflineCourtForm(job)) return "अधिसूचना और ऑफलाइन फॉर्म";
    if (String(job.apply_url || "").startsWith("mailto:")) return "ईमेल से आवेदन भेजें";
    return normalLabel;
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

  const homeActionDeadlines = Object.freeze({"1a847074-77c0-4abb-b830-6fdabb78ed6d":"2021-11-02","42241d1f-978f-4cb2-995b-ab627029e8fd":"2026-12-15","a505fb3b-9926-40f6-940f-36c5f0353bf0":"2026-11-20","7cd56509-8530-49f2-a252-588aeeb25d45":"2026-12-11","61d43c18-b591-4be3-a05c-54eea344ab3b":"2026-12-15","8a5d19c7-582f-4a89-a00a-b44613e577f4":"2026-12-15","7ec05dcb-fa2f-4834-aacd-dc94a7cf14ab":"2026-12-25","6bc99050-3ac9-4e40-b0b2-d96e07acba7a":"2026-12-31","8ae47f08-f451-4c36-937f-b7444687b471":"2026-12-22","c6c31a64-ca88-4375-8109-a44af34ca57f":"2026-12-16","d197d370-6141-4d47-ba4d-17279ce9aa1e":"2026-11-22","5f4f891c-bae1-45f3-adcf-f150c6e222a8":"2026-12-20","b1794f8e-b4de-4f96-b9e9-5910bbc997c8":"2026-12-24","05006e3f-6d39-42a5-a511-61333ba2fbcb":"2026-11-28","be32d131-3707-4254-a606-2c6813c06452":"2026-12-29","78aeffbb-2167-42fa-9117-b895666b9af4":"2026-12-27","1987c360-461f-471c-a429-412c9dc12abb":"2026-12-07","b43713e6-01a0-421e-86fe-76dfab9ed201":"2026-12-12","efb18424-22c2-4e4c-8a5a-4b95580e5062":"2026-11-20","9358d002-3015-4af2-8efe-ee21ef0b578d":"2026-12-04","67c5712d-a84b-4a77-b8d5-d642c3c3fbed":"2026-12-10","22e62dd7-ffc9-4a4f-b4b6-7e84f7c3b288":"2026-12-07"});
  const todayIndia = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  function isExpired(job) {
    const category = displayCategory(job.category);
    const deadline = homeActionDeadlines[String(job.id)] || job.last_date || (category === "Admit Card" ? job.exam_date : "");
    return /^\d{4}-\d{2}-\d{2}/.test(String(deadline || "")) && String(deadline).slice(0,10) < todayIndia();
  }
  function homeCurrentJobs(rows) {
    return rows.filter(job => !isExpired(job)).sort((a,b) =>
      String(b.created_at || b.notification_date || b.result_date || "").localeCompare(String(a.created_at || a.notification_date || a.result_date || "")));
  }

  function isNewJob(job) {
    if (!job.created_at || isExpired(job)) return false;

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
    const valid = (Array.isArray(items) ? items : [items]).filter(item => item?.title && (item.ticker_type === "study_guide" || !isExpired(item)));
    if (!valid.length) return;
    const makeLinks = () => valid.map(item => {
      const isGuide = item.ticker_type === "study_guide";
      const href = isGuide
        ? `/education#article-${encodeURIComponent(item.id)}`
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
          .select("id,title,category,created_at,last_date,exam_date")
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
      const jobs = (jobsResult.data || []).filter(item => item?.title && !isExpired(item))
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

  const publishedFallback = [{"id":"0f0f6620-b8c3-41f2-a5d9-7f636518adf8","title":"KVS NVS Recruitment Result 2026 – Post-wise Selection Panels (Advt 01/2025)","category":"Result","department":"Kendriya Vidyalaya Sangathan","created_at":"2026-12-25 09:32:57.904864+00","notification_url":"https://kvs.gov.in/%E0%A4%AA%E0%A4%B0%E0%A4%BF%E0%A4%A3%E0%A4%BE%E0%A4%AE-%E0%A4%B5%E0%A4%BF%E0%A4%B5%E0%A4%BF%E0%A4%A7-%E0%A4%89%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A4%B0-%E0%A4%95%E0%A5%81%E0%A4%82%E0%A4%9C%E0%A5%80/","result_status":"पदवार चयन पैनल जारी (11–22 दिसंबर 2026)","result_url":"https://kvs.gov.in/%E0%A4%AA%E0%A4%B0%E0%A4%BF%E0%A4%A3%E0%A4%BE%E0%A4%AE-%E0%A4%B5%E0%A4%BF%E0%A4%B5%E0%A4%BF%E0%A4%A7-%E0%A4%89%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A4%B0-%E0%A4%95%E0%A5%81%E0%A4%82%E0%A4%9C%E0%A5%80/","path":"/jobs/update-0f0f6620-b8c3-41f2-a5d9-7f636518adf8"},{"id":"e9ebe6d2-f14e-4712-9361-3c7d96acafd1","title":"UPPCL OTS Scheme 2026-27: 100% Surcharge Waiver, Registration, Eligibility and Last Date","category":"Latest Update","department":"उत्तर प्रदेश पावर कॉरपोरेशन लिमिटेड (UPPCL)","vacancies":"पात्र बिजली उपभोक्ताओं के बकाया सरचार्ज में चरणवार 100%, 50% और 25% तक छूट","created_at":"2026-12-25 03:00:12.440921+00","notification_date":"2026-12-24","notification_url":"https://www.youtube.com/watch?v=QRcZyuizb9g","path":"/jobs/uppcl-ots-scheme-2026-27-100-surcharge-waiver-registration-eligibility-e9ebe6d2-f14e-4712-9361-3c7d96acafd1"},{"id":"0e2c8ab7-6f67-4b7e-8ab7-19720f62411e","title":"UPSRTC Conductor Recruitment 2026 – 4087 UP Roadways Posts, Apply Online","category":"Vacancy","department":"Uttar Pradesh State Road Transport Corporation (UPSRTC)","qualification":"इंटरमीडिएट उत्तीर्ण; केंद्र/राज्य सरकार से मान्यता प्राप्त संस्था का CCC प्रमाणपत्र (विज्ञापन में अधिमानी अर्हता, भर्ती पोर्टल की आवश्यक योग्यता सूची में शामिल); सेवायोजन पोर्टल पर पंजीकरण अनिवार्य।","vacancies":"4087 संविदा परिचालक, 18 क्षेत्र; श्रेणीवार योग में विज्ञापन की विसंगति का विवरण लेख में।","created_at":"2026-12-25 02:31:07.035467+00","last_date":"2027-01-08","notification_date":"2026-12-24","notification_url":"https://sugamyatra.up.in/assets/img/advertisement_notification.pdf","apply_url":"https://erp.sugamyatra.up.in/recruitment","path":"/jobs/upsrtc-conductor-recruitment-2026-4087-up-roadways-posts-apply-online-0e2c8ab7-6f67-4b7e-8ab7-19720f62411e"},{"id":"29bd3ccf-4041-4321-b53b-73dc925d5b75","title":"UP District Court Retired Staff Recruitment 2026 – Barabanki, Siddharthnagar, Pilibhit, Etawah and Bijnor","category":"Vacancy","department":"District Courts and District Legal Services Authorities, Uttar Pradesh","qualification":"निर्धारित न्यायालय/कलेक्ट्रेट/विभाग के सेवानिवृत्त कर्मचारी, संबंधित कार्य अनुभव और पदवार शर्तें।","vacancies":"136 आवश्यक/विज्ञापित पद: Barabanki 95, Siddharthnagar 37, Pilibhit 1, Etawah 2, Bijnor 1","created_at":"2026-12-24 02:46:11.221305+00","last_date":"2027-01-12","notification_date":"2026-12-22","notification_url":"https://allahabadhighcourt.in/event/event_27985_22-12-2026.pdf","apply_url":"https://allahabadhighcourt.in/calendar/itemWiseList.jsp?group=7","path":"/jobs/up-district-court-retired-staff-recruitment-2026-barabanki-siddharthna-29bd3ccf-4041-4321-b53b-73dc925d5b75"},{"id":"4a15e688-e785-49a6-9d0b-7061b37152fe","title":"UP Special Judicial Magistrate Recruitment 2026 – 9 Posts Including Sitapur","category":"Vacancy","department":"Allahabad High Court","qualification":"वर्तमान या पूर्व सरकारी सेवक, विधि उपाधि या उच्च न्यायालय की संतुष्टि के अनुसार कानूनी मामलों का पर्याप्त अनुभव।","vacancies":"9 in 8 districts; Sitapur 1","created_at":"2026-12-24 02:46:10.266165+00","last_date":"2027-02-25","notification_date":"2026-12-23","notification_url":"https://allahabadhighcourt.in/event/event_28001_23-12-2026.pdf","apply_url":"https://allahabadhighcourt.in/event/event_28001_23-12-2026.pdf","path":"/jobs/up-special-judicial-magistrate-recruitment-2026-9-posts-including-sita-4a15e688-e785-49a6-9d0b-7061b37152fe"},{"id":"249f3387-6cbc-4a44-bde7-2d6c8fbd277f","title":"UPSSSC Lekhpal Final Result 2026 – 7890 Selected, Merit List and Cut Off","category":"Result","department":"Uttar Pradesh Subordinate Services Selection Commission (UPSSSC)","created_at":"2026-12-24 02:44:10.951872+00","notification_url":"https://upsssc.gov.in/ViewPdf.aspx?VhtpomIDgByWC47UUrRc+1WdaXeFT0UZngdaHVxaiW8=","result_date":"2026-12-17","result_status":"अंतिम चयन परिणाम घोषित; कुछ चयन औपबंधिक","result_url":"https://upsssc.gov.in/ViewPdf.aspx?VhtpomIDgByWC47UUrRc+1WdaXeFT0UZngdaHVxaiW8=","merit_list_url":"https://upsssc.gov.in/ViewPdf.aspx?VhtpomIDgByWC47UUrRc+1WdaXeFT0UZngdaHVxaiW8=","cutoff_details":"अनारक्षित 61.75, SC 54, ST 46.75, OBC 60, EWS 58.75; महिला 56.50, पूर्व सैनिक 43.75, स्वतंत्रता सेनानी आश्रित 44.25।","path":"/jobs/upsssc-lekhpal-final-result-2026-7890-selected-merit-list-and-cut-off-249f3387-6cbc-4a44-bde7-2d6c8fbd277f"},{"id":"516ac01d-273d-481d-a684-2dd247b33341","title":"Allahabad High Court Physiotherapist Recruitment 2026 – OSD Vacancy Lucknow Bench","category":"Vacancy","department":"Allahabad High Court, Lucknow Bench","qualification":"BPT के साथ कम से कम 3 वर्ष का क्लीनिकल अनुभव; MPT योग्य अभ्यर्थियों पर 3 वर्ष की अनुभव शर्त लागू नहीं।","vacancies":"1 (OSD Physiotherapist, Ex-Cadre)","created_at":"2026-12-24 02:44:10.045947+00","last_date":"2027-01-07","notification_date":"2026-12-21","notification_url":"https://allahabadhighcourt.in/event/event_27979_22-12-2026.pdf","apply_url":"https://allahabadhighcourt.in/event/event_27979_22-12-2026.pdf","path":"/jobs/allahabad-high-court-physiotherapist-recruitment-2026-osd-vacancy-luck-516ac01d-273d-481d-a684-2dd247b33341"},{"id":"79556946-85ab-4043-b242-9a11839b0cd2","title":"Allahabad High Court Private Secretary Result 2026 – Stage I Merit List, Final Answer Key","category":"Result","department":"Allahabad High Court","created_at":"2026-12-24 02:44:08.144472+00","notification_url":"https://allahabadhighcourt.in/event/event_27982_22-12-2026.pdf","result_date":"2026-12-22","result_status":"Stage-I घोषित; Stage-II के लिए 1792 अभ्यर्थियों की सूची जारी; अंतिम नियुक्ति नहीं","result_url":"https://www.allahabadhighcourt.in/event/ps_shortlisted_candidates_2026-12-22.pdf","merit_list_url":"https://www.allahabadhighcourt.in/event/ps_shortlisted_candidates_2026-12-22.pdf","cutoff_details":"22 दिसंबर की परिणाम सूचना में श्रेणीवार Stage-I कटऑफ अंक प्रकाशित नहीं हैं।","path":"/jobs/allahabad-high-court-private-secretary-result-2026-stage-i-merit-list--79556946-85ab-4043-b242-9a11839b0cd2"},{"id":"7ec05dcb-fa2f-4834-aacd-dc94a7cf14ab","title":"UP PGT Answer Key 2026 – Objection Deadline Ended on 25 December","category":"Latest Update","department":"Uttar Pradesh Education Service Selection Commission (UPESSC)","vacancies":"प्रवक्ता चयन परीक्षा विज्ञापन 06/2026; अनंतिम उत्तर कुंजी जारी","created_at":"2026-12-24 02:44:07.04246+00","notification_date":"2026-12-19","notification_url":"https://www.upessc.net/upesscdec2026PGTQC/Resources.aspx","path":"/jobs/up-pgt-answer-key-2026-upessc-objection-link-open-till-25-december-7ec05dcb-fa2f-4834-aacd-dc94a7cf14ab"},{"id":"e155ba9e-7bd4-4d93-9b0b-0069395b895b","title":"NABARD Grade A Recruitment 2026 – Apply Online for 158 Assistant Manager Posts","category":"Vacancy","department":"National Bank for Agriculture and Rural Development (NABARD)","qualification":"RDBS General: स्नातक 60% (SC/ST/PwBD 55%) या निर्धारित उच्च योग्यता; विशेषज्ञ, राजभाषा व सुरक्षा सेवा के लिए अलग पात्रता।","vacancies":"158 (RDBS 150, Rajbhasha 4, Protocol & Security 4)","created_at":"2026-12-24 02:38:04.792242+00","last_date":"2027-01-11","notification_url":"https://www.nabard.org/auth/writereaddata/CareerNotices/2144954755Final%20Advertisement%20Grade%20A%20-%202026.pdf","apply_url":"https://ibpsreg.ibps.in/nabrdamdec26/","path":"/jobs/nabard-grade-a-recruitment-2026-apply-online-for-158-assistant-manager-e155ba9e-7bd4-4d93-9b0b-0069395b895b"},{"id":"0f94efeb-784b-4d9f-b787-1bb24089f8df","title":"Ladakh LSSSSB Graduate Level Recruitment 2026 – Apply Online for 300 Posts","category":"Vacancy","department":"Ladakh Subordinate Services Staff Selection Board (LSSSSB)","qualification":"पद के अनुसार स्नातक, परास्नातक, तकनीकी डिग्री या प्रमाणपत्र; लद्दाख का अधिवास प्रमाणपत्र अनिवार्य।","vacancies":"300 (UR 6, ST 271, SC 1, ALC 4, EWS 18)","created_at":"2026-12-24 02:38:03.930646+00","last_date":"2027-01-22","notification_date":"2026-12-18","notification_url":"https://cdn.s3waas.gov.in/s3291597a100aadd814d197af4f4bab3a7/uploads/2026/12/17976642488653.pdf","apply_url":"https://lssssb.ladakh.gov.in/","path":"/jobs/ladakh-lssssb-graduate-level-recruitment-2026-apply-online-for-300-pos-0f94efeb-784b-4d9f-b787-1bb24089f8df"},{"id":"4c896b43-5a9d-43e8-8163-0064418a8087","title":"Ladakh LSSSSB 10+2 Level Recruitment 2026 – 150 UT Cadre Posts","category":"Vacancy","department":"Ladakh Subordinate Services Staff Selection Board (LSSSSB)","qualification":"लद्दाख का वैध डोमिसाइल अनिवार्य; पदवार 10+2/डिप्लोमा/तकनीकी योग्यता व अनुभव Appendix-U अनुसार","vacancies":"150 (UR 2, ST 136, SC 0, ALC 2, EWS 10)","created_at":"2026-12-24 02:32:17.202355+00","last_date":"2027-01-22","notification_date":"2026-12-23","notification_url":"https://cdnbbsr.s3waas.gov.in/s395192c98732387165bf8e396c0f2dad2/uploads/2026/12/202612231426731978.pdf","apply_url":"https://lssssb.ladakh.gov.in/","path":"/jobs/ladakh-lssssb-10-2-level-recruitment-2026-150-ut-cadre-posts-4c896b43-5a9d-43e8-8163-0064418a8087"},{"id":"03715dec-57f5-48b3-9e3b-001bb52a3e26","title":"RCF Operator Chemical Trainee Recruitment 2026 – 50 Posts Apply Online","category":"Vacancy","department":"Rashtriya Chemicals and Fertilizers Limited (RCF)","qualification":"B.Sc Chemistry + Physics + NCVT AO(CP); या Chemical Engineering/Technology Diploma + BOAT; या निर्धारित Sandwich Diploma; 55% (SC/ST 50%)","vacancies":"50 (UR 15, SC 3, ST 10, OBC 7, EWS 15; 21 backlog सहित)","created_at":"2026-12-24 02:31:05.862512+00","last_date":"2027-01-06","notification_date":"2026-12-23","notification_url":"https://rcfltd.com/files/Final%20Detailed%20Advertisement%20Operator%20BACKLOG%2018_12_2026.pdf","apply_url":"https://ibpsreg.ibps.in/rcflocedec26/","path":"/jobs/rcf-operator-chemical-trainee-recruitment-2026-50-posts-apply-online-03715dec-57f5-48b3-9e3b-001bb52a3e26"},{"id":"3d02de51-b2c3-4c25-ae50-e196df146c26","title":"IBPS Clerk Revised Vacancy 2026 – CSA XVI Uttar Pradesh 2299 Posts, 23 December Corrigendum","category":"Latest Update","department":"Institute of Banking Personnel Selection (IBPS)","vacancies":"उत्तर प्रदेश 2,299 संकेतात्मक पद; अन्य राज्यों के लिए संशोधित Annexure-I देखें","created_at":"2026-12-24 02:31:04.948585+00","notification_date":"2026-12-23","notification_url":"https://www.ibps.in/wp-content/uploads/Corrigendum-CRP-CSA_XVI_23.12.2026.pdf","path":"/jobs/ibps-clerk-revised-vacancy-2026-csa-xvi-uttar-pradesh-2299-posts-23-de-3d02de51-b2c3-4c25-ae50-e196df146c26"},{"id":"a48e778b-6ed0-4ed1-9489-17f99465fe0d","title":"IBPS Clerk Mains Admit Card 2026 Out – CSA XVI Exam on 27 December","category":"Admit Card","department":"Institute of Banking Personnel Selection (IBPS)","created_at":"2026-12-24 02:31:03.909037+00","exam_date":"2026-12-27","admit_card_release_date":"2026-12-19","notification_url":"https://www.ibps.in/index.php/clerical-cadre-xvi/","path":"/jobs/ibps-clerk-mains-admit-card-2026-out-csa-xvi-exam-on-27-december-a48e778b-6ed0-4ed1-9489-17f99465fe0d"},{"id":"edd12360-2d0a-402b-8d43-8b709f311ab2","title":"IBPS Clerk Prelims Scorecard 2026 Out – CRP CSA XVI Marks Download","category":"Result","department":"Institute of Banking Personnel Selection (IBPS)","created_at":"2026-12-24 02:31:02.646801+00","notification_url":"https://www.ibps.in/index.php/clerical-cadre-xvi/","result_date":"2026-12-23","result_status":"प्रारंभिक परीक्षा के अंक जारी; 30 दिसंबर तक स्कोरकार्ड उपलब्ध","result_url":"https://ibpsreg.ibps.in/csaxvijul26/scdcsay_dec26/login.php?appid=077ba71ed0df4d17f5ca8ca85d4718e4","cutoff_details":"राज्यवार और श्रेणीवार संख्यात्मक कटऑफ की स्वतंत्र पुष्टि नहीं हुई।","path":"/jobs/ibps-clerk-prelims-scorecard-2026-out-crp-csa-xvi-marks-download-edd12360-2d0a-402b-8d43-8b709f311ab2"},{"id":"b9333494-e628-4c5e-a89d-a7e3c3944365","title":"ISRO SDSC SHAR Exam Date 2026 – Technician, MTS, Fireman CBT on 6 January 2027","category":"Latest Update","department":"ISRO Satish Dhawan Space Centre SHAR","vacancies":"विज्ञापन SDSC SHAR/RMT/03/2026 के विभिन्न पदों की CBT परीक्षा","created_at":"2026-12-23 02:47:26.610231+00","notification_date":"2026-12-22","notification_url":"https://apps.shar.gov.in/sdscshar/advt_03_2026/NoticeforExamDate.pdf","path":"/jobs/isro-sdsc-shar-exam-date-2026-technician-mts-fireman-cbt-on-6-january--b9333494-e628-4c5e-a89d-a7e3c3944365"},{"id":"5da740b5-9b94-49fe-ac4a-b323e1fb2505","title":"ICMR Consultant Recruitment 2026 – 10 TSA Hybrid Cell Posts, Apply by 6 January 2027","category":"Vacancy","department":"Indian Council of Medical Research (ICMR)","qualification":"मान्यता प्राप्त संस्थान से प्रबंधन/लोक प्रशासन/वित्त एवं लेखा/वाणिज्य/कंप्यूटर विज्ञान में स्नातकोत्तर, B.Tech या अन्य प्रासंगिक विषय; पदवार अनुभव 3/5/7 वर्ष","vacancies":"10 (Senior Consultant 2, Consultant 3, Junior Consultant 5)","created_at":"2026-12-23 02:47:25.54816+00","last_date":"2027-01-06","notification_date":"2026-12-22","notification_url":"https://www.icmr.gov.in/icmrobject/uploads/Recruitment/1797934652_advertisement_consultant_pfms-tsa.pdf","path":"/jobs/icmr-consultant-recruitment-2026-10-tsa-hybrid-cell-posts-apply-by-6-j-5da740b5-9b94-49fe-ac4a-b323e1fb2505"},{"id":"d8f5f9fa-5e8b-41ff-9bd5-1b124b4b4c60","title":"NHM Barabanki Recruitment 2026 – 7 Medical Officer Posts, Walk-in 5 January 2027","category":"Vacancy","department":"Chief Medical Officer, Barabanki / National Health Mission Uttar Pradesh","qualification":"MBBS डिग्री एवं उत्तर प्रदेश/भारतीय चिकित्सा परिषद में पंजीकरण","vacancies":"7 (UR 3, OBC 3, SC 1)","created_at":"2026-12-23 02:45:42.721123+00","last_date":"2027-01-05","notification_date":"2026-12-21","notification_url":"https://cdn.s3waas.gov.in/s3705f2172834666788607efbfca35afb3/uploads/2026/12/17978535748000.pdf","path":"/jobs/nhm-barabanki-recruitment-2026-7-medical-officer-posts-walk-in-5-janua-d8f5f9fa-5e8b-41ff-9bd5-1b124b4b4c60"},{"id":"b1794f8e-b4de-4f96-b9e9-5910bbc997c8","title":"UP TGT Admit Card 2026 – 23 and 24 December Exam Schedule","category":"Admit Card","department":"Uttar Pradesh Education Service Selection Commission (UPESSC)","created_at":"2026-12-23 02:45:41.845958+00","exam_date":"2026-12-23","admit_card_release_date":"2026-12-20","admit_card_url":"https://apply.upessc.org/upessc","notification_url":"https://apply.upessc.org/upessc","path":"/jobs/up-tgt-admit-card-2026-out-upessc-exam-on-23-and-24-december-b1794f8e-b4de-4f96-b9e9-5910bbc997c8"},{"id":"5d0769d7-731d-4adb-9b38-712fd7d67cdd","title":"UPTET Online Form 2026 – Last Date Extended to 30 December, Exam Dates","category":"Latest Update","department":"Uttar Pradesh Education Service Selection Commission (UPESSC)","vacancies":"शिक्षक पात्रता परीक्षा; रिक्ति संख्या लागू नहीं","created_at":"2026-12-23 02:45:40.912534+00","last_date":"2026-12-30","notification_date":"2026-11-24","notification_url":"https://apply.upessc.org/upessc","path":"/jobs/uptet-online-form-2026-last-date-23-december-exam-date-and-application-5d0769d7-731d-4adb-9b38-712fd7d67cdd"},{"id":"002d1795-ef05-4b5c-a152-2c3a13526d3f","title":"IPPB Recruitment 2026 – 285 Junior Associate and Assistant Manager Deputation Posts","category":"Vacancy","department":"India Post Payments Bank (IPPB)","qualification":"स्नातक एवं पात्र सरकारी/PSU/स्वायत्त संस्था में नियमित सेवा; पदवार वेतन स्तर व अनुभव अनिवार्य","vacancies":"285 (जूनियर एसोसिएट 176, असिस्टेंट मैनेजर 109)","created_at":"2026-12-23 02:38:34.171702+00","last_date":"2027-01-10","notification_date":"2026-12-15","notification_url":"https://ippbonline.bank.in/documents/20133/133019/1797669188153.pdf","apply_url":"https://ippbonline.bank.in/web/ippb/current-openings","path":"/jobs/ippb-recruitment-2026-285-junior-associate-and-assistant-manager-deput-002d1795-ef05-4b5c-a152-2c3a13526d3f"},{"id":"71da0a2c-34bf-454d-9d98-f7fb707c7951","title":"Bank of Maharashtra Generalist Officer Recruitment 2026: 500 Scale II Posts","category":"Vacancy","department":"बैंक ऑफ महाराष्ट्र","qualification":"मान्य स्नातक, एकीकृत दोहरी डिग्री या चार्टर्ड अकाउंटेंट; योग्यता के बाद अनुसूचित बैंक में स्थायी अधिकारी के रूप में तीन वर्ष का अनुभव","vacancies":"500 स्थायी पद","created_at":"2026-12-19 12:54:27.895041+00","last_date":"2026-12-31","notification_date":"2026-12-15","notification_url":"https://bankofmaharashtra.bank.in/writereaddata/documentlibrary/fab52346-67ac-440d-9e30-d841432bd9bd.pdf","apply_url":"https://ibpsreg.ibps.in/bomgeooct26/","path":"/jobs/bank-of-maharashtra-generalist-officer-recruitment-2026-500-scale-ii-p-71da0a2c-34bf-454d-9d98-f7fb707c7951"},{"id":"d22f708a-da7f-48d3-87f2-aff6480971a7","title":"RCF Direct Skill Test Recruitment 2026 – Nurse, X-Ray Technician, Crane and Boiler Operator 7 Posts","category":"Vacancy","department":"राष्ट्रीय केमिकल्स एंड फर्टिलाइजर्स लिमिटेड","qualification":"पदानुसार दसवीं और वैध चालक/क्रेन अनुज्ञप्ति, नर्सिंग उपाधि या डिप्लोमा, रेडियोग्राफी उपाधि या डिप्लोमा, अथवा बॉयलर दक्षता प्रमाणपत्र; संबंधित दो वर्ष का अनुभव","vacancies":"7 पद","created_at":"2026-12-18 22:48:06.281702+00","last_date":"2027-01-02","notification_url":"https://rcfltd.com/files/Final%20Detailed%20Advertisement%20direct%20skill%20test%2014122026.pdf","apply_url":"https://ibpsreg.ibps.in/rcflvapdec26/","path":"/jobs/rcf-direct-skill-test-recruitment-2026-nurse-x-ray-technician-crane-an-d22f708a-da7f-48d3-87f2-aff6480971a7"},{"id":"2a7f1288-4707-474d-8c58-8d1ef19047de","title":"UP Police SI Confidential and ASI Clerk Accounts Recruitment 2026 – 151 Posts","category":"Vacancy","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड","qualification":"स्नातक; लेखा पद के लिए वाणिज्य में स्नातक या लेखाशास्त्र में परास्नातक डिप्लोमा या मान्य समकक्ष; पदानुसार टंकण तथा ओ स्तर या मान्य समकक्ष कंप्यूटर योग्यता","vacancies":"151 पद (गोपनीय उपनिरीक्षक 29, लिपिक सहायक उपनिरीक्षक 104, लेखा सहायक उपनिरीक्षक 18)","created_at":"2026-12-18 22:45:47.853473+00","last_date":"2027-01-17","notification_date":"2026-12-17","notification_url":"https://uppbpb.gov.in/FilesUploaded/Notice/vig_17122026468041f3-100b-42af-b723-4af0beba2241.pdf","apply_url":"https://uppbpb.gov.in/Home/Notice","path":"/jobs/up-police-si-confidential-and-asi-clerk-accounts-recruitment-2026-151--2a7f1288-4707-474d-8c58-8d1ef19047de"},{"id":"5f4f891c-bae1-45f3-adcf-f150c6e222a8","title":"IBPS RRB PO Mains Admit Card 2026 – 20 December Download Period Ended","category":"Admit Card","department":"बैंकिंग कार्मिक चयन संस्थान","created_at":"2026-12-18 22:45:01.111833+00","exam_date":"2026-12-20","admit_card_release_date":"2026-12-15","admit_card_url":"https://www.ibps.in/index.php/rural-bank-xv/","notification_url":"https://www.ibps.in/index.php/rural-bank-xv/","path":"/jobs/ibps-rrb-po-mains-admit-card-2026-officer-scale-i-5f4f891c-bae1-45f3-adcf-f150c6e222a8"},{"id":"f69c47e3-e2c1-4966-a081-d1d295cd4285","title":"IBPS Clerk Prelims Result 2026 – CRP CSA XVI Result Status","category":"Result","department":"बैंकिंग कार्मिक चयन संस्थान","created_at":"2026-12-18 22:45:00.192927+00","notification_url":"https://www.ibps.in/index.php/clerical-cadre-xvi/","result_date":"2026-12-17","result_status":"प्रारंभिक परीक्षा की अर्हता स्थिति जारी","cutoff_details":"इस परिणाम सूचना में श्रेणीवार कटऑफ नहीं दी गई है।","path":"/jobs/ibps-clerk-prelims-result-2026-crp-csa-xvi-result-status-f69c47e3-e2c1-4966-a081-d1d295cd4285"},{"id":"39721800-5aad-4ea8-9aff-f5d72b6657cb","title":"SSC MTS and Havaldar Final Vacancy 2025 Revised – 8,583 Posts (December 2026)","category":"Latest Update","department":"कर्मचारी चयन आयोग","vacancies":"8,583 पद","created_at":"2026-12-18 22:44:24.212333+00","notification_date":"2026-12-14","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/MTS_2026_updated%20final%20vacancy%20as%20on%2014.12.2026.pdf","path":"/jobs/ssc-mts-and-havaldar-final-vacancy-2025-revised-8-583-posts-december-2-39721800-5aad-4ea8-9aff-f5d72b6657cb"},{"id":"821fd147-7987-47b3-8445-6ea577e34d32","title":"UP Anganwadi Helper Recruitment 2026 – District Wise Vacancy","category":"Vacancy","department":"बाल विकास सेवा एवं पुष्टाहार विभाग, उत्तर प्रदेश","qualification":"12वीं या समकक्ष; केवल पात्र स्थानीय महिला अभ्यर्थी","vacancies":"1,483 पद (छह जिलों की विज्ञप्तियाँ)","created_at":"2026-12-17 04:34:10.452103+00","last_date":"2026-12-30","notification_date":"2026-12-09","notification_url":"https://upanganwadibharti.in/helper-v2/uploadOrder/ordercopy1796817624.pdf","apply_url":"https://upanganwadibharti.in/","path":"/jobs/up-anganwadi-helper-recruitment-2026-district-wise-vacancy-821fd147-7987-47b3-8445-6ea577e34d32"},{"id":"931dc571-607a-4325-bc2f-a609497bb78f","title":"Eastern Railway RRC Apprentice Recruitment 2026 – 3304 Posts","category":"Vacancy","department":"Railway Recruitment Cell, Eastern Railway","qualification":"10वीं न्यूनतम 50% तथा संबंधित ट्रेड में NCVT/SCVT ITI","vacancies":"3304","created_at":"2026-12-17 04:29:39.857066+00","last_date":"2027-01-21","notification_date":"2026-12-15","notification_url":"https://rrcer.org/Notification%20of%20Act%20Apprentices%202026-27_Final.pdf","apply_url":"https://rrcrecruit.co.in/ActAprt2627Lv01/","path":"/jobs/eastern-railway-rrc-apprentice-recruitment-2026-3304-posts-931dc571-607a-4325-bc2f-a609497bb78f"},{"id":"a805dec1-bd5e-499a-a907-cd5ec64a2287","title":"IBPS SO Interview Call Letter 2026 – CRP SPL XVI","category":"Admit Card","department":"बैंकिंग कार्मिक चयन संस्थान","created_at":"2026-12-12 17:11:51.588381+00","admit_card_release_date":"2026-12-12","admit_card_url":"https://www.ibps.in/index.php/crp-updates/","notification_url":"https://www.ibps.in/index.php/crp-updates/","path":"/jobs/ibps-so-interview-call-letter-2026-crp-spl-xvi-a805dec1-bd5e-499a-a907-cd5ec64a2287"},{"id":"8a4ae840-dd88-4302-b1dd-ddca29a027e9","title":"IBPS RRB PO Prelims Result 2026 – Officer Scale I","category":"Result","department":"बैंकिंग कार्मिक चयन संस्थान","created_at":"2026-12-12 17:11:49.742978+00","notification_url":"https://www.ibps.in/index.php/result-status-of-online-preliminary-examination-for-crp-rrbs-xv-officer-scale-i/","result_date":"2026-12-11","result_status":"प्रारंभिक परीक्षा का परिणाम जारी","result_url":"https://www.ibps.in/index.php/result-status-of-online-preliminary-examination-for-crp-rrbs-xv-officer-scale-i/","cutoff_details":"आधिकारिक सूचना में पुष्टि नहीं","path":"/jobs/ibps-rrb-po-prelims-result-2026-officer-scale-i-8a4ae840-dd88-4302-b1dd-ddca29a027e9"},{"id":"9aee2917-5b3e-45df-9859-f8a885ddce62","title":"UP CM Kamal Yojana 2026 – Eligibility, Benefits and CSC Application Details","category":"Latest Update","department":"उत्तर प्रदेश सरकार","qualification":"उत्तर प्रदेश की पात्र महिला निवासी; मतदाता सूची, परिवार एवं स्व-घोषणा संबंधी सरकारी शर्तें लागू।","vacancies":"31 दिसंबर 2026: 50 लाख और पात्र महिलाओं को ₹10,000 की पहली किस्त का बैच घोषित; भुगतान की पुष्टि बाकी","created_at":"2026-12-12 07:08:22.805781+00","notification_date":"2026-12-13","notification_url":"https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2353059&lang=2&reg=48","apply_url":"https://cmkamal.up.gov.in/","path":"/jobs/up-cm-kamal-yojana-2026-eligibility-benefits-and-csc-application-detai-9aee2917-5b3e-45df-9859-f8a885ddce62"},{"id":"1affebc1-857e-489f-8f3e-90888e520c82","title":"UP Police Constable Recruitment 2026 – 2954 Posts","category":"Vacancy","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड","qualification":"मान्यता प्राप्त बोर्ड से बारहवीं या मान्य समकक्ष योग्यता","vacancies":"2954","created_at":"2026-12-11 13:05:14.050637+00","last_date":"2027-01-10","notification_date":"2026-12-10","notification_url":"https://www.uppbpb.gov.in/FilesUploaded/Notice/Notice_Constable_2026eb1b9005-fc79-4111-bc25-4b935dc60727.pdf","apply_url":"https://uppbpb.gov.in/Home/Notice","path":"/jobs/up-police-constable-recruitment-2026-2954-posts-1affebc1-857e-489f-8f3e-90888e520c82"},{"id":"7cd56509-8530-49f2-a252-588aeeb25d45","title":"SSC JE 2026 Paper-I Telecommunication Answer Key: Response Sheet and Objection Window","category":"Result","department":"कर्मचारी चयन आयोग (SSC), भारत सरकार","created_at":"2026-12-11 03:28:01.464162+00","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/AnswerKeys/JE_Telecommunication_tentative_answer%20key_09122026.pdf","result_date":"2026-12-09","result_status":"अस्थायी उत्तर कुंजी, प्रतिक्रिया-पत्रक और आपत्ति की अवधि 11 दिसंबर 2026, शाम 6 बजे समाप्त हुई। यह अंतिम परिणाम नहीं है।","path":"/jobs/ssc-je-2026-paper-i-telecommunication-answer-key-response-sheet-and-ob-7cd56509-8530-49f2-a252-588aeeb25d45"},{"id":"b43713e6-01a0-421e-86fe-76dfab9ed201","title":"DSSSB Draft Answer Key 2026 – Objection Dates for 21 Post Codes (Closed)","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB)","vacancies":"यह नई भर्ती नहीं है। विज्ञापन संख्या CRPD/SCO/2026-27/23 के अंतर्गत पहले से आवेदन कर चुके निवेश विशेषज्ञ उम्मीदवारों के लिए साक्षात्कार कार्यक्रम है।","created_at":"2026-12-10 10:32:57.135172+00","notification_date":"2026-11-04","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/objection_link.pdf","result_date":"2026-11-04","result_status":"4 नवंबर 2026 की 21 पद कोड वाली नोटिस की सभी मूल आपत्ति अवधियाँ 12 दिसंबर तक समाप्त हो चुकी हैं।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/objection_link.pdf","path":"/jobs/dsssb-draft-answer-key-2026-21-post-codes-objection-schedule-b43713e6-01a0-421e-86fe-76dfab9ed201"},{"id":"2b5b1a6c-d075-40cf-a3d3-3b6cb6e2c4f4","title":"UPSC EPFO APFC Recruitment Test 2026: Exam Schedule and Important Instructions","category":"Latest Update","department":"संघ लोक सेवा आयोग (UPSC) – कर्मचारी भविष्य निधि संगठन (EPFO)","qualification":"यह परीक्षा पहले से आवेदन कर चुके उम्मीदवारों के लिए है। मूल भर्ती विज्ञापन में निर्धारित शैक्षणिक पात्रता लागू होगी।","vacancies":"80 (संदर्भ भर्ती विज्ञापन 52/2026)","created_at":"2026-12-10 03:30:15.118046+00","notification_date":"2026-12-09","exam_date":"2026-12-20","notification_url":"https://upsc.gov.in/uploads/2026/12/RT-TT-80-APFC-EPFO-Engl-091226.pdf","apply_url":"https://upsconline.nic.in/","path":"/jobs/upsc-epfo-apfc-recruitment-test-2026-exam-schedule-and-important-instr-2b5b1a6c-d075-40cf-a3d3-3b6cb6e2c4f4"},{"id":"1987c360-461f-471c-a429-412c9dc12abb","title":"SSC CPO Paper-II Answer Key 2025 – Objection Window Ended","category":"Result","department":"कर्मचारी चयन आयोग (SSC)","created_at":"2026-12-07 03:27:29.420282+00","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/AnswerKeys/Writeup_tentative_04122026.pdf","result_date":"2026-12-04","result_status":"Paper-II की अस्थायी उत्तर कुंजी 4 दिसंबर 2026 को जारी हुई; आपत्ति की मूल अवधि 7 दिसंबर शाम 6 बजे समाप्त हुई। अंतिम उत्तर कुंजी या परिणाम की अलग सूचना देखें।","result_url":"https://ssc.gov.in/","path":"/jobs/ssc-cpo-paper-ii-answer-key-2025-response-sheet-and-objection-window-1987c360-461f-471c-a429-412c9dc12abb"},{"id":"91393a61-acaf-46a1-87b4-4077a48dba1c","title":"UP Police SI Recruitment 2026","category":"Vacancy","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड (UPPRPB)","qualification":"मान्यता प्राप्त स्नातक अथवा समकक्ष योग्यता; आवेदन के समय अंकपत्र/प्रमाणपत्र उपलब्ध होना आवश्यक।","vacancies":"1668","created_at":"2026-12-05 07:29:07.401724+00","last_date":"2027-01-04","notification_date":"2026-12-04","notification_url":"https://uppbpb.gov.in/FilesUploaded/Notice/1-%20Application%20Form%20Vigyapti%20Dated-04.12.20261e36f29e-6d40-44e1-afef-f0d3ddc6d69f.pdf","apply_url":"https://uppbpb.gov.in/Home/Notice","path":"/jobs/up-police-si-recruitment-2026-91393a61-acaf-46a1-87b4-4077a48dba1c","fees":"सामान्य/EWS/OBC ₹500; SC/ST ₹400।","age_limit":"01 जुलाई 2026 के अनुसार सामान्य वर्ग: नागरिक पुलिस SI जन्म 02.07.1998–01.07.2005; पीएसी/सशस्त्र पुलिस व विशेष सुरक्षा बल जन्म 01.07.1998–01.07.2005। पात्र श्रेणियों को नियमानुसार छूट।"},{"id":"8ae47f08-f451-4c36-937f-b7444687b471","title":"SBI Specialist Cadre Officer Interview Schedule 2026 – Investment Specialist (Advt. CRPD/SCO/2026-27/23)","category":"Latest Update","department":"भारतीय स्टेट बैंक (SBI)","vacancies":"यह नई भर्ती नहीं है। यह Advertisement No. CRPD/SCO/2026-27/23 के अंतर्गत पहले से आवेदन कर चुके Investment Specialist उम्मीदवारों के लिए interview schedule है।","created_at":"2026-12-05 03:29:43.743443+00","notification_date":"2026-12-04","notification_url":"https://sbi.bank.in/documents/77530/57941334/04122026_SCO_23_INT_SCH_IS.pdf/bf6e5670-0e8b-0bac-074d-c59346695fd4?t=1796391920091","path":"/jobs/sbi-specialist-cadre-officer-interview-schedule-2026-investment-specia-8ae47f08-f451-4c36-937f-b7444687b471"},{"id":"950df7ea-52b3-4a3d-a744-f16eda97d060","title":"DSSSB Advertisement 04/2026 Corrigendum – Revised Vacancies for Four Delhi Court Posts","category":"Latest Update","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), नीति एवं योजना शाखा, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","vacancies":"चार दिल्ली न्यायालय पदों के लिए संशोधित कुल 792 रिक्तियाँ: वरिष्ठ निजी सहायक 58, निजी सहायक 257, कनिष्ठ न्यायिक सहायक 219 और चपरासी/ऑर्डरली/डाक चपरासी 258। पहले कुल 506 रिक्तियाँ थीं।","created_at":"2026-12-02 03:39:06.039089+00","notification_date":"2026-11-30","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/corrigendum_0_2.pdf","path":"/jobs/dsssb-advertisement-04-2026-corrigendum-revised-vacancies-for-four-del-950df7ea-52b3-4a3d-a744-f16eda97d060"},{"id":"c41aab56-2397-45b5-8428-3bc57dde2950","title":"DSSSB PGT English Female Result 2026 – Post Code 06/25, 28 Provisionally Nominated","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB) / शिक्षा निदेशालय, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","created_at":"2026-12-02 03:39:06.039089+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/1677_0001.pdf","result_date":"2026-11-30","result_status":"28 उम्मीदवारों को अस्थायी रूप से नामांकन के लिए अनुशंसित किया गया और 8 उम्मीदवारों को प्रतीक्षा सूची में रखा गया। अंतिम नियुक्ति संबंधित विभाग द्वारा सत्यापन के अधीन है।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/1677_0001.pdf","merit_list_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/1677_0001.pdf","cutoff_details":"Waiting-panel normalized cut-off marks (out of 300): URWL 245.61; OBCWL 223.52; EWSWL 198.41; PwBD Cat(a) 129.02; Cat(b) 166.70; Cat(c) 178.75; Cat(d&e) no candidate available.","path":"/jobs/dsssb-pgt-english-female-result-2026-post-code-06-25-28-provisionally--c41aab56-2397-45b5-8428-3bc57dde2950"},{"id":"61d43c18-b591-4be3-a05c-54eea344ab3b","title":"DSSSB Personal Assistant Skill Test Result 2026 – Post Code 66/24, E-Dossier Till 15 December","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB) / दिल्ली राज्य औद्योगिक एवं अवसंरचना विकास निगम लिमिटेड (DSIIDC)","created_at":"2026-12-02 03:39:06.039089+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/66_24.pdf","result_date":"2026-11-26","result_status":"9 उम्मीदवार ई-डोजियर के लिए सूचीबद्ध। मूल अवधि 1–15 दिसंबर समाप्त; अंतिम चयन की पुष्टि नहीं।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/66_24.pdf","merit_list_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/66_24.pdf","cutoff_details":"ई-डोजियर के लिए लिखित परीक्षा (200 अंक): UR 144.00, OBC 118.50।","path":"/jobs/dsssb-personal-assistant-skill-test-result-2026-post-code-66-24-e-doss-61d43c18-b591-4be3-a05c-54eea344ab3b"},{"id":"6bc99050-3ac9-4e40-b0b2-d96e07acba7a","title":"CMAT 2027 Application Correction Window – 29 to 31 December","category":"Latest Update","department":"राष्ट्रीय परीक्षा एजेंसी (NTA), शिक्षा मंत्रालय / अखिल भारतीय तकनीकी शिक्षा परिषद (AICTE)","vacancies":"नया पंजीकरण बंद; पंजीकृत अभ्यर्थियों के लिए एक बार आवेदन सुधार 31 दिसंबर 2026 रात 11:50 बजे तक।","created_at":"2026-12-01 03:41:30.521982+00","notification_date":"2026-12-28","notification_url":"https://nta.ac.in/Download/Notice/Notice_20261228183106.pdf","apply_url":"https://examinationservices.nic.in/ExamSys27/root/Home.aspx?enc=Ei4cajBkK1gZSfgr53ImFU3Rihn%2FLCw46teQC5bcj4oiu%2FCnFSdpnIlae3eSeer3","path":"/jobs/cmat-2027-registration-open-regular-deadline-20-december-6bc99050-3ac9-4e40-b0b2-d96e07acba7a","exam_date":"2027-02-11"},{"id":"3fa94cd3-0b6a-488b-a043-0139920f2c33","title":"UPSC Assistant Professor Commerce Result 2026 Andaman Nicobar 3 Recommended Candidates","category":"Result","department":"संघ लोक सेवा आयोग (UPSC) / अंडमान एवं निकोबार प्रशासन","created_at":"2026-11-30 03:28:14.527629+00","notification_url":"https://www.upsc.gov.in/uploads/2026/02/Result-03-AstPrfCmrce-Engl-271126.pdf","result_date":"2026-11-27","result_status":"अनुशंसित उम्मीदवारों की सूची और अंतिम भर्ती परिणाम जारी।","result_url":"https://www.upsc.gov.in/uploads/2026/02/Result-03-AstPrfCmrce-Engl-271126.pdf","merit_list_url":"https://www.upsc.gov.in/uploads/2026/02/Result-03-AstPrfCmrce-Engl-271126.pdf","cutoff_details":"अनुशंसित उम्मीदवारों के अंक: UR पद 70 (OBC उम्मीदवार), OBC पद 65, ST पद 40। सार्वभौमिक कटऑफ नहीं।","path":"/jobs/upsc-assistant-professor-commerce-result-2026-andaman-nicobar-3-recomm-3fa94cd3-0b6a-488b-a043-0139920f2c33"},{"id":"78aeffbb-2167-42fa-9117-b895666b9af4","title":"Joint CSIR UGC NET December 2026 Subject-wise Exam Schedule 19, 22 और 27 दिसंबर","category":"Latest Update","department":"राष्ट्रीय परीक्षा एजेंसी (NTA) / Joint CSIR-UGC NET","created_at":"2026-11-30 03:27:47.820061+00","notification_date":"2026-11-20","notification_url":"https://nta.ac.in/Download/Notice/Notice_20261120161527.pdf","path":"/jobs/joint-csir-ugc-net-december-2026-subject-wise-exam-schedule-19-22-27-78aeffbb-2167-42fa-9117-b895666b9af4","vacancies":"19, 22 और 27 दिसंबर की निर्धारित परीक्षा तिथियाँ बीत चुकी हैं; 28 दिसंबर तक नई उत्तर कुंजी की सूचना नहीं मिली।"},{"id":"9021bc79-e9a1-45ac-8a56-7b7e4541c1da","title":"Kerala PSC 2027 Exam Programme: Finalised Schedule and Confirmation Dates","category":"Latest Update","department":"केरल लोक सेवा आयोग","vacancies":"संशोधित परीक्षा कार्यक्रम","created_at":"2026-11-25 19:06:59.53727+00","notification_url":"https://www.keralapsc.gov.in/sites/default/files/2026-12/after_confirmation_january_0.pdf","path":"/jobs/kerala-psc-2027-exam-programme-finalised-schedule-and-confirmation-dat-9021bc79-e9a1-45ac-8a56-7b7e4541c1da"},{"id":"0a7f009a-8975-42d7-a886-acb4437881f2","title":"SBI Specialist Cadre Officer Recruitment 2026-27: Selection Process Updated (Corrigendum)","category":"Latest Update","department":"SBI Careers","vacancies":"अस्थायी शुद्धिपत्र (138 KB)","created_at":"2026-11-25 19:03:57.731054+00","notification_url":"https://sbi.bank.in/documents/77530/57941334/23042026_SCO-2026-27-04_CORRI.pdf/60a0b4cd-0622-6990-14b5-3544f381f54f?t=1776922725218","path":"/jobs/sbi-specialist-cadre-officer-recruitment-2026-27-selection-process-upd-0a7f009a-8975-42d7-a886-acb4437881f2"},{"id":"0bd90d3a-05f8-4ccf-aea4-58ea250c8f7b","title":"Kerala PSC Women Civil Excise Officer (Trainee), Idukki: Medical Certificate Notice (2nd NCA - Muslim)","category":"Latest Update","department":"केरल लोक सेवा आयोग","vacancies":"मेडिकल प्रमाणपत्र संबंधी घोषणा; इस सूचना में कोई नई रिक्ति घोषित नहीं की गई है।","created_at":"2026-11-25 18:54:23.987426+00","notification_url":"https://keralapsc.gov.in/medical-certificate-women-civil-excise-officer-trainee2nd-nca-muslim-kerala-excise-and-prohibition","path":"/jobs/kerala-psc-women-civil-excise-officer-trainee-idukki-medical-certifica-0bd90d3a-05f8-4ccf-aea4-58ea250c8f7b"},{"id":"162986a2-fb2a-4df6-9754-9ae2bf559330","title":"SSC CHSL Tier I Exam City Intimation 2026 परीक्षा शहर देखें, Admit Card अपडेट","category":"Latest Update","department":"कर्मचारी चयन आयोग (SSC), Government of India","qualification":"लागू नहीं","vacancies":"लागू नहीं — यह परिणाम अपडेट है।","created_at":"2026-11-24 02:39:20.327998+00","notification_date":"2026-11-23","admit_card_url":"https://ssc.gov.in/","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/notice_23112026.pdf","path":"/jobs/ssc-chsl-tier-i-exam-city-intimation-2026-admit-card-162986a2-fb2a-4df6-9754-9ae2bf559330"},{"id":"05006e3f-6d39-42a5-a511-61333ba2fbcb","title":"SSC GD Constable 2026 PET/PST Date Clash – November Rescheduling Notice","category":"Latest Update","department":"कर्मचारी चयन आयोग (SSC) / केंद्रीय रिज़र्व पुलिस बल (CRPF), शारीरिक दक्षता/मानक परीक्षण संचालन प्राधिकरण","vacancies":"शारीरिक दक्षता परीक्षण/शारीरिक मानक परीक्षण (PET/PST) की तिथि में टकराव के कारण पुनर्निर्धारण संबंधी सूचना।","created_at":"2026-11-24 02:39:20.327998+00","notification_date":"2026-11-17","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/noticectgd_17112026.pdf","path":"/jobs/ssc-gd-constable-2026-pet-pst-date-clash-rescheduling-05006e3f-6d39-42a5-a511-61333ba2fbcb"},{"id":"8a5d19c7-582f-4a89-a00a-b44613e577f4","title":"DSSSB Exam Schedule 15 December 2026 – Post Codes 32/26, 33/26 and 45/26","category":"Latest Update","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), Government of NCT of Delhi","qualification":"लागू नहीं","vacancies":"लागू नहीं — यह परीक्षा तिथि संबंधी सूचना है।","created_at":"2026-11-24 02:39:20.327998+00","exam_date":"2026-12-15","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/exam_schedule_3.pdf","path":"/jobs/dsssb-exam-date-15-2026-post-codes-32-26-33-26-45-26-8a5d19c7-582f-4a89-a00a-b44613e577f4"},{"id":"653d98cb-81b2-4f3a-9bce-6e251c07d7da","title":"DSSSB PGT English Male Result 2026 64 Provisionally Nominated, 17 Waiting List","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), शिक्षा निदेशालय, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-23 02:37:51.221429+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/notice_no_390.pdf","result_date":"2026-11-18","result_status":"64 उम्मीदवारों को अस्थायी रूप से नामांकन के लिए अनुशंसित और 17 उम्मीदवारों को प्रतीक्षा सूची में रखा गया। भर्ती प्रक्रिया बंद है; प्रतीक्षा सूची 17.11.2027 तक वैध है। परिणाम विभागीय पात्रता/दस्तावेज़ सत्यापन और लंबित न्यायिक मामलों के अधीन है।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/notice_no_390.pdf","cutoff_details":"Main list: UR 208.75; EWS 190.00; OBC 205.50; SC 183.75; PwBD(a) 193.00; PwBD(c) 181.25; PwBD(d&e) 148.00. Waiting panel: UR 206.25; EWS 189.25; OBC 200.50; SC 180.75; PwBD(a) 186.50; PwBD(c) 173.50; PwBD(d&e) none.","path":"/jobs/dsssb-pgt-english-male-result-2026-64-provisionally-nominated-17-waiti-653d98cb-81b2-4f3a-9bce-6e251c07d7da"},{"id":"9358d002-3015-4af2-8efe-ee21ef0b578d","title":"DSSSB Special Education Teacher Result 2026 80 उम्मीदवार E Dossier के लिए शॉर्टलिस्ट","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), शिक्षा निदेशालय, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-23 02:37:38.047863+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/declaration_marks_42_25.pdf","result_date":"2026-11-18","result_status":"2,965 अभ्यर्थी उपस्थित; 80 ई-डोज़ियर के लिए अस्थायी रूप से सूचीबद्ध। मूल जमा अवधि 20 नवंबर–4 दिसंबर 2026 समाप्त। अंतिम चयन नहीं।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/declaration_marks_42_25.pdf","cutoff_details":"UR 146.25; EWS 139.25; OBC 140.75; SC 132.00 (out of 200). ST/PwBD/ExSM/SP के लिए कोई पात्र shortlisted उम्मीदवार नोटिस में नहीं दिखाया गया।","path":"/jobs/dsssb-special-education-teacher-result-2026-80-e-dossier-9358d002-3015-4af2-8efe-ee21ef0b578d"},{"id":"22e62dd7-ffc9-4a4f-b4b6-7e84f7c3b288","title":"DSSSB Junior Engineer Electrical/Mechanical Result 2026 115 उम्मीदवार E Dossier के लिए शॉर्टलिस्ट","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), दिल्ली जल बोर्ड (DJB), राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-23 02:37:28.055043+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/declaration_marks_44_25.pdf","result_date":"2026-11-18","result_status":"द्वितीय चरण की परीक्षा 05.07.2026 में 521 उम्मीदवार उपस्थित हुए; 115 उम्मीदवार ई-डोज़ियर के लिए अस्थायी रूप से सूचीबद्ध किए गए। OARS पर अंक उपलब्ध हैं। ई-डोज़ियर जमा करने की अवधि 23.11.2026 से 07.12.2026 थी और अब समाप्त हो चुकी है। यह अंतिम चयन नहीं है।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/declaration_marks_44_25.pdf","cutoff_details":"UR 105.75; OBC 99.75; SC 94.75; ST 87.50 (out of 200). EWS/ExSM cutoff not stated; PwBD Cat.(c) and (d&e) में कोई पात्र उम्मीदवार नहीं मिला।","path":"/jobs/dsssb-junior-engineer-electrical-mechanical-result-2026-115-e-dossier-22e62dd7-ffc9-4a4f-b4b6-7e84f7c3b288"},{"id":"67c5712d-a84b-4a77-b8d5-d642c3c3fbed","title":"DSSSB Motor Vehicle Inspector Result 2026 62 उम्मीदवार E Dossier के लिए शॉर्टलिस्ट","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB), परिवहन विभाग, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-23 02:37:17.215415+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/notice-332_58-24.pdf","result_date":"2026-11-19","result_status":"द्वितीय चरण की परीक्षा में 179 उम्मीदवार उपस्थित हुए; 62 उम्मीदवारों को ई-डोज़ियर जमा करने के लिए अस्थायी रूप से सूचीबद्ध किया गया। OARS पर अंक उपलब्ध हैं। ई-डोज़ियर जमा करने की अवधि 26.11.2026 से 10.12.2026 थी और अब समाप्त हो चुकी है। यह अंतिम चयन नहीं है।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/notice-332_58-24.pdf","cutoff_details":"UR 142.35; EWS 120.95; OBC 132.39; SC 132.58; ST 101.44; PwBD Cat.(b) 93.63; PwBD Cat.(c) 72.02 (out of 200).","path":"/jobs/dsssb-motor-vehicle-inspector-result-2026-62-e-dossier-67c5712d-a84b-4a77-b8d5-d642c3c3fbed"},{"id":"f8c0ce7b-ddcc-4875-b9bf-528bd08cc2c2","title":"FMGE October 2026 Result और Pass Certificate Schedule 1 दिसंबर से 9 जनवरी तक वितरण","category":"Result","department":"राष्ट्रीय आयुर्विज्ञान परीक्षा बोर्ड (NBEMS), स्वास्थ्य एवं परिवार कल्याण मंत्रालय, भारत सरकार","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-21 03:42:27.31066+00","notification_url":"https://staged.natboard.edu.in/viewNotice.php?NBE=YXpTclJOQ1U4RzFtT2NZMDR6Yjk3Zz09","result_date":"2026-11-10","result_status":"FMGE अक्टूबर 2026 का परिणाम 10-11-2026 को घोषित हुआ। व्यक्तिगत अंक-पत्र 20-11-2026 से/उसके बाद जारी होकर जारी होने की तारीख से 6 महीने तक डाउनलोड किया जा सकेगा। 20-11-2026 की अलग सूचना के अनुसार सफल उम्मीदवारों के उत्तीर्णता प्रमाणपत्र NBEMS कार्यालय, PSP Area, Sector-09, Dwarka, New Delhi में 01-12-2026 से 09-01-2027 तक व्यक्तिगत प्रवेश पर्ची में दिए गए दिन और समय पर स्वयं उपस्थित होकर दिए जाएँगे। मूल दस्तावेज़, मुद्रित प्रवेश पर्ची और पहचान/बायोमेट्रिक/Face ID/Aadhaar सत्यापन आवश्यक है। निर्धारित समय पर प्रमाणपत्र न लेने पर संशोधित कार्यक्रम के लिए NBEMS की पूर्व अनुमति आवश्यक होगी; छूटी हुई समय-सीमा वाले उम्मीदवार 09-01-2027 के बाद अनुरोध करें। प्रमाणपत्र प्राप्त करने की अंतिम सीमा 10-05-2027 है; इसके बाद उम्मीदवारी/परिणाम रद्द माना जाएगा।","result_url":"https://natboard.edu.in/","path":"/jobs/fmge-october-2026-result-pass-certificate-schedule-1-9-f8c0ce7b-ddcc-4875-b9bf-528bd08cc2c2"},{"id":"1e71189f-bdec-40d6-a91d-b9df544f9e25","title":"UPSC Civil Services Main 2026 Personality Test Schedule 2,526 उम्मीदवारों का इंटरव्यू","category":"Latest Update","department":"संघ लोक सेवा आयोग (UPSC), Government of India","qualification":"उल्लेख नहीं","vacancies":"2,526 सूचीबद्ध उम्मीदवारों का व्यक्तित्व परीक्षण/साक्षात्कार कार्यक्रम 07-12-2026 से 12-02-2027 तक। DAF-II विवरण जमा करने की अलग अंतिम समय-सीमा 25-11-2026 शाम 6 बजे है।","created_at":"2026-11-21 03:30:23.676804+00","notification_date":"2026-11-17","notification_url":"https://upsc.gov.in/uploads/2026/11/Intv-CSM-2026-Engl-171126.pdf","path":"/jobs/upsc-civil-services-main-2026-personality-test-schedule-2-526-1e71189f-bdec-40d6-a91d-b9df544f9e25"},{"id":"300229b1-f3f7-4457-86c3-aa4bf547b2f8","title":"SBI PO 2026 Main Result and Interview Call Letter Status","category":"Result","department":"भारतीय स्टेट बैंक (SBI), केंद्रीय भर्ती एवं पदोन्नति विभाग","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-21 03:30:23.676804+00","notification_url":"https://sbi.bank.in/en/web/careers/current-openings","result_date":"2026-09-12","result_status":"12 सितंबर 2026 की मुख्य परीक्षा की रोल नंबर सूची उपलब्ध है; संबंधित विज्ञापन के करियर पृष्ठ पर साक्षात्कार कॉल लेटर, बायोडाटा प्रपत्र और सूचना सूचीबद्ध हैं। अंतिम चयन की पुष्टि नहीं।","result_url":"https://sbi.bank.in/webfiles/uploads/files_2627/10/SBIPO2026-Main-WTRESULT-15_columns.pdf","path":"/jobs/sbi-po-2026-main-result-1-interview-call-letter-300229b1-f3f7-4457-86c3-aa4bf547b2f8"},{"id":"8dd53c4a-6297-406c-a6cf-1d38015d2c28","title":"SGPGIMS Specialist Medical Officer Grade II General Medicine Backlog Result 2026 जारी","category":"Result","department":"संजय गांधी स्नातकोत्तर आयुर्विज्ञान संस्थान (SGPGIMS), Lucknow – General Hospital","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-21 03:30:23.676804+00","notification_url":"https://sgpgims.org.in/Home/recruit/Er/2026/Circular%20for%20selection%20of%20Dr.%20Manoj%20Kumar_0001_181126.pdf","result_date":"2026-11-17","result_status":"29 अक्टूबर 2026 को हुई चयन प्रक्रिया के अंतर्गत विशेषज्ञ चिकित्सा अधिकारी ग्रेड-II (सामान्य चिकित्सा) का अस्थायी परिणाम जारी हुआ। डॉ. मनोज कुमार (अनुसूचित जाति) को अस्थायी रूप से चयनित किया गया। नियुक्ति-पत्र ईमेल से भेजा जाएगा; पत्र जारी होने के 30 दिनों के भीतर कार्यभार ग्रहण करना होगा। वैध जाति प्रमाणपत्र, चिकित्सा परीक्षण और दस्तावेज़ सत्यापन लागू होंगे।","result_url":"https://sgpgims.org.in/Home/recruit/Er/2026/Circular%20for%20selection%20of%20Dr.%20Manoj%20Kumar_0001_181126.pdf","path":"/jobs/sgpgims-specialist-medical-officer-grade-ii-general-medicine-backlog-r-8dd53c4a-6297-406c-a6cf-1d38015d2c28"},{"id":"c6c31a64-ca88-4375-8109-a44af34ca57f","title":"SSC CHSL 2025 Tier II Final Answer Key and Marks – Download Period Ended","category":"Result","department":"कर्मचारी चयन आयोग (SSC), Government of India","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-21 03:29:31.516902+00","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/answer_key_17112026.pdf","result_date":"2026-10-07","result_status":"अंतिम परिणाम 7 अक्टूबर 2026 को घोषित हुआ। अंतिम उत्तर कुंजी, प्रतिक्रिया-पत्रक और व्यक्तिगत अंक देखने की मूल अवधि 16 दिसंबर 2026 रात 11 बजे समाप्त हुई।","result_url":"https://ssc.gov.in/home/answer-key","path":"/jobs/ssc-chsl-2025-tier-ii-final-answer-key-response-sheet-marks-c6c31a64-ca88-4375-8109-a44af34ca57f"},{"id":"b459083e-3e6d-467a-adc1-c6637306f2b8","title":"UP Police Constable Driver Driving Test 2026 936 अभ्यर्थियों का कार्यक्रम","category":"Latest Update","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड (UPPRPB)","qualification":"इस सूचना में नई शैक्षणिक योग्यता निर्धारित नहीं की गई है; यह पहले से भर्ती प्रक्रिया में शामिल 936 पात्र अभ्यर्थियों की चालक दक्षता परीक्षा का कार्यक्रम है।","vacancies":"पुरानी भर्ती के 9,410 आरक्षी चालक पदों की चयन प्रक्रिया; 936 पात्र अभ्यर्थियों की चालक दक्षता परीक्षा","created_at":"2026-11-21 02:33:50.413994+00","notification_date":"2026-11-20","notification_url":"https://uppbpb.gov.in/FilesUploaded/Notice/MT_notice_website600048d1-6b7c-4f10-9fe5-d9c0f2dd0169.pdf","path":"/jobs/up-police-constable-driver-driving-test-2026-936-b459083e-3e6d-467a-adc1-c6637306f2b8"},{"id":"be32d131-3707-4254-a606-2c6813c06452","title":"UGC NET December 2026 Subject-wise Exam Schedule – 14 to 21 December","category":"Latest Update","department":"राष्ट्रीय परीक्षा एजेंसी (NTA), विश्वविद्यालय अनुदान आयोग (UGC), शिक्षा मंत्रालय, भारत सरकार","qualification":"उल्लेख नहीं","vacancies":"27 दिसंबर: अनंतिम उत्तर कुंजी जारी; निर्धारित आपत्ति अवधि 29 दिसंबर रात 11:50 बजे समाप्त। अंतिम उत्तर कुंजी व परिणाम की सूचना प्रतीक्षित।","created_at":"2026-11-20 02:40:22.663268+00","notification_date":"2026-12-27","notification_url":"https://nta.ac.in/Download/Notice/Notice_20261227162701.pdf","path":"/jobs/ugc-net-december-2026-subject-wise-exam-schedule-14-21-be32d131-3707-4254-a606-2c6813c06452"},{"id":"b32739eb-4105-44d5-9c05-1d0a1168de87","title":"JKSSB AGC Grade II / Barber Grade III Result 2026 & Final Answer Key जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-18 02:44:56.516772+00","notification_url":"https://jkssb.nic.in/Pdf/Final_Answer_Key_21102026.pdf","result_date":"2026-11-06","result_status":"6 नवंबर को अंक-पत्रक/अंतिम उत्तर कुंजी जारी; 16–17 दिसंबर की नई सूचना में दस्तावेज सत्यापन सूची (परिशिष्ट D) जारी। 21–22 दिसंबर की निर्धारित अवधि बीत चुकी है; अंतिम चयन नहीं।","result_url":"https://jkssb.nic.in/Pdf/Result_21102026.pdf","cutoff_details":"इस notice में category-wise cutoff का उल्लेख नहीं; score sheet में candidate-wise marks दिए गए हैं।","path":"/jobs/jkssb-agc-grade-ii-barber-grade-iii-result-2026-final-answer-key-b32739eb-4105-44d5-9c05-1d0a1168de87"},{"id":"d971c7da-9998-4ee8-a03a-7e5b30747c7d","title":"JKSSB CSSD Attendant Result 2026 & Final Answer Key जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-18 02:44:56.516772+00","notification_url":"https://jkssb.nic.in/Pdf/Final_Answer_Key_25102026.pdf","result_date":"2026-11-06","result_status":"6 नवंबर को अंक-पत्रक/अंतिम उत्तर कुंजी जारी; 16–17 दिसंबर की नई सूचना में दस्तावेज सत्यापन सूची (परिशिष्ट G) जारी। 21–22 दिसंबर की निर्धारित अवधि बीत चुकी है; अंतिम चयन नहीं।","result_url":"https://jkssb.nic.in/Pdf/Result_25102026.pdf","cutoff_details":"इस notice में category-wise cutoff का उल्लेख नहीं; score sheet में candidate-wise marks दिए गए हैं।","path":"/jobs/jkssb-cssd-attendant-result-2026-final-answer-key-d971c7da-9998-4ee8-a03a-7e5b30747c7d"},{"id":"5faa356d-de56-468f-b4bf-5343138e0706","title":"JKSSB Foreman Horticulture Provisional Selection List 2026 1 पद की सूची जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), Horticulture Department","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-18 02:44:56.516772+00","notification_url":"https://jkssb.nic.in/Pdf/Provisional_selection_List_Foreman_12112026.pdf","result_date":"2026-11-12","result_status":"प्रारंभिक चयन सूची जारी; यह आपत्तियों और लंबित मामलों के अंतिम निर्णय के अधीन है।","result_url":"https://jkssb.nic.in/Pdf/Provisional_selection_List_Foreman_12112026.pdf","merit_list_url":"https://jkssb.nic.in/Pdf/Provisional_selection_List_Foreman_12112026.pdf","cutoff_details":"अलग category-wise cutoff नहीं दी गई; PDF में provisional selected candidate का score 86.25 और wait-list score 68.75 है।","path":"/jobs/jkssb-foreman-horticulture-provisional-selection-list-2026-1-5faa356d-de56-468f-b4bf-5343138e0706"},{"id":"50f7f730-e95a-4d87-9418-ed566f065904","title":"JKSSB Junior Theatre Technician Result 2026 & Final Answer Key जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-18 02:44:56.516772+00","notification_url":"https://jkssb.nic.in/Pdf/Final_Answer_Key_29102026.pdf","result_date":"2026-11-06","result_status":"6 नवंबर को अंक-पत्रक/अंतिम उत्तर कुंजी जारी; 16–17 दिसंबर की नई सूचना में दस्तावेज सत्यापन सूची (परिशिष्ट C) जारी। 21–22 दिसंबर की निर्धारित अवधि बीत चुकी है; अंतिम चयन नहीं।","result_url":"https://jkssb.nic.in/Pdf/Result_29102026.pdf","cutoff_details":"इस notice में category-wise cutoff का उल्लेख नहीं; score sheet में candidate-wise marks दिए गए हैं।","path":"/jobs/jkssb-junior-theatre-technician-result-2026-final-answer-key-50f7f730-e95a-4d87-9418-ed566f065904"},{"id":"610d0f89-ccf9-4887-adb3-032ca4a85960","title":"JKSSB Health Educator Result 2026 & Final Answer Key Score Sheet जारी","category":"Result","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB), स्वास्थ्य एवं चिकित्सा शिक्षा विभाग","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-18 02:44:56.516772+00","notification_url":"https://jkssb.nic.in/Pdf/Final_Answer_Key_01112026.pdf","result_date":"2026-11-06","result_status":"6 नवंबर को अंक-पत्रक/अंतिम उत्तर कुंजी जारी; 16–17 दिसंबर की नई सूचना में दस्तावेज सत्यापन सूची (परिशिष्ट A) जारी। 21–22 दिसंबर की निर्धारित अवधि बीत चुकी है; अंतिम चयन नहीं।","result_url":"https://jkssb.nic.in/Pdf/Result_01112026.pdf","cutoff_details":"इस notice में category-wise cutoff का उल्लेख नहीं; score sheet में candidate-wise marks दिए गए हैं।","path":"/jobs/jkssb-health-educator-result-2026-final-answer-key-score-sheet-610d0f89-ccf9-4887-adb3-032ca4a85960"},{"id":"0507fb2f-fa7a-418b-9c44-abe57829ef43","title":"AIIMS INI CET January 2027 Result 2026 क्वालिफाइड उम्मीदवारों की सूची जारी","category":"Result","department":"अखिल भारतीय आयुर्विज्ञान संस्थान (AIIMS), New Delhi","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-18 02:40:22.234912+00","notification_url":"https://aiimsexams.ac.in/result/6aaab710c7a01ed08da4242d","result_date":"2026-11-06","result_status":"अस्थायी रूप से योग्य उम्मीदवारों की सूची जारी हुई है; इसे अंतिम सीट आवंटन न समझें।","result_url":"https://aiimsexams.ac.in/result/6aaab710c7a01ed08da4242d","merit_list_url":"https://aiimsexams.ac.in/result/6aaab710c7a01ed08da4242d","cutoff_details":"इस परिणाम PDF में अलग category-wise cut-off table नहीं; candidate-wise rank और percentile दिए गए हैं।","path":"/jobs/aiims-ini-cet-january-2027-result-2026-0507fb2f-fa7a-418b-9c44-abe57829ef43"},{"id":"b928dcb0-3dae-48bf-a387-1f22a7a90032","title":"UPPSC TGT Home Science Result 2026 218 अभ्यर्थियों की औपबंधिक चयन सूची जारी","category":"Result","department":"उत्तर प्रदेश लोक सेवा आयोग (UPPSC), Prayagraj","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-18 02:38:20.737273+00","notification_url":"https://uppsc.up.nic.in/Open_PDF_DB.aspx?I4PnQ0tBagmzNJIRVKnDRwIQMjGyuh7N=","result_date":"2026-11-17","result_status":"समूह-1 की अस्थायी चयन सूची जारी; दस्तावेज़ सत्यापन और न्यायालय के निर्णय के अधीन।","result_url":"https://uppsc.up.nic.in/Open_PDF_DB.aspx?I4PnQ0tBagmzNJIRVKnDRwIQMjGyuh7N=","merit_list_url":"https://uppsc.up.nic.in/Open_PDF_DB.aspx?I4PnQ0tBagmzNJIRVKnDRwIQMjGyuh7N=","cutoff_details":"श्रेणीवार कटऑफ और प्राप्तांक अभी जारी नहीं; आयोग ने ग्रुप-2/3 का अंतिम परिणाम आने के बाद अपलोड करने की बात कही है।","path":"/jobs/uppsc-tgt-home-science-result-2026-218-b928dcb0-3dae-48bf-a387-1f22a7a90032"},{"id":"42241d1f-978f-4cb2-995b-ab627029e8fd","title":"UP Police Constable Normalised Marks 2026 – Score Link Period Ended","category":"Latest Update","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड (UPPRPB), Lucknow","qualification":"लागू नहीं","vacancies":"ऑनलाइन अंक सुविधा की 15 दिसंबर की निर्धारित अवधि समाप्त; विशेष परिस्थितियों में बोर्ड से अनुरोध का मार्ग।","created_at":"2026-11-17 02:28:44.557512+00","notification_url":"https://uppbpb.gov.in/FilesUploaded/Notice/CONST%2025%20VIGGYAPTI%2016-11-2026e9f869c6-bb93-4210-acb5-e17dabd0d0c4.pdf","result_date":"2026-11-16","result_status":"16 नवंबर से 15 दिसंबर 2026 तक प्रसामान्यीकृत अंक ई-मेल से प्राप्त करने की मूल अवधि थी; अब समाप्त। विशेष परिस्थितियों में बोर्ड को अनुरोध भेजने की व्यवस्था मूल सूचना में बताई गई है।","cutoff_details":"नई कट-ऑफ/मेरिट सूची इस सूचना में जारी नहीं हुई; कट-ऑफ का विवरण आधिकारिक नोटिस में उल्लेख नहीं है।","path":"/jobs/up-police-constable-normalised-marks-2026-15-42241d1f-978f-4cb2-995b-ab627029e8fd"},{"id":"60eaa9a3-9ec3-476d-baca-07e5127bf7be","title":"UPPSC Assistant Teacher TGT Sanskrit Result 2026 182 अभ्यर्थियों की औपबंधिक चयन सूची जारी","category":"Result","department":"उत्तर प्रदेश लोक सेवा आयोग (UPPSC), Prayagraj","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-16 03:36:53.928833+00","notification_url":"https://uppsc.up.nic.in/Open_PDF.aspx?I4PnQ0tBagmbO3OUZentgl8x4Q85hp%2Fw=","result_date":"2026-11-07","result_status":"समूह-1 संस्कृत की अस्थायी सूची: पुरुष शाखा 90 और महिला शाखा 92 उम्मीदवार। दस्तावेज़ सत्यापन लंबित है। समूह-2/3 का अंतिम परिणाम द्वितीय प्रश्नपत्र के बाद जारी होगा।","result_url":"https://uppsc.up.nic.in/Open_PDF.aspx?I4PnQ0tBagmbO3OUZentgl8x4Q85hp%2Fw=","merit_list_url":"https://uppsc.up.nic.in/Open_PDF.aspx?I4PnQ0tBagmbO3OUZentgl8x4Q85hp%2Fw=","path":"/jobs/uppsc-assistant-teacher-tgt-sanskrit-result-2026-182-60eaa9a3-9ec3-476d-baca-07e5127bf7be"},{"id":"cd073c29-aaf0-49de-ad31-1e66c71d361a","title":"JKSSB Junior Engineer Mechanical Recruitment 2026 – 127 Posts, Last Date Extended to 1 January 2027","category":"Vacancy","department":"जम्मू-कश्मीर सेवा चयन बोर्ड (JKSSB) / Public Works (R&B) Department","qualification":"Mechanical Engineering में 3 वर्षीय डिप्लोमा/डिग्री या AMIE A&B; Aeronautical, Automobile या Production Engineering की मान्य डिग्री/तीन वर्षीय डिप्लोमा भी समकक्ष (19 नवंबर शुद्धिपत्र)।","vacancies":"127 पद — कनिष्ठ अभियंता (यांत्रिक), केंद्र शासित प्रदेश संवर्ग; वेतन स्तर-6 ₹35,400–₹1,12,400।","created_at":"2026-11-16 03:23:34.9976+00","last_date":"2027-01-01","notification_date":"2026-11-15","notification_url":"https://jkssb.nic.in/Pdf/Extension_Notice_10OF2026_22122026.pdf","apply_url":"https://www.jkssb.nic.in/","path":"/jobs/jkssb-junior-engineer-mechanical-recruitment-2026-127-cd073c29-aaf0-49de-ad31-1e66c71d361a"},{"id":"5d661c0e-34eb-40b6-b5ae-f505ad858b4a","title":"HSSC Forest Ranger & Deputy Ranger Final Result 2026 Category wise Cutoff जारी","category":"Result","department":"हरियाणा कर्मचारी चयन आयोग (HSSC) / हरियाणा वन विभाग","qualification":"लागू नहीं — यह Forest Department भर्ती का अंतिम परिणाम है।","vacancies":"वन रेंजर श्रेणी 102 (विज्ञापन 09/2024) और उप वन रेंजर श्रेणी 295 (विज्ञापन 11/2024); परिणाम सूचना में कुल रिक्तियों की संख्या दोबारा नहीं दी गई।","created_at":"2026-11-15 03:35:54.108662+00","notification_date":"2026-10-22","notification_url":"https://hssc.gov.in/file/ac1f23cd-9fda-137e-81a1-64139825000e/result","result_date":"2026-10-22","result_status":"22.10.2026 को वन रेंजर श्रेणी 102 और उप वन रेंजर श्रेणी 295 के अंतिम परिणाम घोषित; श्रेणीवार अनुक्रमांक और कट-ऑफ जारी; लंबित न्यायालयीन मामलों के अंतिम आदेशों के अधीन।","result_url":"https://hssc.gov.in/file/ac1f23cd-9fda-137e-81a1-64139825000e/result","merit_list_url":"https://hssc.gov.in/file/ac1f23cd-9fda-137e-81a1-64139825000e/result","cutoff_details":"Forest Ranger 102: UR 61.425; UR DisESM 60.45; UR ESM 53.625; EWS 60.45; UR Against EWS 58.50; SC 44.85; BCA 56.55; BCB 58.50. SC ESM, BCA ESM, BCB ESM: No Candidate Allocated. Deputy Ranger 295: UR, EWS, BCA ESM में No Candidate Allocated; UR Against EWS के लिए सरकारी निर्देश 22/12/2019-1GS-III लागू।","path":"/jobs/hssc-forest-ranger-deputy-ranger-final-result-2026-category-wise-cutof-5d661c0e-34eb-40b6-b5ae-f505ad858b4a"},{"id":"bab817aa-7415-4a35-8beb-7042ca7cf180","title":"HSSC Group 25 Revised Result 2026 10 पद कोड की संशोधित आवंटन सूची और कटऑफ","category":"Result","department":"हरियाणा कर्मचारी चयन आयोग (HSSC) / हरियाणा के विभिन्न विभाग","qualification":"लागू नहीं — यह Group-25 भर्ती का संशोधित अंतिम परिणाम है।","vacancies":"विज्ञापन 08/2024 के समूह-25 के पद कोड 202–211; संशोधित परिणाम में कुल रिक्तियों की संख्या दोबारा नहीं दी गई।","created_at":"2026-11-15 03:35:54.108662+00","notification_date":"2026-10-28","notification_url":"https://www.hssc.gov.in/file/ac1f23cd-9fda-137e-81a1-81a619850014/result","result_date":"2026-10-28","result_status":"28.10.2026 का संशोधित अंतिम परिणाम: 12 आवंटन परिवर्तन, 2 श्रेणी परिवर्तन और 3 उम्मीदवार हटाए गए; शेष परिणाम 23.10.2026 के अनुसार यथावत।","result_url":"https://www.hssc.gov.in/file/ac1f23cd-9fda-137e-81a1-81a619850014/result","merit_list_url":"https://hssc.gov.in/file/ac1f23cd-9fda-137e-81a1-6827b6770011/result","cutoff_details":"202: UR 69.225, BCA 58.50, SC 56.55, BCB 52.65, UR DESM 46.80; 203: UR 56.55; 205: UR 48.75, SC 41.925; 206: UR 48.75; 207: UR 54.60, BCA DESM 46.80, UR ESM 43.875, SC 39.00; 209: UR 62.40, SC 60.45, BCA 55.575; 210: UR 49.725; 211: UR 58.50, BCB 43.875, UR OH 39.00. 204 और 208 में कोई उम्मीदवार आवंटित नहीं।","path":"/jobs/hssc-group-25-revised-result-2026-10-bab817aa-7415-4a35-8beb-7042ca7cf180"},{"id":"105f7a6b-40e2-42ec-bc99-3108621a47a9","title":"DSSSB Assistant Librarian Urdu Academy Result 2026 Post Code 34/25 में 1 चयन, 1 वेटिंग","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB) / उर्दू अकादमी","qualification":"लागू नहीं — यह भर्ती परिणाम अपडेट है; मूल विज्ञापन 02/25 के अनुसार पात्रता जाँची गई थी।","vacancies":"विज्ञापन 02/25 के अंतर्गत 1 नियमित अनारक्षित पद; परिणाम में 1 उम्मीदवार अस्थायी रूप से नामांकन के लिए अनुशंसित और 1 उम्मीदवार प्रतीक्षा सूची में।","created_at":"2026-11-15 03:35:54.108662+00","notification_date":"2026-11-09","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/1073.pdf","result_date":"2026-11-09","result_status":"सूचना 1073 दिनांक 09.11.2026: 1 उम्मीदवार अस्थायी रूप से नामांकन के लिए अनुशंसित और 1 उम्मीदवार प्रतीक्षा सूची में; प्रतीक्षा सूची 08.11.2027 तक वैध।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/1073.pdf","merit_list_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/1073.pdf","cutoff_details":"मुख्य सूची का UR कटऑफ 131.75 अंक; waiting panel का UR कटऑफ 123.75 अंक। इस पद के लिए अन्य श्रेणियों की अलग vacancy/cutoff इस परिणाम में लागू नहीं दिखाई गई।","path":"/jobs/dsssb-assistant-librarian-urdu-academy-result-2026-post-code-34-25-1-1-105f7a6b-40e2-42ec-bc99-3108621a47a9"},{"id":"e57a6242-1c0e-478d-bc67-fa17e623b4e3","title":"UP Police SI 2020 21 Supplementary Final Result 2026 203 अभ्यर्थी चयनित","category":"Result","department":"उत्तर प्रदेश पुलिस भर्ती एवं प्रोन्नति बोर्ड","qualification":"लागू नहीं — यह 2020-21 सीधी भर्ती का पूरक अंतिम चयन परिणाम है।","vacancies":"203 चयनित: 200 उप निरीक्षक नागरिक पुलिस और 3 PAC प्लाटून कमांडर; 212 अभ्यर्थी PET में सफल","created_at":"2026-11-15 02:49:14.475023+00","notification_date":"2026-11-04","notification_url":"https://uppbpb.gov.in/FilesUploaded/Notice/Final_with_Notice_List_1_2_SI_2020_213d48b1b7-79ed-4c56-ac69-f1072e647331.pdf","result_date":"2026-11-04","result_status":"पूरक अंतिम चयन परिणाम जारी; 212 अभ्यर्थी PET-योग्य, 203 चयनित (200 SI नागरिक पुलिस और 3 PAC प्लाटून कमांडर); 9 अभ्यर्थी normalized cut-off से कम अंक के कारण चयनित नहीं।","result_url":"https://uppbpb.gov.in/FilesUploaded/Notice/Final_with_Notice_List_1_2_SI_2020_213d48b1b7-79ed-4c56-ac69-f1072e647331.pdf","merit_list_url":"https://uppbpb.gov.in/FilesUploaded/Notice/Final_with_Notice_List_1_2_SI_2020_213d48b1b7-79ed-4c56-ac69-f1072e647331.pdf","cutoff_details":"संख्यात्मक कट-ऑफ अंक PDF में प्रकाशित नहीं हैं; सूचना में 9 अभ्यर्थियों के normalized marks निर्धारित cut-off से कम होने का उल्लेख है।","path":"/jobs/up-police-si-2020-21-supplementary-final-result-2026-203-e57a6242-1c0e-478d-bc67-fa17e623b4e3"},{"id":"efb18424-22c2-4e4c-8a5a-4b95580e5062","title":"Supreme Court Junior Court Assistant 2026 – Exam and Revised Answer Key Update","category":"Admit Card","department":"भारत का सर्वोच्च न्यायालय, Recruitment Cell","qualification":"लागू नहीं — यह कनिष्ठ न्यायालय सहायक परीक्षा 2026 के प्रवेश-पत्र का अपडेट है।","created_at":"2026-11-15 02:49:14.475023+00","notification_date":"2026-11-14","admit_card_release_date":"2026-11-14","admit_card_url":"https://www.sci.gov.in/recruitments/","notification_url":"https://cdnbbsr.s3waas.gov.in/s3ec0490f1f4972d133619a60c30f3559e/uploads/2026/11/2026111459.pdf","path":"/jobs/supreme-court-junior-court-assistant-admit-card-2026-download-link-efb18424-22c2-4e4c-8a5a-4b95580e5062"},{"id":"0e493b3d-2dc9-4b02-850c-edfe4b18e4d4","title":"DSSSB Welfare Officer Main Result 2026, Post Code 801/23","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड, महिला एवं बाल विकास विभाग तथा समाज कल्याण विभाग, राष्ट्रीय राजधानी क्षेत्र दिल्ली सरकार","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-14 03:15:00.99277+00","notification_url":"https://dsssb.delhi.gov.in/node/74995","result_date":"2026-12-11","result_status":"संशोधित अस्थायी सूची: 63 उम्मीदवार नामांकित। महिला एवं बाल विकास में 27 और समाज कल्याण में 36। यह नियुक्ति-पत्र नहीं है।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/revised_801_23_compressed.pdf","merit_list_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/circulars-orders/revised_801_23_compressed.pdf#page=2","cutoff_details":"महिला एवं बाल विकास और समाज कल्याण की अलग श्रेणीवार कट-ऑफ संशोधित PDF के पृष्ठ 6 पर है।","path":"/jobs/dsssb-welfare-officer-main-result-2026-post-code-801-23-0e493b3d-2dc9-4b02-850c-edfe4b18e4d4"},{"id":"7c591dcc-18d2-484e-8840-752ac9655fb6","title":"DSSSB Forest Guard Tier I Result 2026, Post Code 41/25","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड, Government of NCT of Delhi","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-14 03:15:00.99277+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/universal-tab/notice_no_212.pdf","result_date":"2026-11-04","result_status":"प्रथम चरण के अंकों की घोषणा। परीक्षा में उपस्थित 17,762 उम्मीदवारों में से 572 उम्मीदवारों को शारीरिक दक्षता परीक्षण (PET) के लिए सूचीबद्ध किया गया।","result_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/universal-tab/notice_no_212.pdf","merit_list_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/universal-tab/notice_no_212.pdf","cutoff_details":"Tier-I की श्रेणीवार कटऑफ: UR 179.58, EWS 173.26, OBC 165.05, SC 167.76, ST 149.29 और Ex-servicemen 121.73।","path":"/jobs/dsssb-forest-guard-tier-i-result-2026-post-code-41-25-7c591dcc-18d2-484e-8840-752ac9655fb6"},{"id":"85154c46-cb21-4d21-af37-86d88a8e9288","title":"AIIMS CRE 5 PST Result 2026 Group Code 28 और 53 की सूची जारी","category":"Result","department":"अखिल भारतीय आयुर्विज्ञान संस्थान (AIIMS), New Delhi","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-13 02:32:33.061538+00","notification_url":"https://www.aiimsexams.ac.in/landingpage/result","result_date":"2026-11-11","result_status":"जारी। समूह कोड 28 के सहायक सुरक्षा अधिकारी तथा समूह कोड 53 के अग्निशमन तकनीशियन और सुरक्षा-सह-अग्निशमन सहायक पदों के लिए अलग-अलग शारीरिक मानक परीक्षण (PST) परिणाम दस्तावेज़ उपलब्ध हैं।","result_url":"https://www.aiimsexams.ac.in/landingpage/result","merit_list_url":"https://www.aiimsexams.ac.in/landingpage/result","cutoff_details":"आधिकारिक परिणाम पेज पर अलग से कटऑफ अंक प्रदर्शित नहीं हैं। संबंधित समूह की PDF में रोल नंबर और पात्रता स्थिति जाँचें।","path":"/jobs/aiims-cre-5-pst-result-2026-group-code-28-53-85154c46-cb21-4d21-af37-86d88a8e9288"},{"id":"7d774f2a-0243-40f4-b995-c7878ef4a1f0","title":"CBSE DRQ Result 2026 Superintendent, Junior Accountant और Junior Assistant की चयन सूची जारी","category":"Result","department":"केंद्रीय माध्यमिक शिक्षा बोर्ड (CBSE)","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-12 02:42:26.542724+00","notification_url":"https://www.cbse.gov.in/cbsenew/documents/Detailed_Advertisement_Direct_Recruitment_02122025.pdf","result_date":"2026-11-05","result_status":"5 नवंबर 2026 को Superintendent, Junior Accountant और Junior Assistant पदों के लिए अस्थायी चयन सूची जारी। दस्तावेज सत्यापन 17 नवंबर 2026, सुबह 10 बजे। नियुक्ति दस्तावेज और पात्रता सत्यापन के अधीन।","result_url":"https://www.cbse.gov.in/cbsenew/documents/Result_SUPT_JR_ACCT_JR_ASST_05112026.pdf","merit_list_url":"https://www.cbse.gov.in/cbsenew/documents/Result_SUPT_JR_ACCT_JR_ASST_05112026.pdf","cutoff_details":"Superintendent: UR 171, UR-PwBD 113, EWS 150, OBC-NCL 154, SC 131, ST 149। Junior Accountant: UR 154, UR-ESM 101, UR-PwBD 98, EWS 151, OBC-NCL 137, OBC-NCL-ESM 93, SC 126, ST 98। Junior Assistant: UR 120, UR-PwBD 76, EWS 113, OBC-NCL 116, OBC-NCL-ESM 95, SC 105, ST 98।","path":"/jobs/cbse-drq-result-2026-superintendent-junior-accountant-junior-assistant-7d774f2a-0243-40f4-b995-c7878ef4a1f0"},{"id":"c787feb2-a45a-450c-baf4-62811c3c7e1b","title":"UPSC Civil Services Mains Result 2026 जारी, रोल नंबर और नाम से परिणाम देखें","category":"Result","department":"संघ लोक सेवा आयोग (UPSC)","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-12 02:42:26.542724+00","notification_url":"https://cms.upsc.gov.in/active-examinations/civil-services-main-examination-2026/","result_date":"2026-11-05","result_status":"UPSC ने 5 नवंबर 2026 को Civil Services (Main) Examination 2026 का Written Result और Written Result (with name) दोनों दस्तावेज अपलोड किए। आगे की Personality Test प्रक्रिया के लिए आयोग की अगली सूचना देखें।","result_url":"https://cms.upsc.gov.in/active-examinations/civil-services-main-examination-2026/","merit_list_url":"https://cms.upsc.gov.in/active-examinations/civil-services-main-examination-2026/","cutoff_details":"इस चरण की Written Result सूची में कट-ऑफ अंक या व्यक्तिगत अंक उपलब्ध नहीं दिखाए गए हैं। कट-ऑफ और अंक संबंधी अलग आधिकारिक सूचना की प्रतीक्षा करें।","path":"/jobs/upsc-civil-services-mains-result-2026-c787feb2-a45a-450c-baf4-62811c3c7e1b"},{"id":"d197d370-6141-4d47-ba4d-17279ce9aa1e","title":"IBPS RRB PO Preliminary Admit Card 2026 – Exam Schedule and Result Update","category":"Admit Card","department":"बैंकिंग कार्मिक चयन संस्थान (IBPS)","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-12 02:42:26.542724+00","admit_card_release_date":"2026-11-09","admit_card_url":"https://www.ibps.in/index.php/rural-bank-xv/","notification_url":"https://www.ibps.in/index.php/notification-for-common-recruitment-process-for-crp-rrb-xv/","path":"/jobs/ibps-rrb-po-admit-card-2026-officer-scale-i-d197d370-6141-4d47-ba4d-17279ce9aa1e"},{"id":"a505fb3b-9926-40f6-940f-36c5f0353bf0","title":"UPSSSC BCG Technician Result 2026 – 76 Candidates Shortlisted","category":"Result","department":"उत्तर प्रदेश अधीनस्थ सेवा चयन आयोग (UPSSSC), Lucknow","qualification":"लागू नहीं","vacancies":"76 अभ्यर्थी अभिलेख परीक्षण के लिए अर्ह; अंतिम चयन नहीं।","created_at":"2026-11-06 17:07:44.729689+00","notification_url":"https://upsssc.gov.in/ViewPdf.aspx?D+YIgFTQHc/jg+JcveJWVtNygmpVBm9hyZfnC7C8yZQ=","result_date":"2026-11-06","result_status":"घोषित। विज्ञापन संख्या: 10-परीक्षा/2024। मुख्य परीक्षा की तारीख: 30 जून 2026। दस्तावेज़ परीक्षण के लिए सूचीबद्ध उम्मीदवार: 76। स्थिति: अभिलेख परीक्षण के लिए अर्ह।","result_url":"https://upsssc.gov.in/Online_App/Results.aspx?ID=169&Result_Type=M&Exam_Code=5&Advt_Code=564&Dept_Code=552&Post_Code=1&OnlyIntview=No","merit_list_url":"https://upsssc.gov.in/","cutoff_details":"मूल परिणाम सूचना में कट-ऑफ का उल्लेख नहीं बताया गया है; आयोग की नवीनतम सूचना देखें।","path":"/jobs/upsssc-bcg-technician-result-2026-76-candidates-shortlisted-document-u-a505fb3b-9926-40f6-940f-36c5f0353bf0"},{"id":"3603a99c-11cd-4000-91e0-7fc8fdeecb57","title":"BPSC 71st CCE Mains Result 2026 3,392 Candidates Qualified","category":"Result","department":"बिहार लोक सेवा आयोग (BPSC)","qualification":"लागू नहीं","vacancies":"1,298 रिक्तियों के विरुद्ध 3,392 उम्मीदवार मुख्य परीक्षा में सफल।","created_at":"2026-11-06 11:08:43.210596+00","notification_url":"https://bpsc.bihar.gov.in/wp-content/uploads/BPSC_content/Notices/Results-Integrated-71st-CCE-Main-Written-CCE_BPSC-20261106-wz2q4y.pdf","result_date":"2026-11-06","result_status":"घोषित। कुल रिक्तियाँ: 1,298। अगले चरण के लिए सफल उम्मीदवार: 3,392।","result_url":"https://bpsc.bihar.gov.in/wp-content/uploads/BPSC_content/Notices/Results-Integrated-71st-CCE-Main-Written-CCE_BPSC-20261106-wz2q4y.pdf","merit_list_url":"https://bpsc.bihar.gov.in/","cutoff_details":"इस लेख में मूल परिणाम सूचना के साथ श्रेणीवार कट-ऑफ उपलब्ध नहीं है; आयोग की नवीनतम सूचना देखें।","path":"/jobs/bpsc-71st-cce-mains-result-2026-3-392-candidates-qualified-3603a99c-11cd-4000-91e0-7fc8fdeecb57"},{"id":"33b3dd29-d03a-4bdb-80a5-490466c67dba","title":"SSC JHT, JT, Senior Translator & Hindi Pradhyapak Result 2025 532 Candidates Provisionally Recommended","category":"Result","department":"कर्मचारी चयन आयोग (SSC)","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-11-06 05:34:52.107385+00","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Final%20Result_Write-Up_CHTE_2025_14122026.pdf","result_date":"2026-12-14","result_status":"14 दिसंबर का अंतिम परिणाम जारी: 532 अस्थायी अनुशंसाएँ, आठ परिणाम रोके गए; नवंबर की रैंक अब अंतिम नहीं।","result_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/Final%20Result_Write-Up_CHTE_2025_14122026.pdf","cutoff_details":"अंतिम पद और श्रेणी के अनुसार अंक 14 दिसंबर की आधिकारिक परिणाम सूचना में दिए हैं; एक साझा कटऑफ नहीं।","path":"/jobs/ssc-jht-jt-senior-translator-hindi-pradhyapak-result-2025-532-candidat-33b3dd29-d03a-4bdb-80a5-490466c67dba"},{"id":"70f71ee7-b0d6-4abe-b759-373b8b42adea","title":"DSSSB Computer Lab IT Assistant Result 2026","category":"Result","department":"दिल्ली अधीनस्थ सेवा चयन बोर्ड (DSSSB)","qualification":"लागू नहीं","vacancies":"Not applicable","created_at":"2026-10-30 04:52:53.352863+00","notification_url":"https://dsssb.delhi.gov.in/sites/default/files/DSSSB/universal-tab/result_notice_384_96-23.pdf","result_date":"2026-10-29","result_status":"22 अस्थायी नामांकन, 10 प्रतीक्षा सूची, आठ ई-डोजियर न जमा करने पर अस्वीकृत।","result_url":"https://dsssb.delhi.gov.in/node/74344","cutoff_details":"अंतिम नामांकित अंक: UR 140.26; EWS 135.50; OBC 129.60; SC 130.53; ST 117.43; PwBD(c) 112.21; ExSM 116.10; SP 122.34।","path":"/jobs/dsssb-computer-lab-it-assistant-result-2026-70f71ee7-b0d6-4abe-b759-373b8b42adea"},{"id":"afbf99d5-9b53-4208-a2e3-6a2554d6f69e","title":"SSC SI Delhi Police and CAPF PET/PST Result 2025","category":"Result","department":"कर्मचारी चयन आयोग (SSC), भारत सरकार","qualification":"मूल भर्ती अधिसूचना के अनुसार","vacancies":"दिल्ली पुलिस और केंद्रीय सशस्त्र पुलिस बलों में उप-निरीक्षक परीक्षा के PET/PST परिणाम की सूचना जारी।","created_at":"2026-10-30 04:42:31.682886+00","notification_date":"2026-10-29","notification_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/writeup_29102026.pdf","result_date":"2026-10-29","result_status":"PET/PST परिणाम 29 अक्टूबर; पेपर-II 28 नवंबर को हुआ, उत्तर कुंजी आपत्ति अवधि 7 दिसंबर को समाप्त।","result_url":"https://ssc.gov.in/api/attachment/uploads/masterData/NoticeBoards/writeup_29102026.pdf","path":"/jobs/ssc-si-delhi-police-and-capf-pet-pst-result-2025-afbf99d5-9b53-4208-a2e3-6a2554d6f69e"}].filter(job => typeof window.SJA_JOB_URLS?.[String(job.id)] === "string");
  function usePublishedFallback() {
    allJobs = publishedFallback;
    // Do not replace up-to-date crawlable cards with an older emergency snapshot.
    if (grid?.querySelector(".job-card") && activeCategory === "All" && !searchTerm && !showAllJobs) return;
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

    const current = homeCurrentJobs(filtered);
    const visible = (showAllJobs || activeCategory !== "All" || searchTerm) ? filtered : current.slice(0, 8);
    const more = $("#showMoreJobs");

    if (more) {
      more.hidden = filtered.length <= visible.length || showAllJobs || activeCategory !== "All" || !!searchTerm;
      more.textContent = "सभी अपडेट देखें";
    }

    if (!visible.length) {
      grid.innerHTML = filtered.length ? '<div class="empty-state">फिलहाल कोई नया सक्रिय अपडेट नहीं है। नीचे सभी पुराने और प्रकाशित अपडेट देख सकते हैं।</div>' : `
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
        label2 = job.notification_date ? "सूचना की तारीख" : "पोस्ट प्रकाशित";
        value2 = job.notification_date ? formatDate(job.notification_date) : (job.created_at ? formatDate(String(job.created_at).slice(0,10)) : "मूल सूचना देखें");
        mainUrl = job.notification_url;
        buttonText = "आधिकारिक सूचना ↗";
        if (String(job.id) === "5d0769d7-731d-4adb-9b38-712fd7d67cdd" && job.notification_url === "https://apply.upessc.org/upessc") {
          label2 = "आवेदन की अंतिम तारीख";
          value2 = formatDate(job.last_date);
          buttonText = "आवेदन पोर्टल (OTR) ↗";
        } else if (String(job.id) === "6bc99050-3ac9-4e40-b0b2-d96e07acba7a" && job.apply_url && !isExpired(job)) {
          label2 = "सुधार की अंतिम तारीख";
          value2 = formatDate("2026-12-31");
          mainUrl = job.apply_url;
          buttonText = "पंजीकृत अभ्यर्थी लॉगिन ↗";
        }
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
        value2 = hasDistrictDeadlines(job) ? "जिले के अनुसार अलग" : formatDate(job.last_date);

        mainUrl = job.apply_url;
        buttonText = vacancyActionLabel(job, "ऑनलाइन आवेदन करें") + " ↗";
      }

      // Past actions remain readable but do not offer a stale apply/download button.
      if (isExpired(job)) {
        mainUrl = job.notification_url;
        buttonText = String(job.id) === "5d0769d7-731d-4adb-9b38-712fd7d67cdd" && job.notification_url === "https://apply.upessc.org/upessc" ? "उम्मीदवार पोर्टल (OTR) ↗" : "पुरानी आधिकारिक सूचना ↗";
      }
      // Dedicated crawlable detail page, generated by the static SEO workflow.
      const detailUrl = jobDetailPath(job);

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
    // The emergency snapshot contains public listing facts only. Open the complete static article.
    if (!job.description && typeof window.SJA_JOB_URLS?.[String(job.id)] === "string") {
      window.location.assign(jobDetailPath(job));
      return;
    }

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
      if (String(job.id) === "5d0769d7-731d-4adb-9b38-712fd7d67cdd" && job.notification_url === "https://apply.upessc.org/upessc") {
        addFact("आवेदन की अंतिम तारीख", formatDate(job.last_date));
        addLink(isExpired(job) ? "उम्मीदवार पोर्टल (OTR)" : "आवेदन पोर्टल (OTR)", job.notification_url, true);
      } else if (String(job.id) === "6bc99050-3ac9-4e40-b0b2-d96e07acba7a" && !isExpired(job)) {
        addFact("सुधार की अंतिम तारीख", "31 दिसंबर 2026, रात 11:50 बजे");
        addLink("पंजीकृत अभ्यर्थी लॉगिन", job.apply_url, true);
        addLink("सुधार की आधिकारिक सूचना", job.notification_url);
      } else {
        addLink(L.notification, job.notification_url, true);
      }
    }

    if (category === "Vacancy") {
      addFact(L.total, job.vacancies);
      addFact(L.lastDate, hasDistrictDeadlines(job) ? "जिले के अनुसार अलग; नीचे देखें" : formatDate(job.last_date));
      if (isDistrictCourtRecruitment(job)) addFact("जिलेवार अंतिम तारीखें", districtCourtDeadlines, "wide");
      addFact(L.qualification, job.qualification, "wide");
      addFact(L.noticeDate, formatDate(job.notification_date));
      addFact(L.fees, job.fees);
      addFact(L.age, job.age_limit);
      addFact(L.selection, job.selection_process, "wide");
      if (isDistrictCourtRecruitment(job)) {
        addLink("जिलेवार अधिसूचनाएँ", job.apply_url, true);
      } else if (hasOfflineCourtForm(job)) {
        addLink(isExpired(job) ? L.notification : "अधिसूचना और ऑफलाइन फॉर्म", job.notification_url, true);
      } else {
        if (!isExpired(job)) addLink(vacancyActionLabel(job, L.apply), job.apply_url, true, true);
        addLink(L.notification, job.notification_url);
      }
    }

    if (category === "Admit Card") {
      addFact(L.examDate, formatDate(job.exam_date));
      addFact(L.admitDate, formatDate(job.admit_card_release_date));
      if (!isExpired(job)) addLink(L.downloadAdmit, job.admit_card_url, true);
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
      const publishedPath = new URL(window.SJA_JOB_URLS?.[String(job.id)] || job.path || fullPath, window.location.origin);
      if (publishedPath.origin === window.location.origin && publishedPath.pathname.startsWith("/jobs/")) fullPath = publishedPath.pathname.replace(/\.html$/, "");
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
    /-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\.html)?$/i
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
  const mapped = window.SJA_JOB_URLS?.[String(job.id)];
  const path = typeof mapped === "string" && /^\/jobs\/[a-z0-9-]+(?:\.html)?$/i.test(mapped)
    ? mapped.replace(/\.html$/, "") : jobDetailPath(job);
  const url = new URL(path, window.location.origin).toString();
  const title = String(job.title || "Sarkari Job Alert").replace(/\s+/g, " ").trim() || "Sarkari Job Alert";
  const category = displayCategory(job.category);
  const categoryTags = {
    Vacancy: "#SarkariNaukri",
    "Admit Card": "#AdmitCard",
    Result: /\banswer\s*key\b|उत्तर कुंजी/i.test(title) ? "#AnswerKey" : "#ExamResult",
    "Latest Update": "#ExamUpdate"
  };
  const tags = ["#SarkariJobAlert", categoryTags[category] || "#JobUpdate"];
  const topic = [
    [/\b(?:UPPSC|UPSSSC|UPPRPB|UP Police|UP Anganwadi|Uttar Pradesh)\b|उत्तर प्रदेश/i, "#UPJobs"],
    [/\b(?:IBPS|SBI|Bank)\b/i, "#BankJobs"],
    [/\b(?:Railway|RRB|RRC)\b/i, "#Railway"],
    [/\bSSC\b/i, "#SSC"],
    [/\bUPSC\b/i, "#UPSC"],
    [/\bDSSSB\b/i, "#DSSSB"],
    [/\b(?:CTET|UPTET|TET)\b/i, "#TeacherExam"],
    [/\b(?:Anganwadi)\b|आंगनवाड़ी/i, "#Anganwadi"],
    [/\b(?:Apprentice|Apprenticeship)\b/i, "#Apprentice"]
  ].find(([pattern]) => pattern.test(title));
  if (topic) tags.push(topic[1]);
  const year = title.match(/\b20\d{2}\b/);
  if (year && category === "Vacancy") tags.push("#Recruitment" + year[0]);
  else if (year && category === "Result") tags.push((categoryTags.Result === "#AnswerKey" ? "#AnswerKey" : "#Result") + year[0]);
  else if (year && category === "Admit Card") tags.push("#AdmitCard" + year[0]);
  return { title, text: title + "\n\n" + tags.join(" "), url };
}

async function shareJobLink({ title, text, url }) {
  if (navigator.share) {
    // Keep the original link as a URL so compatible apps can fetch its existing preview.
    await navigator.share({ title, text, url });
    return;
  }
  window.open("https://wa.me/?text=" + encodeURIComponent(text + "\n\n" + url), "_blank", "noopener,noreferrer");
}

document.addEventListener("click", async event => {
  const shareButton = event.target.closest("[data-share-job]");
  if (shareButton) {
    const data = getJobShareData(shareButton.dataset.shareJob);
    if (!data) return;
    const original = shareButton.textContent;
    shareButton.disabled = true;
    shareButton.textContent = "तैयार हो रहा है…";
    try { await shareJobLink(data); }
    catch (error) {
      if (error?.name !== "AbortError") {
        console.error("Job share failed:", error);
        alert("पोस्ट का लिंक साझा नहीं हो सका। कृपया दोबारा कोशिश करें।");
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
    if (document.documentElement.classList.contains("admin-page")) {
      window.SJAStudyGuideAdmin?.mount($("#adminRoot"), supabase, currentUser);
    }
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