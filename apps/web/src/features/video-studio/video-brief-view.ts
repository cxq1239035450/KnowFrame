/**
 * @file 对话创建脚本展示规则
 * @description 脚本要点卡片的纯函数：字段分组与外贸分组的显示条件、字段取值与默认值的中文展示（选项与新建表单共用）、来源标签、缺项对应的字段、卡片修改（来源记为手动，切换方向时修正预设）、把要点转为表单草稿（“在表单中调整”）、把校验后的创建请求组装为 multipart 表单，以及新建方式与新建脚本会话 id 在浏览器中的记忆。
 */
import {
  applyVideoBriefPatch,
  composeCreativeBrief,
  type CreateVideoGenerationRequest,
  DEFAULT_OUTPUT_LANGUAGE,
  DEFAULT_PUBLISH_MARKET,
  DEFAULT_PUBLISH_PLACEMENT,
  findVideoTradePreset,
  VIDEO_CAMERA_MOTIONS,
  VIDEO_CONTENT_DIRECTIONS,
  VIDEO_DEFAULT_ASPECT_RATIO,
  VIDEO_DEFAULT_CLIP_AUDIO,
  VIDEO_DEFAULT_DURATION_SEC,
  VIDEO_INQUIRY_CTAS,
  VIDEO_PACES,
  VIDEO_PRIMARY_FORMATS,
  VIDEO_TONES,
  VIDEO_TRADE_PRESETS,
  VideoBriefFieldSource,
  VideoBriefFieldsSchema,
  type VideoBriefFieldKey,
  type VideoBriefFields,
  type VideoBriefState,
  VideoClipGuideMode,
  VideoContentDirection,
  VideoContentTemplate,
  VideoTradePresetId,
} from '@knowframe/shared'
import { z } from 'zod'
import { workspaceStorageKey } from '@/lib/workspace'
import type { GenerationDraft } from './generation-draft'
import { RECOMMENDED_FIELDS } from './generation-defaults'
import {
  type GenerationFormValues,
  getPlacementChangeDefaults,
  type ImageAttachment,
  INITIAL_GENERATION_VALUES,
} from './generation-form'
import {
  ASPECT_RATIO_OPTIONS,
  LANGUAGE_OPTIONS,
  MARKET_OPTIONS,
  PLACEMENT_OPTION_GROUPS,
} from './publish-options'
import {
  GENERATION_MODE_OPTIONS,
  GENERATION_MODE_TEMPLATE,
  getTradePresetDefaults,
  resolvePresetForDirection,
} from './trade-preset-form'
import {
  captionsLabel,
  CLIP_GUIDE_MODE_META,
  CLIP_MODEL_OPTIONS,
  CLIP_SPLIT_MODE_META,
  clipAudioLabel,
} from './video-clips'

export type ScriptCreateMode = 'form' | 'chat'

export const SCRIPT_CREATE_MODE_OPTIONS: { value: ScriptCreateMode; label: string }[] = [
  { value: 'form', label: '表单填写' },
  { value: 'chat', label: '对话创建' },
]

export const VIDEO_BRIEF_CHAT_PROMPTS: readonly string[] = [
  '我有产品图，做一条 TikTok 带货视频',
  '根据行业热点出一条选题',
  '把这段文案做成 30 秒视频',
]

export const NEW_DIRECTIONS_PROMPT = '换一批创意方向，和之前的方向区别更明显一些。'

export interface BriefFieldGroup {
  key: 'content' | 'spec' | 'style' | 'trade' | 'character' | 'clip'
  title: string
  fields: readonly VideoBriefFieldKey[]
}

export const BRIEF_FIELD_GROUPS: readonly BriefFieldGroup[] = [
  {
    key: 'content',
    title: '内容',
    fields: ['inputText', 'contentTemplate', 'topicId', 'creativeBrief'],
  },
  {
    key: 'spec',
    title: '规格',
    fields: ['placement', 'market', 'outputLanguage', 'durationSec', 'aspectRatio'],
  },
  {
    key: 'style',
    title: '风格',
    fields: ['contentStyle', 'visualStyle', 'clipAudio', 'captionsEnabled'],
  },
  {
    key: 'trade',
    title: '外贸',
    fields: [
      'presetId',
      'contentDirection',
      'targetBuyer',
      'coreMessage',
      'ctaId',
      'primaryFormat',
      'pace',
      'tone',
      'cameraMotion',
    ],
  },
  { key: 'character', title: '角色', fields: ['characterIds'] },
  { key: 'clip', title: '视频生成方式', fields: ['clipGuideMode', 'clipSplitMode', 'clipModel'] },
]

