// 转一转 · 随机决定转盘
const APP_VERSION = "1.1.2";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MAX = 40, MAXLEN = 16;
const PAL = ["#ff8a8a", "#ffb36b", "#ffd966", "#9be38f", "#62d6c4", "#6fbcff", "#9aa2ff", "#c493ff", "#ff94cc", "#ffa98a", "#b6e36a", "#7fd0ff"];
const PRESETS = [
  { n: "🍲 晚上吃什么", t: "今晚吃什么？", i: ["火锅", "炒菜", "烧烤", "麻辣烫", "日料", "披萨", "汉堡", "饺子", "米线", "自己做"] },
  { n: "🍱 午饭吃什么", t: "中午吃什么？", i: ["盖浇饭", "面条", "沙拉", "便当", "粥", "轻食", "快餐", "食堂"] },
  { n: "🧋 喝点什么", t: "喝点什么？", i: ["奶茶", "咖啡", "果汁", "柠檬茶", "气泡水", "酸奶"] },
  { n: "🎡 周末去哪", t: "周末去哪儿？", i: ["公园", "看电影", "逛商场", "爬山", "宅家", "博物馆", "骑行", "找朋友"] },
  { n: "🎬 今晚看什么", t: "今晚看什么？", i: ["喜剧", "动画", "悬疑", "纪录片", "综艺", "老电影"] },
  { n: "✅ 做不做", t: "要不要做？", i: ["做！", "不做", "再想想"] },
  { n: "🎲 掷骰子", t: "掷个骰子", i: ["1", "2", "3", "4", "5", "6"] },
];
let SPIN_MS = 4600; // 转动时长（测试时可以调小）

/* ============ 存储 ============ */
const KEY = "zhuanpan.v1";
const DEF_SET = { theme: "system", sound: true, vibrate: true, elim: false };
const MAX_TPL = 20, TPL_LEN = 12;
// 自定义模板：{ n: 名称, t: 转盘标题, i: 选项 }
function cleanTpl(list) {
  return (Array.isArray(list) ? list : [])
    .filter((p) => p && typeof p.n === "string" && p.n.trim() && Array.isArray(p.i))
    .map((p) => ({
      n: p.n.trim().slice(0, TPL_LEN),
      t: typeof p.t === "string" ? p.t.slice(0, 24) : "",
      i: p.i.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().slice(0, MAXLEN)).slice(0, MAX),
    }))
    .filter((p) => p.i.length)
    .slice(0, MAX_TPL);
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.items))
      return {
        title: typeof d.title === "string" ? d.title : "",
        items: d.items.filter((x) => typeof x === "string" && x.trim()).map((x) => x.slice(0, MAXLEN)).slice(0, MAX),
        hist: Array.isArray(d.hist) ? d.hist.slice(0, 30) : [],
        custom: cleanTpl(d.custom),
        settings: { ...DEF_SET, ...(d.settings || {}) },
      };
  } catch {}
  return { title: PRESETS[0].t, items: [...PRESETS[0].i], hist: [], custom: [], settings: { ...DEF_SET } };
}
const st = load();
const S = st.settings;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
const snapshot = () => ({ title: st.title, items: [...st.items] });
const restore = (s) => { st.title = s.title; st.items = s.items; save(); renderAll(); };

/* ============ 主题 ============ */
const mq = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const t = S.theme === "system" ? (mq.matches ? "dark" : "light") : S.theme;
  document.documentElement.dataset.theme = t;
  $('meta[name="theme-color"]').content = t === "dark" ? "#130f1a" : "#fff6f1";
  $$("#themeSeg button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.th === S.theme));
}
mq.addEventListener?.("change", () => S.theme === "system" && applyTheme());
$("#themeBtn").onclick = () => { S.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; save(); applyTheme(); };
$$("#themeSeg button").forEach((b) => (b.onclick = () => { S.theme = b.dataset.th; save(); applyTheme(); }));

/* ============ Toast ============ */
let toastTimer;
function toast(msg, action) {
  const el = $("#toast");
  el.innerHTML = `<span>${h(msg)}</span>${action ? `<button type="button">${h(action.label)}</button>` : ""}`;
  if (action) el.querySelector("button").onclick = () => { action.fn(); el.classList.remove("show"); };
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), action ? 5000 : 2200);
}

