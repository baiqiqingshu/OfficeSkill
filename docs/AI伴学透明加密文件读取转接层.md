# AI 伴学透明加密文件读取转接层

## 背景

内网透明加密（DLP）下，未加白的 `ai-study.exe` 直接读取知识库文件或 JSON 配置可能只得到密文，本机 Python 读取正常。开发机检查（两个现有知识库约 100 个文件，Python 与非 Python 进程读取比对）未发现加密；按要求仍默认开启。

## 方案

沿用项目看板 `internal/filebridge` 的实现（常驻 Python 子进程、stdin/stdout 逐行 JSON、base64 传内容），复制到 `ai-study-src/` 的 `package main`。

- 默认开启；桥不可用或读取失败回退 `os.ReadFile`。
- `AI_STUDY_FILE_BRIDGE=off|0|false` 关闭；`AI_STUDY_PYTHON` 指定解释器；候选顺序 `python`、`python3`、`py -3`。
- 经桥读取：知识记录（`.md`/`.json`/`.format`/`.records.json`）、服务配置（`catalog.json`、`instance.json`）、`apply` 输入文件、附件图片、写入前的旧内容比对。
- 不经桥：锁文件、内嵌网页与示例数据、标准输入、HTTP 请求体。写入仍由程序完成。
- 新增只读命令 `ai-study.exe --root DIR doctor`：比对直接读取与 Python 读取，输出桥开关、解释器、检查数与不一致（疑似加密）文件，供 Agent 判断是否需要桥。
- 环境变量在后台服务启动时生效，修改后需 `stop` 再 `start`。

## 验证

`go build`/`go vet`；临时库上 `init --demo`、`state`、`search`、`apply`、`doctor`，桥开启、关闭、Python 缺失三种情况结果一致；网页接口读取状态与图片。

## 实施结果

- 实现位于 `ai-study-src/filebridge*.go` 与 `file_bridge.py`；Python 以 `-I` 启动且不显示窗口，`doctor` 每个目录最多检查 200 个文件。
- 已验证：桥开启/关闭的状态与图片结果一致，停服后 Python 子进程退出；用模拟解释器和打乱的库验证了实际使用桥返回的内容；300 字符长路径可读。
- 未验证：真实 DLP 环境。若 Python 同样未加白，`doctor` 不会报告差异。