/** 未指定创作模板时与服务端一致：有外贸预设按外贸产品处理 */
export function isTradeBrief(fields: VideoBriefFields): boolean {
  if (fields.contentTemplate) return fields.contentTemplate === VideoContentTemplate.TRADE_PRODUCT
  return Boolean(fields.presetId)
}

export function visibleBriefGroups(fields: VideoBriefFields): BriefFieldGroup[] {
  const trade = isTradeBrief(fields)
  return BRIEF_FIELD_GROUPS.filter(group => group.key !== 'trade' || trade)
}

export interface BriefOption {
  value: string
  label: string
}

function toOptions(items: readonly { id: string; label: string }[]): BriefOption[] {
  return items.map(item => ({ value: item.id, label: item.label }))
}

/** 下拉字段的选项，与新建表单使用同一套名称 */
export const BRIEF_SELECT_OPTIONS: Partial<Record<VideoBriefFieldKey, BriefOption[]>> = {
  contentTemplate: GENERATION_MODE_OPTIONS.map(option => ({
    value: GENERATION_MODE_TEMPLATE[option.value],
    label: option.label,
  })),
  placement: PLACEMENT_OPTION_GROUPS.flatMap(group => group.options),
  market: MARKET_OPTIONS,
  outputLanguage: LANGUAGE_OPTIONS,
  aspectRatio: ASPECT_RATIO_OPTIONS,
  presetId: toOptions(VIDEO_TRADE_PRESETS),
  contentDirection: toOptions(VIDEO_CONTENT_DIRECTIONS),
  primaryFormat: toOptions(VIDEO_PRIMARY_FORMATS),
  pace: toOptions(VIDEO_PACES),
  tone: toOptions(VIDEO_TONES),
  cameraMotion: toOptions(VIDEO_CAMERA_MOTIONS),
  ctaId: toOptions(VIDEO_INQUIRY_CTAS),
  clipGuideMode: Object.values(VideoClipGuideMode).map(value => ({
    value,
    label: CLIP_GUIDE_MODE_META[value].label,
  })),
  clipSplitMode: Object.entries(CLIP_SPLIT_MODE_META).map(([value, meta]) => ({
    value,
    label: meta.label,
  })),
  clipModel: CLIP_MODEL_OPTIONS,
}

export type BriefEditorKind =
  | 'textarea'
  | 'text'
  | 'style'
  | 'number'
  | 'switch'
  | 'topic'
  | 'characters'
  | 'preset'
  | 'placement'
  | 'select'

const EDITOR_KINDS: Partial<Record<VideoBriefFieldKey, BriefEditorKind>> = {
  inputText: 'textarea',
  creativeBrief: 'textarea',
  coreMessage: 'textarea',
  targetBuyer: 'text',
  contentStyle: 'style',
  visualStyle: 'style',
  durationSec: 'number',
  clipAudio: 'switch',
  captionsEnabled: 'switch',
  topicId: 'topic',
  characterIds: 'characters',
  presetId: 'preset',
  placement: 'placement',
}

export function briefEditorKind(key: VideoBriefFieldKey): BriefEditorKind {
  return EDITOR_KINDS[key] ?? 'select'
}

/** 未填写时创建使用的值（与新建生成任务 schema 的默认值一致）；没有默认值的字段由 Agent 决定 */
export function briefDefaultValue(
  fields: VideoBriefFields,
  key: VideoBriefFieldKey,
): VideoBriefFields[VideoBriefFieldKey] {
  const defaults: VideoBriefFields = {
    durationSec: VIDEO_DEFAULT_DURATION_SEC,
    aspectRatio: VIDEO_DEFAULT_ASPECT_RATIO,
    placement: DEFAULT_PUBLISH_PLACEMENT,
    market: DEFAULT_PUBLISH_MARKET,
    outputLanguage: DEFAULT_OUTPUT_LANGUAGE,
    clipAudio: VIDEO_DEFAULT_CLIP_AUDIO,
    captionsEnabled: true,
    contentTemplate: fields.presetId
      ? VideoContentTemplate.TRADE_PRODUCT
      : VideoContentTemplate.FREE,
    clipGuideMode: INITIAL_GENERATION_VALUES.clipGuideMode,
    clipSplitMode: INITIAL_GENERATION_VALUES.clipSplitMode,
  }
  return defaults[key]
}

