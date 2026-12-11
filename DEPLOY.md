# 部署指南（需要 Shen 操作的两步）

本地已验证通过（见 README）。公网地址需要你动手做两件事，Bros 不能代你登录：

## 首选：Railway（免费额度，2026-12-11 更新）

Render 新账号部署时强制弹 Add Card，改走 Railway，代码不用改：

1. 打开 railway.app，用 GitHub 账号登录（不用绑卡）。
2. New Project → Deploy from GitHub repo，选 `xiyu-peilian` 仓库（会提示装 Railway 的 GitHub App，按提示装）。
3. Railway 会用仓库里的 Dockerfile 自动部署。
4. 点进这个服务 → Variables，加变量 `GROQ_API_KEY`，值就是你刚在 Groq 新建的那把 key（只填在这里）。
5. Settings → Networking → Generate Domain，拿到 `https://xxx.up.railway.app` 地址发我。

注意：新账号是 $5 试用额度、不绑卡，跑黑客松这一周够用；免费服务 5–10 分钟没人访问会休眠，下个人打开要等一会儿唤醒。试用期过后服务会停，到时再看要不要绑卡或换地方。

## 备选：Render（2026-12-11 新账号点 Deploy 就弹 Add Card，暂弃）

Altare 在 2026-12-10 深夜卡在手机验证循环里（反复提示等几分钟），先不用它了（Render 步骤留档，暂不用）：

1. 打开 render.com，用 GitHub 账号注册登录（不用绑卡、不用手机验证）。
2. New → Web Service，选 `xiyu-peilian` 仓库，Region 选 Singapore，Instance Type 选 Free。
3. Build Command 留空或填 `npm install`（项目零依赖），Start Command 填 `npm start`（即 `node server.js`）。
4. Environment 里加一个变量：名字 `GROQ_API_KEY`，值是你的 Groq API key（2026-11-30 在 console.groq.com 建的；找不到就在那重新生成一个免费的）。千万别把 key 贴到 GitHub、聊天记录或任何公开地方，只填在这里。
5. 点 Create Web Service，等部署完成，Render 会给一个 `https://xxx.onrender.com` 地址。打开能看到 6 个场景、能聊天，就是成功了。
6. 把这个地址告诉 Bros，Bros 帮你写进提交材料。

注意：免费档 15 分钟没人访问会休眠，下一个人打开要等 30–60 秒唤醒，属正常。提交演示前先自己打开一次把它唤醒。

## 曾首选：Altare（2026-12-10 深夜验证卡住，暂弃）

你 2026-12-06 已用 tssypy123@gmail.com 注册过 Altare，还没用过。

### 第 1 步：把代码传到 GitHub（5 分钟）

1. 打开 github.com，登录你的账号，新建一个仓库，名字例如 `xiyu-peilian`，选 Public。
2. 在仓库页点 `uploading an existing file`（或 Add file → Upload files）。
3. 把本项目文件夹 `~/workspace/merry-shipmas/spanish-tutor/` 里的全部文件拖进去上传（`server.js`、`public/`、`data/`、`Dockerfile`、`package.json` 都要）。
4. 点 Commit changes。
5. 确认：仓库里没有任何 key——代码只从环境变量读 `GROQ_API_KEY`，不会把 key 传上去。

### 第 2 步：在 Altare 上部署

1. 打开 altare.gg，用你的账号登录。
2. 新建一个 App / 项目，选从 GitHub 部署，连接刚才的 `xiyu-peilian` 仓库。
3. 在项目的环境变量里加一个：名字 `GROQ_API_KEY`，值是你的 Groq API key。
   - Key 在哪里：你 2026-11-30 在 console.groq.com 建的。如果找不到了，在 Groq 控制台重新生成一个（免费）。
   - 千万别把 key 贴到 GitHub 仓库、聊天记录或任何公开地方，只填在 Altare 的环境变量里。
4. 部署，Altare 会给一个公网地址（类似 `https://xxx.altare.gg`）。打开能看到 6 个场景、能聊天，就是成功了。
5. 把这个地址告诉 Bros，Bros 帮你写进提交材料。

## 备选：Enzonic 面板 Node 服务器

Enzonic Deploy 只能放静态站，跑不了这个应用（需要 Node 服务端调 Groq），所以不能用。
Enzonic 面板那个免费 Node 服务器还在排队（上次看到是 #533），如果哪天排到了：
上传本项目文件，启动命令填 `node server.js`，环境变量同样加 `GROQ_API_KEY`。

## 为什么 Bros 不能直接给你一个公网地址

这台 VM 的出口代理挡住了 Cloudflare Tunnel 和 localtunnel（都试过，连不上），
也没有办法不登录就用你的 Altare / GitHub 账号部署。上面两步做完就有稳定地址了。
