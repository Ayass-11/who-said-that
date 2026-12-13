#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ]; then
    /usr/bin/python3 -m venv .venv
fi
if ! .venv/bin/python -c 'import flask, waitress, qrcode' 2>/dev/null; then
    .venv/bin/python -m pip install -r requirements.txt 'waitress>=3,<4'
fi
exec .venv/bin/python online.py
