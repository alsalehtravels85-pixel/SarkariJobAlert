(() => {
  "use strict";
  const OWNER_EMAIL = "alsalehtravels85@gmail.com";
  const PAGE_SIZE = 20;
  const node = (tag, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const button = (label, primary = false) => node("button", label, {
    type: "button", class: "small-btn" + (primary ? " primary" : "")
  });

  function mount(root, db, user) {
    if (!root || !db || String(user?.email || "").toLowerCase() !== OWNER_EMAIL || root.querySelector("#studyGuideAdmin")) return;
    const section = node("section", undefined, { id: "studyGuideAdmin", "aria-label": "Study Guide Drafts" });
    const bar = node("div", undefined, { class: "study-admin-bar" });
    const manage = button("📚 Study Guide Drafts", true);
    manage.setAttribute("aria-expanded", "false");
    manage.setAttribute("aria-controls", "studyGuideWork");
    const status = node("p", "", { class: "form-message", role: "status", "aria-live": "polite" });
    const work = node("div", undefined, { id: "studyGuideWork", hidden: "" });
    bar.append(manage);
    section.append(bar, status, work);
    const stats = root.querySelector(".admin-stats");
    if (stats) stats.after(section); else root.prepend(section);

    let page = 0, open = false, busy = false;
    let revision = 0;
    const alive = () => section.isConnected;
    const message = (text) => { if (alive()) status.textContent = text; };

    async function loadList(target = 0) {
      const request = ++revision;
      message("Draft लोड हो रहे हैं…");
      work.replaceChildren();
      try {
        const from = target * PAGE_SIZE;
        const { data, error, count } = await db.from("school_articles")
          .select("id,title,grade,subject,created_at", { count: "exact" })
          .eq("article_type", "study_guide").eq("status", "draft")
          .order("created_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);
        if (!alive() || revision !== request || !open) return;
        if (error) throw error;
        if (!data?.length && target > 0) return loadList(target - 1);
        page = target;
        const total = count ?? data?.length ?? 0;
        manage.textContent = "📚 Study Guide Drafts (" + total + ")";
        message(total ? total + " Draft समीक्षा के लिए उपलब्ध हैं।" : "अभी कोई Study Guide Draft नहीं है।");
        for (const row of data || []) {
          const card = node("article", undefined, { class: "study-admin-card" });
          const title = node("strong", row.title || "बिना शीर्षक की गाइड");
          const meta = node("span", [row.grade, row.subject].filter(Boolean).join(" • "));
          const review = button("समीक्षा / Edit");
          review.onclick = () => loadDraft(row.id);
          card.append(title, meta, review);
          work.append(card);
        }
        const nav = node("div", undefined, { class: "study-admin-bar" });
        const previous = button("← पिछला");
        previous.disabled = page === 0;
        previous.onclick = () => loadList(page - 1);
        const next = button("अगला →");
        next.disabled = (page + 1) * PAGE_SIZE >= total;
        next.onclick = () => loadList(page + 1);
        const refresh = button("Refresh");
        refresh.onclick = () => loadList(page);
        nav.append(previous, next, refresh);
        work.append(nav);
      } catch (error) {
        if (alive() && revision === request) {
          message("Draft सूची नहीं खुली: " + (error.message || String(error)));
          const retry = button("फिर कोशिश करें");
          retry.onclick = () => loadList(target);
          work.append(retry);
        }
      }
    }

    async function loadDraft(id) {
      const request = ++revision;
      message("पूरा Draft लोड हो रहा है…");
      work.replaceChildren();
      try {
        const { data, error } = await db.from("school_articles")
          .select("id,title,excerpt,content,grade,subject,updated_at")
          .eq("article_type", "study_guide").eq("status", "draft").eq("id", id).maybeSingle();
        if (!alive() || revision !== request || !open) return;
        if (error) throw error;
        if (!data) { message("यह Draft अब उपलब्ध नहीं है।"); await loadList(page); return; }
        editor(data);
      } catch (error) {
        if (alive() && revision === request) {
          message("Draft नहीं खुला: " + (error.message || String(error)));
          const back = button("← Draft सूची"); back.onclick = () => loadList(page); work.append(back);
        }
      }
    }

    function editor(row) {
      message("लेख, उदाहरण और उत्तर जाँचकर ही प्रकाशित करें।");
      work.replaceChildren();
      const back = button("← Draft सूची");
      back.onclick = () => {
        if (busy) return;
        if (!dirty() || window.confirm("बिना सहेजे बदलाव छोड़कर वापस जाएँ?")) loadList(page);
      };
      const form = node("form", undefined, { class: "study-admin-editor" });
      const title = node("input", undefined, { required: "", maxLength: "180", id: "guideDraftTitle" });
      title.value = row.title || "";
      const excerpt = node("textarea", undefined, { required: "", rows: "3", maxLength: "1000", id: "guideDraftExcerpt" });
      excerpt.value = row.excerpt || "";
      const content = node("textarea", undefined, { required: "", rows: "18", id: "guideDraftContent" });
      content.value = row.content || "";
      const labeled = (label, field) => { const el = node("label", label); el.append(field); return el; };
      const checklist = node("input", undefined, { type: "checkbox", id: "guideDraftReviewed" });
      const agree = node("label", undefined, { class: "study-admin-review" });
      agree.append(checklist, document.createTextNode(" मैंने तथ्य, कक्षा का स्तर, उदाहरण, प्रश्न-उत्तर और मूल उपयोगिता की समीक्षा कर ली है।"));
      const save = button("Save Draft");
      const publish = button("Publish Study Guide", true);
      publish.disabled = true;
      checklist.onchange = () => { publish.disabled = busy || !checklist.checked; };
      const actions = node("div", undefined, { class: "study-admin-bar" });
      actions.append(save, publish);
      const info = node("p", [row.grade, row.subject].filter(Boolean).join(" • "));
      form.append(info, labeled("Title", title), labeled("संक्षिप्त परिचय", excerpt), labeled("पूरा लेख (सुधार योग्य)", content), agree, actions);
      form.onsubmit = (e) => e.preventDefault();
      work.append(back, form);
      const fields = () => ({ title: title.value.trim(), excerpt: excerpt.value.trim(), content: content.value.trim() });
      const dirty = () => { const v = fields(); return v.title !== (row.title || "") || v.excerpt !== (row.excerpt || "") || v.content !== (row.content || ""); };
      const resetReview = () => { checklist.checked = false; publish.disabled = true; };
      [title, excerpt, content].forEach(el => el.addEventListener("input", resetReview));

      async function persist(publishNow) {
        if (busy || !alive()) return;
        const values = fields();
        if (!values.title || !values.excerpt || !values.content) { message("शीर्षक, परिचय और पूरा लेख भरें।"); return; }
        if (publishNow) {
          if (!checklist.checked) return;
          if (values.content.length < 1000) { message("पूरा लेख अधूरा है; पहले समीक्षा और सुधार करें।"); return; }
          if (!window.confirm("इस जाँची हुई Study Guide को सार्वजनिक करें?")) return;
        }
        busy = true;
        save.disabled = publish.disabled = back.disabled = true;
        [title, excerpt, content, checklist].forEach(el => el.disabled = true);
        message(publishNow ? "प्रकाशित किया जा रहा है…" : "Draft सहेजा जा रहा है…");
        try {
          const now = new Date().toISOString();
          let update = db.from("school_articles").update({
            ...values, updated_at: now,
            ...(publishNow ? { status: "published", published_at: now } : {})
          }).eq("id", row.id).eq("article_type", "study_guide").eq("status", "draft");
          update = row.updated_at == null ? update.is("updated_at", null) : update.eq("updated_at", row.updated_at);
          const { data, error } = await update.select("id,status,updated_at").maybeSingle();
          if (error) throw error;
          if (!data || data.status !== (publishNow ? "published" : "draft")) throw new Error("Draft बदल गया या अनुमति नहीं मिली। सूची फिर खोलें।");
          if (!alive()) return;
          if (publishNow) {
            work.replaceChildren();
            message("Study Guide प्रकाशित हो गई।");
            const link = node("a", "प्रकाशित गाइड देखें ↗", { href: "/education.html#article-" + encodeURIComponent(data.id), target: "_blank", rel: "noopener" });
            const note = node("p", "अलग स्थिर Google पेज अगली GitHub पब्लिशर रन के बाद बनेगा।");
            const list = button("← बाकी Draft देखें"); list.onclick = () => loadList(page);
            work.append(link, note, list);
          } else {
            Object.assign(row, values, { updated_at: data.updated_at });
            message("Draft सुरक्षित रूप से सहेज दिया।");
            resetReview();
          }
        } catch (error) {
          message("बदलाव सहेजा नहीं गया: " + (error.message || String(error)));
        } finally {
          busy = false;
          [save, back, title, excerpt, content, checklist].forEach(el => el.disabled = false);
          publish.disabled = !checklist.checked;
        }
      }
      save.onclick = () => persist(false);
      publish.onclick = () => persist(true);
    }

    manage.onclick = () => {
      if (busy) return;
      if (open && work.querySelector("form") && !window.confirm("Draft सूची बंद करें? बिना सहेजे बदलाव नहीं रखे जाएँगे।")) return;
      open = !open;
      manage.setAttribute("aria-expanded", String(open));
      work.hidden = !open;
      if (open) loadList(page);
      else { revision++; status.textContent = ""; work.replaceChildren(); }
    };
  }
  window.SJAStudyGuideAdmin = Object.freeze({ mount });
})();
