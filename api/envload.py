"""Tiny .env reader (no extra package). Reads api/.env into os.environ if the file exists.
Secrets live ONLY in that local file. Never share it.
If SECRET_KEY is missing or empty, a random one is created once and saved in api/.env."""
import os, secrets, sys
from pathlib import Path

p = Path(__file__).parent / ".env"
if p.exists():
    for line in p.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.strip().strip('"').strip("'")
        if v:  # an empty value never overrides anything
            os.environ.setdefault(k.strip(), v)

if not os.environ.get("SECRET_KEY"):
    key = secrets.token_hex(32)
    os.environ["SECRET_KEY"] = key
    try:
        if "pytest" in sys.modules:
            raise OSError  # tests never write the real .env
        lines = [l for l in (p.read_text(encoding="utf-8-sig").splitlines() if p.exists() else []) if not l.strip().startswith("SECRET_KEY")]
        p.write_text("\n".join(lines + [f"SECRET_KEY={key}"]) + "\n", encoding="utf-8")
    except OSError:
        pass  # still works for this run
