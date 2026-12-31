#!/usr/bin/env python3
"""kha-44 Downloader — paste a public video link, pick a quality, download it.

Backend: Flask + yt-dlp. Public content only: no DRM or login-wall bypass.
Only download content you have the right to download.
"""

import base64
import ipaddress
import os
import re
import shutil
import socket
import tempfile
from urllib.parse import urlparse

from flask import Flask, jsonify, render_template, request, send_file
from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

app = Flask(__name__)

MAX_FORMATS = 30
FORMAT_ID_RE = re.compile(r"^[A-Za-z0-9._\-+/\[\]=<>!]+$")

ERROR_PRIVATE = (
    "تعذّر الوصول إلى هذا المقطع. قد يكون خاصًا أو محميًا بتسجيل الدخول "
    "أو غير مدعوم. جرّب رابط مقطع عام من منصة مدعومة."
)
ERROR_INVALID = "الرابط غير صالح. الصق رابطًا يبدأ بـ http:// أو https://"


def validate_url(url):
    """Return an Arabic error message, or None if the URL is acceptable."""
    if not isinstance(url, str) or not url.strip():
        return ERROR_INVALID
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return ERROR_INVALID
    # Basic SSRF guard: refuse hosts resolving to private/local addresses.
    # (Explicit ranges, not ip.is_global: some networks use fake-IP DNS in
    # 198.18.0.0/15 for public hosts, which must not be rejected.)
    private_nets = [ipaddress.ip_network(n) for n in (
        "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8",
        "169.254.0.0/16", "0.0.0.0/8", "::1/128", "fe80::/10", "fc00::/7",
    )]
    try:
        infos = socket.getaddrinfo(parsed.hostname, None)
    except socket.gaierror:
        return ERROR_PRIVATE
    for info in infos:
        try:
            ip = ipaddress.ip_address(info[4][0])
        except ValueError:
            continue
        if ip.is_loopback or ip.is_link_local or ip.is_multicast or any(
                ip.version == net.version and ip in net for net in private_nets):
            return ERROR_INVALID
    return None


_COOKIEFILE = None


def cookiefile():
    """Optional YouTube cookies supplied by the site owner via the
    YOUTUBE_COOKIES_B64 environment variable (base64 of a Netscape
    cookies.txt). YouTube often refuses datacenter IPs without a signed-in
    session; cookies from a dedicated throwaway account can clear that.
    Never commit cookies to the repository."""
    global _COOKIEFILE
    if _COOKIEFILE is None:
        encoded = os.environ.get("YOUTUBE_COOKIES_B64", "").strip()
        if encoded:
            try:
                path = os.path.join(tempfile.gettempdir(), "kha44-cookies.txt")
                with open(path, "wb") as fh:
                    fh.write(base64.b64decode(encoded))
                _COOKIEFILE = path
            except Exception:
                _COOKIEFILE = ""
        else:
            _COOKIEFILE = ""
    return _COOKIEFILE or None


def ydl_opts(**extra):
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 30,
        "retries": 2,
    }
    cookies = cookiefile()
    if cookies:
        opts["cookiefile"] = cookies
    opts.update(extra)
    return opts


def extract(url, download, **extra):
    """Extract (and optionally download), retrying YouTube with alternative
    player clients if the default client is refused — common on hosting
    providers, whose IPs YouTube challenges more aggressively."""
    attempts = [
        {},
        {"extractor_args": {"youtube": {"player_client": ["android_vr"]}}},
        {"extractor_args": {"youtube": {"player_client": ["tv_simply", "mweb"]}}},
    ]
    last_error = None
    for attempt in attempts:
        try:
            with YoutubeDL(ydl_opts(**extra, **attempt)) as ydl:
                return ydl.extract_info(url, download=download)
        except Exception as exc:  # noqa: BLE001 - retry with next client
            last_error = exc
    raise last_error


def human_size(num):
    if not num:
        return None
    for unit in ("B", "KB", "MB", "GB"):
        if num < 1024:
            return f"{num:.1f} {unit}" if unit != "B" else f"{int(num)} B"
        num /= 1024
    return f"{num:.1f} TB"


