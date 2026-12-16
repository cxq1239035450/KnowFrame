/**
 * @file 角色抽屉
 * @description 跨角色库与视频工作室复用的新建或维护角色抽屉：新建时支持先选参考图反推外观与服装并一步创建；已有角色可修改设定、从现有图片反推设定、批量管理图片、生成与确认设定图，并归档或恢复。设定图生成中时详情自动轮询。
 */
import { InboxOutlined, UndoOutlined } from '@ant-design/icons'
import { type Character, type CreateCharacterRequest, CharacterStatus } from '@knowframe/shared'
import { Alert, App, Button, Divider, Drawer, Form, Popconfirm, Result, Skeleton } from 'antd'
import {
  buildExtractTraitsForm,
  type CharacterFormValues,
  mergeExtractedTraits,
  pickExtractableAssetIds,
} from '@/lib/characters'
import { getErrorMessage } from '@/lib/request'
import type { CharacterDrawerApi } from './character-drawer.types'
import { CharacterCreatePanel } from './CharacterCreatePanel'
import { CharacterImagesSection } from './CharacterImagesSection'
import { CharacterInfoForm } from './CharacterInfoForm'
import { CharacterSheetSection } from './CharacterSheetSection'

interface CharacterDrawerProps {
  open: boolean
  /** 未传表示新建角色 */
  characterId: string | undefined
  api: CharacterDrawerApi
  onCreated: (id: string) => void
  onClose: () => void
}

function ArchiveButton({
  character,
  api,
}: {
  character: Character
  api: Pick<CharacterDrawerApi, 'useUpdateCharacter'>
}): React.JSX.Element {
  const { message } = App.useApp()
  const update = api.useUpdateCharacter()
  const archived = character.status === CharacterStatus.ARCHIVED
  const toggle = (): void =>
    update.mutate(
      {
        id: character.id,
        body: { status: archived ? CharacterStatus.ACTIVE : CharacterStatus.ARCHIVED },
      },
      {
        onSuccess: () => void message.success(archived ? '已恢复' : '已归档'),
        onError: error => void message.error(getErrorMessage(error)),
      },
    )
  if (archived)
    return (
      <Button htmlType="button" icon={<UndoOutlined />} loading={update.isPending} onClick={toggle}>
        恢复
      </Button>
    )
  return (
    <Popconfirm
      title="归档这个角色？"
      description="归档后不再出现在脚本创作的角色选择中，已选用它的任务不受影响。"
      okText="归档"
      cancelText="取消"
      onConfirm={toggle}
    >
      <Button htmlType="button" icon={<InboxOutlined />} loading={update.isPending}>
        归档
      </Button>
    </Popconfirm>
  )
}

function CharacterDetail({
  characterId,
  api,
}: {
  characterId: string
  api: CharacterDrawerApi
}): React.JSX.Element {
  const { message } = App.useApp()
  const [form] = Form.useForm<CharacterFormValues>()
  const { data: character, isLoading, error, refetch } = api.useCharacter(characterId)
  const update = api.useUpdateCharacter()
  const extract = api.useExtractCharacterTraits()
  if (isLoading) return <Skeleton active paragraph={{ rows: 8 }} />
  if (!character)
    return (
      <Result
        status="error"
        title={getErrorMessage(error)}
        extra={<Button onClick={() => void refetch()}>重试</Button>}
      />
    )
  const archived = character.status === CharacterStatus.ARCHIVED
  const save = (body: CreateCharacterRequest): void =>
    update.mutate(
      { id: character.id, body },
      {
        onSuccess: () => void message.success('已保存角色设定'),
        onError: reason => void message.error(getErrorMessage(reason)),
      },
    )
  const extractFromExisting = (): void => {
    const assetIds = pickExtractableAssetIds(character.images, character.confirmedSheetAssetId)
    if (!assetIds.length) {
      void message.warning('请先添加至少一张角色图片')
      return
    }
    extract.mutate(buildExtractTraitsForm({ assetIds }), {
      onSuccess: traits => {
        const current = form.getFieldsValue(['appearance', 'wardrobe'])
        form.setFieldsValue(mergeExtractedTraits(current, traits))
        void message.success('已从角色图片提取外观与服装，确认无误后请点击“保存设定”')
      },
      onError: reason => void message.error(getErrorMessage(reason)),
    })
  }
  return (
    <>
      {archived && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="角色已归档，恢复后才能修改。"
          action={<ArchiveButton character={character} api={api} />}
        />
      )}
      <CharacterInfoForm
        key={character.id}
        form={form}
        initialValues={character}
        submitText="保存设定"
        submitting={update.isPending}
        disabled={archived}
        onSubmit={save}
      />
      <Divider />
      <CharacterImagesSection
        character={character}
        disabled={archived}
        extracting={extract.isPending}
        api={api}
        onExtractTraits={extractFromExisting}
      />
      <Divider />
      <CharacterSheetSection character={character} disabled={archived} api={api} />
      {!archived && (
        <>
          <Divider />
          <ArchiveButton character={character} api={api} />
        </>
      )}
    </>
  )
}

export function CharacterDrawer({
  open,
  characterId,
  api,
  onCreated,
  onClose,
}: CharacterDrawerProps): React.JSX.Element {
  const { data: character } = api.useCharacter(characterId)
  return (
    <Drawer
      open={open}
      width={720}
      title={characterId ? (character?.name ?? '角色') : '新建角色'}
      destroyOnHidden
      onClose={onClose}
    >
      {characterId ? (
        <CharacterDetail characterId={characterId} api={api} />
      ) : (
        <CharacterCreatePanel api={api} onCreated={onCreated} />
      )}
    </Drawer>
  )
}