/* ============ 随机 & 声音 ============ */
const rand = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
const randInt = (n) => Math.floor(rand() * n);
let ac = null, lastTick = 0, unlocked = false;
// iOS 适配：
// 1) 静音键会静音 Web Audio → 把音频会话设为 playback（iOS 17+），老系统用一段静音 <audio> 把会话切到媒体通道
// 2) PWA 切后台回来 AudioContext 会变成 "interrupted"，需要在下一次点击时 resume
// 3) 必须在用户手势里真正播放一次声音才算解锁
const SILENT_WAV = "data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA=="; // 0.1 秒静音
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && "ontouchend" in document);
let silentEl = null, silentTimer = 0;
function ensureAudio() {
  if (!S.sound) return;
  try {
    if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback";
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== "running") ac.resume().catch(() => {});
    if (!unlocked) {
      const b = ac.createBufferSource(); b.buffer = ac.createBuffer(1, 1, 22050); b.connect(ac.destination); b.start(0);
      unlocked = true;
    }
  } catch {}
}
// 老版 iOS（没有 audioSession）：转动期间播一段静音音频，让声音走媒体通道，不受静音键影响
function mediaChannel(on) {
  if (!isIOS || navigator.audioSession || !S.sound) return;
  clearTimeout(silentTimer);
  if (on) {
    silentEl ||= Object.assign(new Audio(SILENT_WAV), { loop: true, playsInline: true });
    silentEl.setAttribute("x-webkit-airplay", "deny");
    silentEl.play().catch(() => {});
  } else silentTimer = setTimeout(() => silentEl?.pause(), 1500); // 等结果音效放完
}
// 任意一次点击都顺手解锁 / 恢复音频（包括从后台回来后的第一次点击）
["pointerdown", "touchend", "keydown"].forEach((t) => addEventListener(t, ensureAudio, { capture: true, passive: true }));
document.addEventListener("visibilitychange", () => { if (document.hidden) { silentEl?.pause(); unlocked = false; } });
function beep(freq, at, len, vol, type = "triangle") {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(ac.destination); o.start(at); o.stop(at + len + 0.02);
}
function tick() {
  const now = performance.now();
  if (now - lastTick > 30) {
    lastTick = now;
    if (S.sound && ac) beep(1200, ac.currentTime, 0.05, 0.1);
    $("#pointer").animate?.([{ transform: "translateX(-50%) rotate(-16deg)" }, { transform: "translateX(-50%) rotate(0)" }], { duration: 130, easing: "ease-out" });
  }
}
function fanfare() { if (!S.sound || !ac) return; const t = ac.currentTime + 0.02; [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => beep(f, t + i * 0.09, 0.5, 0.16, "sine")); }