export interface BriefLookups {
  topicName: (id: string) => string | undefined
  characterName: (id: string) => string | undefined
}

export function formatBriefValue(
  key: VideoBriefFieldKey,
  value: unknown,
  lookups: BriefLookups,
): string {
  if (value === undefined || value === '' || (Array.isArray(value) && !value.length)) {
    return '未指定'
  }
  if (key === 'clipAudio') return clipAudioLabel(value === true)
  if (key === 'captionsEnabled') return captionsLabel(value === true)
  if (key === 'durationSec') return `${String(value)} 秒`
  if (key === 'topicId' && typeof value === 'string') {
    return lookups.topicName(value) ?? '不可用的行业'
  }
  if (key === 'characterIds' && Array.isArray(value)) {
    return value.map(id => lookups.characterName(String(id)) ?? '不可用的角色').join('、')
  }
  const option = BRIEF_SELECT_OPTIONS[key]?.find(item => item.value === value)
  return option?.label ?? String(value)
}

export interface BriefFieldView {
  text: string
  /** 字段未填写，展示的是默认值或“未指定” */
  unset: boolean
}

export function describeBriefField(
  fields: VideoBriefFields,
  key: VideoBriefFieldKey,
  lookups: BriefLookups,
): BriefFieldView {
  const value = fields[key]
  if (value !== undefined) return { text: formatBriefValue(key, value, lookups), unset: false }
  const fallback = briefDefaultValue(fields, key)
  return { text: formatBriefValue(key, fallback, lookups), unset: true }
}

export interface BriefSourceMeta {
  label: string
  color: string
}

const SOURCE_META: Record<VideoBriefFieldSource, BriefSourceMeta> = {
  [VideoBriefFieldSource.CHAT]: { label: '对话提取', color: 'blue' },
  [VideoBriefFieldSource.USER]: { label: '手动', color: 'gold' },
  [VideoBriefFieldSource.DEFAULT]: { label: '默认', color: 'default' },
}

export function briefSourceMeta(state: VideoBriefState, key: VideoBriefFieldKey): BriefSourceMeta {
  if (state.fields[key] === undefined) return SOURCE_META[VideoBriefFieldSource.DEFAULT]
  return SOURCE_META[state.sources[key] ?? VideoBriefFieldSource.CHAT]
}

/** 与 findMissingVideoBriefItems 的缺项一一对应，卡片上高亮需要补充的字段 */
export function missingBriefFields(state: VideoBriefState): Set<VideoBriefFieldKey> {
  const missing = new Set<VideoBriefFieldKey>()
  if (!state.fields.inputText?.trim() && !state.hasImage) missing.add('inputText')
  if (state.fields.clipGuideMode === VideoClipGuideMode.FIRST_FRAME && !state.hasFirstFrame) {
    missing.add('clipGuideMode')
  }
  if (
    state.fields.contentTemplate === VideoContentTemplate.TRADE_PRODUCT &&
    !state.fields.presetId
  ) {
    missing.add('presetId')
  }
  return missing
}

const isEmptyValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && !value.trim()) ||
  (Array.isArray(value) && !value.length)

function clearBriefField(state: VideoBriefState, key: VideoBriefFieldKey): VideoBriefState {
  if (state.fields[key] === undefined) return state
  const fields = { ...state.fields }
  const sources = { ...state.sources }
  delete fields[key]
  delete sources[key]
  return { ...state, fields, sources }
}

/**
 * 卡片上修改一个字段，来源记为手动；值为空时清除该字段（创建时取默认值）。
 * 切换外贸内容方向时把预设修正为该方向可用的预设，改为外贸产品且未选预设时填入默认预设。
 */
export function setBriefField(
  state: VideoBriefState,
  key: VideoBriefFieldKey,
  value: unknown,
): VideoBriefState {
  if (isEmptyValue(value)) return clearBriefField(state, key)
  const parsed = VideoBriefFieldsSchema.partial().safeParse({ [key]: value })
  if (!parsed.success) return state
  const set: VideoBriefFields = { ...parsed.data }
  if (set.contentDirection) {
    const presetId = resolvePresetForDirection(set.contentDirection, state.fields.presetId)
    if (presetId) set.presetId = presetId
  }
  if (set.contentTemplate === VideoContentTemplate.TRADE_PRODUCT && !state.fields.presetId) {
    set.presetId = INITIAL_GENERATION_VALUES.presetId ?? VideoTradePresetId.PRODUCT_OVERVIEW
    set.contentDirection = state.fields.contentDirection ?? VideoContentDirection.PRODUCT
  }
  return applyVideoBriefPatch(state, set, VideoBriefFieldSource.USER).state
}

