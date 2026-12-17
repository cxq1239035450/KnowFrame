# ComfyUI 镜头视频工作流（视频工作室）

本文说明为视频工作室准备的 ComfyUI 工作流：把生成任务的脚本镜头生成为视频片段，再交给现有的 Remotion 渲染合成成片。工作流准备情况见下文。**KnowFrame 已接入 HappyWan 文生视频工作流**，当前代码方案以第 10 节为准；第 4 节为早期经 Mastra 转发的设想，已被直连接入方案替代。

## 1. 前提

| 项 | 现状 |
| --- | --- |
| ComfyUI | `http://127.0.0.1:8188`，0.47.0，纯 CPU、约 3 GB 内存，本地没有任何模型 |
| 可用的生成方式 | 只能使用云端 API 节点（Partner Nodes），按 Comfy.org 积分计费 |
| 鉴权 | 提交时在 `/prompt` 请求体的 `extra_data.api_key_comfy_org` 中带 Comfy.org API Key；没有 Key 时执行到生成节点报 `Unauthorized: Please login first to use this node.`（不扣费） |
| Mastra 工具 | `comfySubmit` / `comfyResult`（`src/mastra/tools/comfyui.ts`）；`comfySubmit` 目前**不传 `extra_data`**，也没有上传图片的工具 |

## 2. 工作流文件

放在 Mastra 项目中，与现有的 `comfy-smoke` 示例一起：

| 文件 | 用途 | 节点 |
| --- | --- | --- |
| `examples/knowframe-video-i2v.workflow.json` | 图生视频：有首帧图片的镜头（第一个镜头用用户上传的参考图片） | `1` LoadImage → `2` ByteDanceImageToVideoNode → `3` SaveVideo |
| `examples/knowframe-video-t2v.workflow.json` | 文生视频：没有首帧图片的镜头 | `2` ByteDanceTextToVideoNode → `3` SaveVideo |

两个文件都是 ComfyUI API 格式，可以直接作为 `comfySubmit` 的 `workflow`。节点 id 固定，调用方按节点 id 改参数：

- 模型：Seedance 1.5 pro（`seedance-1-5-pro-251215`）。单段 3–12 秒任意整数，支持 9:16、16:9、1:1，与 KnowFrame 的画幅一一对应。
- 输出：MP4（H.264），`format` 与 `format.codec` 是 ComfyUI 动态下拉框在 API 格式中的写法。
- 换模型时只替换节点 `2`，例如 Kling 2.5 turbo（`KlingImage2VideoNode`，5/10 秒，支持反向提示词）或 Veo 3.1（`Veo3VideoGenerationNode`，4–8 秒，不支持 1:1）。

校验结果（2026-12-09）：两个工作流提交到 ComfyUI 均返回 `node_errors: {}`（结构与参数合法）；图生视频执行时 LoadImage 正常，生成节点因没有 API Key 报 Unauthorized，符合预期。

### 2.1 ComfyUI 工作流库中的副本

同样的工作流已保存到 ComfyUI 服务器的用户数据目录，调用方（Mastra）可以直接从 ComfyUI 读取，不依赖本地文件：

| ComfyUI 中的路径 | 格式 | 用途 |
| --- | --- | --- |
| `workflows/KnowFrame/knowframe-video-i2v.json`、`workflows/KnowFrame/knowframe-video-t2v.json` | 编辑器格式 | 在 ComfyUI 页面左侧“工作流”库的 `KnowFrame` 文件夹中打开、人工调整 |
| `KnowFrame/knowframe-video-i2v.api.json`、`KnowFrame/knowframe-video-t2v.api.json` | API 格式 | 程序提交 `/prompt` 时使用的模板 |
| `KnowFrame/knowframe-video.params.json` | 参数映射 | 每个模板的参数名 → 节点 id / 输入名、类型、取值范围和默认值 |

