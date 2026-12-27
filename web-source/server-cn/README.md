# Silvio 小提琴（大陆版）服务端

这个目录是大陆版的后端，部署在境内服务器上。它做四件事：

1. 提供大陆版网页（`build/cn` 里的文件），带安全响应头，支持视频和音频的分段加载。
2. 负责登录：手机号 + 图形验证码 + 短信验证码，登录后用 Cookie 保持会话。
3. 运行和海外版相同的社区、课程、预设同步接口（`worker/community.mjs`），数据存在本机 SQLite，图片和视频存在本机目录或阿里云 OSS / 腾讯云 COS。
4. 在这些接口外面加上大陆的社区规则：未满 14 周岁只能浏览、关键词和内容安全检查、视频投稿开关，以及给管理员用的“合规管理”页（`/admin-cn.html`）。

不需要安装任何第三方依赖，只要 Node.js 22.13 或更新版本（用到了内置的 `node:sqlite`）。

## 本机试运行

```bash
cd web-source
node scripts/build-edition.cjs cn          # 生成 ../build/cn
SV_CN_DEV=1 node server-cn/server.mjs       # 打开 http://127.0.0.1:8787
```

开发模式下短信验证码直接打印在终端里，不会真的发短信。

## 正式部署

1. 服务器：境内云服务器，域名已完成 ICP 备案。
2. 代码：把仓库放到服务器（例如 `/srv/silvio`），在 `web-source` 里运行 `node scripts/build-edition.cjs cn`。
3. 配置：把下面的环境变量写进 `/etc/silvio-cn.env`（权限 600）。
4. 进程：参考 `deploy/silvio-cn.service` 配置 systemd。
5. HTTPS：参考 `deploy/nginx.conf.example` 配置 nginx，证书放在 nginx。
6. 备份：每天备份 `SV_CN_DATA_DIR`（数据库 `silvio.sqlite` 及 `-wal` 文件；用本机存储时还有 `media/` 目录）。

### 必填

| 变量 | 说明 |
|---|---|
| `SV_CN_PUBLIC_ORIGIN` | 对外地址，只写协议和域名，例如 `https://app.example.cn`。必须是 https。 |
| `SV_CN_SECRET` | 至少 32 个字符的随机字符串，用于手机号加密和验证码校验。可以用 `openssl rand -base64 48` 生成。**设置后不要更换**，换了已注册的手机号将无法登录。 |
| `SV_CN_SMS_PROVIDER` | `aliyun`（阿里云短信）或 `tencent`（腾讯云短信）。 |
| `SV_CN_ADMIN_PHONES` | 后台管理员手机号，多个用英文逗号隔开。只有这些号码登录后能打开 `/admin`。 |

### 阿里云短信（`SV_CN_SMS_PROVIDER=aliyun`）

| 变量 | 说明 |
|---|---|
| `SV_CN_SMS_ACCESS_KEY_ID` / `SV_CN_SMS_ACCESS_KEY_SECRET` | RAM 子账号的 AccessKey，只授予短信发送权限。 |
| `SV_CN_SMS_SIGN_NAME` | 已审核通过的短信签名。 |
| `SV_CN_SMS_TEMPLATE_CODE` | 验证码模板编号，模板变量名默认是 `code`（可用 `SV_CN_SMS_TEMPLATE_PARAM` 改）。 |

### 腾讯云短信（`SV_CN_SMS_PROVIDER=tencent`）

| 变量 | 说明 |
|---|---|
| `SV_CN_SMS_SECRET_ID` / `SV_CN_SMS_SECRET_KEY` | 子账号密钥，只授予短信发送权限。 |
| `SV_CN_SMS_SDK_APP_ID` | 短信应用 SDK AppID。 |
| `SV_CN_SMS_SIGN_NAME` / `SV_CN_SMS_TEMPLATE_ID` | 签名和验证码模板 ID。模板有第二个参数（有效分钟数）时设 `SV_CN_SMS_MINUTES_PARAM=1`。 |
| `SV_CN_SMS_REGION` | 默认 `ap-guangzhou`。 |

### 图片和视频存储

默认存在 `SV_CN_DATA_DIR/media`。多台服务器或需要更大空间时，改用对象存储（走 S3 兼容接口）：

