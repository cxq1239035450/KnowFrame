# integrations — 外部能力接入层

所有外部能力都以“接口（port）+ 适配器（adapter）”的形式接入。业务模块只依赖接口，具体用哪个服务由配置决定，可以随时替换或后续再接。规则详见 `AGENTS.md` 第 5 节。

## 能力清单

| 能力 | 目录 | 注入 token | 使用方 | 用途 | 当前适配器 | 后续可接入 |
| --- | --- | --- | --- | --- | --- | --- |
| Agent | `agent/` | `AGENT_PORT` | orchestration | 需求拆解、审核建议 | mock | Mastra |
| 大模型 | `llm/` | `LLM_PORT` | knowledge、video | 文本生成、摘要、向量化 | mock | 各类大模型 API |
| 采集 | `crawler/` | `CRAWLER_PORT` | intel | 网页与平台内容采集 | mock | 爬虫服务、搜索 API |
| 配音 | `tts/` | `TTS_PORT` | video | 文本转语音 | mock | TTS 服务 |
| 视频生成 | `video-gen/` | `VIDEO_GEN_PORT` | video | 镜头生成 | mock | 视频生成模型 |
| 存储 | `storage/` | `STORAGE_PORT` | video | 媒体与附件存储 | mock（进程内存） | MinIO / S3 |

## 每个能力的目录结构

```text
<能力>/
├── <能力>.port.ts        # interface、输入输出类型与 Symbol token
├── <能力>.module.ts      # 按 <能力>_PROVIDER 环境变量选择适配器
└── adapters/
    ├── mock.adapter.ts
    └── <服务名>.adapter.ts
```

## 新增适配器步骤

1. 在 `adapters/` 下新建 `<服务名>.adapter.ts`，实现对应的 port 接口。
2. 处理超时、错误转换（`IntegrationError`，标明是否可重试）和返回数据的 Zod 校验。
3. 在 `configs/env.config.ts` 的 provider 可选值中加入服务名，在 `<能力>.module.ts` 的 switch 中注册，并在 `.env.example` 中补充所需变量。
4. 编写适配器测试（mock 外部 HTTP）。
5. 更新本文件的能力清单。
