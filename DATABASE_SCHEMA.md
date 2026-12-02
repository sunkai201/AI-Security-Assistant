# 本地数据模型

当前使用版本化 JSON 小型记录集，未引入 SQLite 或云端业务数据库。扩展到大规模全文检索前应迁移为分页索引。搜索在实际保存的示例 ID、日期或摘要上执行。

| 数据 | 位置和生命周期 |
| --- | --- |
| 分析草稿、完整结果 | 进程内；手动重新开始或离开进程后不恢复 |
| 历史开关和 rows | Android 的 history 密文项、iOS 私有 Keychain history 项；浏览器版本为该来源 localStorage |
| v1/v3 示例索引 | id、at、version、example；通过相应版本的样例目录还原 |
| v2 在线摘要 | id、at、version、type、risk、summary；摘要可能含个人信息 |
| v4 本机规则记录 | id、at、version、type、risk；不保留草稿或摘录 |
| 供应商密钥及网关凭据 | 独立槽 openai、gemini、cloud；只在原生层读取；可单独替换和删除 |
| 非敏感偏好 | 语言、所选供应商保存在界面本地存储；新会话需重新选择在线分析 |
| 分享 | Android 临时 intent 转内存；iOS 在独立共享 Keychain 组暂存一条已确认草稿，十分钟后失效，读取或清除时删除 |

Android Vault 使用 AndroidKeyStore 生成的 AES 密钥、每次写入的新 GCM IV、以槽名作认证数据，SharedPreferences 仅保存密文。旧浏览器历史成功写入 Vault 后才删除旧存储项。iOS 使用 WhenUnlockedThisDeviceOnly，扩展只能共享单独的传递组。删除全部历史保留偏好；清除本地数据同时清理历史、偏好和本机保存的凭据。无中心账号或远端注销接口。
