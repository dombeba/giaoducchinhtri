/*********** CONFIG ***********/
const API_URL = "https://script.google.com/macros/s/AKfycbwV1GaFzY3NJHvcAFyo8N50JvInBphSRwsDHb_oVlMq4uIUzO8xs0hPOSnkhP-V-g-Pgg/exec";

const $ = (id)=>document.getElementById(id);
const msgEl = $("msg");

function setMsg(text, ok=true){
  msgEl.className = "msg " + (ok ? "ok" : "err");
  msgEl.innerHTML = text;
}
function pad2(n){ return String(n).padStart(2,"0"); }

function makeCaption(y,m,d){
  return `Lời Bác Hồ dạy ngày này năm xưa, ngày ${d} tháng ${m} năm ${y}`;
}

function getForm(){
  const year = Number($("year").value);
  const month = Number($("month").value);
  const day = Number($("day").value);
  return {
    password: $("pass").value.trim(),
    year, month, day,
    caption: makeCaption(year,month,day),
    driveLink: ($("driveLink").value || "").trim()
  };
}

function readAsDataURL(file){
  return new Promise((resolve, reject)=>{
    const fr = new FileReader();
    fr.onload = ()=>resolve(fr.result);
    fr.onerror = reject;
    fr.readAsDataURL(file);
  });
}

function renderPreview(){
  const f = getForm();
  $("pMeta").textContent = `📅 ${pad2(f.day)}/${pad2(f.month)}/${f.year}`;
  $("pCap").textContent = f.caption;
}
["year","month","day"].forEach(id=>$(id).addEventListener("input", renderPreview));

$("file").addEventListener("change", ()=>{
  const file = $("file").files?.[0];
  if(!file){
    $("previewImg").style.display = "none";
    return;
  }
  const url = URL.createObjectURL(file);
  $("previewImg").src = url;
  $("previewImg").style.display = "block";
});

// Nếu dán link drive -> ẩn preview ảnh local (tránh nhầm)
$("driveLink").addEventListener("input", ()=>{
  const v = $("driveLink").value.trim();
  if(v){
    $("previewImg").style.display = "none";
  }
});

