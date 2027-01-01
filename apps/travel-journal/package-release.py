"""Create a data-free archive. Run in the project folder, then node release-test.cjs <extracted path>."""
import hashlib
import re
import tempfile
import zipfile
from pathlib import Path
base = Path(__file__).resolve().parent
version = (base / "VERSION").read_text(encoding="utf-8").strip()
if not re.fullmatch(r"[0-9]+[.][0-9]+[.][0-9]+", version):
    raise ValueError("Invalid VERSION")
archive = base / f"xinglvji-v{version}.zip"
files = ["Dockerfile", ".dockerignore", "env.example", "compose.yaml", "compose.build.yaml", "VERSION", "DEPLOY.md"]
fixed_files = len(files)
for line in (base / "Dockerfile").read_text(encoding="utf-8").splitlines():
    if line.startswith("COPY "):
        files.extend(line.split()[1:-1])
for name in files[fixed_files:]:
    if not re.fullmatch(r"(?:[a-z]+[.](?:js|cjs|css)|vendor/(?:qrcode.js|atlas.json|china-map-LICENSE)|favicon[.](?:ico|svg)|art.svg|journey.webp|cities.jpg|icons.json|template.html|app.webmanifest|icon-(?:192|512).png|lucide-LICENSE.txt)",name):
        raise ValueError(name)
    if (base/name).resolve() != base/name:
        raise ValueError(name)
(base/".source").mkdir(exist_ok=True)
target = Path(tempfile.mkdtemp(dir=base/".source",prefix="release-"))
with zipfile.ZipFile(archive,"w",zipfile.ZIP_DEFLATED) as z:
    for name in files:
        z.write(base/name,name)
with zipfile.ZipFile(archive) as z:
    assert not z.testzip() and z.namelist() == files
    z.extractall(target)
print(len(files),archive.stat().st_size,hashlib.sha256(archive.read_bytes()).hexdigest())
print(target.relative_to(base))
