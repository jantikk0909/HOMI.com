"""HOMMI Wi-Fi Lab: local, dependency-free Windows RSSI experiment collector.

Uses Native WLAN read-only RSSI queries. No scanning, CSI, medical inference,
SSID/BSSID collection, cloud traffic or automatic system setting changes.
"""
from __future__ import annotations

import argparse
import csv
import ctypes as C
import hashlib
import io
import json
import os
from pathlib import Path
import secrets
import socket
import statistics
import threading
import time
from collections import deque
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
import webbrowser
import mimetypes
from activity import LinkActivity

ROOT = Path(__file__).resolve().parent
LABELS = {"none": "Без метки", "still": "Покой", "moving": "Движение", "empty": "Зона без человека"}


class SenseHTTPServer(ThreadingHTTPServer):
    # Local fonts, modules and several phone/browser tabs may arrive together.
    request_queue_size = 64


class ProbeError(Exception):
    pass


def error_text(code):
    if code == 5:
        return "Windows запретила доступ. Проверьте разрешения Wi-Fi и геопозиции в параметрах конфиденциальности Windows. Приложение их не меняет."
    if code == 1062:
        return "Служба WLAN недоступна. Проверьте, включён ли Wi-Fi на ноутбуке."
    return f"Windows не предоставила RSSI (код {code}). Драйвер или среда запуска могут не поддерживать этот запрос."


class WindowsRSSI:
    def __init__(self):
        self.dll = None
        self.failure = ""
        if os.name != "nt":
            self.failure = "Живой сборщик этой версии работает только в Windows."
            return
        try:
            from ctypes import wintypes as W

            class GUID(C.Structure):
                _fields_ = [("a", W.DWORD), ("b", W.WORD), ("c", W.WORD), ("d", C.c_ubyte * 8)]

            class Interface(C.Structure):
                _fields_ = [("guid", GUID), ("description", W.WCHAR * 256), ("state", C.c_int)]

            self.Interface = Interface
            self.dll = C.WinDLL("wlanapi.dll")
            self.dll.WlanOpenHandle.argtypes = [W.DWORD, C.c_void_p, C.POINTER(W.DWORD), C.POINTER(W.HANDLE)]
            self.dll.WlanOpenHandle.restype = W.DWORD
            self.dll.WlanEnumInterfaces.argtypes = [W.HANDLE, C.c_void_p, C.POINTER(C.c_void_p)]
            self.dll.WlanEnumInterfaces.restype = W.DWORD
            self.dll.WlanQueryInterface.argtypes = [W.HANDLE, C.POINTER(GUID), C.c_int, C.c_void_p, C.POINTER(W.DWORD), C.POINTER(C.c_void_p), C.POINTER(C.c_int)]
            self.dll.WlanQueryInterface.restype = W.DWORD
            self.dll.WlanFreeMemory.argtypes = [C.c_void_p]
            self.dll.WlanFreeMemory.restype = None
            self.dll.WlanCloseHandle.argtypes = [W.HANDLE, C.c_void_p]
            self.dll.WlanCloseHandle.restype = W.DWORD
            self.W = W
        except (OSError, AttributeError) as exc:
            self.dll = None
            self.failure = f"Native WLAN API недоступен в этой среде ({type(exc).__name__}). Запустите приложение на самом ноутбуке."

    def read(self):
        if not self.dll:
            return {"ok": False, "message": self.failure, "adapters": []}
        handle, negotiated = self.W.HANDLE(), self.W.DWORD()
        code = self.dll.WlanOpenHandle(2, None, C.byref(negotiated), C.byref(handle))
        if code:
            return {"ok": False, "message": error_text(code), "adapters": []}
        memory = C.c_void_p()
        try:
            code = self.dll.WlanEnumInterfaces(handle, None, C.byref(memory))
            if code:
                return {"ok": False, "message": error_text(code), "adapters": []}
            if not memory.value:
                return {"ok": False, "message": "Windows не вернула список Wi-Fi-адаптеров.", "adapters": []}
            count = C.cast(memory, C.POINTER(self.W.DWORD))[0]
            if count > 128:
                raise ProbeError("Некорректный список адаптеров Windows.")
            interfaces = (self.Interface * count).from_address(memory.value + 8)
            adapters = [{"name": item.description, "connected": item.state == 1} for item in interfaces]
            errors = []
            for item in interfaces:
                if item.state != 1:
                    continue
                data, size, value_type = C.c_void_p(), self.W.DWORD(), C.c_int()
                try:
                    # wlan_intf_opcode_rssi: signed LONG in dBm, not an inferred % conversion.
                    code = self.dll.WlanQueryInterface(handle, C.byref(item.guid), 0x10000102, None, C.byref(size), C.byref(data), C.byref(value_type))
                    if code:
                        errors.append(error_text(code))
                        continue
                    if not data.value or size.value < 4:
                        errors.append("Драйвер вернул неполное значение RSSI.")
                        continue
                    rssi = C.cast(data, C.POINTER(C.c_int32))[0]
                    if not -127 <= rssi < 0:
                        errors.append("Драйвер не вернул допустимое отрицательное значение RSSI в dBm.")
                        continue
                    key = hashlib.sha256(bytes(item.guid)).hexdigest()[:12]
                    return {"ok": True, "rssi_dbm": rssi, "adapter": item.description, "adapter_key": key, "adapters": adapters, "message": "Измерение Windows Native WLAN. Драйвер может обновлять RSSI реже запросов."}
                finally:
                    if data.value:
                        self.dll.WlanFreeMemory(data)
            return {"ok": False, "adapters": adapters, "message": errors[0] if errors else "Нет подключённого Wi-Fi-адаптера. Подключите ноутбук к Wi-Fi или точке доступа телефона."}
        except (OSError, ValueError, ProbeError) as exc:
            return {"ok": False, "adapters": [], "message": f"Не удалось прочитать адаптер: {exc}"}
        finally:
            if memory.value:
                self.dll.WlanFreeMemory(memory)
            self.dll.WlanCloseHandle(handle, None)


