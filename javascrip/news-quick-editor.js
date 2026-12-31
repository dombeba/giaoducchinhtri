/* Editor stores the same text + [[IMG:url|caption]] format as existing news API. */
(() => {
  const $ = id => document.getElementById(id);
  const editor = $("quickEditor"), storage = $("content");
  const status = msg => { $("status").textContent = msg; };
  const validUrl = (raw, base) => {
    try {
      if (!String(raw || "").trim()) return "";
      const u = base ? new URL(raw, base) : new URL(raw);
      return u.protocol === "https:" && !u.username && !u.password ? u.href : "";
    } catch (_) { return ""; }
  };
  function imageUrl(raw, base) {
    const url = validUrl(raw, base);
    if (!url) return "";
    const u = new URL(url);
    if (u.hostname === "drive.google.com") {
      const id = u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1] || u.searchParams.get("id");
      if (id && /^[\w-]+$/.test(id)) return "https://drive.google.com/thumbnail?id=" + id + "&sz=w1200";
    }
    return url;
  }
  function figure(src, caption = "") {
    const f = document.createElement("figure"), img = document.createElement("img");
    img.src = src; img.alt = caption || "Ảnh bài viết"; img.dataset.caption = caption; img.referrerPolicy = "no-referrer";
    f.append(img);
    if (caption) { const c = document.createElement("figcaption"); c.textContent = caption; f.append(c); }
    return f;
  }
  function serialize(node) {
    if (node.nodeType === 3) return node.nodeValue || "";
    if (node.nodeType !== 1) return "";
    const tag = node.tagName;
    const children = () => Array.from(node.childNodes, serialize).join("");
    if (tag === "BR") return "\n";
    if (tag === "FIGURE" || tag === "IMG") {
      const img = tag === "IMG" ? node : node.querySelector("img");
      const src = imageUrl(img?.getAttribute("src") || "");
      if (!src) return "";
      const cap = (node.querySelector("figcaption")?.textContent || img.dataset.caption || "").replace(/[\]\r\n]/g, " ").replace(/\|/g, " ").trim();
      return "\n[[IMG:" + src.replace(/\|/g,"%7C").replace(/\]/g,"%5D") + "|" + cap + "]]\n";
    }
    if (tag === "B" || tag === "STRONG") return "**" + children() + "**";
    if (tag === "I" || tag === "EM") return "*" + children() + "*";
    const text = children();
    return /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|TR|UL|OL)$/.test(tag) ? text + "\n" : text;
  }
  let loadedRaw = null;
  function sync() {
    if (loadedRaw !== null) return loadedRaw;
    storage.value = Array.from(editor.childNodes, serialize).join("").replace(/\n{3,}/g,"\n\n").trim();
    return storage.value;
  }
  function appendFormatted(parent, text) {
    const re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
    let at = 0, m;
    while ((m = re.exec(text))) {
      parent.append(document.createTextNode(text.slice(at,m.index)));
      const el = document.createElement(m[1] !== undefined ? "strong" : "em");
      el.textContent = m[1] ?? m[2]; parent.append(el); at = re.lastIndex;
    }
    parent.append(document.createTextNode(text.slice(at)));
  }
  function load(raw) {
    editor.replaceChildren();
    const re = /\[\[IMG:([^|\]]+)\|([^\]]*)\]\]/g;
    let pos = 0, m;
    function textBlock(text) {
      if (!text) return;
      text.split("\n").forEach((line,i) => {
        if (i) editor.append(document.createElement("br"));
        appendFormatted(editor,line);
      });
    }
    raw = String(raw || "");
    loadedRaw = raw;
    while ((m = re.exec(raw))) {
      textBlock(raw.slice(pos,m.index));
      const src = imageUrl(m[1]);
      if (src) editor.append(figure(src,m[2]));
      else textBlock(m[0]);
      pos = re.lastIndex;
    }
    textBlock(raw.slice(pos)); storage.value = raw; $("quickPreview").hidden = true;
  }
  let selectionRange = null;
  document.addEventListener("selectionchange", () => {
    const s = window.getSelection();
    if (s?.rangeCount && editor.contains(s.getRangeAt(0).commonAncestorContainer)) selectionRange = s.getRangeAt(0).cloneRange();
  });
  function insertNodes(fragment) {
    editor.focus();
    const s = window.getSelection();
    if (selectionRange && editor.contains(selectionRange.commonAncestorContainer)) {
      s.removeAllRanges(); s.addRange(selectionRange);
    }
    const inside = s.rangeCount && editor.contains(s.getRangeAt(0).commonAncestorContainer);
    const r = inside ? s.getRangeAt(0) : document.createRange();
    if (!inside) { r.selectNodeContents(editor); r.collapse(false); }
    const last = fragment.lastChild || fragment;
    r.deleteContents(); r.insertNode(fragment); r.setStartAfter(last); r.collapse(true);
    s.removeAllRanges(); s.addRange(r); selectionRange = r.cloneRange(); loadedRaw = null; sync();
  }
  function addImage(raw, cap) {
    const src = imageUrl(raw);
    if (!src) { status("Cần đường dẫn ảnh HTTPS hợp lệ."); return; }
    insertNodes(figure(src, cap || ""));
  }
  // Sanitize clipboard content by rebuilding only allowed elements, never using pasted innerHTML.
  function clean(node, base, stats) {
    if (node.nodeType === 3) return document.createTextNode(node.nodeValue || "");
    if (node.nodeType !== 1) return null;
    const tag = node.tagName;
    if (/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|OBJECT|EMBED|SVG|VIDEO|AUDIO|FORM|INPUT|BUTTON|LINK|META)$/.test(tag)) return null;
    if (tag === "FIGURE") {
      const img = node.querySelector("img");
      const src = imageUrl(img?.getAttribute("data-src") || img?.getAttribute("src") || "",base);
      if (src) return figure(src,node.querySelector("figcaption")?.textContent || img.dataset.caption || "");
    }
    if (tag === "IMG") {
      const src = imageUrl(node.getAttribute("data-src") || node.getAttribute("data-original") || node.getAttribute("src") || "",base);
      if (!src) { stats.skipped++; return null; }
      return figure(src,node.getAttribute("alt") || "");
    }
    let dest;
    if (/^(B|STRONG|I|EM|BR|P|DIV|H[1-6]|LI|UL|OL|BLOCKQUOTE)$/.test(tag)) dest = document.createElement(tag.toLowerCase());
    else if (/^(TABLE|TR|TD|TH|SECTION|ARTICLE|FIGCAPTION)$/.test(tag)) dest = document.createElement("div");
    else dest = document.createDocumentFragment();
    for (const child of node.childNodes) { const v = clean(child,base,stats); if(v) dest.append(v); }
    return dest;
  }
  editor.addEventListener("paste", e => {
    e.preventDefault();
    const html = e.clipboardData?.getData("text/html"), plain = e.clipboardData?.getData("text/plain") || "";
    const f = document.createDocumentFragment(), stats = {skipped:0};
    if (html) {
      const doc = new DOMParser().parseFromString(html,"text/html");
      const base = validUrl($("source").value) || validUrl($("quickSource").value) || undefined;
      for (const n of doc.body.childNodes) { const v = clean(n,base,stats); if(v) f.append(v); }
    } else if (plain) {
      plain.split("\n").forEach((line,i) => { if(i) f.append(document.createElement("br")); f.append(document.createTextNode(line)); });
    }
    if (f.childNodes.length) insertNodes(f);
    if (stats.skipped || (!html && !plain)) status("Một số ảnh không có link HTTPS. Hãy chèn link ảnh đã được phép đăng.");
  });
  editor.addEventListener("drop",e=>{ e.preventDefault(); status("Hãy dán nội dung hoặc chèn ảnh bằng link."); });
  editor.addEventListener("input",()=>{loadedRaw=null;sync();});
  document.querySelectorAll("[data-format]").forEach(b => {
    b.addEventListener("mousedown",e=>e.preventDefault());
    b.addEventListener("click",()=>{ editor.focus(); document.execCommand(b.dataset.format,false,null); loadedRaw=null; sync(); });
  });
  $("quickImage").addEventListener("click",()=>{ const url=prompt("Link ảnh HTTPS:"); if(url) addImage(url,prompt("Chú thích ảnh (tùy chọn):")||""); });
  function firstImage(raw) { return imageUrl(String(raw||"").match(/\[\[IMG:([^|\]]+)\|[^\]]*\]\]/)?.[1] || ""); }
  function excerpt(raw) {
    const t = String(raw||"").replace(/\[\[IMG:[^\]]*\]\]/g,"").replace(/\*/g,"").replace(/\s+/g," ").trim();
    return t.length > 280 ? t.slice(0,280).replace(/\s+\S*$/,"") + "…" : t;
  }
  function autoFields() {
    const content = sync();
    if (!$("thumbUrl").value.trim()) $("thumbUrl").value = firstImage(content) || imageUrl($("heroUrl").value) || imageUrl($("galleryUrls").value.split("\n")[0]);
    if (!$("excerpt").value.trim()) $("excerpt").value = excerpt(content);
    return content;
  }
  function preview() {
    const box=$("quickPreview"); box.replaceChildren();
    const h=document.createElement("h2"); h.textContent=$("title").value||"Chưa có tiêu đề"; box.append(h);
    const src=imageUrl($("thumbUrl").value)||firstImage(sync())||imageUrl($("heroUrl").value);
    if(src){const label=document.createElement("p");label.textContent="Ảnh bìa ngoài danh sách:";box.append(label);const f=figure(src);f.querySelector("img").className="quick-cover";box.append(f);}
    const sep=document.createElement("hr");box.append(sep);
    for(const child of editor.childNodes)box.append(child.cloneNode(true));
    box.hidden=false;box.scrollIntoView({behavior:"smooth",block:"nearest"});
  }
  $("quickPreviewBtn").addEventListener("click",preview);
  $("quickImport").addEventListener("click",async()=>{
    const url=validUrl($("quickSource").value);
    if(!url){status("Nhập link HTTPS của bài nguồn.");return;}
    $("source").value=url; $("quickOpen").href=url; $("quickOpen").hidden=false;
    const btn=$("quickImport"); btn.disabled=true;
    try{
      const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),8000);
      let html; try { const r=await fetch(url,{credentials:"omit",signal:controller.signal}); if(!r.ok)throw Error("HTTP "+r.status); html=await r.text(); } finally{clearTimeout(timer);}
      const d=new DOMParser().parseFromString(html,"text/html");
      const meta=k=>d.querySelector('meta[property="'+k+'"],meta[name="'+k+'"]')?.content||"";
      if(!$("title").value) $("title").value=meta("og:title")||d.title||"";
      const date=meta("article:published_time").match(/^\d{4}-\d{2}-\d{2}/)?.[0]; if(date)$("date").value=date;
      // Prefer first actual content image when pasted; don't prefill cover from metadata.
      status("Đã lấy thông tin nguồn. Dán nội dung được phép sử dụng để tự chọn ảnh bìa.");
    }catch(e){status("Nguồn không cho lấy tự động hoặc lỗi mạng. Bấm Mở bài nguồn rồi dán nội dung được phép đăng.");}
    finally{btn.disabled=false;}
  });
  window.NewsQuick={load,sync,autoFields,addImage,imageUrl};
})();