/* ============ 转盘绘制 ============ */
const cv = $("#wheel");
function colorOf(i, n) {
  let c = PAL[i % PAL.length];
  if (n > 1 && i === n - 1 && i % PAL.length === 0) c = PAL[(i + 3) % PAL.length]; // 首尾不撞色
  return c;
}
function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}
function drawWheel() {
  const size = cv.clientWidth;
  if (!size) return;
  const dpr = Math.min(3, devicePixelRatio || 1);
  cv.width = size * dpr; cv.height = size * dpr;
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);
  const r = size / 2, n = st.items.length;
  const font = getComputedStyle(document.body).fontFamily;
  ctx.clearRect(0, 0, size, size);
  if (!n) {
    ctx.fillStyle = document.documentElement.dataset.theme === "dark" ? "#2a2236" : "#fff1ee";
    ctx.beginPath(); ctx.arc(r, r, r - 2, 0, Math.PI * 2); ctx.fill();
    ctx.setLineDash([8, 10]); ctx.strokeStyle = "rgba(255,107,139,.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(r, r, r * 0.72, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = "#b39aa4"; ctx.font = `600 ${Math.round(size * 0.045)}px ${font}`; ctx.textAlign = "center";
    ctx.fillText("先在右边添加选项", r, r + size * 0.2);
    return;
  }
  const seg = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const a0 = -Math.PI / 2 + i * seg;
    ctx.beginPath(); ctx.moveTo(r, r); ctx.arc(r, r, r - 1, a0, a0 + seg); ctx.closePath();
    const g = ctx.createRadialGradient(r, r, r * 0.15, r, r, r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.18, colorOf(i, n)); g.addColorStop(1, colorOf(i, n));
    ctx.fillStyle = g; ctx.fill();
    if (n > 1) { ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 2; ctx.stroke(); }
  }
  // 文字：沿半径竖排，字头朝外，停在指针下的那一格总是正的
  const hubR = size * 0.115 + 10;
  const L = r - 16 - hubR;                       // 可用的径向长度
  const arcW = (Math.PI * 2 * (r * 0.62)) / n;   // 文字区中段的弧宽
  const base = Math.max(11, Math.min(24, size * 0.062, arcW * 0.78));
  ctx.fillStyle = "#3a2830"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (let i = 0; i < n; i++) {
    let chars = [...st.items[i]];
    let fs = Math.min(base, L / (chars.length * 1.08));
    if (fs < 10) { fs = 10; const k = Math.max(1, Math.floor(L / (fs * 1.08)) - 1); chars = [...chars.slice(0, k), "…"]; }
    ctx.font = `700 ${Math.round(fs)}px ${font}`;
    const mid = -Math.PI / 2 + i * seg + seg / 2;
    chars.forEach((ch, k) => {
      const dist = r - 16 - fs / 2 - k * fs * 1.08;
      ctx.save(); ctx.translate(r, r); ctx.rotate(mid); ctx.translate(dist, 0); ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, 1);
      ctx.restore();
    });
  }
  // 外圈小灯
  const dots = Math.max(12, Math.min(36, n * 2));
  for (let k = 0; k < dots; k++) {
    const a = (k / dots) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(r + (r - 6) * Math.cos(a), r + (r - 6) * Math.sin(a), 2.6, 0, Math.PI * 2);
    ctx.fillStyle = k % 2 ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.55)"; ctx.fill();
  }
}
new ResizeObserver(() => drawWheel()).observe(cv);

/* ============ 转动 ============ */
let rot = 0, spinning = false, pendingElim = -1;
function setBusy(b) {
  spinning = b;
  $("#editor").disabled = b;
  $("#title").disabled = b;
  updateButtons();
}
function updateButtons() {
  const ok = st.items.length >= 2 && !spinning;
  $("#spinBtn").disabled = !ok; $("#hubBtn").disabled = !ok;
  $("#spinBtn").textContent = spinning ? "转呀转…" : st.items.length < 2 ? "至少需要 2 个选项" : "🎯 转一下";
}
function spin() {
  const n = st.items.length;
  if (spinning || !$("#modal").hidden) return;
  if (n < 2) return toast("至少需要 2 个选项才能转哦");
  ensureAudio(); mediaChannel(true);
  const idx = randInt(n), segDeg = 360 / n;
  const a = idx * segDeg + segDeg * (0.12 + 0.76 * rand()); // 落在扇区中间部分，不压线
  const base = rot - (rot % 360);
  let target = base + 360 * (6 + randInt(3)) + ((360 - a) % 360);
  if (target - rot < 360 * 5) target += 360;
  const from = rot, dur = SPIN_MS * (0.9 + 0.2 * rand()), t0 = performance.now();
  let last = -1, ended = false;
  setBusy(true);
  const end = () => {
    if (ended) return;
    ended = true; clearTimeout(guard);
    rot = target; cv.style.transform = `rotate(${rot}deg)`;
    finish(idx);
  };
  // 兜底：页面切到后台时 rAF 会暂停，到时间也要停下来
  const guard = setTimeout(end, dur + 200);
  const frame = (now) => {
    if (ended) return;
    const t = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - t, 4);
    rot = from + (target - from) * e;
    cv.style.transform = `rotate(${rot}deg)`;
    const wa = (((360 - (rot % 360)) % 360) + 360) % 360;
    const cur = Math.floor(wa / segDeg) % n;
    if (cur !== last) { if (last >= 0) tick(); last = cur; }
    if (t < 1) requestAnimationFrame(frame);
    else end();
  };
  requestAnimationFrame(frame);
}
function finish(idx) {
  rot = rot % 360;
  cv.style.transform = `rotate(${rot}deg)`;
  setBusy(false);
  const v = st.items[idx];
  st.hist.unshift({ v, t: st.title, at: Date.now() });
  st.hist.length = Math.min(st.hist.length, 30);
  save();
  renderHist();
  $("#lastLine").innerHTML = `上次结果：<b>${h(v)}</b>`;
  pendingElim = S.elim ? idx : -1;
  $("#resVal").textContent = v;
  $("#resNote").textContent = S.elim ? "淘汰模式：关闭后会从转盘里移除" : st.title ? `「${st.title}」` : "";
  $("#modalBg").hidden = false; $("#modal").hidden = false;
  $("#okBtn").focus();
  fanfare(); mediaChannel(false);
  if (S.vibrate) navigator.vibrate?.([60, 40, 120]);
  confetti();
}
function closeResult(again) {
  $("#modalBg").hidden = true; $("#modal").hidden = true;
  if (pendingElim >= 0 && st.items[pendingElim] !== undefined) { st.items.splice(pendingElim, 1); save(); renderList(); drawWheel(); }
  pendingElim = -1;
  if (again) setTimeout(spin, 120);
}
$("#spinBtn").onclick = spin;
$("#hubBtn").onclick = spin;
$("#okBtn").onclick = () => closeResult(false);
$("#againBtn").onclick = () => closeResult(true);
$("#modalBg").onclick = () => closeResult(false);

