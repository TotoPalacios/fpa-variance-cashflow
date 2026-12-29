"""one-click local launcher for the fastapi backend and react/vite cockpit."""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FRONTEND_DIR = ROOT / "frontend"


def resolve_python() -> str:
    """prefer local .venv interpreter when present, otherwise fall back to sys.executable."""
    candidates = [
        ROOT / ".venv" / "Scripts" / "python.exe",
        ROOT / ".venv" / "bin" / "python",
    ]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return sys.executable


def resolve_npm() -> str | None:
    """locate npm executable on path."""
    return shutil.which("npm")


def wait_for_url(url: str, timeout_sec: float = 20.0) -> bool:
    """poll a local url until it returns an http response or times out."""
    deadline = time.monotonic() + timeout_sec
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if resp.status < 500:
                    return True
        except (urllib.error.URLError, TimeoutError, OSError):
            time.sleep(0.3)
    return False


def terminate_tree(proc: subprocess.Popen[bytes]) -> None:
    """stop a spawned server and its child processes cleanly."""
    if proc.poll() is not None:
        return
    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            proc.terminate()
            proc.wait(timeout=5)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def parse_args() -> argparse.Namespace:
    """parse cli flags for ports, browser auto-open, reload, and dry-run check."""
    parser = argparse.ArgumentParser(
        description="Start the FP&A FastAPI backend and React/Vite cockpit together.",
    )
    parser.add_argument("--api-port", type=int, default=8000, help="fastapi port (default: 8000)")
    parser.add_argument("--ui-port", type=int, default=5173, help="vite port (default: 5173)")
    parser.add_argument("--no-browser", action="store_true", help="do not auto-open browser")
    parser.add_argument("--no-reload", action="store_true", help="disable uvicorn auto-reload")
    parser.add_argument(
        "--check",
        action="store_true",
        help="validate interpreters and frontend install without starting servers",
    )
    return parser.parse_args()


def main() -> int:
    """validate environment, launch both local servers, and handle clean shutdown."""
    args = parse_args()
    python_exe = resolve_python()
    npm_exe = resolve_npm()
    node_modules = FRONTEND_DIR / "node_modules"

    if npm_exe is None:
        print("error: npm not found on path. install node.js 18+ and retry.", file=sys.stderr)
        return 1
    if not node_modules.is_dir():
        print(
            "error: frontend/node_modules missing. run 'npm --prefix frontend install' first.",
            file=sys.stderr,
        )
        return 1

    api_url = f"http://127.0.0.1:{args.api_port}/api/metadata"
    ui_url = f"http://localhost:{args.ui_port}"

    if args.check:
        print(f"python : {python_exe}")
        print(f"npm    : {npm_exe}")
        print(f"api    : {api_url}")
        print(f"ui     : {ui_url}")
        print("status : ok")
        return 0

    api_cmd = [
        python_exe,
        "-m",
        "uvicorn",
        "api:app",
        "--host",
        "127.0.0.1",
        "--port",
        str(args.api_port),
    ]
    if not args.no_reload:
        api_cmd.extend(
            [
                "--reload",
                "--reload-include",
                "*.py",
                "--reload-exclude",
                "frontend/*",
                "--reload-exclude",
                "data/*",
            ]
        )

    ui_cmd = [
        npm_exe,
        "--prefix",
        "frontend",
        "run",
        "dev",
        "--",
        "--port",
        str(args.ui_port),
    ]

    print(f"starting fastapi api on http://127.0.0.1:{args.api_port} ...")
    api_proc = subprocess.Popen(api_cmd, cwd=ROOT)
    print(f"starting vite cockpit on {ui_url} ...")
    ui_proc = subprocess.Popen(ui_cmd, cwd=ROOT)

    procs = [api_proc, ui_proc]
    stop_requested = False

    def handle_stop(_signum: int, _frame: object) -> None:
        nonlocal stop_requested
        stop_requested = True

    signal.signal(signal.SIGINT, handle_stop)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, handle_stop)

    try:
        api_ready = wait_for_url(api_url, timeout_sec=20.0)
        ui_ready = wait_for_url(ui_url, timeout_sec=20.0)
        if api_ready and ui_ready:
            print(f"ready: {ui_url} (press ctrl+c to stop both servers)")
            if not args.no_browser:
                webbrowser.open(ui_url)
        else:
            print(
                f"warning: readiness check timed out (api={api_ready}, ui={ui_ready}).",
                file=sys.stderr,
            )

        while not stop_requested:
            if api_proc.poll() is not None or ui_proc.poll() is not None:
                print("a server process exited; shutting down the other.", file=sys.stderr)
                break
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        print("stopping local servers...")
        for proc in procs:
            terminate_tree(proc)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
