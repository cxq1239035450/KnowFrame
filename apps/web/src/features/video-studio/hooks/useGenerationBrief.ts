/**
 * @file 脚本创作表单控制器
 * @description 维护推荐设置、手动覆盖和当前空间的会话草稿。文件需重新选择，校验通过后才提交，防止重复创建。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { App, Form, type FormInstance } from 'antd'
import { useRef, useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useWorkspace, useWorkspaceReady } from '@/lib/workspace-context'
import { useCreateVideoGeneration, useIndustryTopics } from '../api/video-studio.api'
import { clearGenerationDraft, loadGenerationDraft, saveGenerationDraft } from '../generation-draft'
import {
  getGenerationChange,
  getRecommendedValues,
  type RecommendedField,
} from '../generation-defaults'
import {
  buildGenerationFormData,
  type GenerationFormValues,
  INITIAL_GENERATION_VALUES,
} from '../generation-form'
import { usePreparedImage, type PreparedImageState } from './usePreparedImage'

interface GenerationBriefState {
  form: FormInstance<GenerationFormValues>
  mode: GenerationFormValues['mode']
  image: PreparedImageState
  topics: ReturnType<typeof useIndustryTopics>
  change: (changed: Partial<GenerationFormValues>) => void
  reset: () => void
  finish: (values: GenerationFormValues) => Promise<void>
  missingImage: boolean
  ready: boolean
  pending: boolean
  manual: RecommendedField[]
  restoreRecommended: () => void
  storageStatus: string
  error: string
  initialValues: GenerationFormValues
}

export function briefInitialValues(
  values: GenerationFormValues,
): Omit<GenerationFormValues, 'enterpriseProfileId'> {
  // WorkspaceProfileField 负责注入当前企业，避免草稿与字段同时声明企业初始值。
  const { enterpriseProfileId: _profile, ...initial } = values
  return initial
}

export function useGenerationBrief(
  onCreated: (generation: VideoGeneration) => void,
): GenerationBriefState {
  const { current } = useWorkspace()
  const ready = useWorkspaceReady()
  const { message } = App.useApp()
  const [form] = Form.useForm<GenerationFormValues>()
  const [draft] = useState(() => loadGenerationDraft(current.id))
  const [storageStatus, setStorageStatus] = useState(draft ? '已恢复草稿' : '')
  const [expectsImage, setExpectsImage] = useState(Boolean(draft?.hadImage))
  const [manual, setManual] = useState(draft?.manual ?? [])
  const [error, setError] = useState('')
  const submitLock = useRef(false)
  const create = useCreateVideoGeneration()
  const image = usePreparedImage()
  const missingImage = expectsImage && !image.image && !image.preparing && !image.error
  const topics = useIndustryTopics()
  const topicId = Form.useWatch('topicId', form)
  const mode = Form.useWatch('mode', form) ?? draft?.values.mode ?? INITIAL_GENERATION_VALUES.mode
  const topic = topics.data?.items.find(item => item.id === topicId)

  const save = (overrides = manual, hadImage = expectsImage): void => {
    const saved = saveGenerationDraft(current.id, {
      values: form.getFieldsValue(true),
      manual: overrides,
      hadImage,
    })
    setStorageStatus(saved ? '草稿已暂存' : '草稿未保存')
  }

  const change = (changed: Partial<GenerationFormValues>): void => {
    const nextTopic = topics.data?.items.find(item => item.id === changed.topicId)
    const next = getGenerationChange(changed, form.getFieldsValue(true), manual, nextTopic)
    if (Object.keys(next.patch).length) form.setFieldsValue(next.patch)
    setManual(next.manual)
    setError('')
    save(next.manual)
  }

  const restoreRecommended = (): void => {
    form.setFieldsValue(getRecommendedValues(form.getFieldsValue(true), topic))
    setManual([])
    save([])
  }

  const selectImage = async (file: File): Promise<void> => {
    form.setFields([{ name: 'inputText', errors: [] }])
    setExpectsImage(true)
    setError('')
    save(manual, true)
    await image.select(file)
  }

  const dismissImage = (): void => {
    setExpectsImage(false)
    image.clear()
    save(manual, false)
  }

  const reset = (): void => {
    form.resetFields()
    form.setFieldsValue({
      ...INITIAL_GENERATION_VALUES,
      contentStyle: '',
      coreMessage: '',
      targetBuyer: '',
      topicId: undefined,
    })
    image.clear()
    setExpectsImage(false)
    setManual([])
    setError('')
    setStorageStatus('')
    clearGenerationDraft()
  }

  const finish = async (values: GenerationFormValues): Promise<void> => {
    if (submitLock.current || !ready || image.preparing || missingImage || image.error) return
    if (!values.inputText?.trim() && !image.image) {
      form.setFields([{ name: 'inputText', errors: ['请填写文案或上传一张参考图。'] }])
      form.scrollToField('inputText', { focus: true, block: 'center' })
      return
    }
    if (values.topicId && !topic) {
      setError('请重新选择行业，或清空行业后继续。')
      form.scrollToField('topicId', { focus: true, block: 'center' })
      return
    }
    submitLock.current = true
    setError('')
    let generation: VideoGeneration
    try {
      generation = await create.mutateAsync(buildGenerationFormData(values, image.image))
    } catch (reason) {
      submitLock.current = false
      setError('提交失败，' + getErrorMessage(reason))
      return
    }
    clearGenerationDraft()
    message.success('已提交，正在生成脚本与提示词')
    onCreated(generation)
  }

  return {
    form,
    mode,
    image: { ...image, select: selectImage, clear: dismissImage },
    topics,
    change,
    reset,
    finish,
    missingImage,
    ready,
    pending: create.isPending,
    manual,
    restoreRecommended,
    storageStatus,
    error,
    initialValues: briefInitialValues(draft?.values ?? INITIAL_GENERATION_VALUES),
  }
}