/* ============ 彩带 ============ */
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const fx = $("#fx"), dpr = Math.min(2, devicePixelRatio || 1);
  const W = innerWidth, H = innerHeight;
  fx.width = W * dpr; fx.height = H * dpr;
  const ctx = fx.getContext("2d"); ctx.scale(dpr, dpr);
  const ps = Array.from({ length: 140 }, () => ({
    x: W / 2 + (rand() - 0.5) * 80, y: H * 0.42, vx: (rand() - 0.5) * 14, vy: -6 - rand() * 10,
    w: 6 + rand() * 6, h: 8 + rand() * 8, r: rand() * Math.PI, vr: (rand() - 0.5) * 0.4, c: PAL[randInt(PAL.length)],
  }));
  const t0 = performance.now();
  const step = (now) => {
    const t = now - t0;
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - t / 2200);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2))); ctx.restore();
    }
    if (t < 2200) requestAnimationFrame(step); else ctx.clearRect(0, 0, W, H);
  };
  requestAnimationFrame(step);
}

/* ============ 选项编辑 ============ */
function renderList() {
  const n = st.items.length;
  $("#count").textContent = `${n} / ${MAX}`;
  const list = $("#list");
  list.innerHTML = n
    ? st.items.map((v, i) => `<li><span class="dot" style="background:${colorOf(i, n)}"></span><label class="sr-only" for="it${i}">选项 ${i + 1}</label><input id="it${i}" class="item-in" data-i="${i}" value="${h(v)}" maxlength="${MAXLEN}" enterkeyhint="done" autocomplete="off" /><button type="button" class="del" data-del="${i}" aria-label="删除 ${h(v)}">×</button></li>`).join("")
    : `<li class="empty">还没有选项。在上面输入，或者点下面的模板 👇</li>`;
  $$(".item-in", list).forEach((inp) => {
    inp.addEventListener("input", () => { const v = inp.value.trim(); if (v) { st.items[+inp.dataset.i] = v; drawWheel(); } });
    inp.addEventListener("change", () => {
      const i = +inp.dataset.i, v = inp.value.trim();
      if (v) st.items[i] = v; else st.items.splice(i, 1);
      save(); renderList(); drawWheel();
    });
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") inp.blur(); });
  });
  $$("[data-del]", list).forEach((b) => (b.onclick = () => {
    const snap = snapshot(), i = +b.dataset.del, v = st.items[i];
    st.items.splice(i, 1); save(); renderList(); drawWheel();
    toast(`已删除「${v}」`, { label: "撤销", fn: () => restore(snap) });
  }));
  $("#clearBtn").disabled = !n;
  $("#shuffleBtn").disabled = n < 2;
  updateButtons();
}
function addItems(text) {
  const parts = String(text).split(/[\n\r,，、;；|\s]+/).map((x) => x.trim().slice(0, MAXLEN)).filter(Boolean);
  if (!parts.length) return 0;
  const room = MAX - st.items.length;
  if (room <= 0) { toast(`最多 ${MAX} 个选项`); return 0; }
  const add = parts.slice(0, room);
  st.items.push(...add);
  save(); renderList(); drawWheel();
  if (parts.length > room) toast(`最多 ${MAX} 个，多出的 ${parts.length - room} 个没有加入`);
  return add.length;
}
$("#addForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const n = addItems($("#addIn").value);
  if (n) { $("#addIn").value = ""; if (n > 1) toast(`已添加 ${n} 个选项`); }
  $("#addIn").focus();
});
$("#addIn").addEventListener("paste", (e) => {
  const t = e.clipboardData?.getData("text") || "";
  if (/[\n\r]/.test(t)) { e.preventDefault(); const n = addItems(t); if (n) toast(`已添加 ${n} 个选项`); }
});
$("#clearBtn").onclick = () => {
  if (!st.items.length) return;
  const snap = snapshot();
  st.items = []; save(); renderList(); drawWheel();
  $("#addIn").focus();
  toast("已清空所有选项", { label: "撤销", fn: () => restore(snap) });
};
$("#shuffleBtn").onclick = () => {
  for (let i = st.items.length - 1; i > 0; i--) { const j = randInt(i + 1); [st.items[i], st.items[j]] = [st.items[j], st.items[i]]; }
  save(); renderList(); drawWheel();
};
function applyPreset(p, label) {
  const snap = snapshot();
  st.items = [...p.i]; st.title = p.t; save(); renderAll();
  toast(`已换成「${label}」`, { label: "撤销", fn: () => restore(snap) });
}
function renderPresets() {
  const mine = st.custom.map((p, i) =>
    `<span class="chip-mine"><button type="button" class="chip" data-c="${i}" title="${h(p.i.length)} 个选项">⭐ ${h(p.n)}</button><button type="button" class="chip-x" data-cx="${i}" aria-label="删除模板 ${h(p.n)}">×</button></span>`).join("");
  const builtin = PRESETS.map((p, i) => `<button type="button" class="chip" data-p="${i}">${h(p.n)}</button>`).join("");
  $("#presets").innerHTML = mine + builtin;
  $$("[data-p]").forEach((b) => (b.onclick = () => { const p = PRESETS[+b.dataset.p]; applyPreset(p, p.n.replace(/^\S+\s/, "")); }));
  $$("[data-c]").forEach((b) => (b.onclick = () => { const p = st.custom[+b.dataset.c]; applyPreset(p, p.n); }));
  $$("[data-cx]").forEach((b) => (b.onclick = () => {
    const i = +b.dataset.cx, old = [...st.custom], name = st.custom[i].n;
    st.custom.splice(i, 1); save(); renderPresets();
    toast(`已删除模板「${name}」`, { label: "撤销", fn: () => { st.custom = old; save(); renderPresets(); } });
  }));
}
// 存为模板：用当前标题和选项
function openTplForm() {
  if (st.items.length < 2) return toast("至少需要 2 个选项才能存为模板");
  $("#tplForm").hidden = false;
  const inp = $("#tplName");
  inp.value = (st.title || "").replace(/[？?！!。.\s]+$/, "").slice(0, TPL_LEN);
  inp.focus(); inp.select();
}
function closeTplForm() { $("#tplForm").hidden = true; }
$("#saveTplBtn").onclick = () => ($("#tplForm").hidden ? openTplForm() : closeTplForm());
$("#tplCancel").onclick = closeTplForm;
$("#tplName").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); closeTplForm(); } });
$("#tplForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const n = $("#tplName").value.trim().slice(0, TPL_LEN);
  if (!n) { $("#tplName").focus(); return toast("给模板起个名字吧"); }
  if (st.items.length < 2) return toast("至少需要 2 个选项才能存为模板");
  const tpl = { n, t: st.title, i: [...st.items] }, k = st.custom.findIndex((p) => p.n === n);
  if (k >= 0) st.custom[k] = tpl;
  else {
    if (st.custom.length >= MAX_TPL) return toast(`自定义模板最多 ${MAX_TPL} 个，先删掉一些吧`);
    st.custom.unshift(tpl);
  }
  save(); renderPresets(); closeTplForm();
  toast(k >= 0 ? `已更新模板「${n}」` : `已保存模板「${n}」`);
});
$("#title").addEventListener("input", (e) => { st.title = e.target.value; save(); document.title = (st.title || "转一转") + " · 转一转"; });
$("#title").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });

