# asset — ⑥ 素材库

素材库按企业工作空间保存可复用的素材，供视频工作室在多个生成任务之间重复使用。素材分两类（`kind`）：图片（`image`）与背景音乐（`audio`）。存入方式只有手动：在素材库页面直接上传，或在“生成视频”页把参考图、首帧图、三视图设定图手动存入。系统不会自动把任务产物收进素材库。

每张图片带名称、描述、标签与真实性（`real_photo` 实拍 / `ai_generated` AI 生成 / `unknown` 未标注）。真实性会写进审核材料，提醒 Agent 不能把 AI 生成的画面当作实拍证据。

素材库同时维护工作空间的角色卡（见下文“角色卡”）：角色的设定文字与图片清单存在本模块，图片本身作为素材存放。

背景音乐带名称、描述、标签与必填的授权说明（`licenseNote`，如曲库名称与授权编号、自有版权或 CC0），上传时通过接入层 `MEDIA_PROBE_PORT`（默认本机 ffprobe）读取时长写入 `durationSec`；探测失败时时长记为空，仍可使用。音频不区分真实性（固定为 `unknown`），不能取用为参考图。

## 结构

| 位置                                    | 职责                                                                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `assets.controller.ts`                  | HTTP 层：列表筛选、上传图片与背景音乐、详情、修改与归档 / 恢复、读取媒体                                                  |
| `asset-library.service.ts`              | 上传与手动存入（按内容 sha256 去重）、列表、修改、取用为参考图或配乐、记录取用次数、审核说明；模块唯一导出的服务         |
| `asset.mapper.ts`                       | 实体 → shared 的 `Asset`；检索文本（名称、描述、`#标签#`）与 LIKE 转义                                                    |
| `asset-media.ts`                        | 读取媒体：存储可签名时 302 跳转，否则按 Range 流式返回（200 / 206 / 416，HEAD 只写头），音频可在浏览器中拖动试听          |
| `entities/asset.entity.ts`              | 实体 `assets`，`(workspace_id, sha256)` 唯一                                                                              |
| `dto/asset.dto.ts`                      | 由 shared schema 生成的请求与响应 DTO                                                                                     |
| `characters.controller.ts`              | 角色卡 HTTP 层：列表、创建、识图提取外观与服装、详情、修改与归档、图片管理、提交设定图生成与确认设定图                   |
| `characters/character-library.service.ts` | 角色卡业务：名称唯一、图片上传（经素材库存入）与从素材库添加、用途与顺序、删除、设定图生成任务下发与确认                 |
| `characters/character-trait-extract.service.ts` | 从上传或素材库中的 1–3 张角色参考图片调用视觉 Agent 提取可见外观与服装描述草稿                                   |
| `characters/character-sheet-job.service.ts`、`characters/character-sheet.processor.ts` | worker 侧设定图生成：调用 Agent `generateCharacterSheet`，成图存入素材库后登记为角色图片；队列 `character-sheets`（并发 1） |
| `characters/character-sheet.jobs.ts`、`characters/character.mapper.ts` | 任务数据、`jobId` 与重试次数；实体 → shared 的 `Character`（可用图片、封面、最近一次生成）                         |
| `entities/character.entity.ts`、`entities/character-image.entity.ts` | 实体 `characters`（工作空间内可用角色名称唯一）与 `character_images`（每张图片一行，Agent 生成的设定图按轮次记录状态） |
| `asset-worker.module.ts`                | 只注册设定图处理器，由 `WorkersModule` 汇总                                                                             |

模块不 import 任何业务模块，也不读取视频生成任务。视频模块通过 `AssetLibraryService` 使用素材库与角色卡：

- `collect(input)`：把参考图或三视图的图片字节手动存入，调用方给出来源（`reference_image` / `product_view`；角色设定图在本模块内以 `character_view` 存入，来源任务为空）、来源任务、默认名称与真实性。
- `pickImage(id)`：取用一张未归档、不超过参考图大小上限的图片，返回存储 key，视频模块直接引用同一文件登记参考图，不复制。
- `pickAudio(id)`：取用一首未归档的背景音乐作为成片配乐，返回存储 key、扩展名、时长与授权说明；不存在、已归档或不是音频时抛 `BusinessException`。
- `recordUse(id)`：取用计数与最近取用时间，只用于展示，失败不影响取用。
- `reviewNotes(ids)`：审核素材时读取素材名称、真实性与描述。
- `pickCharacters(ids)`：创建生成任务时校验选用的角色（按传入顺序返回 id 与名称快照）；不存在抛 404，已归档抛 409。
- `characterBriefs(ids)`：写脚本时读取角色最新设定与主图（已确认的设定图优先，否则按排序取第一张可用图片，没有图片为 null）；已归档的角色照常返回，已删除的跳过。

## 角色卡