| 变量 | 说明 |
|---|---|
| `SV_CN_STORAGE` | `s3` |
| `SV_CN_S3_ENDPOINT` | 例如阿里云 `https://oss-cn-hangzhou.aliyuncs.com`，腾讯云 `https://cos.ap-guangzhou.myqcloud.com` |
| `SV_CN_S3_BUCKET` | 存储桶名称（腾讯云带 APPID，例如 `silvio-1250000000`） |
| `SV_CN_S3_REGION` | 按云厂商 S3 兼容文档填写的地域 |
| `SV_CN_S3_ACCESS_KEY_ID` / `SV_CN_S3_SECRET_ACCESS_KEY` | 只授予这个存储桶读写权限的密钥 |

存储桶保持“私有读写”。图片和视频都经由服务端接口读取，不直接公开。

### 内容检查

帖子、评论和昵称都要先过关键词表；帖子提交审核时，再把文字和图片交给内容安全服务检查。两者都只是“机审”：没被拦下的内容仍然要管理员在 `/admin` 里人工通过才会公开。

**关键词表**：默认用 `server-cn/keywords.txt`，里面只有常见的引流、诈骗、赌博用语。正式上线前请复制一份到数据目录，按内容安全服务商的词库和社区公约补充，再用 `SV_CN_KEYWORDS_FILE` 指过去。文件改完保存即可，不用重启。命中时只告诉用户“内容包含不允许发布的信息”，不说是哪个词。

**内容安全服务**（不配置时只用关键词和人工审核）：

| 变量 | 说明 |
|---|---|
| `SV_CN_SAFETY_PROVIDER` | `tencent`（腾讯云文本内容安全 + 图片内容安全）或 `aliyun`（阿里云内容安全 2.0，只查文字） |
| `SV_CN_SAFETY_SECRET_ID` / `SV_CN_SAFETY_SECRET_KEY` | 腾讯云：只授予内容安全权限的子账号密钥 |
| `SV_CN_SAFETY_ACCESS_KEY_ID` / `SV_CN_SAFETY_ACCESS_KEY_SECRET` | 阿里云：只授予内容安全权限的 RAM 用户密钥 |
| `SV_CN_SAFETY_REGION` | 可选。腾讯云默认 `ap-guangzhou`，阿里云默认 `cn-shanghai` |
| `SV_CN_SAFETY_BIZ_TYPE` | 可选。腾讯云控制台里配置的策略名 |
| `SV_CN_SAFETY_SERVICE` | 可选。阿里云服务名，默认 `comment_detection` |

结果的处理：腾讯云返回“Block”或阿里云返回任何风险标签时直接退回，用户可以修改后重新提交；“Review”标记为“建议复核”，留给人工审核；服务出错时不拦用户，标为“服务出错”交给人工。为防止有人反复提交刷掉服务额度，每个账号每小时最多调用 60 次内容安全服务。阿里云的图片检查要求图片有公网地址，这里没有接，图片由人工审核。视频一律人工审核。

### 视频投稿

默认关闭。关闭时，社区里没有上传视频的入口、没有“短视频”标签，已发布的视频也不展示（管理员仍能看到）。开放用户上传视频通常需要《信息网络传播视听节目许可证》；取得后由管理员在“合规管理”页勾选确认再开启，开关记录写入网络日志。

### 微信小程序登录（可选）

小程序的登录页用微信“手机号快速验证”拿到一次性 code，服务端向微信换回手机号，按同一个手机号登录或注册（和短信登录是同一个账号），再给小程序一张 1 分钟内有效、只能用一次的登录票据。小程序把网页打开到 `/auth/ticket?t=票据`，服务端在网页里设置登录 Cookie（`wx.request` 和网页的 Cookie 不通用，所以要这一步），然后回到网页；新账号先去选年龄段。只有中国大陆手机号能用这种方式登录。

| 变量 | 说明 |
|---|---|
| `SV_CN_WECHAT_APPID` / `SV_CN_WECHAT_SECRET` | 小程序的 AppID 和 AppSecret（两项都填才开通）。AppSecret 只放在服务器上。 |
| `SV_CN_WECHAT_VERIFY_FILE` | 业务域名校验文件，格式 `文件名.txt:文件内容`，例如 `MP_verify_abc123.txt:abc123`。服务端会在网站根目录提供这个文件。 |
| `SV_CN_WECHAT_DAILY_LIMIT` | 默认 `5000`。全站每天最多调用多少次手机号验证（这个接口按次收费）。 |

在小程序后台需要配置：服务器域名里的 request 合法域名和业务域名都填网站域名；《小程序用户隐私保护指引》里声明收集手机号。网页版（web-view）和手机号快速验证都只对企业等非个人主体的小程序开放。

防止票据被转给别人用：票据只在微信小程序的网页里有效（看浏览器标识里的 `miniProgram`），从其他网站跳过来的请求也不认；数据库里只存票据的哈希值。

### 可选

