import hashlib
import json
import os
import platform
import shutil
import subprocess
import tempfile
import threading
import urllib.request
from pathlib import Path

from waitress import create_server

from app import app


def tunnel_program():
    installed = shutil.which("cloudflared")
    if installed:
        return installed
    arch = {"x86_64": "amd64", "aarch64": "arm64"}.get(platform.machine())
    if arch is None:
        raise RuntimeError("Bu mimaride cloudflared kurup tekrar çalıştır.")
    cache = Path.home() / ".cache" / "kim-yazdi"
    cache.mkdir(parents=True, exist_ok=True)
    binary = cache / ("cloudflared-" + arch)
    if binary.is_file() and os.access(binary, os.X_OK):
        return str(binary)
    print("Cloudflared ilk kullanım için indiriliyor…", flush=True)
    release = "https://api.github.com/repos/cloudflare/cloudflared/releases/latest"
    with urllib.request.urlopen(release, timeout=30) as response:
        assets = json.load(response)["assets"]
    asset = next(item for item in assets if item["name"] == "cloudflared-linux-" + arch)
    with tempfile.NamedTemporaryFile(dir=cache, delete=False) as temp:
        path = Path(temp.name)
    try:
        with urllib.request.urlopen(asset["browser_download_url"], timeout=60) as response, path.open("wb") as output:
            shutil.copyfileobj(response, output)
        with path.open("rb") as data:
            digest = hashlib.sha256(data.read()).hexdigest()
        if asset.get("digest") != "sha256:" + digest:
            raise RuntimeError("İndirme doğrulanamadı. Tekrar dene veya cloudflared kur.")
        path.chmod(0o700)
        path.replace(binary)
    finally:
        path.unlink(missing_ok=True)
    return str(binary)


def main():
    program = tunnel_program()
    server = create_server(app, host="127.0.0.1", port=0, threads=8)
    threading.Thread(target=server.run, daemon=True).start()
    address = "http://127.0.0.1:" + str(server.effective_port)
    print("Oyun hazır. Aşağıda çıkacak https://…trycloudflare.com bağlantısını aç.", flush=True)
    try:
        subprocess.run([program, "tunnel", "--url", address], check=True)
    finally:
        server.close()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        raise SystemExit("Online başlatma sonlandı: " + str(error))