- 角色卡保存名称、外观、服装与配饰、性格、说话语气，以及预留的音色 id `voiceId`（当前不使用）。可用角色的名称在工作空间内唯一（部分唯一索引），名称最多 40 字且单行：脚本会原样写出名称，并用名称作为分镜人物资源名绑定参考图。
- 角色图片最多 8 张（`CHARACTER_MAX_IMAGES`）。上传的图片先经 `upload` 存入素材库（同内容去重，标签“角色”），从素材库添加的图片直接引用素材并记录取用；`character_images` 只记录素材 id、用途（`sheet` / `front` / `side` / `back` / `extra`）、来源与排序。从角色中删除图片不会删除素材；删除已确认的设定图时同时清空确认。
- 设定图生成：`POST /characters/:id/sheet-generations` 条件递增角色的 `sheet_round`，把上一轮未完成的记录标记失败、清除旧的失败记录，插入 `pending` 记录后投递 `character-sheet-generate`，`jobId = <characterId>-sheet-<round>`，`attempts = 2`；投递失败时记录标记为失败（“下发任务失败：…”）。worker 发现轮次已变化时把记录标记为“已被新的设定图生成取代”。生成时附上已确认的设定图（作为当前设定图，有修改意见时在其基础上调整）与最多 3 张其他图片，成图通过 `collect` 以 `character_view`、`ai_generated` 存入素材库，名称“<角色名> 设定图 第 N 版”。重试耗尽后记录标记为失败并保留原因，直到下一次生成。
- 生成成功不会自动确认。用户通过 `PUT /characters/:id/confirmed-sheet` 选择一张可用图片作为设定图（`imageId: null` 取消），视频模块写脚本时优先绑定这张图。
- 超时沿用 `PRODUCT_VIEW_TIMEOUT_MS`，执行引擎与三视图相同（Agent 能力 `product-views`）。

## 规则

- 同一工作空间内相同内容只存一份。重复存入返回已有素材（`created=false`），已归档的会恢复；不会改写已有素材的名称和标注。
- 存储 key 为 `assets/<workspaceId>/<sha256>.<ext>`，文件存入后不再改动，参考图可以安全地引用同一 key。
- 归档只隐藏素材，不删文件。已引用它的生成任务和已提交的镜头不受影响。
- 上传限制与参考图一致（PNG / JPEG / WebP，`ASSET_MAX_UPLOAD_BYTES`）。三视图设定图存入时上限为 20 MB；超过参考图上限的素材不能取用为参考图。
- 背景音乐支持 MP3 / M4A / WAV / Ogg，上限 `ASSET_MAX_AUDIO_UPLOAD_BYTES`（30 MB），按文件签名识别格式（不信任扩展名与 MIME），存储 key 同样为 `assets/<workspaceId>/<sha256>.<ext>`。探测到文件不含音轨时拒收；探测失败（如本机没有 ffprobe）只记警告，时长为空。
- 列表默认只列图片（`kind=image`），参考图选择等既有调用方不会看到音频；`licenseNote` 只能修改音频素材。

## 接口

| 方法  | 路径                      | 说明                                                                                                                      |
| ----- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| GET   | `/api/v1/assets`          | 分页列表，按最近更新倒序；`kind`（默认 `image`）、`keyword`（名称、描述、标签）、`tag`、`authenticity`、`source`、`status`（默认 `active`）筛选 |
| POST  | `/api/v1/assets`          | multipart 上传：`image` 与可选的 `name`、`description`、`tags`（逗号分隔）、`authenticity`；返回 `{ asset, created }`    |
| POST  | `/api/v1/assets/audio`    | multipart 上传背景音乐：`audio`、必填的 `licenseNote` 与可选的 `name`、`description`、`tags`；返回 `{ asset, created }` |
| GET   | `/api/v1/assets/:id`      | 素材详情                                                                                                                  |
| PATCH | `/api/v1/assets/:id`      | 修改名称、描述、标签、真实性、授权说明（仅音频），或 `status` 归档 / 恢复                                                 |
| GET   | `/api/v1/assets/:id/media`| 读取图片或音频（支持 Range）                                                                                              |
| GET   | `/api/v1/characters`      | 角色分页列表，按最近更新倒序；`keyword`（名称）、`status`（默认 `active`）筛选                                          |
| POST  | `/api/v1/characters`      | 创建角色（`name` 必填，外观、服装、性格、说话语气可选）；可用角色重名返回 409                                          |
| POST  | `/api/v1/characters/extract-traits` | 从 1–3 张上传图片（`images`）或素材库图片（`assetIds`）识别可见外观与服装草稿 `{ appearance, wardrobe }`       |
| GET   | `/api/v1/characters/:id`  | 角色详情：可用图片、封面、已确认的设定图与最近一次设定图生成（`sheetGeneration.running` 为真时页面轮询）               |
| PATCH | `/api/v1/characters/:id`  | 修改设定、`voiceId`，或 `status` 归档 / 恢复；已归档的角色只能恢复                                                        |
| POST  | `/api/v1/characters/:id/images` | multipart 上传图片：`image` 与可选的 `role`（默认 `extra`）、`authenticity`                                     |
| POST  | `/api/v1/characters/:id/images/from-asset` | 从素材库添加图片（`{ assetId, role? }`），素材需未归档且不超过参考图大小上限                                |
| PATCH | `/api/v1/characters/:id/images/:imageId` | 修改图片用途 `role` 或位置 `sortOrder`（从 0 开始，其余顺延）                                                  |
| DELETE| `/api/v1/characters/:id/images/:imageId` | 从角色中删除图片，素材保留；设定图正在生成时返回 409                                                              |
| POST  | `/api/v1/characters/:id/sheet-generations` | 提交 Agent 生成设定图（可选修改意见 `note`），立即返回角色；已有生成在进行时返回 409                         |
| PUT   | `/api/v1/characters/:id/confirmed-sheet` | 确认一张可用图片为设定图（`{ imageId }`，传 null 取消）                                                          |

生成任务选用角色（`characterIds`）以及角色在脚本提示词与分镜绑定中的使用见 `modules/video/README.md`。成片配乐通过剪辑包装选项 `finish.musicAssetId` 选择背景音乐，见 `modules/video/README.md`。视频模块中与素材库相关的接口见 `modules/video/README.md`：`POST /video-generations/:id/reference-images/from-asset`、`POST /video-generations/:id/reference-images/:imageId/library`、`POST /video-generations/:id/product-views/items/:viewId/library`。
