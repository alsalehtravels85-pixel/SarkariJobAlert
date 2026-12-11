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

  $("#year").textContent = new Date().getFullYear();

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

  async function loadJobs() {
    if (!supabase) {
      allJobs = [];
      if (!grid?.querySelector(".job-card")) renderJobs();
      return;
    }

    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .eq("status", "published")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("SarkariJobAlert jobs query failed:", error);
      allJobs = [];
      if (!grid?.querySelector(".job-card")) renderJobs();
      return;
    }

    allJobs = data || [];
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

    const visible = showAllJobs ? filtered : filtered.slice(0, 8);
    const more = $("#showMoreJobs");

    if (more) {
      more.hidden = filtered.length <= 8 || showAllJobs;
      more.textContent =
        `और नौकरियाँ देखें (${Math.max(0, filtered.length - 8)})`;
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
        value2 = formatDate(job.notification_date);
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

    const category = displayCategory(job.category);
    const rows = [];
    let hiddenUnclearFields = 0;

    // Keep the original notice language. Do not translate source facts.
    const sourceText = [job.title, job.description, job.qualification, job.fees,
      job.age_limit, job.selection_process].filter(Boolean).join(" ");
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
      if (broken || text.length > 260) {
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

    function addRow(label, value) {
      if (value === null || value === undefined || value === "") return;
      value = readableValue(value);
      rows.push(`<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`);
    }

    function addLink(label, url) {
      if (!url) return;
      rows.push(`<tr><th>${escapeHtml(label)}</th><td><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ↗</a></td></tr>`);
    }

    if (category === "Latest Update") {
      addRow(L.noticeDate, formatDate(job.notification_date));
      addRow(hindi ? "अपडेट का प्रकार" : "Update", job.vacancies);
      addLink(L.notification, job.notification_url);
    }

    if (category === "Vacancy") {
      addRow(L.total, job.vacancies);
      addRow(L.qualification, job.qualification);
      addRow(L.noticeDate, formatDate(job.notification_date));
      addRow(L.lastDate, formatDate(job.last_date));
      addRow(L.fees, job.fees);
      addRow(L.age, job.age_limit);
      addRow(L.selection, job.selection_process);
      addLink(L.notification, job.notification_url);
      addLink(L.apply, job.apply_url);
    }

    if (category === "Admit Card") {
      addRow(L.examDate, formatDate(job.exam_date));
      addRow(L.admitDate, formatDate(job.admit_card_release_date));
      addLink(L.downloadAdmit, job.admit_card_url);
      addLink(L.notification, job.notification_url);
    }

    if (category === "Result") {
      addRow(L.resultDate, formatDate(job.result_date));
      addRow(L.resultStatus, job.result_status || (hindi ? "आधिकारिक सूचना देखें" : "आधिकारिक अधिसूचना देखें"));
      addLink(L.checkResult, job.result_url);
      addRow(L.cutoff, job.cutoff_details || job.cutoff || "");
      addLink(L.merit, job.merit_list_url);
      addLink(L.notification, job.notification_url);
    }

    $("#detailContent").innerHTML = `
      <span class="tag">${escapeHtml(category)}</span>
      <h2 class="detail-title">${escapeHtml(job.title)}</h2>
      <p class="detail-dept">${escapeHtml(job.department || L.department)}</p>
      <table class="detail-table detail-info-list"><tbody>${rows.join("")}</tbody></table>
      <h3 class="detail-section-heading">${L.complete}</h3>
      <div class="detail-copy">${readableDescription(job.description)}</div>
      ${hiddenUnclearFields ? `<p class="detail-quality-note">⚠️ ${L.badText}</p>` : ""}
      <p class="tiny-note">${L.dates}</p>
    `;

    updateJobSeo(job);
    detailDialog.showModal();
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

  $("#detailClose").addEventListener("click", () => {
    detailDialog.close();
    resetHomeSeo();
  });

  detailDialog.addEventListener("close", () => {
    if (new URLSearchParams(window.location.search).has("job")) {
      resetHomeSeo();
    }
  });

  $("#searchBtn").addEventListener("click", () => {
    searchTerm = $("#searchInput").value.trim().toLowerCase();
    showAllJobs = false;
    renderJobs();
  });

  $("#searchInput").addEventListener("input", () => {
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

  document.querySelector('.main-nav a[href="./"], .main-nav a[href="/"]').addEventListener("click", event => {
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

  loadJobs();
})();