$("btnUpload").addEventListener("click", async ()=>{
  try{
    const f = getForm();
    if(!f.password) return setMsg("Chưa nhập mật khẩu.", false);
    if(!f.year || !f.month || !f.day) return setMsg("Thiếu ngày/tháng/năm.", false);

    const file = $("file").files?.[0];
    const useDrive = !!f.driveLink;

    const payload = {
      action:"upsert",
      password:f.password,
      year:f.year, month:f.month, day:f.day,
      caption:f.caption
    };

    setMsg("Đang gửi dữ liệu...");

    if(useDrive){
      payload.driveLink = f.driveLink;
    }else{
      if(!file) return setMsg("Chưa chọn ảnh từ máy hoặc chưa dán link Drive.", false);
      payload.dataUrl = await readAsDataURL(file);
    }

    const res = await fetch(API_URL, {
      method:"POST",
      headers:{ "Content-Type":"text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(r=>r.json());

    if(!res.ok){
      // giải thích lỗi rõ
      const e = res.error || "unknown";
      if(e === "drive_permission_denied"){
        return setMsg("Lỗi: File Drive không thuộc quyền Script hoặc không set public được. Hãy dùng file trong Drive của chủ tướng hoặc upload từ máy.", false);
      }
      if(e === "invalid_drive_link"){
        return setMsg("Lỗi: Link Drive không hợp lệ. Hãy dán đúng link share hoặc dán thẳng fileId.", false);
      }
      return setMsg("Lỗi: " + e, false);
    }

    setMsg(`OK ✅ Đã lưu ${pad2(res.day)}/${pad2(res.month)}/${res.year}<br>Ảnh: ${res.imgUrl}`);
  }catch(err){
    setMsg("Lỗi upload: " + err.message, false);
  }
});

$("btnDelete").addEventListener("click", async ()=>{
  try{
    const f = getForm();
    if(!f.password) return setMsg("Chưa nhập mật khẩu.", false);

    const res = await fetch(API_URL, {
      method:"POST",
      headers:{ "Content-Type":"text/plain;charset=utf-8" },
      body: JSON.stringify({ action:"delete", password:f.password, year:f.year, month:f.month, day:f.day })
    }).then(r=>r.json());

    if(!res.ok) return setMsg("Lỗi: " + (res.error||"unknown"), false);

    setMsg(`OK ✅ Đã xoá ngày ${pad2(f.day)}/${pad2(f.month)}/${f.year}`);
  }catch(err){
    setMsg("Lỗi xoá: " + err.message, false);
  }
});

$("btnLoad").addEventListener("click", async ()=>{
  try{
    const year = Number($("year").value);
    const month = Number($("month").value);

    const res = await fetch(`${API_URL}?action=list&year=${year}&month=${month}`).then(r=>r.json());
    if(!res.ok) return setMsg("Lỗi load: " + (res.error||"unknown"), false);

    const items = (res.items||[]).sort((a,b)=>Number(a.day)-Number(b.day));
    $("list").innerHTML = items.length
      ? items.map(it=>`• ${pad2(it.day)}/${pad2(it.month)}/${it.year} — <a href="${it.imgUrl}" target="_blank" rel="noopener">mở ảnh</a>`).join("<br>")
      : "Tháng này chưa có dữ liệu.";
    setMsg(`Đã tải: ${items.length} ảnh.`);
  }catch(err){
    setMsg("Lỗi load: " + err.message, false);
  }
});

renderPreview();

/*********** UPLOAD HÀNG LOẠT ***********/
(() => {
  const input = $("batchFiles"), btn = $("btnBatch");
  const summary = $("batchSummary"), list = $("batchList");
  const msg = $("batchMsg"), progress = $("batchProgress");
  let jobs = [], busy = false;
  function say(text, ok = true) {
    msg.className = "msg " + (ok ? "ok" : "err");
    msg.textContent = text;
  }
  function parseDay(name, year, month) {
    const raw = name.replace(/\.(jpe?g|png|webp)$/i, "");
    if (raw === name) return null;
    const stem = raw.replace(/^Loi_Bac_day_/i, "");
    let m = stem.match(/^(\d{1,2})$/);
    if (m) return Number(m[1]);
    m = stem.match(/^(\d{1,2})[-_.](\d{1,2})(?:[-_.](\d{4}))?$/);
    if (m && Number(m[2]) === month && (!m[3] || Number(m[3]) === year)) return Number(m[1]);
    m = stem.match(/^(\d{4})[-_.](\d{1,2})[-_.](\d{1,2})$/);
    if (m && Number(m[1]) === year && Number(m[2]) === month) return Number(m[3]);
    return null;
  }
  function draw() {
    list.replaceChildren();
    for (const job of jobs) {
      const row = document.createElement("div");
      row.style.cssText = "padding:7px 0;border-bottom:1px solid #eee;overflow-wrap:anywhere";
      row.textContent = `${pad2(job.day)}/${pad2(job.month)}/${job.year} — ${job.file.name} — ${job.status}`;
      list.appendChild(row);
    }
    const pending = jobs.filter(j => !j.done).length;
    btn.disabled = busy || !pending;
    btn.textContent = jobs.some(j => j.done) ? "⬆️ Đăng lại các ảnh chưa thành công" : "⬆️ Đăng tất cả ảnh";
  }
  function prepare() {
    if (busy) return;
    jobs = []; progress.value = 0; summary.textContent = ""; say("");
    const {year, month} = getForm();
    if (!Number.isInteger(year) || year < 1900 || year > 9999 || !Number.isInteger(month) || month < 1 || month > 12) {
      say("Năm hoặc tháng không hợp lệ.", false); draw(); return;
    }
    const max = new Date(year, month, 0).getDate(), seen = new Set(), errors = [];
    for (const file of Array.from(input.files || [])) {
      const day = parseDay(file.name, year, month);
      if (!day || day > max || seen.has(day) || !file.size || file.size > 10 * 1024 * 1024 || (file.type && !/^image\/(jpeg|png|webp)$/.test(file.type))) {
        errors.push(file.name); continue;
      }
      seen.add(day); jobs.push({file, day, month, year, status:"Chờ đăng", done:false});
    }
    jobs.sort((a,b)=>a.day-b.day);
    if (errors.length) {
      jobs = []; say("Kiểm tra lại tên ảnh, ngày trùng, định dạng hoặc dung lượng tối đa 10 MB/ảnh: " + errors.join(", "), false);
    } else {
      summary.textContent = `Đã chọn ${jobs.length}/${max} ảnh. Kiểm tra ngày tương ứng trước khi đăng.`;
    }
    draw();
  }
  input.addEventListener("change", () => {
    // Tự chọn tháng nếu toàn bộ ảnh có tháng rõ ràng và giống nhau.
    const months = Array.from(input.files || [], file => {
      const stem = file.name.replace(/\.(jpe?g|png|webp)$/i, "").replace(/^Loi_Bac_day_/i, "");
      const m = stem.match(/^\d{1,2}[-_.](\d{1,2})(?:[-_.]\d{4})?$/) || stem.match(/^\d{4}[-_.](\d{1,2})[-_.]\d{1,2}$/);
      return m ? Number(m[1]) : null;
    });
    if (months.length && months[0] >= 1 && months[0] <= 12 && months.every(m => m === months[0])) {
      $("month").value = String(months[0]);
      renderPreview();
    }
    prepare();
  });
  ["year","month"].forEach(id => $(id).addEventListener("input", prepare));
  btn.addEventListener("click", async () => {
    if (busy) return;
    const password = $("pass").value.trim();
    if (!password) return say("Chưa nhập mật khẩu Admin.", false);
    const pending = jobs.filter(j => !j.done);
    if (!pending.length) return;
    if (!confirm(`Đăng/cập nhật ${pending.length} ảnh tháng ${pending[0].month}/${pending[0].year}? Ảnh của ngày đã có có thể bị thay thế.`)) return;
    busy = true;
    const controls = [input, btn, ...["year","month","day","pass","btnUpload","btnDelete","btnLoad"].map($)];
    controls.forEach(el=>el.disabled=true);
    progress.max = pending.length; progress.value = 0;
    try {
      for (const job of pending) {
        job.status = "Đang đăng"; draw();
        say(`Đang xử lý ${progress.value+1}/${pending.length} ảnh…`);
        try {
          const dataUrl = await readAsDataURL(job.file);
          const res = await fetch(API_URL, {
            method:"POST", headers:{"Content-Type":"text/plain;charset=utf-8"},
            body:JSON.stringify({action:"upsert",password,year:job.year,month:job.month,day:job.day,caption:makeCaption(job.year,job.month,job.day),dataUrl})
          });
          if (!res.ok) throw new Error("HTTP " + res.status);
          const result = await res.json();
          if (!result.ok) throw new Error(result.error || "API từ chối yêu cầu");
          job.done = true; job.status = "Đã đăng";
        } catch (err) { job.status = "Chưa xác nhận: " + err.message; }
        progress.value += 1; draw();
      }
      const done = jobs.filter(j=>j.done).length;
      say(`Đã xác nhận ${done}/${jobs.length} ảnh. ${done === jobs.length ? "Hoàn tất." : "Kiểm tra danh sách tháng trước khi thử lại các ảnh chưa xác nhận."}`, done === jobs.length);
    } finally {
      busy = false; controls.forEach(el=>el.disabled=false); draw();
    }
  });
  draw();
})();
