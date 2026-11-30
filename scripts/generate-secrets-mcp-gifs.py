"""Draw the DryLake scan, seal, and timer clips for the public site."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "public" / "marketplace" / "extension" / "media"
WIDTH = 1120
HEIGHT = 630


def font(size: int, bold: bool = False):
    candidates = [
        Path("C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf"),
        Path("C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf"),
    ]
    for candidate in candidates:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size)
    return ImageFont.load_default()


FONT_XS = font(18)
FONT_SM = font(22)
FONT_MD = font(28, True)
FONT_LG = font(42, True)
FONT_MONO = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 20) if Path("C:/Windows/Fonts/consola.ttf").exists() else FONT_SM


def lerp(a: int, b: int, t: float) -> int:
    return int(a + (b - a) * t)


def canvas():
    img = Image.new("RGB", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(img)
    for y in range(HEIGHT):
        t = y / HEIGHT
        draw.line([(0, y), (WIDTH, y)], fill=(lerp(5, 13, t), lerp(12, 25, t), lerp(11, 21, t)))
    draw.ellipse((-220, -180, 420, 360), fill=(11, 83, 66))
    draw.ellipse((760, 360, 1320, 780), fill=(18, 42, 72))
    return img, draw


def rounded(draw, box, radius=18, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def text(draw, xy, value, fill=(235, 245, 240), fnt=FONT_SM):
    draw.text(xy, value, fill=fill, font=fnt)


def chrome(draw, eyebrow: str):
    rounded(draw, (48, 36, WIDTH - 48, 96), 20, fill=(9, 16, 15), outline=(39, 59, 53))
    text(draw, (74, 54), "DryLake", (225, 244, 236), FONT_MD)
    rounded(draw, (250, 50, 470, 84), 14, fill=(18, 42, 36), outline=(52, 211, 153))
    text(draw, (270, 56), eyebrow, (167, 243, 208), FONT_XS)


def save_gif(frames: list[Image.Image], name: str):
    MEDIA.mkdir(parents=True, exist_ok=True)
    out = MEDIA / name
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=420, loop=0, optimize=True)
    print(f"Wrote {out} ({out.stat().st_size} bytes, {len(frames)} frames)")


def scan_frame(step: int):
    img, draw = canvas()
    chrome(draw, "Local scan")
    text(draw, (74, 124), "Secrets and MCP", (240, 249, 245), FONT_LG)
    text(draw, (76, 182), "Names and paths stay on the report. Values stay off it.", (176, 196, 187), FONT_SM)
    cards = [("MCP servers", "3"), ("Secret references", "2"), ("High-impact paths", "1"), ("Findings", "4")]
    for index, (label, value) in enumerate(cards):
        x = 74 + index * 250
        rounded(draw, (x, 230, x + 230, 318), 16, fill=(9, 16, 15), outline=(42, 63, 57))
        text(draw, (x + 18, 246), label, (147, 168, 159), FONT_XS)
        text(draw, (x + 18, 272), value if step > index else "...", (52, 211, 153), FONT_MD)
    rows = [
        ("HIGH", "toolGateway", ".cursor/mcp.json  unpinned", (251, 146, 60)),
        ("HIGH", "OPENAI_API_KEY", ".env:4  name only", (251, 146, 60)),
        ("MED", "broad tool access", "mcp server can read the workspace", (253, 224, 71)),
    ]
    for index, (severity, title, detail, color) in enumerate(rows):
        if index > step - 1:
            continue
        y = 346 + index * 72
        rounded(draw, (74, y, WIDTH - 74, y + 60), 14, fill=(12, 20, 18), outline=(44, 66, 60))
        rounded(draw, (92, y + 16, 168, y + 44), 10, fill=color)
        text(draw, (104, y + 17), severity, (7, 11, 10), FONT_XS)
        text(draw, (188, y + 8), title, (232, 245, 239), FONT_SM)
        text(draw, (188, y + 32), detail, (151, 169, 160), FONT_XS)
    return img


def seal_frame(step: int):
    img, draw = canvas()
    chrome(draw, "AES-256-GCM")
    text(draw, (74, 124), "Seal the value", (240, 249, 245), FONT_LG)
    text(draw, (76, 182), "The file keeps a placeholder. RSA is not used.", (176, 196, 187), FONT_SM)
    rounded(draw, (74, 236, WIDTH - 74, 430), 18, fill=(9, 16, 15), outline=(58, 83, 75), width=2)
    text(draw, (100, 258), "Before", (251, 146, 60), FONT_XS)
    text(draw, (100, 292), "OPENAI_API_KEY=********", (244, 207, 177), FONT_MONO)
    text(draw, (100, 340), "After" if step > 0 else "Sealing on this machine", (52, 211, 153) if step > 0 else (176, 196, 187), FONT_XS)
    if step > 0:
        text(draw, (100, 372), "OPENAI_API_KEY=${drylake:OPENAI_API_KEY}", (213, 239, 229), FONT_MONO)
    if step > 1:
        rounded(draw, (74, 460, 760, 560), 16, fill=(12, 20, 18), outline=(52, 211, 153))
        text(draw, (98, 482), "Seal OPENAI_API_KEY in .env?", (232, 245, 239), FONT_SM)
        text(draw, (98, 516), "The value stays outside the project.", (151, 169, 160), FONT_XS)
        rounded(draw, (790, 486, 980, 534), 14, fill=(52, 211, 153))
        text(draw, (848, 496), "Seal", (5, 12, 10), FONT_SM)
    return img


def timer_frame(step: int):
    img, draw = canvas()
    chrome(draw, "Your Claude or Codex")
    text(draw, (74, 124), "Scheduled audit", (240, 249, 245), FONT_LG)
    text(draw, (76, 182), "The timer sends the redacted brief. It does not send file contents.", (176, 196, 187), FONT_SM)
    choices = ["Off", "5m", "10m", "30m", "1h"]
    for index, label in enumerate(choices):
        x = 74 + index * 150
        selected = label == "1h"
        rounded(draw, (x, 236, x + 130, 286), 14, fill=(52, 211, 153) if selected else (12, 20, 18), outline=(58, 91, 80))
        text(draw, (x + 36, 250), label, (6, 16, 13) if selected else (210, 226, 218), FONT_SM)
    rounded(draw, (74, 320, WIDTH - 74, 520), 18, fill=(9, 16, 15), outline=(58, 83, 75))
    lines = [
        "Score 62/100 (Operator).",
        "MCP: toolGateway at .cursor/mcp.json (unpinned)",
        "Secret name: OPENAI_API_KEY at .env:4",
        "Secret values are not included.",
    ]
    for index, line in enumerate(lines):
        if index > step:
            break
        text(draw, (100, 348 + index * 36), line, (213, 239, 229), FONT_MONO)
    if step >= 3:
        text(draw, (100, 548), "Asked Claude to review this brief.", (167, 243, 208), FONT_SM)
    return img


def agent_frame(step: int):
    img, draw = canvas()
    chrome(draw, "Agent ID  $40")
    text(draw, (74, 124), "Name every agent", (240, 249, 245), FONT_LG)
    text(draw, (76, 182), "Each MCP server has an owner. High-risk waits for approval.", (176, 196, 187), FONT_SM)
    rows = [
        ("toolGateway", "Unassigned", ".cursor/mcp.json", "Needs approval"),
        ("docs", "You", ".vscode/mcp.json", "Owned"),
        ("localTools", "You", "Approved", "Approved"),
    ]
    for index, (name, owner, path, status) in enumerate(rows):
        if index > step:
            break
        y = 240 + index * 100
        rounded(draw, (74, y, WIDTH - 74, y + 84), 16, fill=(9, 16, 15), outline=(58, 83, 75))
        text(draw, (98, y + 14), name, (232, 245, 239), FONT_MD)
        text(draw, (98, y + 48), f"{owner}  ·  {path}", (176, 196, 187), FONT_SM)
        label = "Approve" if status == "Needs approval" and step < 3 else status
        color = (251, 146, 60) if label == "Approve" else (52, 211, 153)
        rounded(draw, (860, y + 22, 1030, y + 62), 12, fill=color)
        text(draw, (884, y + 30), label, (8, 16, 13), FONT_SM)
    return img


def main():
    save_gif([scan_frame(step) for step in range(5)], "guard-security.gif")
    save_gif([seal_frame(step) for step in range(4)], "guard-paid-features.gif")
    save_gif([timer_frame(step) for step in range(5)], "agent-control.gif")
    save_gif([agent_frame(step) for step in range(4)], "agent-id.gif")


if __name__ == "__main__":
    main()
