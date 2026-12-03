# video — ③ 生成视频

根据制作任务和所需资料完成一轮视频制作，并输出结构化质检结果。不依赖其他业务模块，所需资料由 `orchestration` 传入。

## 结构

| 位置 | 职责 |
| --- | --- |
| `script/` | `script-prompt`（脚本提示词，含返工问题）、`storyboard`（脚本拆分为分镜） |
| `post/` | 纯函数：`subtitles`（生成 SRT）、`compose`（合成清单）、`qc`（质检评分与问题） |
| `production/video-production.service.ts` | 一轮制作：脚本 → 分镜 → 镜头 → 配音 → 字幕 → 合成 → 质检；产物 key 为 `videos/<taskId>/round-<n>/...`，重试覆盖写入 |
| `video.processor.ts` | `video` 队列处理器，只在 `video-worker.module.ts` 中注册 |
| `video.service.ts` | 下发制作任务（`jobId = <taskId>-produce-<round>`） |
| `video.events.ts` | 对外事件：`video.produce.completed`、`video.produce.failed` |

## 依赖

- 业务模块：无。
- 接入能力：`llm`、`video-gen`、`tts`、`storage`。

## 规划

接入真实视频生成与 TTS 后，在 `media/` 中封装 FFmpeg（参数以数组传入），把合成清单替换为真实成片。
