import asyncio
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DEMO_DIR = Path(__file__).resolve().parent
FRAMES_DIR = DEMO_DIR / "frames"
AUDIO_DIR = DEMO_DIR / "audio"
OUTPUT_MP4 = DEMO_DIR / "veriguard_ccd_demo_1080p.mp4"
PORT = 18787
BASE_URL = f"http://127.0.0.1:{PORT}"

FONT_BOLD = "C:/Windows/Fonts/segoeuib.ttf"
FONT_REG = "C:/Windows/Fonts/segoeui.ttf"
FONT_MONO = "C:/Windows/Fonts/consola.ttf"


def get_font(path: str, size: int):
    if os.path.exists(path):
        return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_intro_card(path: Path):
    w, h = 1920, 1080
    img = Image.new("RGB", (w, h), (7, 13, 24))
    d = ImageDraw.Draw(img)

    # Subtle grid & gradient glow accents
    for x in range(0, w, 80):
        d.line([(x, 0), (x, h)], fill=(15, 25, 42), width=1)
    for y in range(0, h, 80):
        d.line([(0, y), (w, y)], fill=(15, 25, 42), width=1)

    d.rounded_rectangle([90, 90, w - 90, h - 90], radius=28, fill=(11, 20, 36), outline=(28, 72, 112), width=3)

    # Pill badge
    d.rounded_rectangle([160, 165, 810, 225], radius=30, fill=(14, 52, 74), outline=(34, 211, 238), width=2)
    d.text((195, 179), "CONCORDIUM TRUSTED AGENTS HACKATHON 2026", font=get_font(FONT_BOLD, 22), fill=(103, 232, 249))

    d.text((160, 275), "VeriGuard CCD", font=get_font(FONT_BOLD, 96), fill=(248, 250, 252))
    d.text(
        (160, 398),
        "Zero-Knowledge Identity, CIS-8004 Reputation & Sponsored x402",
        font=get_font(FONT_BOLD, 38),
        fill=(56, 189, 248),
    )
    d.text(
        (160, 452),
        "Payment Gateway for Autonomous AI Agents on Concordium",
        font=get_font(FONT_REG, 34),
        fill=(203, 213, 225),
    )

    pillars = [
        ("1. Concordium Web3 ID ZKP", "Verify age >= 18 & sanctioned jurisdiction exclusion via Pedersen commitment without storing PII."),
        ("2. CIS-8004 Agent Registry", "On-chain identity & verifiable SHA-256 agent manifests with ERC-8004 interoperability."),
        ("3. Gasless x402 + Guardrails", "HTTP 402 sponsored PLT/CCD micro-payments with replay protection & spend caps."),
        ("4. MCP + A2A Native", "JSON-RPC 2.0 MCP tools & /.well-known/agent.json discovery for external AI agents."),
    ]
    bx, by = 160, 560
    bw, bh = 760, 145
    for idx, (title, desc) in enumerate(pillars):
        col = idx % 2
        row = idx // 2
        x0 = bx + col * (bw + 40)
        y0 = by + row * (bh + 28)
        d.rounded_rectangle([x0, y0, x0 + bw, y0 + bh], radius=18, fill=(15, 29, 50), outline=(41, 82, 128), width=2)
        d.text((x0 + 28, y0 + 24), title, font=get_font(FONT_BOLD, 26), fill=(125, 211, 252))
        d.text((x0 + 28, y0 + 68), desc[:62], font=get_font(FONT_REG, 21), fill=(226, 232, 240))
        if len(desc) > 62:
            d.text((x0 + 28, y0 + 96), desc[62:], font=get_font(FONT_REG, 21), fill=(226, 232, 240))

    d.text(
        (160, 930),
        "Live Demo: https://briantrivo.github.io/veriguard-ccd-agent/   |   Zero-Dependency Node.js ESM",
        font=get_font(FONT_MONO, 22),
        fill=(148, 163, 184),
    )
    img.save(path)