- 读取：`GET /api/userdata/<URL 编码的路径>`，例如 `GET /api/userdata/KnowFrame%2Fknowframe-video-i2v.api.json`；列目录用 `GET /api/userdata?dir=KnowFrame`。
- 参数映射中的参数：`image`（仅图生视频）、`prompt`、`durationSec`（3–12）、`aspectRatio`、`resolution`、`seed`、`cameraFixed`、`generateAudio`、`filenamePrefix`。
- 在编辑器里修改工作流后，需要重新导出 API 格式覆盖 `KnowFrame/*.api.json`（`POST /api/userdata/<路径>?overwrite=true`），并保持节点 id 不变，否则参数映射失效。
- API 格式中的 `codec: "auto"`、`format.codec.encoding: "auto"` 是 ComfyUI 导出时补上的默认值，与本地示例文件一致。
- 已上传一张占位首帧 `knowframe/first-frame.png`，只用于校验，实际调用时替换为上传后返回的路径。
- 2026-12-09 复核：两个 API 模板从 ComfyUI 读出后直接提交，均返回 `node_errors: {}`；执行到生成节点报 Unauthorized（未配置 Key，未扣费）。编辑器格式可在 ComfyUI 页面正常打开。

## 3. 字段映射（生成任务 → 工作流）

每个镜头（`shots[i]`）提交一次工作流。

| 工作流参数 | 取值 |
| --- | --- |
| 选哪个工作流 | 第一个镜头且生成任务有参考图片（`imageUrl`）时用图生视频；其余镜头用文生视频 |
| `1.image` | 参考图片先上传到 ComfyUI（`POST /upload/image`，multipart 字段 `image`，`subfolder=knowframe/<generationId>`），填返回的 `subfolder/name` |
| `2.prompt` | `shots[i].visual` + 生成任务的 `videoPrompt`（整体风格、光线、镜头语言）；`negativePrompt` 以 `Avoid: …` 追加在末尾（Seedance 没有反向提示词输入）。`caption` 是字幕，由 Remotion 叠加，不写进提示词 |
| `2.duration` | `round(endSec - startSec)`，钳制到 3–12；超过 12 秒的镜头拆成多段，不足 3 秒的生成 3 秒后由 Remotion 截取 |
| `2.aspect_ratio` | 生成任务的 `aspectRatio`（`9:16` / `16:9` / `1:1`）原样填写 |
| `2.resolution` | 默认 `720p`；`1080p` 更贵，需要时再开 |
| `2.seed` | 由 `generationId` 与镜头序号哈希得到的整数，同一镜头重提交时结果可复现 |
| `2.generate_audio` | `false`：配音与音乐由 KnowFrame 另行处理 |
| `3.filename_prefix` | `knowframe/<generationId>/attempt-<n>/shot-<序号两位>`，按记录 id 组织产物（AGENTS.md 第 12 节） |

## 4. 接入流程（后续实现）

1. **Mastra**：`comfySubmit` 从环境变量（如 `COMFY_ORG_API_KEY`）读取 Key，放进请求体 `extra_data.api_key_comfy_org`，不要让 Key 出现在工作流 JSON 或日志中；另加一个上传图片的工具（转发 `POST /upload/image`）。可以再加一个按模板名提交的工具：读取 `KnowFrame/knowframe-video.params.json` 和对应的 `.api.json`，按参数映射填入节点输入后提交，调用方只需传参数名和值。
2. **KnowFrame 接入层**：实现 `integrations/video-gen` 的 comfyui 适配器（`VIDEO_GEN_PROVIDER=comfyui`），通过 Mastra 的工具接口提交与轮询，下载 `comfyResult` 返回的 `files[].url`，校验是 MP4 后返回。`GenerateShotInput` 需要补上首帧图片、画幅、种子等字段。
3. **视频工作室**：渲染步骤先按镜头生成片段，存到 `video-studio/clips/<generationId>/attempt-<n>/shot-<k>.mp4`，再把片段交给 Remotion 合成字幕与转场。
4. **幂等**：`comfySubmit` 不会自动重试，提交超时也可能已经入队。每个镜头提交后立即保存 `promptId`，重试时先用 `comfyResult` 查已有任务，`succeeded` 直接取结果、`running` 继续轮询，只有 `failed` / `not_found` 才重新提交。
5. **轮询与超时**：每 5 秒查一次，单个镜头最长等待约 10 分钟；镜头之间可以并行提交，并发数做成配置。