def local_ips():
    found = set()
    try:
        for address in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            value = address[4][0]
            if not value.startswith("127.") and value != "0.0.0.0":
                found.add(value)
    except OSError:
        pass
    return sorted(found)


class Lab:
    def __init__(self, probe, phone_urls=None):
        self.probe = probe
        self.lock = threading.RLock()
        self.stop = threading.Event()
        self.samples = deque(maxlen=3600)
        self.events = deque(maxlen=100)
        self.latest = {"ok": False, "message": "Ожидаем первое чтение адаптера.", "adapters": []}
        self.baseline = None
        self.calibration = None
        self.calibration_note = "Положите устройства неподвижно и начните сбор базовой линии."
        self.recording = False
        self.recorded = []
        self.label = "none"
        self.phone_seen = 0
        self.phone_urls = phone_urls or []
        self.indicator = LinkActivity()
        self.activity = self.indicator.result("no_signal")

    def event(self, text, source="Ноутбук"):
        self.events.appendleft({"at": time.time(), "text": text, "source": source})

    def tick(self):
        try:
            result = self.probe.read()
        except Exception:
            result = {"ok": False, "adapters": [], "message": "Не удалось прочитать Wi-Fi. Повторяем попытку; измерения не подменяются."}
        now = time.time()
        with self.lock:
            self.latest = result
            row = {"at": now, "rssi_dbm": result.get("rssi_dbm") if result.get("ok") else None,
                   "adapter": result.get("adapter", ""), "adapter_key": result.get("adapter_key", ""),
                   "label": self.label, "valid": bool(result.get("ok")), "message": result.get("message", "")}
            self.samples.append(row)
            if self.baseline and (not result.get("ok") or self.baseline["adapter_key"] != row["adapter_key"]):
                self.baseline = None
                self.indicator.reset()
                self.event("Базовая линия сброшена: связь потеряна или адаптер изменился.")
            if self.calibration:
                if not result.get("ok") or row["adapter_key"] != self.calibration["adapter_key"]:
                    self.calibration = None
                    self.calibration_note = "Калибровка прервана: нет сигнала или сменился адаптер. Повторите после восстановления связи."
                    self.event(self.calibration_note)
                else:
                    self.calibration["values"].append(row["rssi_dbm"])
                    if len(self.calibration["values"]) >= 30:
                        values = self.calibration["values"]
                        step_mean = statistics.mean(abs(b-a) for a,b in zip(values, values[1:]))
                        self.baseline = {"mean": round(statistics.mean(values), 2), "std": round(statistics.pstdev(values), 2), "step_mean": round(step_mean, 3), "adapter_key": row["adapter_key"]}
                        self.indicator.reset()
                        self.calibration = None
                        self.calibration_note = "Базовая линия готова. Теперь сравните периоды покоя и движения."
                        self.event("Базовая линия рассчитана по 30 последовательным отсчётам.")
            previous_activity = self.activity["state"]
            self.activity = self.indicator.update(now, row["rssi_dbm"], self.baseline, bool(self.calibration))
            row["activity_state"] = self.activity["state"]
            row["activity_step_db"] = self.activity["feature_db"]
            if self.activity["state"] != previous_activity and self.activity["state"] in ("active", "quiet"):
                self.event("Повышенная активность сигнала" if self.activity["state"] == "active" else "Сигнал стал спокойнее", "Индикатор")
            if self.recording:
                self.recorded.append(row.copy())
                if len(self.recorded) >= 3600:
                    self.recording = False
                    self.event("Запись остановлена: достигнут предел 3600 отсчётов. Скачайте CSV.")

    def run(self):
        while not self.stop.is_set():
            started = time.monotonic()
            try:
                self.tick()
            except Exception:
                with self.lock:
                    self.latest = {"ok": False, "adapters": [], "message": "Сборщик остановил текущую попытку чтения. Данные не подменяются демонстрацией."}
                    self.baseline = None
                    self.calibration = None
                    self.indicator.reset()
                    self.activity = self.indicator.result("no_signal")
            self.stop.wait(max(0.05, 1 - (time.monotonic() - started)))

    def snapshot(self, phone=False):
        with self.lock:
            if phone:
                self.phone_seen = time.time()
            recent = list(self.samples)[-180:]
            values = []
            for row in reversed(recent[-15:]):
                if not row["valid"] or row["adapter_key"] != self.latest.get("adapter_key"):
                    break
                values.append(row["rssi_dbm"])
            fresh = bool(recent) and time.time() - recent[-1]["at"] < 3.5
            latest = self.latest if fresh else {"ok": False, "message": "Свежие измерения не поступают. Проверьте сборщик.", "adapters": self.latest.get("adapters", [])}
            return {"now": time.time(), "latest": latest, "samples": recent, "activity": self.activity if fresh else self.indicator.result("no_signal"),
                    "events": list(self.events)[:20], "baseline": self.baseline,
                    "calibration": {"count": len(self.calibration["values"]), "total": 30} if self.calibration else None,
                    "calibration_note": self.calibration_note,
                    "spread_db": round(statistics.pstdev(values), 2) if len(values) >= 2 else None,
                    "recording": self.recording, "record_count": len(self.recorded), "label": self.label,
                    "phone_online": time.time() - self.phone_seen < 8, "phone_urls": self.phone_urls,
                    "csi": "not_collected", "source": "windows_native_wlan_rssi", "version": "0.2"}

    def action(self, data):
        with self.lock:
            action = data.get("action")
            source = "Телефон" if data.get("source") == "phone" else "Ноутбук"
            if source == "Телефон":
                self.phone_seen = time.time()
            if action == "label":
                label = data.get("label")
                if label not in LABELS:
                    raise ValueError("Неизвестная метка.")
                self.label = label
                self.event("Метка опыта: " + LABELS[label], source)
            elif action == "calibrate":
                if not self.latest.get("ok"):
                    raise ValueError("Нет живого RSSI. Сначала подключите Wi-Fi.")
                self.baseline = None
                self.indicator.reset()
                self.calibration = {"values": [], "adapter_key": self.latest["adapter_key"]}
                self.calibration_note = "Сохраняйте положение ноутбука и телефона. Идёт сбор 30 отсчётов."
                self.event("Начат сбор базовой линии.", source)
            elif action == "record_start":
                if self.recording:
                    return
                if self.recorded:
                    raise ValueError("Сначала скачайте предыдущую запись и нажмите «Новая сессия».")
                if not self.latest.get("ok"):
                    raise ValueError("Для записи нужен живой RSSI. Демонстрационные данные не записываются.")
                self.recording = True
                self.event("Начата запись эксперимента.", source)
            elif action == "record_stop":
                self.recording = False
                self.event("Запись остановлена.", source)
            elif action == "new_session":
                if self.recording:
                    raise ValueError("Сначала остановите запись.")
                self.recorded = []
                self.label = "none"
                self.event("Начата новая сессия.", source)
            else:
                raise ValueError("Неизвестное действие.")

    def csv(self):
        with self.lock:
            rows = list(self.recorded)
        if not rows:
            raise ValueError("Пока нет записанных отсчётов.")
        out = io.StringIO(newline="")
        writer = csv.writer(out)
        writer.writerow(["timestamp_utc", "rssi_dbm", "valid", "adapter", "manual_label", "source", "activity_state", "activity_step_db"])
        for row in rows:
            # Prevent spreadsheet formula evaluation even for unusual adapter names.
            name = row["adapter"]
            if name.startswith(("=", "+", "-", "@", "\t", "\r")):
                name = "'" + name
            writer.writerow([datetime.fromtimestamp(row["at"], timezone.utc).isoformat(),
                             row["rssi_dbm"] if row["valid"] else "", int(row["valid"]), name,
                             row["label"], "windows_native_wlan_rssi", row.get("activity_state", ""), row.get("activity_step_db", "")])
        return out.getvalue().encode("utf-8-sig")


