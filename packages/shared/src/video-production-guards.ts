/**
 * @file 视频生成前合规阻断规则
 * @description 在进入付费镜头生成前检查脚本、分镜与发布文案是否残留“[待补充：…]”占位信息，或是否将标注为“【需实拍素材】”的分镜直接交给 AI 画面冒充真实工厂、检测与出货实拍。前后端共用同一判定（素材拓展也据此排除需实拍分镜），草稿保存与 Bot 审核仍允许带标记流转。
 */
import type { VideoShot } from './schemas/video-studio.schema'

/** 需要真实实拍素材的分段在 shots[].visual 中的标注 */
export const VIDEO_LIVE_FOOTAGE_MARK = '【需实拍素材】'
/** 素材或资料缺失时脚本中的占位写法前缀 */
export const VIDEO_MISSING_MARK = '[待补充：'

const MISSING_MARK_PATTERN = /\[待补充[：:]/

/** 标注为需实拍的分镜：不能用 AI 画面代替，素材拓展也不能为它生成图片 */
export function isLiveFootageShot(shot: Pick<VideoShot, 'visual'>): boolean {
  return shot.visual.includes(VIDEO_LIVE_FOOTAGE_MARK)
}

export function hasVideoMissingMark(text: string | null | undefined): boolean {
  return Boolean(text && MISSING_MARK_PATTERN.test(text))
}

export interface VideoProductionGuardInput {
  script?: string | null
  publishCopy?: string | null
  shots?: readonly Pick<VideoShot, 'visual' | 'caption'>[] | null
}

/** 返回阻断付费镜头生成的原因；无阻断项时返回 null */
export function findVideoProductionGuardIssue(input: VideoProductionGuardInput): string | null {
  const missingShots: number[] = []
  const liveFootageShots: number[] = []
  ;(input.shots ?? []).forEach((shot, index) => {
    if (hasVideoMissingMark(shot.visual) || hasVideoMissingMark(shot.caption)) {
      missingShots.push(index + 1)
    }
    if (isLiveFootageShot(shot)) {
      liveFootageShots.push(index + 1)
    }
  })
  if (missingShots.length > 0) {
    return `镜头 ${missingShots.join('、')} 仍含“${VIDEO_MISSING_MARK}…]”占位信息，请补充真实资料或改写后再生成视频`
  }
  if (hasVideoMissingMark(input.script)) {
    return `完整脚本仍含“${VIDEO_MISSING_MARK}…]”占位信息，请补充真实资料或删除占位后再生成视频`
  }
  if (hasVideoMissingMark(input.publishCopy)) {
    return `发布文案仍含“${VIDEO_MISSING_MARK}…]”占位信息，请补充真实资料或删除占位后再生成视频`
  }
  if (liveFootageShots.length > 0) {
    return `镜头 ${liveFootageShots.join('、')} 标注为“${VIDEO_LIVE_FOOTAGE_MARK}”，禁止直接用 AI 画面冒充真实实拍；请上传实拍参考图并改写画面说明（或改为示意表达并移除标注）后再生成视频`
  }
  return null
}