## 5. 成本与限制

- 每个镜头一次付费生成；30 秒的视频大约 3–6 段。重新生成脚本或修改镜头后，只需重新生成变化的镜头。
- 云端模型的结果不完全确定，相同种子也只是“相似”，mock 适配器仍要保持确定性输出。
- 生成内容可能被平台的内容审核拒绝，需要把失败原因写入生成任务的 `error`，由用户修改提示词后重试。

## 6. 社媒工作流：竖屏种草短视频

用于 TikTok、Instagram Reels、Facebook Reels、YouTube Shorts（9:16）。改编自 ComfyUI 官方模板库 [Comfy-Org/workflow_templates](https://github.com/Comfy-Org/workflow_templates)（MIT）的 `api_seedance2_5_r2v`（参考图生视频），只保存在 ComfyUI 中：

| ComfyUI 中的路径 | 格式 |
| --- | --- |
| `workflows/KnowFrame/social/knowframe-social-vertical-seeding.json` | 编辑器格式（工作流库 `KnowFrame/social` 文件夹） |
| `KnowFrame/social/knowframe-social-vertical-seeding.api.json` | API 格式 |
| `KnowFrame/social/knowframe-social.params.json` | 参数映射（以后新增的社媒工作流也登记在这里） |

节点：`1` LoadImage（产品图，`@image_1`）、`2` LoadImage（人物或场景参考图，`@image_2`，可选）→ `3` ByteDance2ReferenceNodeV2 → `4` SaveVideo（MP4 / H.264）。默认 9:16、15 秒、720p、生成环境音，`task_type=reference`。

- **模型不预设**：参数映射中 `model` 为必填项，模板里的 `Seedance 2.5` 只是占位。可选 `Seedance 2.5` / `2.5 Flash` / `2.5 Draft` / `2.0` / `2.0 Fast` / `2.0 Mini`。2.0 系列时长上限 15 秒（超过会在提交时报 `value_bigger_than_max`），Flash、2.0 Fast、2.0 Mini 最高 720p，Draft 只有 480p。
- **提示词由 KnowFrame 传入**：工作流内不加 LLM 节点。提示词用 `@image_1` / `@image_2` 指代参考图，按秒写分镜（前 2 秒抓眼球），不要求画面文字，字幕由 Remotion 叠加。模板中的英文提示词只是示例。
- **不传参考图**：删除节点 `2`，并删除节点 `3` 的输入 `model.reference_images.image_2`，同时从提示词中去掉 `@image_2`。
- **画幅**：Seedance 不支持 4:5，Instagram 和 Facebook 信息流视频用 `3:4` 或 `1:1`。
- **校验（2026-12-10）**：完整版、去掉参考图、切换为 2.5 Flash、切换为 2.0（保留或删除 `model.task_type` 均可）都返回 `node_errors: {}`，执行到节点 `3` 报 Unauthorized（未配置 Key，未扣费）。编辑器格式可在 ComfyUI 页面正常打开。

## 7. 社媒工作流：分镜视频（Kling 3.0 Omni）

把 KnowFrame 的脚本镜头直接映射成分镜，一次生成一段多镜头视频。改编自官方模板 `api_kling_o3_i2v`（MIT）。

| ComfyUI 中的路径 | 格式 |
| --- | --- |
| `workflows/KnowFrame/social/knowframe-social-storyboard.json` | 编辑器格式 |
| `KnowFrame/social/knowframe-social-storyboard.api.json` | API 格式 |

节点：`1` LoadImage（产品图）、`2` LoadImage（人物或场景图，可选）→ `3` BatchImagesNode（合并参考图）→ `4` KlingOmniProImageToVideoNode（`kling-v3-omni`）→ `5` SaveVideo。默认 9:16、720p、带声音，4 段分镜（3 + 5 + 4 + 3 = 15 秒）。

- **镜头映射**：`storyboards` 取 `1 storyboard` 到 `6 storyboards`，每段有 `storyboard_<k>_prompt`（最多 512 字符）和 `storyboard_<k>_duration`。KnowFrame 镜头数超过 6 时拆成多次调用。
- **时长**：各段时长之和必须等于 `duration`（3–15 秒）。不相等时提交校验能通过，但执行时报错 `Total storyboard duration ... must equal the global duration`。
- **引用参考图**：分镜提示词里写 `<<<image_1>>>`、`<<<image_2>>>`。ComfyUI 只会把主提示词里的 `@image1` 自动转换成这种写法，分镜提示词不会转换。启用分镜后主提示词被忽略。
- **参考图**：1–7 张，按顺序接到节点 3 的 `images.image0`、`images.image1`…。每张图边长至少 300px，宽高比在 1:2.5 到 2.5:1 之间。
- **价格**（ComfyUI 价格标签）：720p 带声音约 $0.112/秒，1080p 约 $0.14/秒，15 秒约 $1.7–2.1。

## 8. 社媒工作流：关键帧视频（Kling 4.0）

把 KnowFrame 的多张图片按顺序作为关键帧，由模型补出中间的运动。改编自官方模板 `api_kling4_i2v`（MIT）。

| ComfyUI 中的路径 | 格式 |
| --- | --- |
| `workflows/KnowFrame/social/knowframe-social-keyframes.json` | 编辑器格式 |
| `KnowFrame/social/knowframe-social-keyframes.api.json` | API 格式 |

节点：`1` LoadImage（首帧）、`2` LoadImage（中间帧，可选）、`3` LoadImage（尾帧，可选）→ `4` Kling4ImageToVideoNode（`kling-4.0`）→ `5` SaveVideo。默认 720p、10 秒。

- **画幅**：节点没有画幅参数，视频画幅跟随首帧。竖屏平台要先把图片裁成 9:16。
- **关键帧**：最多 10 张（首帧 + 8 张中间帧 + 尾帧），中间帧均匀分布在时间轴上。更多中间帧接到 `model.middle_frames.middle_frame_2..8`；不需要中间帧或尾帧时删除对应节点和输入。
- **提示词**：用 `@Image1`、`@Image2`… 按首帧、中间帧、尾帧的顺序指代。提示词里出现的 `@ImageN` 不能超过实际连接的帧数，否则执行时报错 `The prompt mentions @Image2, but 1 image input(s) are connected`。
- **时长**：3–30 秒。

两个工作流的参数和规则都登记在 `KnowFrame/social/knowframe-social.params.json`（每个模板多了一个 `rules` 字段，列出调用方要遵守的结构调整）。

校验（2026-12-10）：保存的两个 API 模板，加上分镜版“单张参考图 + 1 段分镜”和关键帧版“只有首帧”两种变体，提交都返回 `node_errors: {}`，执行到生成节点报 Unauthorized（未配置 Key，未扣费）。Unauthorized 出现在节点自身的检查之后，所以分镜时长、图片尺寸、帧数引用这些检查都已通过；时长不匹配和多余 `@Image2` 两种错误也已实测会被拦下。编辑器格式重新打开后导出的 API 与保存的 API 模板完全一致。

## 9. HappyWan 镜头视频工作流（百炼）

使用 ComfyUI 服务器上已安装的自定义节点包 [ComfyUI-Wan3.0-API](https://github.com/magicwang1111/ComfyUI-Wan3.0-API) 中的 HappyWan 节点（`HappyWan` 分类），经阿里云百炼生成。按第 3 节的方式每个镜头提交一次，生成的片段交给 Remotion 合成字幕与转场。

| ComfyUI 中的路径 | 格式 |
| --- | --- |
| `workflows/KnowFrame/happywan/knowframe-happywan-{i2v,t2v,r2v}.json` | 编辑器格式（工作流库 `KnowFrame/happywan` 文件夹） |
| `KnowFrame/happywan/knowframe-happywan-{i2v,t2v,r2v}.api.json` | API 格式 |
| `KnowFrame/happywan/knowframe-happywan.params.json` | 参数映射与调用规则（`rules`） |

| 模板 | 节点 | 何时使用 |
| --- | --- | --- |
| `i2v` 首帧生视频 | `1` LoadImage（首帧）→ `2` HappyWan Frame To Video → `3` Wan 3.0 API Preview Video（下载 MP4）+ `4` Preview as Text（task_id） | 第一个镜头，生成任务有参考图时 |
| `t2v` 文生视频 | `2` HappyWan Text To Video → `3` 保存 + `4` task_id | 没有图片的镜头 |
| `r2v` 参考生视频 | `1` LoadImage（图1 产品图）、`2` LoadImage（图2 场景或人物，可选）→ `3` HappyWan Reference To Video（`reference`）→ `4` 保存 + `5` task_id | 需要每个镜头都保持同一产品外观时 |

- **鉴权与计费**：Key 在 ComfyUI 服务器插件的 `config.json` / `config.local.json`（`provider=bailian`、`bailian_*`、`oss_*`）中配置，`/prompt` 请求体不需要带 Key。**提交即付费生成**，不像 Partner 节点那样没有 Key 时会报 Unauthorized，因此不能用“提交一次看报错”的方式校验。
- **模型**：`model` 取 `happywan`（默认）或 `happywan-prime`。
- **提示词**：HappyWan 没有反向提示词、种子和提示词扩写，`negativePrompt` 以 `Avoid: …` 追加在提示词末尾。参考生视频用“图1”“图2”指代参考图，图N 对应输入口 `image_NN`。
- **时长与画幅**：时长 2–45 秒（`-1` 为模型自动决定，KnowFrame 不用），一个镜头不需要再拆段；`ratio` 直接填生成任务的 `9:16` / `16:9` / `1:1`。首帧模式下非 `adaptive` 画幅与首帧比例不一致时的处理方式尚未实测。
- **图片**：先 `POST /upload/image` 上传，边长 256–5760 px，宽高比 0.4–2.5，不超过 10 MB。本地图片由插件上传到私有 OSS 后以签名链接传给百炼。
- **声音**：节点 `audio` 默认开启；KnowFrame 按生成任务的 `clipAudio` 传值（新任务默认开启，可手动关闭）。开启时素材带原生环境音与动作声，镜头合成保留原声；关闭时成片为静音轨。`audio: true` 才写入素材快照，关闭时旧素材哈希不变、继续复用。
- **字幕**：生成任务的 `captionsEnabled`（默认开启）决定成片是否烧录字幕。字幕只在合成阶段烧录，不进入镜头提示词与素材哈希，切换开关时已有素材全部复用、不重新计费；脚本的负面提示词始终包含 `on-screen text, subtitles, captions, watermark`，避免素材画面自带文字。
- **镜头衔接**：`return_last_frame=true` 时节点从 `last_frame_url` 输出尾帧图片链接，调用方下载并上传后可作为下一镜头的首帧；默认关闭，镜头之间按硬切处理。
- **输出**：保存节点没有文件名前缀，MP4 固定存到 ComfyUI `output/video`。从 `/history/<promptId>` 的 `outputs["<保存节点>"].images[0]` 取 `filename` / `subfolder`，经 `/api/view?type=output` 下载后，由 KnowFrame 按 `video-studio/clips/<generationId>/attempt-<n>/shot-<k>.mp4` 存放。
- **幂等**：生成节点在服务器上同步等待（最长 `bailian_max_wait_seconds`，默认 3600 秒）。task_id 节点的输出在 `outputs["<task_id 节点>"].text[0]`；执行失败但已拿到 task_id 时，用 HappyWan Query Task 节点按 task_id 查询结果，不要重新提交，否则会再次扣费。
- **校验（2026-12-10）**：三个工作流在 ComfyUI 前端（1.59.15）打开后导出的 API 与保存的 API 模板完全一致；所有输入名、枚举值和连线类型与服务器 `/api/object_info` 一致。因为提交即扣费，**没有提交执行**，生成效果、首帧画幅和参考图效果尚未实测。

## 10. KnowFrame 代码接入（第一版）

已实现 KnowFrame NestJS → VIDEO_GEN_PORT → ComfyUI，工作流固定为 happywan-t2v-v1（第 9 节 t2v 的节点与参数）。不经过 Mastra 工具，也不在运行时读取远端可变模板。Mastra 继续生成脚本与镜头描述。

启用步骤：

1. 执行 pnpm db:migrate，创建 video_clips 和任务生成选项。
2. apps/server/.env 配置 VIDEO_GEN_PROVIDER=comfyui、COMFYUI_API_URL=http://127.0.0.1:8188、STORAGE_PROVIDER=local；成片由 video 模块的镜头合成服务（ffmpeg，FFMPEG_PATH / FFPROBE_PATH）拼接、烧录字幕并按 clipAudio 保留或静音原声，不再使用 VIDEO_RENDERER 的旧渲染器；重启 API/worker。
3. 在生成视频页确认设定图后生成视频（已不再有静态图出片和“ComfyUI 镜头生成”开关，生成视频一律调用 HappyWan）。画质、模型、生成方式、引导方式与“生成画面声音”在页面选择；画质未选时取 COMFYUI_VIDEO_RESOLUTION（默认 720P）。
4. 查看逐镜头状态与片段预览；再次合成复用素材，修改字幕不重新计费，勾选明确结束的镜头才会重做。

纠正早期方案的恢复约定：not_found 和超时不能触发自动重提。提交前写入 submitting；提交响应丢失时用 extra_data.knowframe_request_id 核对队列和最近历史，核对不到标 unknown 并停止。已知 promptId 的任务只查询原任务，下载失败只重试下载。固定 seed 不保证云端结果复现，HappyWan 首版不传 seed。

本版本保存可取得的厂商 task_id。若仅保存节点失败，会通过不含生成节点的 HappyWan Query Task 查询原结果，再由 KnowFrame 从受限的百炼 OSS 下载域名取回；不会重新付费生成。插件在云端创建任务后、输出 task_id 前退出时仍存在人工核对窗口。ComfyUI 历史被清理或实例重启后也可能无法自动恢复。未知状态不开放付费重做按钮，避免重复计费。

本地离线测试覆盖适配器与恢复流程；本地色块素材可通过 RUN_CLIP_RENDER_SMOKE=1 验证 FFmpeg/Remotion 合成。真实云端生成验收须单独记录，不把节点结构校验或本地合成测试当作云端成功。

## 11. 存储归属调整（2026-12-10）

KnowFrame 新建任务使用 happywan-t2v-v2：生成节点 2 不变，节点 3 改为 PreviewAny 输出视频 URL，节点 4 输出 task id；不再经过 ComfyUI 的视频下载保存节点。下载、校验、OSS 持久化由 KnowFrame 负责，OSS 凭据不传入 ComfyUI。v1 历史记录继续兼容，已有素材不会因为升级重做。

ComfyUI 插件需要向云端传递参考图时，使用独立的临时 Bucket。KnowFrame 使用自己的长期 Bucket，建议分别授予两套 RAM 凭据最小权限。配置与迁移步骤见 [KnowFrame 存储说明](../apps/server/src/integrations/storage/README.md)。
