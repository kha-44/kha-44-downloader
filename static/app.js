"use strict";

const form = document.getElementById("fetch-form");
const urlInput = document.getElementById("url");
const fetchBtn = document.getElementById("fetch-btn");
const statusEl = document.getElementById("status");
const errorEl = document.getElementById("error");
const resultEl = document.getElementById("result");
const formatsEl = document.getElementById("formats");

let currentUrl = "";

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
      btn.addEventListener("click", () => download(fmt, btn));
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

async function download(fmt, btn) {
  errorEl.hidden = true;
  btn.disabled = true;
  const original = btn.textContent;
  btn.textContent = "جارٍ تجهيز التحميل…";
  statusEl.textContent = "قد يستغرق تجهيز الملف بعض الوقت حسب حجمه وسرعة الاتصال…";
  try {
    const res = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: currentUrl,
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
    statusEl.textContent = "تم التحميل ✅";
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}
