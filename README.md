# kha-44 Downloader

موقع بسيط بواجهة عربية لتحميل المقاطع العامة: الصق رابط المقطع من أي منصة
مدعومة (يوتيوب، تيك توك، إنستغرام، إكس، فيسبوك، وغيرها)، وستظهر لك معلومات
المقطع والجودات المتاحة، ثم اختر الجودة ليُحفظ الملف على جهازك. يتوفر أيضًا
خيار تحميل الصوت فقط عند توفره.

يعمل مع المحتوى العام فقط؛ لا يتجاوز حماية DRM ولا جدران تسجيل الدخول،
والمقاطع الخاصة أو المحمية تظهر لها رسالة خطأ واضحة. حمّل فقط المحتوى الذي
لك حق تحميله، واحترم شروط استخدام المنصة وحقوق النشر.

## التشغيل

المتطلبات: Python 3.9+، ويُفضّل تثبيت [ffmpeg](https://ffmpeg.org/) لدمج
الصوت مع الجودات العالية.

```bash
pip install -r requirements.txt
python app.py
```

ثم افتح المتصفح على: http://localhost:5000

لتغيير المنفذ: `PORT=8080 python app.py`

## النشر على استضافة مجانية (Render)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/kha-44/kha-44-downloader)

اضغط الزر، وسجّل الدخول في Render بحساب GitHub، ثم اضغط **Apply** —
سيُبنى الموقع من `Dockerfile` ويعمل على الخطة المجانية برابط
`onrender.com`. الخطة المجانية تنام بعد فترة خمول، فأول زيارة بعد النوم
قد تأخذ نحو دقيقة.

### إذا رفض يوتيوب الخادم

يوتيوب يحجب غالبًا عناوين خوادم الاستضافة ويطلب تسجيل الدخول للتأكد أنك
لست روبوتًا. الحل العملي: صدّر ملف `cookies.txt` من متصفح مسجّل الدخول
بحساب Google مخصص لهذا الغرض (لا تستخدم حسابك الأساسي؛ قد يُقيَّد)،
ثم حوّله إلى Base64 وضعه في متغير البيئة `YOUTUBE_COOKIES_B64` في لوحة
Render (Environment). لا ترفع الكوكيز إلى المستودع أبدًا. قد تنتهي
صلاحيتها بعد فترة فتحتاج تجديدًا.

## التقنية

- الخادم: Python + Flask
- استخراج وتحميل المقاطع: [yt-dlp](https://github.com/yt-dlp/yt-dlp)
- الواجهة: HTML/CSS/JavaScript بواجهة عربية (RTL)

---

## English

**kha-44 Downloader** is a small Arabic-RTL web app for downloading public
videos: paste a link from any supported platform (YouTube, TikTok, Instagram,
X, Facebook, and more), see the title/thumbnail/duration and available
qualities, pick one (including audio-only when available), and save the file
to your device.

Public content only — it does not bypass DRM or login walls, and
private/protected links show a clear error. Only download content you have
the right to download, and respect each platform's terms and copyright.

### Run it

Requires Python 3.9+; [ffmpeg](https://ffmpeg.org/) is recommended for merging
audio into higher-quality formats.

```bash
pip install -r requirements.txt
python app.py
```

Then open http://localhost:5000 in your browser.
Set `PORT=8080` to use a different port.