def draw_outro_card(path: Path):
    w, h = 1920, 1080
    img = Image.new("RGB", (w, h), (7, 13, 24))
    d = ImageDraw.Draw(img)

    d.rounded_rectangle([90, 90, w - 90, h - 90], radius=28, fill=(11, 20, 36), outline=(34, 197, 94), width=3)
    d.rounded_rectangle([160, 160, 620, 220], radius=30, fill=(14, 64, 46), outline=(74, 222, 128), width=2)
    d.text((195, 174), "VERIFIED & MAINNET READY", font=get_font(FONT_BOLD, 22), fill=(134, 239, 172))

    d.text((160, 260), "Ready for Production on Concordium", font=get_font(FONT_BOLD, 68), fill=(248, 250, 252))

    boxes = [
        ("Live Testnet Telemetry", "Queries wallet-proxy.testnet.concordium.com & gRPC live block heights in real time."),
        ("Security & Policy Controls", "Replay nonce cache (409), revocation checks (403), and per-tx/daily spend caps."),
        ("Verification Suite", "10/10 Node automated unit tests passing cleanly with zero external runtime deps."),
        ("Mainnet Migration Path", "Swap Testnet verifier & sponsored gas relayer to Concordium Mainnet smart contracts."),
    ]
    bx, by = 160, 410
    bw, bh = 760, 165
    for idx, (title, desc) in enumerate(boxes):
        col = idx % 2
        row = idx // 2
        x0 = bx + col * (bw + 40)
        y0 = by + row * (bh + 32)
        d.rounded_rectangle([x0, y0, x0 + bw, y0 + bh], radius=18, fill=(15, 29, 50), outline=(52, 110, 88), width=2)
        d.text((x0 + 28, y0 + 26), title, font=get_font(FONT_BOLD, 28), fill=(134, 239, 172))
        d.text((x0 + 28, y0 + 76), desc[:56], font=get_font(FONT_REG, 22), fill=(226, 232, 240))
        if len(desc) > 56:
            d.text((x0 + 28, y0 + 108), desc[56:], font=get_font(FONT_REG, 22), fill=(226, 232, 240))

    d.rounded_rectangle([160, 825, w - 160, 935], radius=18, fill=(16, 36, 62), outline=(56, 189, 248), width=2)
    d.text((195, 848), "GitHub Repo:   https://github.com/briantrivo/veriguard-ccd-agent", font=get_font(FONT_MONO, 25), fill=(186, 230, 253))
    d.text((195, 888), "Interactive UI: https://briantrivo.github.io/veriguard-ccd-agent/", font=get_font(FONT_MONO, 25), fill=(125, 211, 252))
    img.save(path)


def capture_live_screenshots():
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    draw_intro_card(FRAMES_DIR / "00_intro.png")
    draw_outro_card(FRAMES_DIR / "05_outro.png")

    env = os.environ.copy()
    env["PORT"] = str(PORT)
    print("  -> launching local node server...", flush=True)
    server = subprocess.Popen(
        ["node", "src/server.mjs"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        # Wait for local server
        for _ in range(40):
            if server.poll() is not None:
                raise RuntimeError(f"Local VeriGuard server exited early with code {server.returncode}")
            try:
                with opener.open(f"{BASE_URL}/api/health", timeout=2) as resp:
                    if resp.status == 200:
                        break
            except Exception:
                time.sleep(0.25)
        else:
            raise RuntimeError(f"Local VeriGuard server failed to start on port {PORT}")
        print("  -> server ready, launching Playwright...", flush=True)

        with sync_playwright() as p:
            browser = None
            for channel in ("msedge", "chrome", None):
                try:
                    kwargs = {"headless": True, "timeout": 15000}
                    if channel:
                        kwargs["channel"] = channel
                    print(f"  -> trying browser channel={channel}", flush=True)
                    browser = p.chromium.launch(**kwargs)
                    break
                except Exception as exc:
                    print(f"  -> channel={channel} failed: {exc}", flush=True)
                    continue
            if browser is None:
                raise RuntimeError("No Chromium/Chrome/Edge browser available for Playwright")

            page = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1.5)
            page.set_default_timeout(15000)
            print("  -> loading URL...", flush=True)
            page.goto(BASE_URL, wait_until="domcontentloaded")
            page.wait_for_timeout(1800)

            # 01: Live Testnet + Web3 ID ZKP Verification
            print("  -> capturing 01_zkp_testnet...", flush=True)
            page.evaluate("runRefreshTestnet(); runZkpVerify();")
            page.wait_for_timeout(1800)
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=str(FRAMES_DIR / "01_zkp_testnet.png"))

            # 02: CIS-8004 Agent Registry
            print("  -> capturing 02_cis8004_registry...", flush=True)
            page.evaluate("runRegisterOrResolve();")
            page.wait_for_timeout(1000)
            page.locator("#outRegistry").scroll_into_view_if_needed()
            page.wait_for_timeout(400)
            page.screenshot(path=str(FRAMES_DIR / "02_cis8004_registry.png"))

            # 03: Sponsored x402 Gateway (Challenge + Paid Settlement)
            print("  -> capturing 03_x402_gateway...", flush=True)
            page.evaluate("runX402Challenge();")
            page.wait_for_timeout(600)
            page.evaluate("runX402Paid(25000, false);")
            page.wait_for_timeout(1000)
            page.locator("#outX402").scroll_into_view_if_needed()
            page.wait_for_timeout(400)
            page.screenshot(path=str(FRAMES_DIR / "03_x402_gateway.png"))

            # 04: MCP Server & A2A Agent Card Discovery
            print("  -> capturing 04_mcp_a2a...", flush=True)
            page.evaluate("switchTab('mcp', document.querySelectorAll('.tab-btn')[1]);")
            page.wait_for_timeout(400)
            page.evaluate("runMcpCall(); runA2AInspect();")
            page.wait_for_timeout(1000)
            page.evaluate("window.scrollTo(0, 0)")
            page.screenshot(path=str(FRAMES_DIR / "04_mcp_a2a.png"))

            browser.close()
            print("  -> browser closed", flush=True)
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