/* ============ 历史 ============ */
function renderHist() {
  const el = $("#hist");
  $("#histClear").hidden = !st.hist.length;
  if (!st.hist.length) { el.innerHTML = `<p class="muted small">转出来的结果会记在这里</p>`; return; }
  const tally = new Map();
  for (const x of st.hist) tally.set(x.v, (tally.get(x.v) || 0) + 1);
  const top = [...tally.entries()].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const t = (ts) => {
    const d = new Date(ts), now = new Date();
    const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return d.toDateString() === now.toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  };
  el.innerHTML = (top.length ? `<div class="tally">${top.map(([v, c]) => `<span>${h(v)} ×${c}</span>`).join("")}</div>` : "") +
    `<ul class="hist">${st.hist.slice(0, 10).map((x) => `<li><b>${h(x.v)}</b><span>${h(x.t || "")}</span><span>${t(x.at)}</span></li>`).join("")}</ul>`;
}
$("#histClear").onclick = () => { st.hist = []; save(); renderHist(); };

/* ============ 设置 ============ */
function renderSwitches() { $$("[data-sw]").forEach((b) => b.setAttribute("aria-checked", !!S[b.dataset.sw])); }
$$("[data-sw]").forEach((b) => (b.onclick = () => {
  const k = b.dataset.sw; S[k] = !S[k]; save(); renderSwitches();
  if (k === "elim") toast(S.elim ? "淘汰模式已开启：抽中的会被移除" : "淘汰模式已关闭");
}));
let installEvt = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; $("#installRow").hidden = false; });
$("#installBtn").onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $("#installRow").hidden = true; };