| 变量 | 默认 | 说明 |
|---|---|---|
| `SV_CN_PORT` / `SV_CN_HOST` | `8787` / `127.0.0.1` | 只监听本机，由 nginx 对外。 |
| `SV_CN_DATA_DIR` | `server-cn/data` | 数据库和本机存储的位置。 |
| `SV_CN_STATIC_DIR` | `../build/cn` | 网页文件位置。 |
| `SV_CN_TRUST_PROXY` | 关 | 设为 `1` 时从 nginx 传来的 `X-Real-IP` 取用户 IP（只有前面确实有 nginx 时才打开）。 |
| `SV_CN_SESSION_DAYS` | `30` | 登录保持天数。 |
| `SV_CN_LOG_RETENTION_DAYS` | `183` | 网络日志保存天数，不能少于 180。 |
| `SV_CN_SMS_DAILY_LIMIT` | `2000` | 全站每天最多发送的短信条数，防止被刷。 |

## 已实现的规则

- **登录**：图形验证码每张只能用一次；短信验证码 6 位、5 分钟有效、最多输错 5 次。同一手机号 1 分钟 1 条、1 小时 5 条、1 天 10 条；同一 IP 1 小时 10 条、1 天 30 条；输错次数过多会暂停 1 小时。
- **手机号保存**：数据库里只有加密后的手机号、用于查找的哈希值和打码后的号码（138****0000）。日志里也只写打码号码。
- **年龄段**：新账号登录后选择年龄段（已满 18、14 至 17、未满 14）。未满 14 周岁需要勾选监护人同意。确认后不能自己修改。
- **注销**：在“设置 → 账号与数据”申请，有 15 天冷静期。冷静期内只能浏览，可以撤销；期满后服务端每小时检查一次，删除账号、手机号、社区帖子和评论（含别人在这些帖子下的评论）、图片和视频文件、云端预设和课程进度。
- **导出**：登录后可以下载自己的数据（JSON），每天最多 5 次。
- **网络日志**：每个接口请求记录时间、账号、IP、方法、路径和结果，保存 183 天后自动删除。nginx 的访问日志也要保存至少 6 个月。
- **未满 14 周岁**：只能浏览社区，不能发帖、评论、点赞、关注、改昵称或上传图片视频，可以收藏、举报和屏蔽；还没确认年龄段的账号也一样。服务端拦截，社区页会显示原因。
- **屏蔽**：在帖子或评论的“更多”里点“屏蔽”，之后双方互相看不到对方的帖子、评论和通知，互相的关注也会取消；对方不会知道。名单在社区的“屏蔽名单”和“设置 → 账号与数据”里，可以解除，也会出现在导出的数据里。
- **合规管理页**（`/admin-cn.html`，只对白名单手机号开放）：概况、内容安全接入情况、关键词试查、视频开关、最近 100 条机审记录，以及网络日志查询（按手机号、账号、IP、类型、北京时间日期；可导出 CSV；每次查询本身也记入日志）。账号注销后，日志里保留手机号的加密标识，仍能按手机号查到，到期一起删除。
- **保存期限**：已处理的举报和机审记录保存 183 天后删除，和网络日志一致。
- **后台**：`/admin` 和 `/admin-cn.html` 只对白名单手机号开放；未登录会跳到登录页。
- **身份**：浏览器发来的身份相关请求头一律删除，只认服务端会话。
- **App 外壳**：安卓和 iPhone 应用在第一次打开时先显示原生的个人信息保护提示，选择之前不联网；网页从浏览器标识里的 `SilvioShell/cn-android|cn-ios/版本 SilvioConsent/政策版本/选择` 读到这个选择，不再重复询问。微信小程序登录后跳回网页时带 `?sv_consent=政策版本`，只在小程序的网页里有效。外壳的生成方法见 `web-source/scripts/build-shells.cjs`。

## 测试

```bash
cd web-source && node --test tests/cn-server.test.mjs      # 服务端（含微信登录票据）
cd web-source && node --test tests/shells.test.mjs         # 安卓、小程序、iPhone 外壳
cd .. && NODE_PATH="$(npm root -g)" node tools/edition-check.cjs   # 浏览器里走一遍完整流程
```

短信、内容安全和对象存储的签名算法已经用阿里云、腾讯云、AWS 公布的官方示例核对过；微信接口按官方文档的请求和返回格式用模拟数据测过。这些都还没有用真实账号联调。开通账号后，请先用自己的手机号试发一条短信，再在社区发一条带图片的测试帖，到“合规管理”页确认机审结果显示的是服务商名字而不是“未检查”。