def make_handler(lab, token, allowed_hosts):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def send(self, status, body, kind="application/json; charset=utf-8", extra=None):
            if isinstance(body, dict):
                body = json.dumps(body, ensure_ascii=False).encode("utf-8")
            elif isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
            for key, value in (extra or {}).items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body)

        def host_ok(self):
            return self.headers.get("Host", "").lower() in allowed_hosts

        def authorized(self):
            supplied = self.headers.get("X-Hommi-Token", "")
            origin = self.headers.get("Origin")
            good_origin = not origin or (urlparse(origin).scheme == "http" and urlparse(origin).netloc.lower() == self.headers.get("Host", "").lower())
            return self.host_ok() and good_origin and secrets.compare_digest(supplied, token)

        def do_GET(self):
            if not self.host_ok():
                return self.send(403, {"error": "Недопустимый адрес сервера."})
            path = urlparse(self.path).path
            if path.startswith("/api/"):
                if not self.authorized():
                    return self.send(401, {"error": "Откройте ссылку из окна запуска HOMMI. Нужен код текущей сессии."})
                if path == "/api/state":
                    return self.send(200, lab.snapshot(phone=urlparse(self.path).query == "role=phone"))
                if path == "/api/export":
                    try:
                        return self.send(200, lab.csv(), "text/csv; charset=utf-8", {"Content-Disposition": 'attachment; filename="hommi-wifi-session.csv"'})
                    except ValueError as exc:
                        return self.send(409, {"error": str(exc)})
                return self.send(404, {"error": "Неизвестный запрос."})
            files = {"/": "index.html", "/index.html": "index.html", "/phone.html": "phone.html", "/app.css": "app.css", "/app.js": "app.js", "/phone.js": "phone.js", "/scene.js": "scene.js", "/robot.js": "robot.js", "/signal.js": "signal.js", "/sound.js": "sound.js", "/favicon.svg": "favicon.svg"}
            if path == "/favicon.ico":
                return self.send(204, b"", "image/x-icon")
            name = files.get(path)
            if not name and path.startswith(("/lib/", "/fonts/", "/assets/")):
                candidate = (ROOT / path.lstrip("/")).resolve()
                if candidate.is_relative_to(ROOT) and candidate.is_file() and candidate.suffix.lower() in {".js", ".css", ".woff2", ".png", ".webp", ".svg", ".jpg"}:
                    kind = "text/javascript" if candidate.suffix == ".js" else mimetypes.guess_type(candidate.name)[0] or "application/octet-stream"
                    return self.send(200, candidate.read_bytes(), kind)
            if not name:
                return self.send(404, {"error": "Страница не найдена."})
            kind = "image/svg+xml" if name.endswith("svg") else "text/html; charset=utf-8" if name.endswith("html") else "text/css; charset=utf-8" if name.endswith("css") else "text/javascript; charset=utf-8"
            return self.send(200, (ROOT / name).read_bytes(), kind)

        def do_POST(self):
            if not self.authorized():
                return self.send(403, {"error": "Нет доступа к этой сессии."})
            if urlparse(self.path).path != "/api/action":
                return self.send(404, {"error": "Неизвестный запрос."})
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 4096:
                    raise ValueError("Некорректный размер запроса.")
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError("Ожидается объект.")
                lab.action(data)
                self.send(200, {"ok": True})
            except (ValueError, json.JSONDecodeError) as exc:
                self.send(400, {"error": str(exc)})
    return Handler


