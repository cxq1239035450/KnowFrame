/**
 * @file 新建角色面板
 * @description 支持一步完成“选参考照片 → AI 识别外观与服装草稿 → 创建角色并自动上传/关联所选图片”；创建成功但部分图片上传失败时仍切换到新角色详情，避免用户重试触发重名错误；组件卸载时自动释放本地图片预览 URL。
 */
import {
  type Asset,
  type AssetAuthenticity,
  CHARACTER_MAX_IMAGES,
  type CharacterImageRole,
  type CreateCharacterRequest,
} from '@knowframe/shared'
import { App, Divider, Form } from 'antd'
import { useEffect, useRef, useState } from 'react'
import {
  assignNewCharacterImageRoles,
  buildCharacterImageForm,
  buildExtractTraitsForm,
  type CharacterFormValues,
  mergeExtractedTraits,
} from '@/lib/characters'
import { getErrorMessage } from '@/lib/request'
import type { CharacterDrawerApi, StagedCharacterImage } from './character-drawer.types'
import { CharacterInfoForm } from './CharacterInfoForm'
import { CharacterStagedImagesSection } from './CharacterStagedImagesSection'

interface CharacterCreatePanelProps {
  api: Pick<
    CharacterDrawerApi,
    | 'useCreateCharacter'
    | 'useUploadCharacterImage'
    | 'useAddCharacterImageFromAsset'
    | 'useExtractCharacterTraits'
    | 'usePickableCharacterAssets'
  >
  onCreated: (id: string) => void
}

export function CharacterCreatePanel({
  api,
  onCreated,
}: CharacterCreatePanelProps): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<CharacterFormValues>()
  const [staged, setStaged] = useState<StagedCharacterImage[]>([])
  const [submitting, setSubmitting] = useState(false)
  const urlsRef = useRef<Set<string>>(new Set())
  const create = api.useCreateCharacter()
  const upload = api.useUploadCharacterImage()
  const addAsset = api.useAddCharacterImageFromAsset()
  const extract = api.useExtractCharacterTraits()

  useEffect(() => {
    const urls = urlsRef.current
    return () => {
      for (const url of urls) URL.revokeObjectURL(url)
      urls.clear()
    }
  }, [])

  const addUploads = (files: File[], authenticity: AssetAuthenticity): void => {
    setStaged(prev => {
      const roles = assignNewCharacterImageRoles(prev.length, files.length)
      const next: StagedCharacterImage[] = roles.flatMap((role, index) => {
        const file = files[index]
        if (!file) return []
        const previewUrl = URL.createObjectURL(file)
        urlsRef.current.add(previewUrl)
        return [
          {
            key: `upload-${crypto.randomUUID()}`,
            kind: 'upload' as const,
            name: file.name,
            file,
            previewUrl,
            role,
            authenticity,
          },
        ]
      })
      return [...prev, ...next]
    })
  }

  const addFromLibrary = (asset: Asset): void => {
    setStaged(prev => {
      if (prev.some(item => item.kind === 'asset' && item.asset.id === asset.id)) return prev
      const [role] = assignNewCharacterImageRoles(prev.length, 1)
      if (!role || prev.length >= CHARACTER_MAX_IMAGES) return prev
      return [
        ...prev,
        {
          key: `asset-${asset.id}`,
          kind: 'asset',
          name: asset.name,
          asset,
          previewUrl: asset.mediaUrl,
          role,
        },
      ]
    })
  }

  const removeStaged = (key: string): void => {
    setStaged(prev => {
      const target = prev.find(item => item.key === key)
      if (target?.kind === 'upload') {
        URL.revokeObjectURL(target.previewUrl)
        urlsRef.current.delete(target.previewUrl)
      }
      return prev.filter(item => item.key !== key)
    })
  }

  const updateRole = (key: string, role: CharacterImageRole): void => {
    setStaged(prev => prev.map(item => (item.key === key ? { ...item, role } : item)))
  }

  const extractTraits = (): void => {
    const files: File[] = []
    const assetIds: string[] = []
    for (const item of staged) {
      if (item.kind === 'upload') files.push(item.file)
      else assetIds.push(item.asset.id)
    }
    extract.mutate(buildExtractTraitsForm({ files, assetIds }), {
      onSuccess: traits => {
        const current = form.getFieldsValue(['appearance', 'wardrobe'])
        form.setFieldsValue(mergeExtractedTraits(current, traits))
        void message.success('已从图片提取外观与服装，可按需微调')
      },
      onError: error => void message.error(getErrorMessage(error)),
    })
  }

  const submit = async (body: CreateCharacterRequest): Promise<void> => {
    setSubmitting(true)
    try {
      const created = await create.mutateAsync(body)
      let failedCount = 0
      for (const item of staged) {
        try {
          if (item.kind === 'upload') {
            await upload.mutateAsync({
              id: created.id,
              form: buildCharacterImageForm(item.file, item.role, item.authenticity),
            })
          } else {
            await addAsset.mutateAsync({
              id: created.id,
              body: { assetId: item.asset.id, role: item.role },
            })
          }
        } catch {
          failedCount += 1
        }
      }
      if (failedCount > 0) {
        void message.warning(`角色已创建，其中 ${failedCount} 张图片添加失败，可在下方重新添加`)
      } else if (staged.length > 0) {
        void message.success(`已创建角色并添加 ${staged.length} 张参考图`)
      } else {
        void message.success('已创建角色，可以继续添加图片或生成设定图')
      }
      onCreated(created.id)
    } catch (error) {
      void message.error(getErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <CharacterStagedImagesSection
        items={staged}
        disabled={submitting}
        extracting={extract.isPending}
        usePickableAssets={api.usePickableCharacterAssets}
        onAddUploads={addUploads}
        onAddAsset={addFromLibrary}
        onRoleChange={updateRole}
        onRemove={removeStaged}
        onExtractTraits={extractTraits}
      />
      <Divider />
      <CharacterInfoForm
        form={form}
        submitText={staged.length > 0 ? `创建角色并保存 ${staged.length} 张图片` : '创建角色'}
        submitting={submitting}
        onSubmit={values => void submit(values)}
      />
    </>
  )
}
