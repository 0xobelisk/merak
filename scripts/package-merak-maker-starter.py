import argparse
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

parser = argparse.ArgumentParser(description="Package the public Merak Maker Starter files.")
parser.add_argument("output", type=Path)
args = parser.parse_args()
repo = Path(__file__).resolve().parents[1]
starter = repo / "maker-starter"
files = {
    name: starter / name for name in (
        "README.md", "compose.yaml", "Dockerfile", "package.json", "package-lock.json",
        "market.json", "common.mjs", "maker.mjs", "server.mjs", "launch.mjs",
        ".agents/skills/merak-maker/SKILL.md",
    )
}
files["quote-protocol.mjs"] = repo / "scripts" / "merak-hk-maker-quotes.mjs"
args.output.parent.mkdir(parents=True, exist_ok=True)
with ZipFile(args.output, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for name, source in sorted(files.items()):
        member = ZipInfo("merak-maker-starter/" + name, date_time=(1980, 1, 1, 0, 0, 0))
        member.compress_type = ZIP_DEFLATED
        member.external_attr = 0o644 << 16
        archive.writestr(member, source.read_bytes())
print(args.output)
