# asset — ⑥ 素材库

素材库按企业工作空间保存可复用的图片素材，供视频工作室在多个生成任务之间重复使用。本期只支持图片，存入方式只有手动：在素材库页面直接上传，或在“生成视频”页把参考图、首帧图、三视图设定图手动存入。系统不会自动把任务产物收进素材库。

每张素材带名称、描述、标签与真实性（`real_photo` 实拍 / `ai_generated` AI 生成 / `unknown` 未标注）。真实性会写进审核材料，提醒 Agent 不能把 AI 生成的画面当作实拍证据。

## 结构

| 位置                                    | 职责                                                                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `assets.controller.ts`                  | HTTP 层：列表筛选、上传、详情、修改与归档 / 恢复、读取图片                                                                |
| `asset-library.service.ts`              | 上传与手动存入（按内容 sha256 去重）、列表、修改、取用为参考图、记录取用次数、审核说明；模块唯一导出的服务               |
| `asset.mapper.ts`                       | 实体 → shared 的 `Asset`；检索文本（名称、描述、`#标签#`）与 LIKE 转义                                                    |
| `asset-media.ts`                        | 读取图片：存储可签名时 302 跳转，否则流式返回                                                                             |
| `entities/asset.entity.ts`              | 实体 `assets`，`(workspace_id, sha256)` 唯一                                                                              |
| `dto/asset.dto.ts`                      | 由 shared schema 生成的请求与响应 DTO                                                                                     |

模块不 import 任何业务模块。视频模块通过 `AssetLibraryService` 使用素材库：

- `collect(input)`：把参考图或三视图的图片字节手动存入，调用方给出来源（`reference_image` / `product_view`）、来源任务、默认名称与真实性。
- `pickImage(id)`：取用一张未归档、不超过参考图大小上限的图片，返回存储 key，视频模块直接引用同一文件登记参考图，不复制。
- `recordUse(id)`：取用计数与最近取用时间，只用于展示，失败不影响取用。
- `reviewNotes(ids)`：审核素材时读取素材名称、真实性与描述。

## 规则

- 同一工作空间内相同内容只存一份。重复存入返回已有素材（`created=false`），已归档的会恢复；不会改写已有素材的名称和标注。
- 存储 key 为 `assets/<workspaceId>/<sha256>.<ext>`，文件存入后不再改动，参考图可以安全地引用同一 key。
- 归档只隐藏素材，不删文件。已引用它的生成任务和已提交的镜头不受影响。
- 上传限制与参考图一致（PNG / JPEG / WebP，`ASSET_MAX_UPLOAD_BYTES`）。三视图设定图存入时上限为 20 MB；超过参考图上限的素材不能取用为参考图。

## 接口

| 方法  | 路径                      | 说明                                                                                                                      |
| ----- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| GET   | `/api/v1/assets`          | 分页列表，按最近更新倒序；`keyword`（名称、描述、标签）、`tag`、`authenticity`、`source`、`status`（默认 `active`）筛选 |
| POST  | `/api/v1/assets`          | multipart 上传：`image` 与可选的 `name`、`description`、`tags`（逗号分隔）、`authenticity`；返回 `{ asset, created }`    |
| GET   | `/api/v1/assets/:id`      | 素材详情                                                                                                                  |
| PATCH | `/api/v1/assets/:id`      | 修改名称、描述、标签、真实性，或 `status` 归档 / 恢复                                                                     |
| GET   | `/api/v1/assets/:id/media`| 读取图片                                                                                                                  |

视频模块中与素材库相关的接口见 `modules/video/README.md`：`POST /video-generations/:id/reference-images/from-asset`、`POST /video-generations/:id/reference-images/:imageId/library`、`POST /video-generations/:id/product-views/items/:viewId/library`。