/* ============ 分享：把选项放进链接 ============ */
$("#shareBtn").onclick = async () => {
  if (!st.items.length) return toast("先添加一些选项再分享");
  const url = location.href.split("#")[0] + "#o=" + encodeURIComponent(JSON.stringify({ t: st.title, i: st.items }));
  try {
    if (navigator.share) { await navigator.share({ title: st.title || "转一转", text: "帮我转一下：", url }); return; }
    await navigator.clipboard.writeText(url);
    toast("链接已复制，发给朋友就能打开同样的转盘");
  } catch (e) {
    if (e?.name !== "AbortError") prompt("复制这个链接分享：", url);
  }
};
function loadShared() {
  const m = location.hash.match(/^#o=(.+)$/);
  if (!m) return;
  try {
    const d = JSON.parse(decodeURIComponent(m[1]));
    const items = (Array.isArray(d.i) ? d.i : []).filter((x) => typeof x === "string").map((x) => x.trim().slice(0, MAXLEN)).filter(Boolean).slice(0, MAX);
    if (items.length) {
      const snap = snapshot();
      st.items = items; st.title = String(d.t || "").slice(0, 24); save();
      setTimeout(() => toast("已打开朋友分享的转盘", { label: "撤销", fn: () => restore(snap) }), 300);
    }
  } catch {}
  try { history.replaceState(null, "", location.pathname + location.search); } catch {}
}

/* ============ 键盘 ============ */
addEventListener("keydown", (e) => {
  if (!$("#modal").hidden) { if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); closeResult(false); } return; }
  if (e.target instanceof HTMLElement && e.target.matches("input, textarea, button")) return;
  if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); spin(); }
});

/* ============ 启动 ============ */
function renderAll() {
  $("#title").value = st.title;
  document.title = (st.title || "转一转") + " · 转一转";
  renderList(); drawWheel(); renderHist(); renderSwitches(); applyTheme(); renderPresets();
}
loadShared();
renderAll();
addEventListener("hashchange", () => { if (/^#o=/.test(location.hash)) { loadShared(); renderAll(); } });
mq.addEventListener?.("change", drawWheel);
new MutationObserver(drawWheel).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
if ("serviceWorker" in navigator && location.protocol !== "file:") addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
