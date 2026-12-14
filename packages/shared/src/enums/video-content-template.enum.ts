/**
 * @file 视频创作模板枚举
 * @description 定义新建生成任务时选择的创作模板：外贸产品（套外贸预设结构、需要产品三视图）与自由创作（不套外贸结构、不需要三视图）。模板决定三视图门槛、脚本提示词与审核口径，具体规则见 video-content-template.constants。
 */

export const VideoContentTemplate = {
  TRADE_PRODUCT: 'trade_product',
  FREE: 'free',
} as const
export type VideoContentTemplate = (typeof VideoContentTemplate)[keyof typeof VideoContentTemplate]