/** 再次点击已选方向时取消选择 */
export function toggleBriefDirection(state: VideoBriefState, id: string): VideoBriefState {
  return { ...state, selectedDirectionId: state.selectedDirectionId === id ? null : id }
}

export interface BriefFormDraft {
  draft: GenerationDraft
  /** 需要在表单中重新选择的图片 */
  lostImages: string[]
}

function definedFields(fields: VideoBriefFields): Partial<GenerationFormValues> {
  const { contentTemplate: _template, ...rest } = fields
  return Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  ) as Partial<GenerationFormValues>
}

/** “在表单中调整”：未填写的字段取表单的推荐值，要点中明确填写的字段记为手动指定，不被推荐覆盖 */
export function briefToFormDraft(state: VideoBriefState): BriefFormDraft {
  const { fields } = state
  const mode = isTradeBrief(fields) ? 'trade' : 'free'
  const presetId = fields.presetId ?? INITIAL_GENERATION_VALUES.presetId
  const contentDirection =
    fields.contentDirection ??
    (fields.presetId ? findVideoTradePreset(fields.presetId)?.directions[0] : undefined) ??
    INITIAL_GENERATION_VALUES.contentDirection
  const placement = fields.placement ?? INITIAL_GENERATION_VALUES.placement
  const values: GenerationFormValues = {
    ...INITIAL_GENERATION_VALUES,
    ...getPlacementChangeDefaults(mode, placement),
    ...(mode === 'trade' && presetId ? getTradePresetDefaults(presetId) : {}),
    ...definedFields(fields),
    mode,
    presetId,
    contentDirection,
    placement,
    creativeBrief: composeCreativeBrief(state) ?? '',
  }
  const lostImages = [
    ...(state.hasImage ? ['产品原图'] : []),
    ...(state.hasFirstFrame ? ['首帧图'] : []),
  ]
  return {
    draft: {
      values,
      manual: RECOMMENDED_FIELDS.filter(key => fields[key] !== undefined),
      hadImage: state.hasImage,
    },
    lostImages,
  }
}

/** 校验通过的创建请求转为 multipart：数组用逗号分隔，企业画像固定为当前工作空间 */
export function buildBriefFormData(
  request: CreateVideoGenerationRequest,
  attachments: {
    enterpriseProfileId: string
    image?: ImageAttachment
    firstFrame?: ImageAttachment
  },
): FormData {
  const form = new FormData()
  for (const [key, value] of Object.entries(request)) {
    if (key === 'enterpriseProfileId' || isEmptyValue(value)) continue
    form.append(key, Array.isArray(value) ? value.join(',') : String(value))
  }
  form.append('enterpriseProfileId', attachments.enterpriseProfileId)
  const { image, firstFrame } = attachments
  if (image) form.append('image', image.blob, image.name)
  if (firstFrame && request.clipGuideMode === VideoClipGuideMode.FIRST_FRAME) {
    form.append('firstFrame', firstFrame.blob, firstFrame.name)
  }
  return form
}

const CREATE_MODE_KEY = 'knowframe.new-script-mode'

export function loadCreateMode(): ScriptCreateMode {
  try {
    return localStorage.getItem(CREATE_MODE_KEY) === 'chat' ? 'chat' : 'form'
  } catch {
    return 'form'
  }
}

export function saveCreateMode(mode: ScriptCreateMode): void {
  try {
    localStorage.setItem(CREATE_MODE_KEY, mode)
  } catch {
    // 禁用存储时只是不记住选择。
  }
}

const conversationKey = (): string => workspaceStorageKey('knowframe.video-brief-chat')

export function loadBriefConversationId(): string | undefined {
  try {
    return z.uuid().safeParse(sessionStorage.getItem(conversationKey())).data
  } catch {
    return undefined
  }
}

export function saveBriefConversationId(id: string | undefined): void {
  try {
    if (id) sessionStorage.setItem(conversationKey(), id)
    else sessionStorage.removeItem(conversationKey())
  } catch {
    // 禁用存储时关闭弹窗后从新会话开始。
  }
}
