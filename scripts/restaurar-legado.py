"""Restaurar solo en una carpeta nueva. Nunca importar en la base activa."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import tarfile


def require(condition):
    if not condition:
        raise ValueError("Inventario incompleto, dañado o inesperado")


def restore(source, dest):
    dest.mkdir(mode=0o700, exist_ok=False)
    try:
        with tarfile.open(source, "r:") as archive:
            members = {}
            for entry in archive:
                if entry.isdir() and entry.name in (".", "./"):
                    continue
                name = entry.name.removeprefix("./")
                require(entry.isfile() and name not in members and
                        re.fullmatch(r"inventario\.json|original-[0-9]+\.[a-z0-9]+", name))
                members[name] = entry
            raw = archive.extractfile(members.pop("inventario.json")).read()
            document = json.loads(raw)
            require(document["format"] == "origins-legacy-1" and document["items"])
            listed = [file["file"] for file in document["files"]]
            referenced = [item["file"] for item in document["items"]]
            referenced.extend(turn["file"] for item in document["items"] for turn in item["turns"])
            require(sorted(listed) == sorted(members) == sorted(referenced))
            for file in document["files"]:
                name = file["file"]
                member = members[name]
                require(member.size == file["bytes"] and member.size > 0)
                with archive.extractfile(member) as reader, (dest / name).open("xb") as writer:
                    shutil.copyfileobj(reader, writer)
                checksum = hashlib.sha256()
                with (dest / name).open("rb") as reader:
                    for part in iter(lambda: reader.read(1024 * 1024), b""):
                        checksum.update(part)
                require(checksum.hexdigest() == file["sha256"])
            (dest / "inventario.json").write_bytes(raw)
            return hashlib.sha256(raw).hexdigest()
    except BaseException:
        shutil.rmtree(dest)
        raise


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archivo", type=Path)
    cli.add_argument("destino", type=Path)
    args = cli.parse_args()
    print(restore(args.archivo, args.destino))
