/**
 * @file HappyWan 视频生成工作流
 * @description 文生视频 v2、图生视频 i2v-v1 与参考图生视频 r2v-v1 只输出云端结果链接与任务 id，由 KnowFrame 下载保存；图生视频先用 LoadImage 读取已上传到 ComfyUI 的首帧，再交给 Frame To Video 节点；参考图生视频按顺序用 LoadImage 读取各参考图，接到 Reference To Video 节点的动态输入 image_01、image_02…（提示词中称为 图1、图2…）。三类生成节点的 audio 输入取自快照（缺省为静音）。兼容 v1 恢复，不向 ComfyUI 传存储密钥。
 */
import { resolveVideoGenSpec, type VideoGenRequest } from './video-gen.port'

export const HAPPY_WAN_LEGACY_VERSION = 'happywan-t2v-v1'
export const HAPPY_WAN_WORKFLOW_VERSION = 'happywan-t2v-v2'
export const HAPPY_WAN_I2V_VERSION = 'happywan-i2v-v1'
export const HAPPY_WAN_R2V_VERSION = 'happywan-r2v-v1'
export const HAPPY_WAN_OUTPUT_NODE = '3'
export const HAPPY_WAN_TASK_NODE = '4'
const FIRST_FRAME_NODE = '5'
/** 参考图的 LoadImage 节点从 10 开始依次编号 */
const FIRST_REFERENCE_NODE = 10

/** 结果以云端链接文本输出（而不是 ComfyUI 本地文件）的工作流版本 */
export function hasRemoteResult(workflowVersion: string): boolean {
  return (
    workflowVersion === HAPPY_WAN_WORKFLOW_VERSION ||
    workflowVersion === HAPPY_WAN_I2V_VERSION ||
    workflowVersion === HAPPY_WAN_R2V_VERSION
  )
}

/** 图片上传到 ComfyUI 时使用的文件名：按内容哈希确定，重复上传会覆盖同一文件 */
export function comfyImageFileName(image: { sha256: string; extension: string }): string {
  return `knowframe-${image.sha256.slice(0, 32)}.${image.extension}`
}

/** Reference To Video 节点按连续编号读取动态图片输入 */
function referenceInputName(index: number): string {
  return `image_${String(index + 1).padStart(2, '0')}`
}

/** 已上传到 ComfyUI input 目录的图片文件名 */
export interface HappyWanUploadedImages {
  firstFrame?: string
  references?: string[]
}

export function buildHappyWanWorkflow(
  input: VideoGenRequest,
  uploaded: HappyWanUploadedImages = {},
): Record<string, unknown> {
  const spec = resolveVideoGenSpec(input)
  const i2v = input.workflowVersion === HAPPY_WAN_I2V_VERSION
  const r2v = input.workflowVersion === HAPPY_WAN_R2V_VERSION
  if (i2v && !uploaded.firstFrame) throw new Error('图生视频工作流缺少首帧图片')
  const references = uploaded.references ?? []
  if (r2v && references.length === 0) throw new Error('参考图生视频工作流缺少参考图')
  const generatorInputs = {
    prompt: input.description,
    resolution: spec.resolution,
    ratio: input.aspectRatio,
    duration: input.durationSec,
    audio: input.audio === true,
    return_last_frame: false,
    model: spec.model,
  }
  let generator: Record<string, unknown>
  const imageNodes: Record<string, unknown> = {}
  if (i2v) {
    generator = {
      class_type: 'HappyWan Preview Frame To Video',
      inputs: { ...generatorInputs, first_frame: [FIRST_FRAME_NODE, 0] },
    }
    imageNodes[FIRST_FRAME_NODE] = { class_type: 'LoadImage', inputs: { image: uploaded.firstFrame } }
  } else if (r2v) {
    const imageInputs: Record<string, [string, number]> = {}
    references.forEach((image, index) => {
      const node = String(FIRST_REFERENCE_NODE + index)
      imageInputs[referenceInputName(index)] = [node, 0]
      imageNodes[node] = { class_type: 'LoadImage', inputs: { image } }
    })
    generator = {
      class_type: 'HappyWan Preview Reference To Video',
      inputs: { ...generatorInputs, reference_task_type: 'reference', ...imageInputs },
    }
  } else {
    generator = { class_type: 'HappyWan Preview Text To Video', inputs: generatorInputs }
  }
  return {
    '2': generator,
    '3':
      input.workflowVersion === HAPPY_WAN_LEGACY_VERSION
        ? { class_type: 'Wan 3.0 API Preview Video', inputs: { video_url: ['2', 0] } }
        : { class_type: 'PreviewAny', inputs: { source: ['2', 0] } },
    '4': { class_type: 'PreviewAny', inputs: { source: ['2', 1] } },
    ...imageNodes,
  }
}
