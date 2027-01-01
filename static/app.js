"use strict";

const form = document.getElementById("fetch-form");
const urlInput = document.getElementById("url");
const fetchBtn = document.getElementById("fetch-btn");
const pasteBtn = document.getElementById("paste-btn");
const statusEl = document.getElementById("status");
const errorEl = document.getElementById("error");
const resultEl = document.getElementById("result");
const formatsEl = document.getElementById("formats");
const historySection = document.getElementById("history-section");
const historyEl = document.getElementById("history");

const HISTORY_KEY = "kha44-download-history";
let currentUrl = "";
let currentInfo = null;

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
  statusEl.textContent = "";
}

function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return "";
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

function humanSize(bytes) {
  if (!bytes) return "";
  const units = ["بايت", "كيلوبايت", "ميغابايت", "غيغابايت"];
  let n = bytes, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

/* ---------- download history (stored in this browser) ---------- */

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; }
  catch { return []; }
}

function saveHistory(items) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 50))); }
  catch { /* storage unavailable; history is best-effort */ }
}

function addToHistory(entry) {
  const items = loadHistory();
  items.unshift(entry);
  saveHistory(items);
  renderHistory();
}

const ICON_REDOWNLOAD = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 12H16M20.5 12l-2-4.5"/></svg>`;
const ICON_TRASH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/></svg>`;

function renderHistory() {
  const items = loadHistory();
  historySection.hidden = items.length === 0;
  historyEl.replaceChildren();
  items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "history-item";

    if (item.thumbnail) {
      const img = document.createElement("img");
      img.src = item.thumbnail;
      img.alt = "";
      img.loading = "lazy";
      row.appendChild(img);
    }

    const text = document.createElement("div");
    text.className = "history-text";
    const title = document.createElement("div");
    title.className = "history-title";
    title.textContent = item.title || "مقطع";
    const meta = document.createElement("div");
    meta.className = "history-meta";
    const when = new Date(item.at).toLocaleString("ar", {
      day: "numeric", month: "long", hour: "numeric", minute: "2-digit",
    });
    meta.textContent = [item.platform, item.label, humanSize(item.size), when]
      .filter(Boolean).join(" • ");
    text.append(title, meta);
    row.appendChild(text);

    const again = document.createElement("button");
    again.type = "button";
    again.className = "icon-btn";
    again.title = "تحميل مرة أخرى";
    again.setAttribute("aria-label", "تحميل مرة أخرى");
    again.innerHTML = ICON_REDOWNLOAD;
    again.addEventListener("click", () =>
      download(item.url, item.format, again, item, false));
    row.appendChild(again);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "icon-btn delete";
    del.title = "حذف من السجل";
    del.setAttribute("aria-label", "حذف من السجل");
    del.innerHTML = ICON_TRASH;
    del.addEventListener("click", () => {
      const next = loadHistory();
      next.splice(index, 1);
      saveHistory(next);
      renderHistory();
    });
    row.appendChild(del);

    historyEl.appendChild(row);
  });
}

document.getElementById("clear-history").addEventListener("click", () => {
  saveHistory([]);
  renderHistory();
});

/* ---------- paste ---------- */

pasteBtn.addEventListener("click", async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (text) {
      urlInput.value = text.trim();
      urlInput.focus();
    }
  } catch {
    urlInput.focus();
    statusEl.textContent = "الصق الرابط يدويًا في الخانة.";
  }
});

/* ---------- fetch info ---------- */

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = urlInput.value.trim();
  if (!url) return;
  errorEl.hidden = true;
  resultEl.hidden = true;
  fetchBtn.disabled = true;
  statusEl.textContent = "جارٍ جلب معلومات المقطع…";
  try {
    const res = await fetch("/api/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "حدث خطأ غير متوقع، حاول مرة أخرى.");
    currentUrl = url;
    currentInfo = data;
    document.getElementById("title").textContent = data.title;
    const thumb = document.getElementById("thumb");
    if (data.thumbnail) { thumb.src = data.thumbnail; thumb.hidden = false; }
    else { thumb.hidden = true; }
    const details = [
      data.platform,
      data.uploader,
      data.duration ? `المدة ${formatDuration(data.duration)}` : "",
    ].filter(Boolean).join(" • ");
    document.getElementById("details").textContent = details;

    formatsEl.replaceChildren();
    for (const fmt of data.formats) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = `${fmt.label} · ${fmt.ext.toUpperCase()} `;
      if (fmt.size) {
        const span = document.createElement("span");
        span.className = "size";
        span.textContent = `(${fmt.size})`;
        btn.appendChild(span);
      }
      btn.addEventListener("click", () => download(currentUrl, fmt, btn, currentInfo, true));
      formatsEl.appendChild(btn);
    }
    resultEl.hidden = false;
    statusEl.textContent = "";
  } catch (err) {
    showError(err.message);
  } finally {
    fetchBtn.disabled = false;
  }
});

/* ---------- download ---------- */

async function download(url, fmt, btn, info, record) {
  errorEl.hidden = true;
  btn.disabled = true;
  const original = btn.innerHTML;
  if (btn.classList.contains("icon-btn")) btn.textContent = "…";
  else btn.textContent = "جارٍ تجهيز التحميل…";
  statusEl.textContent = "قد يستغرق تجهيز الملف بعض الوقت حسب حجمه وسرعة الاتصال…";
  try {
    const res = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        format_id: fmt.format_id,
        merge_audio: fmt.merge_audio,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || "تعذّر تحميل المقطع، حاول مرة أخرى.");
    }
    const blob = await res.blob();
    let filename = `video.${fmt.ext}`;
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename\*=UTF-8''([^;]+)/i)
      || disposition.match(/filename="?([^";]+)"?/i);
    if (match) filename = decodeURIComponent(match[1]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    statusEl.textContent = "تم التحميل ✅ تلقاه في مجلد التنزيلات على جهازك.";
    if (record && info) {
      addToHistory({
        url,
        title: info.title,
        thumbnail: info.thumbnail || "",
        platform: info.platform || "",
        label: fmt.label,
        size: blob.size,
        at: Date.now(),
        format: {
          format_id: fmt.format_id,
          merge_audio: fmt.merge_audio,
          ext: fmt.ext,
          label: fmt.label,
        },
      });
    }
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = original;
  }
}

renderHistory();