SCENES = [
    (
        "00_intro.png",
        "Welcome to VeriGuard CCD, built for the Concordium Trusted Agents Hackathon. "
        "Autonomous AI agents need verifiable identity, compliant access, and gasless micro-payments without leaking private data.",
    ),
    (
        "01_zkp_testnet.png",
        "In the live console, VeriGuard CCD reads live block metrics directly from Concordium Testnet and verifies a Web3 ID zero-knowledge proof, "
        "confirming jurisdiction and operator criteria via cryptographic commitments with zero personal data stored.",
    ),
    (
        "02_cis8004_registry.png",
        "Next, the CIS-8004 registry binds each autonomous agent to an on-chain identity record with SHA-256 manifest integrity "
        "and ERC-8004 compatible metadata for cross-ecosystem discovery.",
    ),
    (
        "03_x402_gateway.png",
        "Here, our x402 gateway issues a sponsored micro-payment challenge, settles the request gaslessly for verified agents, "
        "updates on-chain reputation, and blocks replay nonces or over-budget spends automatically.",
    ),
    (
        "04_mcp_a2a.png",
        "For seamless agent integration, VeriGuard exposes a JSON-RPC 2.0 Model Context Protocol server alongside an A2A discovery manifest "
        "at dot well-known slash agent dot json.",
    ),
    (
        "05_outro.png",
        "VeriGuard CCD ships with zero runtime dependencies, passes all ten automated verification tests, "
        "and is live today on GitHub Pages. Thank you for watching.",
    ),
]


async def synth_audio():
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    for idx, (_, script_text) in enumerate(SCENES):
        mp3_path = AUDIO_DIR / f"scene_{idx:02d}.mp3"
        comm = edge_tts.Communicate(script_text, "en-US-AndrewNeural", rate="+5%")
        await comm.save(str(mp3_path))


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def render_video():
    seg_files = []
    for idx, (img_name, _) in enumerate(SCENES):
        img_path = FRAMES_DIR / img_name
        mp3_path = AUDIO_DIR / f"scene_{idx:02d}.mp3"
        seg_path = FRAMES_DIR / f"seg_{idx:02d}.mp4"
        dur = ffprobe_duration(mp3_path) + 0.55

        cmd = [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-i",
            str(img_path),
            "-i",
            str(mp3_path),
            "-t",
            f"{dur:.2f}",
            "-vf",
            "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p",
            "-c:v",
            "libx264",
            "-tune",
            "stillimage",
            "-r",
            "30",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
            str(seg_path),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        seg_files.append(seg_path)

    concat_list = FRAMES_DIR / "concat.txt"
    concat_list.write_text("\n".join(f"file '{p.as_posix()}'" for p in seg_files), encoding="utf-8")

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-movflags",
            "+faststart",
            str(OUTPUT_MP4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


if __name__ == "__main__":
    print("[1/3] Capturing live UI screenshots + title/outro cards...")
    capture_live_screenshots()
    print("[2/3] Synthesizing AI narration (en-US-AndrewNeural)...")
    asyncio.run(synth_audio())
    print("[3/3] Rendering 1080p MP4 with ffmpeg...")
    render_video()
    total_dur = ffprobe_duration(OUTPUT_MP4)
    size_mb = OUTPUT_MP4.stat().st_size / (1024 * 1024)
    print(f"DONE: {OUTPUT_MP4} | duration={total_dur:.2f}s | size={size_mb:.2f} MB")