def format_entry(fmt):
    has_video = fmt.get("vcodec") not in (None, "none")
    has_audio = fmt.get("acodec") not in (None, "none")
    if not has_video and not has_audio:
        return None
    height = fmt.get("height")
    if has_video and has_audio:
        kind, label = "video", f"فيديو {height}p" if height else "فيديو"
    elif has_video:
        # Video-only streams are merged with the best audio track on download
        # (requires ffmpeg), so the saved file always has sound.
        kind = "video"
        label = f"فيديو {height}p + صوت" if height else "فيديو + صوت"
    else:
        kind, label = "audio", "صوت فقط"
        abr = fmt.get("abr")
        if abr:
            label += f" ({int(abr)} kbps)"
    fps = fmt.get("fps")
    if has_video and fps and fps > 30:
        label += f" {int(fps)}fps"
    size = fmt.get("filesize") or fmt.get("filesize_approx")
    return {
        "format_id": str(fmt["format_id"]),
        "kind": kind,
        "label": label,
        "ext": fmt.get("ext") or ("mp4" if has_video else "m4a"),
        "height": height or 0,
        "abr": fmt.get("abr") or 0,
        "size": human_size(size),
        "merge_audio": has_video and not has_audio,
    }


def collect_formats(info):
    entries, seen = [], set()
    for fmt in info.get("formats") or []:
        if fmt.get("protocol") in ("mhtml",) or not fmt.get("format_id"):
            continue
        entry = format_entry(fmt)
        if not entry:
            continue
        key = (entry["kind"], entry["height"], entry["ext"], round(entry["abr"]))
        if key in seen:
            continue
        seen.add(key)
        entries.append(entry)
    if not entries and info.get("url"):
        # Direct media file or a single-format result.
        entries.append({
            "format_id": str(info.get("format_id") or "best"),
            "kind": "video", "label": "فيديو", "ext": info.get("ext") or "mp4",
            "height": info.get("height") or 0, "abr": 0,
            "size": human_size(info.get("filesize")), "merge_audio": False,
        })
    videos = sorted((e for e in entries if e["kind"] == "video"),
                    key=lambda e: e["height"], reverse=True)
    audios = sorted((e for e in entries if e["kind"] == "audio"),
                    key=lambda e: e["abr"], reverse=True)[:3]
    return (videos + audios)[:MAX_FORMATS]


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/health")
def api_health():
    import yt_dlp

    return jsonify(
        ok=True,
        yt_dlp=yt_dlp.version.__version__,
        deno=bool(shutil.which("deno")),
        ffmpeg=bool(shutil.which("ffmpeg")),
        youtube_cookies=bool(cookiefile()),
    )


@app.route("/api/info", methods=["POST"])
def api_info():
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    error = validate_url(url)
    if error:
        return jsonify(error=error), 400
    try:
        info = extract(url, download=False, skip_download=True)
    except DownloadError:
        return jsonify(error=ERROR_PRIVATE), 422
    except Exception:
        return jsonify(error=ERROR_PRIVATE), 422
    if info.get("_type") == "playlist":
        entries = [e for e in info.get("entries") or [] if e]
        if not entries:
            return jsonify(error=ERROR_PRIVATE), 422
        info = entries[0]
    formats = collect_formats(info)
    if not formats:
        return jsonify(error=ERROR_PRIVATE), 422
    return jsonify(
        title=info.get("title") or "بدون عنوان",
        thumbnail=info.get("thumbnail"),
        duration=info.get("duration"),
        uploader=info.get("uploader") or info.get("channel"),
        platform=info.get("extractor_key") or info.get("extractor"),
        formats=formats,
    )


@app.route("/api/download", methods=["POST"])
def api_download():
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    format_id = str(data.get("format_id") or "").strip()
    merge_audio = bool(data.get("merge_audio"))
    error = validate_url(url)
    if error:
        return jsonify(error=error), 400
    if not format_id or not FORMAT_ID_RE.match(format_id):
        return jsonify(error="اختر جودة صالحة أولًا."), 400

    selector = f"{format_id}+bestaudio/best" if merge_audio else format_id
    tmpdir = tempfile.mkdtemp(prefix="kha44-")
    try:
        info = extract(
            url,
            download=True,
            format=selector,
            outtmpl=os.path.join(tmpdir, "%(title).80s.%(ext)s"),
            merge_output_format="mp4",
            restrictfilenames=False,
        )
        if info.get("_type") == "playlist":
            info = next(e for e in info["entries"] if e)
        downloads = info.get("requested_downloads") or []
        path = downloads[0].get("filepath") if downloads else None
        if not path or not os.path.isfile(path):
            files = [os.path.join(tmpdir, f) for f in os.listdir(tmpdir)]
            if not files:
                raise DownloadError("no file produced")
            path = max(files, key=os.path.getsize)
    except Exception:
        shutil.rmtree(tmpdir, ignore_errors=True)
        return jsonify(error=ERROR_PRIVATE), 422

    response = send_file(path, as_attachment=True,
                         download_name=os.path.basename(path))
    response.call_on_close(lambda: shutil.rmtree(tmpdir, ignore_errors=True))
    return response


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
