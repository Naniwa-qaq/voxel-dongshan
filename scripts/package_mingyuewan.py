"""Rebuild the portable Mingyuewan viewer from the nearview lab. Python 3.9+."""
import base64
import html
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "西山岛_场景"
LAB = APP / "lab"
OUT = ROOT / "明月湾_便携演示"
NAME = "Mingyuewan"


def read(path):
    return path.read_text(encoding="utf-8-sig")


def one(text, pattern, replacement):
    matches = list(re.finditer(pattern, text, re.S))
    if len(matches) != 1:
        raise ValueError(f"Nearview template changed: {pattern}")
    m = matches[0]
    return text[:m.start()] + replacement + text[m.end():]


def inline(code):
    return "<script>\n" + re.sub(r"</script", r"<\\/script", code, flags=re.I) + "\n</script>"


def bundle(source):
    manifest = json.loads(read(LAB / "data/manifest.json"))
    sample = json.loads(read(LAB / "data/mingyuewan.js").strip().removeprefix(
        "window.XSNearviewSample=").removesuffix(";"))
    assert sample["id"] == "mingyuewan"
    sample.pop("existing", None)
    sample["use"] = "明月湾"
    meta = {k: v for k, v in manifest.items() if k not in ("samples", "sources", "configSha256")}
    meta["samples"] = [{"id": sample["id"], "title": sample["title"]}]
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    scripts = []
    for src in re.findall(r'<script src="([^"]+)"></script>', source):
        if src == "data/samples.js":
            code = "window.XSNearviewManifest=" + dump(meta) + ";\nwindow.XSNearviewSample=" + dump(sample) + ";"
        else:
            path = (LAB / src).resolve()
            if APP not in path.parents or path.suffix != ".js":
                raise ValueError(src)
            code = read(path)
        if src == "nearview.js":
            code = one(code, r"  function readSample\(id\) \{.*?\n  \}", """  function readSample(id) {
    const data=window.XSNearviewSample;
    if(data?.id!==id) throw new Error('明月湾数据缺失，请重新获取完整的演示文件。');
    return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(data))));
  }""")
            code = one(code, r"      const link = \$\('existing'\);.*?link.removeAttribute\('href'\);", "")
            code = one(code, r"  if \(initial\) void load\(initial.id\);",
                       "  if (initial) void load(initial.id).finally(()=>document.body.classList.remove('loading'));")
            code = code.replace("    $('error').textContent = message;",
                                "    document.body.classList.remove('loading');\n    $('error').textContent = message;")
        scripts.append(inline(code))
    return "\n".join(scripts)


def main():
    source = read(LAB / "nearview.html")
    controls = re.search(r'<section class="controls".*?</section>', source, re.S)[0]
    controls = one(controls, r'        <label class="sample-label".*?</select>', '        <select id="sample" name="sample" hidden></select>')
    controls = one(controls, r'      <a id="existing".*?</a>\s*<a class="existing".*?</a>', '')
    nav = re.search(r'<nav class="view-tools".*?</nav>', source, re.S)[0]
    nav = nav.replace('>近看<','>石板街<').replace('>斜俯<','>全景<')
    license_text = read(APP / "vendor/THREE-LICENSE.txt")
    street = APP / "qa/nearview/grass/mingyuewan-street.png"
    tokens = {
        "STYLE": read(LAB / "nearview.css"), "NAV": nav, "CONTROLS": controls,
        "LICENSE": html.escape(license_text), "SCRIPTS": bundle(source),
        "POSTER": base64.b64encode(street.read_bytes()).decode("ascii"),
    }
    template = read(Path(__file__).with_name("mingyuewan_demo.html"))
    demo = re.sub(r"@@([A-Z]+)@@", lambda m: tokens[m[1]], template)
    if re.search(r'<script\s+src=|<link\s+rel="stylesheet"|[A-Za-z]:[\\/]+Users[\\/]|file:///', demo, re.I):
        raise ValueError("Unexpected local dependency")
    instructions = """明月湾 · 西山岛体素漫游

解压后双击 index.html。可单独复制这个文件，改名后仍可使用。
离线运行，无需安装或启动服务器。使用开启硬件加速、支持 WebGL 的桌面浏览器。
若只看到静态画面，请从聊天软件保存到本地，用 Chrome 或 Edge 打开。

拖动旋转，滚轮缩放，右键拖动或按方向键平移。点击底部机位可随时回到预设位置。
建议依次看石板街、石桥、门楼、屋顶、庭院和草地。点击右上方的暮色按钮看灯火。
画面设置可检查白模、源轮廓、草花分布等。按 Esc 关闭弹窗或退出全屏。

静态网站可直接使用 index.html 作为入口，需允许内嵌脚本、样式与 data: 图片。
演示范围为明月湾石板街周边约 256 × 256 米。立面、门窗、植被等为风貌推演。
数据来源、改编说明与 Three.js 许可见页面内的“关于明月湾”。转发时请保留署名。
"""
    OUT.mkdir(exist_ok=True)
    files = {"index.html": demo.encode("utf-8"), "README.txt": instructions.encode("utf-8-sig")}
    for name, data in files.items():
        (OUT / name).write_bytes(data)
    archive = OUT.with_suffix(".zip")
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data in files.items():
            z.writestr(f"{NAME}/{name}", data)
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        assert all(z.read(f"{NAME}/{name}") == data for name, data in files.items())
    print(OUT / "index.html", len(files["index.html"]), "bytes")
    print(archive, archive.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
