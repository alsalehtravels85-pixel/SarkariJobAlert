(() => {
  "use strict";
  const labels = {
    "vacancy": "भर्ती",
    "latest update": "महत्वपूर्ण अपडेट",
    "admit card": "प्रवेश पत्र",
    "result": "परिणाम",
    "school & exam guide": "स्कूल व परीक्षा मार्गदर्शिका",
    "all": "नवीनतम अपडेट"
  };
  const normalize = value => {
    const v = String(value || "").trim().toLocaleLowerCase("hi-IN").replace(/\s+/g, " ");
    if (["vacancy", "jobs", "भर्ती", "नौकरी", "सरकारी नौकरी"].includes(v)) return "vacancy";
    if (["latest update", "latest updates", "update", "महत्वपूर्ण अपडेट", "नवीनतम अपडेट", "अपडेट"].includes(v)) return "latest update";
    if (["admit card", "admit cards", "प्रवेश पत्र", "एडमिट कार्ड", "प्रवेश-पत्र"].includes(v)) return "admit card";
    if (["result", "results", "answer key", "परिणाम", "रिजल्ट", "उत्तर कुंजी"].includes(v)) return "result";
    if (["school & exam guide", "school and exam guide", "स्कूल व परीक्षा मार्गदर्शिका", "स्कूल और परीक्षा मार्गदर्शिका"].includes(v)) return "school & exam guide";
    return "all";
  };
  let active = "all";
  let scheduled = false;

  function applyFilter() {
    scheduled = false;
    const grid = document.getElementById("jobGrid");
    const updates = document.getElementById("updates");
    const guides = document.querySelector('[aria-labelledby="homeGuideTitle"]');
    const news = document.querySelector('[aria-labelledby="educationNewsTitle"]');
    const count = document.getElementById("resultCount");
    const heading = document.getElementById("listingHeading");
    const more = document.getElementById("showMoreJobs");
    const show = (el, yes) => {
      if (!el) return;
      el.hidden = !yes;
      el.style.display = yes ? "" : "none";
    };

    const isGuide = active === "school & exam guide";
    show(updates, !isGuide);
    show(guides, active === "all" || isGuide);
    show(news, active === "all");

    if (grid && !isGuide) {
      const cards = Array.from(grid.querySelectorAll(".job-card"));
      let visible = 0;
      cards.forEach(card => {
        const match = active === "all" || normalize(card.querySelector(".tag")?.textContent) === active;
        card.hidden = !match;
        card.style.display = match ? "" : "none";
        if (match) visible++;
      });
      if (count) count.textContent = visible + " अपडेट";
      if (heading) heading.textContent = labels[active] || labels.all;
      if (more) more.hidden = true;
    }

    document.querySelectorAll(".main-nav .nav-link").forEach(link => {
      const href = link.getAttribute("href");
      const key = link.hasAttribute("data-category")
        ? normalize(link.getAttribute("data-category"))
        : (href === "./" || href === "/" ? "all" : "");
      link.classList.toggle("active", key === active);
      link.classList.toggle("nav-working-active", key === active && active !== "all");
      if (key === active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  function scheduleFilter() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(applyFilter);
  }

  document.addEventListener("click", event => {
    const link = event.target.closest(".main-nav .nav-link");
    if (!link) return;
    const href = link.getAttribute("href");
    const home = href === "./" || href === "/";
    if (!home && !link.hasAttribute("data-category")) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    active = home ? "all" : normalize(link.getAttribute("data-category"));

    const search = document.getElementById("searchInput");
    if (search) search.value = "";
    applyFilter();

    const target = active === "school & exam guide"
      ? document.querySelector('[aria-labelledby="homeGuideTitle"]')
      : active === "all" ? document.querySelector(".hero") : document.getElementById("updates");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, true);

  const grid = document.getElementById("jobGrid");
  if (grid && "MutationObserver" in window) {
    new MutationObserver(scheduleFilter).observe(grid, { childList: true, subtree: true });
  }
  applyFilter();
})();