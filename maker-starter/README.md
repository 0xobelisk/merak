# Merak Maker Starter · 香港测试网

用自己的 Sui 测试网钱包和金库接入 Merak 的 SUI → MERAKQA 询价。

## 启动报价服务

解压并进入 `merak-maker-starter` 目录。有 Node.js 22 和 npm 时，运行一条命令。

~~~sh
node launch.mjs
~~~

启动程序会安装锁定的依赖并在当前终端运行报价服务。保持终端运行，另开终端执行后面的命令。报价密钥和金库绑定保存在 `.maker-data`。

也可以用 Docker Compose 启动。

~~~sh
docker compose up --build -d --wait
~~~

下文以 `node maker.mjs` 为例。使用 Docker 时，把同一条命令加到 `docker compose exec -T maker` 后面运行。

首次启动后，`/health` 显示 `awaiting_vault`。默认监听本机 `127.0.0.1:8787`，每 MIST 报 12 单位 MERAKQA。可以在 Compose 的 `.env` 中用 `MERAK_MAKER_PORT` 和 `MERAK_UNITS_PER_MIST` 修改端口和测试报率，再运行启动命令。

~~~sh
node maker.mjs identity
~~~

报价密钥生成在 Docker 的 `maker-data` 卷中。备份时保护这个卷。普通重启保留它，`docker compose down -v` 会删除它。资产钱包和签名操作留在做市商自己的钱包里。

## 用自己的钱包开金库

准备一个 Sui **Testnet** 钱包。向 Merak 测试联系人领取 MERAKQA，另准备测试 SUI 作 Gas。下面例子预留 200 单位 MERAKQA。

~~~sh
node maker.mjs prepare-vault <完整Sui地址> 200
~~~

这条命令返回公开的交易摘要、报价公钥和待签名的 Base64 交易。使用持有该地址的 Sui CLI keystore，在钱包所在设备审阅并签名。用已有 keystore 的签名地址。

~~~sh
sui keytool decode-or-verify-tx --tx-bytes '<transaction>'
sui keytool sign --address <完整Sui地址> --data '<transaction>' --json
~~~

从签名结果复制 `suiSignature`，将签名作为 JSON 输入。该命令只接受已准备的开金库交易并等待测试网确认。

~~~sh
echo '{"signature":"<suiSignature>"}' | node maker.mjs submit-vault
~~~

若钱包已经广播过同一笔交易，执行 `node maker.mjs bind-vault <交易摘要>` 恢复绑定。成功后 `/health` 显示 `ready`。`/identity` 给出公钥、金库、收款地址和开金库交易摘要。

## 连到 Merak

用自己的 HTTPS 域名或受管入口把 `/quote` 路由到服务器上的 `127.0.0.1:8787`，并放行 GET `/health` 和 GET `/identity` 供查询。私钥和容器管理端口留在服务器。

把 **HTTPS 报价 URL（以 /quote 结尾）、quoteKey、vault、maker** 交给 Merak 测试联系人。Merak 核对链上金库并把新做市商加入名单后，使用邀请链接换一笔。DubheScan 的成交页会显示出币金库和收款钱包。

## 使用 AI

在解压目录中启动 Codex、Gemini CLI、Kimi Code CLI 或使用可运行终端指令的 OpenCode。它们可以加载包内 `.agents/skills/merak-maker/SKILL.md`。Claude Code 用户可将同一个 `merak-maker` 目录放进项目的 `.claude/skills/`。使用 DeepSeek 的团队可在支持终端工具的 OpenCode 中选用 DeepSeek 模型，然后加载同一 Skill。

给工具一句话即可。

> 帮我在这台服务器启动 Merak 测试网做市服务。运行健康检查，显示报价公钥。到钱包确认步骤时把待签交易交给我。

负责报价的容器与 AI 账号独立工作。