def main():
    parser = argparse.ArgumentParser(description="HOMMI local Wi-Fi experiments")
    parser.add_argument("--lan", action="store_true", help="Allow phone connections on your home network")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("Port must be between 1024 and 65535")
    token = secrets.token_urlsafe(24)
    ips = local_ips() if args.lan else []
    origin = f"http://127.0.0.1:{args.port}"
    url = origin + "/#" + token
    phone_urls = [f"http://{ip}:{args.port}/phone.html#{token}" for ip in ips]
    allowed = {f"127.0.0.1:{args.port}", f"localhost:{args.port}"} | {f"{ip}:{args.port}" for ip in ips}
    lab = Lab(WindowsRSSI(), phone_urls)
    try:
        server = SenseHTTPServer(("0.0.0.0" if args.lan else "127.0.0.1", args.port), make_handler(lab, token, allowed))
    except OSError:
        print("Cannot open port. Close the previous HOMMI window or choose --port 8766.")
        return 1
    server.daemon_threads = True
    worker = threading.Thread(target=lab.run, daemon=True)
    worker.start()
    print("HOMMI Sense 0.2 | Local Wi-Fi experiments", flush=True)
    print("Open on this laptop: " + url, flush=True)
    print("Mode: " + ("home LAN; phone URLs appear in the interface" if args.lan else "laptop only"), flush=True)
    print("Keep this window open. Ctrl+C stops collection. Session is kept in memory; export CSV to save.", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        pass
    finally:
        lab.stop.set()
        server.server_close()
        worker.join(timeout=3)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
