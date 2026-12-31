# 军师键盘（iOS 键盘 App）

在 iPhone 的任意输入框里直接生成高情商回复并上屏：贴入对方的话 → 生成 10 条/双版本/军师建议 → 点卡片直接发送。主 App 内嵌「完整功能」网页版（档案、表达偏好、军师问答、历史、自动清空等全部功能）。

## 目录结构

```
ios-keyboard/
├── project.yml                  # xcodegen 工程定义（主 App + 键盘扩展两个 target）
├── App/
│   ├── Code/                    # SwiftUI 主 App（完整功能 WebView + 键盘配置同步）
│   ├── www/                     # 内嵌的现有网页版（junshi-app 拷贝，改网页版后重新 pack-www.sh）
│   └── Info.plist / App.entitlements
├── Keyboard/
│   ├── Code/KeyboardViewController.swift   # 原生键盘扩展全部逻辑
│   └── Info.plist / Keyboard.entitlements
├── Shared/                      # 主 App 与键盘共享：Store.swift（配置）、LLM.swift（接口与解析）
├── pack-www.sh                  # 从 ../junshi-app 同步网页版资源
└── .github/workflows/build-ipa.yml         # GitHub Actions 云构建（macOS 出未签名 IPA）
```

## 构建与安装（无需 Mac）

1. **建 GitHub 仓库**：把整个 `ios-keyboard/` 目录作为仓库根目录推上去（建议私有仓库）。推送或手动 Run workflow 后，Actions 页面下载 artifact `JunshiKey-unsigned-ipa`，得到 `JunshiKey-unsigned.ipa`。
2. **Windows 签名安装**：下载 [Sideloadly](https://sideloadly.io)，手机连电脑，把 IPA 拖进去，输入自己的 Apple ID 开始签名并安装。
   - 手机上需信任开发者：设置 → 通用 → VPN与设备管理 → 信任你的 Apple ID。
   - **免费 Apple ID 签名 7 天过期**，到期插线重签一次即可；App 最多同时装 3 个。
3. **启用键盘**：
   - 设置 → 通用 → 键盘 → 键盘 → 添加新键盘 → 选「军师键盘」；
   - 设置 → 键盘 → 军师键盘 → 打开 **允许完全访问**（键盘扩展需要联网调用模型，iOS 强制要求此开关）。
4. **配置**：两种方式任选——
   - 主 App「键盘」页填 API 地址/Token/模型/档案 → 保存同步（App Group 可用时自动同步给键盘）；
   - 或直接在键盘里点 ⚙ 填写（共享存储不可用时键盘独立保存）。
   - 走公司网关：API 地址填 `http://192.168.0.89:8788/api/llm`，Token 留空，自定义请求头填 `{"X-Junshi-Token":"…"}`（口令问管理员/在网关 config.json）。注意手机须连公司 Wi-Fi 才能访问该内网地址。

## 键盘功能

- 顶部：🌐 切换系统键盘 / 10条 / 双版本 / 军师 模式切换 / 粘贴 / ⚙ 设置 / ⌄ 收起
- 输入区：贴入对方的话（或补充说明），回车收起输入法
- 生成：调 OpenAI 兼容 `/chat/completions`（非流式），自动按【标签】/编号拆分成卡片
- 点卡片 → 直接插入到聊天输入框；长按卡片复制；「复制全部」/「清空」
- ⚙ 内嵌设置：API 地址、Token、模型、自定义请求头、我的档案与表达偏好（注入提示词）、档案开关

## 注意事项

- 键盘扩展内存受限（约 60–70MB），只做轻量生成；复杂任务回主 App「完整功能」页。
- 键盘无法使用本地网络例外弹窗：首次调用 `192.168.x.x` 若失败，去 设置 → 隐私与安全性 → 本地网络 里允许「军师键盘」。
- 免费签名签不上 App Group 时（Sideloadly 视情况），键盘与主 App 配置各自独立，两边都要填一次。
- 改动网页版后：运行 `./pack-www.sh` 再提交重新构建。

## 更新网页版资源

```bash
./pack-www.sh   # 从 ../junshi-app 拷贝 index.html/css/js/icons/manifest/sw.js
```
