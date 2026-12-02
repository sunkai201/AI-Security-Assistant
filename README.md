# 大学生 AI 信息安全助手

Android 1.3.0。支持短信、邮件和网址的手动分析、可选的本机历史记录，以及由用户授权的短信通知提醒与 Outlook 收件箱筛查。网址检查在设备上解析结构。在线分析需要配置服务；虚构样例可以离线演示。

## 快速体验

安装 Node.js 26，在仓库根目录运行 `node serve.mjs 4173`，浏览器打开 `http://127.0.0.1:4173/`。从首页选一个虚构样例即可演示。手机系统权限、安全存储与 Outlook 连接需在 Android 客户端使用。

## 构建安卓客户端

准备 JDK 17、Android SDK Platform 35 和 Build Tools 34.0.0。配置 JAVA_HOME 和 ANDROID_HOME，进入 android 目录运行 `./gradlew :app:assembleDebug`，Windows 使用 `.\gradlew.bat :app:assembleDebug`。测试包输出到 `app/build/outputs/apk/debug/`。Android 8.0 及以上可安装。自行发布时使用自己的签名凭据并妥善备份。调试版可通过 `adb reverse tcp:4173 tcp:4173` 连接电脑上运行的本地网关。

## 配置在线服务

- 网关：将 .env.example 复制为 .env.local，在服务器上填写配置，用 `node --env-file=.env.local serve.mjs 4173` 启动。对外部署需要 HTTPS、明确的 PUBLIC_ORIGIN 和独立 GATEWAY_ACCESS_TOKEN。
- 个人 API：在手机设置里选择服务商，录入自己的凭据；自定义服务使用兼容 Chat Completions 的 HTTPS 地址和模型 ID。
- Outlook：项目所有者须在 Microsoft Entra 注册公共客户端，启用设备代码流并申请 Microsoft Graph 委托权限 Mail.Read。设备在登录时另请求 offline_access。将公开的 Application (client) ID 填入邮箱设置或通过 Gradle 属性 outlookClientId 配置。组织策略可能要求管理员批准。真实账户登录尚待验证。
- 通知自动筛查默认关闭。用户选择来源后可以启用本地规则；后台发送给 AI 需要单独授权。系统隐藏预览时，筛查能力受限。

## 源码和测试

| 目录 | 内容 |
| --- | --- |
| android/ | Kotlin、WebView、通知防护、Outlook 和设备测试 |
| web/ | 双语界面、分析契约、离线样例、网址解析与第三方库 |
| server/ | Node 网关与模型适配 |
| tests/ | 虚构数据及本地回归测试 |
| ios/ | iOS 宿主与扩展源码，构建见 [iOS 说明](ios/BUILD.md) |

运行 `node --test tests/*.test.mjs` 执行回归。可选的浏览器检查使用 `node tests/browser.mjs`，通过 CHROME_BIN 指定本机 Chromium 可执行文件。iOS 的签名与真机运行需在 macOS 上验证。

[英文用户指南](USER-GUIDE-EN.md) · [接口说明](API_SPEC.md) · [数据处理说明](PRIVACY_POLICY.md) · [分析规范](AI_ANALYSIS_SPEC.md)

随附第三方组件保留各自的版权和许可声明。项目自身的授权条款由项目所有者决定。
