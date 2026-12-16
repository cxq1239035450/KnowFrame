/**
 * @file 角色卡常量
 * @description 角色名称与设定文字的长度上限、每个角色的图片数量上限、设定图修改意见长度、单次从图片提取角色设定的参考图数量上限，以及一个生成任务最多选用的角色数。角色名称上限与分镜资源名称一致，名称可直接作为分镜资源名绑定参考图。
 */
import { VIDEO_MAX_REFERENCE_NAME } from './video-studio.constants'

export const CHARACTER_MAX_NAME = VIDEO_MAX_REFERENCE_NAME
/** 外观、服装、性格、说话语气各自的长度上限 */
export const CHARACTER_MAX_TRAIT = 500
/** 每个角色最多保留的图片（含已生成成功的设定图） */
export const CHARACTER_MAX_IMAGES = 8
export const CHARACTER_MAX_SHEET_NOTE = 500
/** 单次从参考图识别角色外观与服装最多使用的图片数 */
export const CHARACTER_MAX_EXTRACT_IMAGES = 3
/** 预留给后续配音的音色 id 长度上限 */
export const CHARACTER_MAX_VOICE_ID = 100
/** 一个生成任务最多选用的角色数 */
export const VIDEO_MAX_CHARACTERS = 3
