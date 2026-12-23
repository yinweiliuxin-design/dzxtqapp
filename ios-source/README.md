# Silvio 小提琴 · iPhone / iPad

WKWebView 外壳，打开网站的网页版。和安卓版一样：第一次打开先显示原生的个人信息保护提示，选择之前不联网。不要直接打开这个目录，先生成：

```bash
cd web-source
node scripts/build-shells.cjs cn --only ios        # 输出到 build/cn-shells/ios/
```

在 Mac 上：

```bash
brew install xcodegen
cd build/cn-shells/ios && xcodegen && open Silvio.xcodeproj
```

在 Xcode 里选自己的开发团队（或先在 `edition.json` 的 `shells.ios.teamId` 填 10 位团队 ID），然后运行；`⌘U` 运行 `Tests/ShellPolicyTests.swift`。

## 做了什么

- **只开自己的网站**：网站域名写在 Info.plist 的 `WKAppBoundDomains` 里，WKWebView 只在这个域名里跳转，网页的 Service Worker 也因此可以离线缓存。其他 https 链接用 Safari 打开。
- **隐私提示**：`PrivacyGateViewController`。协议页面打包在应用里（`Resources/legal`），用关闭了 JavaScript 的查看器显示。“不同意”后可以选“仅使用基本功能”；iOS 应用不能自己退出，所以没有“退出”按钮。选择写进浏览器标识 `SilvioShell/cn-ios/版本 SilvioConsent/政策版本/选择`，网页读到后不再重复询问。
- **保存文件**：网页里的导出、录音下载走 `WKDownload`，下载完弹出系统的“存储到文件”。单个文件上限 100 MB。
- **麦克风和摄像头**：只给网站自己的页面；网页会先说明用途，第一次使用时系统还会询问。用途说明写在 `project.yml` 里。
- **网页弹窗**：`alert`、`confirm`、`prompt` 用系统弹窗显示。
- **隐私清单**：`Resources/PrivacyInfo.xcprivacy`，声明不跟踪、使用 UserDefaults（保存隐私选择）以及登录后收集的手机号、照片视频和用户内容。

## 上架前要准备

- 中国大陆 App Store 需要在 App Store Connect 填写 App 备案号。
- App 隐私标签按 `PrivacyInfo.xcprivacy` 和《个人信息收集清单》填写。
- **审核风险**：苹果审核指南 4.2 对“只是把网站包成应用”的 App 会拒绝。本外壳加了原生的隐私提示、协议查看、文件保存和离线缓存，但网页之外的原生功能仍然不多；如被拒，可以考虑把网页文件打包进应用离线运行，或增加原生的调音 / 录音功能。

## 没有验证的部分

这台构建机器没有 Xcode，Swift 代码只做了语法检查，没有编译，也没有在真机或模拟器上运行。下面这些需要在 Mac 和 iPhone 上确认：编译和单元测试、隐私提示和协议页面的显示、导出文件、麦克风和摄像头、静音键打开时节拍器是否有声音、离线打开。
