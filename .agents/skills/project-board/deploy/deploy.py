"""通过本机 OpenSSH 向内网 Docker 主机发布单个看板。"""
import argparse
import http.client
import io
import ipaddress
import json
from pathlib import Path
import re
import subprocess
import tarfile
import time


PROGRAM = Path(__file__).resolve().parents[1] / "bin/project_board_linux_amd64"
ALLOW = {
    "datasets": {".json"},
    "pages": {".json"},
    "components": {".js"},
    "assets": {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico"},
}
DOCKERFILE = b"""FROM scratch
COPY project_board /project_board
COPY board/ /board/
EXPOSE 8080
ENTRYPOINT ["/project_board","serve","--dir","/board","--data","/data","--port","8080"]
"""

# Docker build 独占 SSH 标准输入；其他命令不能消费构建流。
REMOTE = r"""
set -eu
name=pb-BOARD_ID
label=project-board.id
arch=$(docker version --format '{{.Server.Os}}/{{.Server.Arch}}')
[ "$arch" = linux/amd64 ] || { echo "Expected linux/amd64" >&2; exit 1; }
existing=$(docker ps -aq --filter "name=^/${name}$")
if [ -n "$existing" ]; then
    owner=$(docker inspect -f '{{ index .Config.Labels "project-board.id" }}' "$existing")
    [ "$owner" = BOARD_ID ] || { echo "Unmanaged container" >&2; exit 1; }
fi
docker build --network=none --pull=false -t "$name:local" -
docker volume create --name "$name-data"
if [ -n "$existing" ]; then
    docker stop "$existing"
    docker rm "$existing"
fi
docker run -d --pull=never --restart=unless-stopped --name "$name" \
    --label "$label=BOARD_ID" --cap-drop=ALL --security-opt=no-new-privileges \
    --tmpfs /tmp:rw,nosuid,nodev,noexec,mode=1777 \
    --mount "type=volume,src=$name-data,dst=/data" \
    -p HOST_IP:HOST_PORT:8080 "$name:local"
"""


def check_path(path):
    if path.is_symlink() or path.is_junction():
        raise ValueError(f"不允许链接或联接点：{path}")
    if path.is_file() and path.stat().st_nlink != 1:
        raise ValueError(f"不允许硬链接：{path}")


def files(base, extensions, recursive):
    for path in sorted(base.iterdir()):
        if path.name.startswith((".", "~")) or "\\" in path.name:
            continue
        check_path(path)
        if recursive and path.is_dir():
            yield from files(path, extensions, True)
        elif path.is_file() and path.suffix.lower() in extensions:
            yield path


def selected(root, seed):
    rules = dict(ALLOW)
    if seed:
        rules["seed"] = {".csv", ".json", ".xlsx"}
    for folder, extensions in rules.items():
        base = root / folder
        check_path(base)
        if base.exists():
            yield from files(base, extensions, folder == "assets")


def check_config(pairs):
    # 在转成字典前逐项检查，避免重复键覆盖掉仍留在上传原文中的令牌。
    for key, value in pairs:
        if key.casefold() == "accesstoken" and value not in ("", None):
            raise ValueError("board.json 含非空 accessToken，拒绝上传。请使用不含令牌的部署副本。")
    return dict(pairs)


def package(root, seed):
    check_path(root)
    config = root / "board.json"
    check_path(config)
    data = config.read_bytes()
    board_id = json.loads(data, object_pairs_hook=check_config)["boardId"]
    if not isinstance(board_id, str) or not re.fullmatch("[a-z0-9][a-z0-9_-]{0,59}", board_id):
        raise ValueError("boardId 仅允许小写字母、数字、_、-，首位为字母或数字，最长 60")
    check_path(PROGRAM)
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as archive:
        def add(name, content, mode=0o644):
            print(name)
            info = tarfile.TarInfo(name)
            info.size = len(content)
            info.mode = mode
            archive.addfile(info, io.BytesIO(content))

        add("Dockerfile", DOCKERFILE)
        add("project_board", PROGRAM.read_bytes(), 0o755)
        add("board/board.json", data)
        for path in selected(root, seed):
            add("board/" + path.relative_to(root).as_posix(), path.read_bytes())
    return board_id, buf.getvalue()


def health(host, port):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        conn = http.client.HTTPConnection(host, port, timeout=3)
        try:
            conn.request("GET", "/")
            if conn.getresponse().status == 200:
                print(f"健康检查通过：http://{host}:{port}/")
                return
        except (OSError, http.client.HTTPException):
            pass
        finally:
            conn.close()
        time.sleep(1)
    raise SystemExit("首页未返回 HTTP 200，请核对端口、防火墙和容器日志；未自动回滚。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dir", required=True, type=Path)
    parser.add_argument("--ip", required=True, type=ipaddress.IPv4Address)
    parser.add_argument("--user", required=True)
    parser.add_argument("--ssh-port", type=int, default=22)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--include-seed", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch("[a-zA-Z_][a-zA-Z0-9_.-]{0,63}", args.user):
        parser.error("SSH 账户格式不合法")
    if not all(1 <= n <= 65535 for n in (args.ssh_port, args.port)):
        parser.error("端口必须在 1–65535 之间")
    host = str(args.ip)
    board_id, context = package(args.dir, args.include_seed)
    print(f"目标 {args.user}@{host}:{args.ssh_port}，将创建或替换 pb-{board_id}，发布端口 {args.port}")
    if input("已审查上述文件和目标？输入 yes 继续：") != "yes":
        raise SystemExit("已取消")
    script = REMOTE.replace("BOARD_ID", board_id).replace("HOST_IP", host).replace("HOST_PORT", str(args.port))
    subprocess.run([
        "ssh", "-T", "-p", str(args.ssh_port), "-l", args.user,
        "-o", "StrictHostKeyChecking=ask", "-o", "PreferredAuthentications=password",
        "-o", "ForwardAgent=no", "-o", "ClearAllForwardings=yes",
        "-o", "ConnectTimeout=15", host, script,
    ], input=context, check=True)
    health(host, args.port)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as exc:
        raise SystemExit(f"SSH 或 Docker 失败，退出码 {exc.returncode}") from None
    except (OSError, ValueError, KeyError) as exc:
        raise SystemExit(str(exc)) from None
