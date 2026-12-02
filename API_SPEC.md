# 接口约定

统一云使用 POST /api/v1/analyses，JSON 字段 type（sms/email）、locale（zh/en）、fields。短信字段 smsText；邮件必填 sender、subject、body，可选 attachmentInfo（仅手动输入名称或类型）。每项最多 5000 个 Unicode 码点，请求体 96 KiB。网关在本机回环监听。配置 PUBLIC_ORIGIN 时必须为确切 HTTPS 来源，并设置 GATEWAY_ACCESS_TOKEN。测试部署用独立的网关 Bearer 凭据；DeepSeek 平台密钥仅在服务器读取。限流按直接连接地址每分钟 8 次，进程总并发 4，超时 30 秒。

成功体包含 schemaVersion、source、promptVersion、requestId、analysedAt、result 和派生 assessment。错误返回 error.code；认证失败 401，来源拒绝 403，媒体类型 415，字段或大小错误 422/413，限流 429，模型错误 502/503/504。失败不返回替代风险结论。

BYOK 不调用该路由。Android 与 iOS 内置以下目的地：OpenAI api.openai.com/v1 和 Gemini generativelanguage.googleapis.com/v1beta/openai。POST /chat/completions 使用 system/user 分离的消息，GET /models 只核验密钥能否访问模型目录，不保证有调用所选模型的配额。Android/iOS 禁止跟随上游重定向。Android 1.0.0 还可在原生对话框配置自定义 HTTPS 基础地址、模型 ID 和密钥，使用相同路径和响应校验。更换地址需重新输入密钥。内置供应商模型 ID 由 web/api.mjs 的适配配置决定。
