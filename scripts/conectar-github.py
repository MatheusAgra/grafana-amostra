"""Conecta a instalação local ao CITi-UFPE sem passar o token por argumentos."""
import getpass
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
ORG = "CITi-UFPE"
FORM = ("https://github.com/settings/personal-access-tokens/new?"
        "name=CITi%20Infra%20Monitoramento&target_name=CITi-UFPE&expires_in=90"
        "&actions=read&administration=read&contents=read&deployments=read&metadata=read")


def validate(token):
    if not re.fullmatch(r"github_pat_[A-Za-z0-9_]+", token):
        raise SystemExit("Use um token fine-grained. A configuração foi preservada.")
    url = f"https://api.github.com/orgs/{ORG}/repos?type=private&per_page=100"
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + token,
                                               "Accept": "application/vnd.github+json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            repos = json.load(response)
    except (OSError, ValueError):
        raise SystemExit("Falha ao validar o acesso ao GitHub. A configuração foi preservada.") from None
    if not any(r.get("private") and not r.get("archived") for r in repos):
        raise SystemExit("Nenhum projeto privado ativo acessível. Confira a seleção e a aprovação do CITi. A configuração foi preservada.")


def replace_env(content):
    with tempfile.NamedTemporaryFile(mode="w", dir=ROOT, prefix=".env.", delete=False) as f:
        f.write(content)
    os.replace(f.name, ENV)


def main():
    os.chdir(ROOT)
    original = ENV.read_text()
    if "--janela" in sys.argv:
        subprocess.Popen(["xdg-open", FORM], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        result = subprocess.run(["zenity", "--password", "--title=CITi Infra · Cole o token de leitura do CITi-UFPE"],capture_output=True,text=True)
        if result.returncode:
            raise SystemExit("Cancelado. Nenhuma alteração feita.")
        token = result.stdout.strip()
    else:
        print("Crie um token de leitura e selecione os projetos privados desejados.\n" + FORM)
        if not sys.stdin.isatty():
            raise SystemExit("Execute em um terminal interativo.")
        token = getpass.getpass("Token de leitura (oculto): ").strip()
    validate(token)
    values = dict(MODE="github", GITHUB_TOKEN=token, GITHUB_ORG=ORG)
    if "MODE=demo" in original.splitlines():
        values.update(REPO_TOPIC="", REPO_ALLOWLIST="")
    updated = original
    for key, value in values.items():
        updated, count = re.subn(r"^" + key + r"=.*$", key + "=" + value, updated, flags=re.M)
        if not count:
            updated += "\n" + key + "=" + value + "\n"
    if ENV.read_text() != original:
        raise SystemExit("O .env mudou durante a conexão. Execute novamente.")
    replace_env(updated)
    cmd = ["docker", "compose", "up", "-d", "--force-recreate", "collector"]
    try:
        subprocess.run(cmd, check=True)
    except (OSError, subprocess.CalledProcessError):
        replace_env(original)
        raise SystemExit("Falha ao iniciar o coletor. Arquivo .env restaurado.") from None
    print("Acesso privado ao CITi-UFPE confirmado. Abra Repositórios como admin e salve sua seleção.")


if __name__ == "__main__":
    main()
