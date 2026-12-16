/**
 * @file 角色库浏览
 * @description 角色库页面主体：按名称搜索、切换可用与已归档，角色按卡片网格分页展示（封面、设定图状态、外观摘要），点击卡片或新建打开公共角色抽屉。有设定图在生成时列表自动轮询。处理加载、空数据与错误三种状态。
 */
import { PlusOutlined } from '@ant-design/icons'
import { CharacterStatus } from '@knowframe/shared'
import { Button, Col, Empty, Flex, Input, Pagination, Result, Row, Segmented, Skeleton } from 'antd'
import { useState } from 'react'
import { CharacterDrawer } from '@/components/character-drawer/CharacterDrawer'
import { HelpTip } from '@/components/HelpTip'
import { PageHeader } from '@/components/PageHeader'
import { getErrorMessage } from '@/lib/request'
import { characterDrawerApi, useCharacters } from '../api/characters.api'
import { CharacterCard } from './CharacterCard'

const PAGE_SIZE = 24
const CARD_COL = { xs: 12, sm: 8, md: 6, xl: 4 }
const STATUS_OPTIONS = [
  { value: CharacterStatus.ACTIVE, label: '可用' },
  { value: CharacterStatus.ARCHIVED, label: '已归档' },
]

/** undefined 表示抽屉关闭，null 表示新建角色 */
type DrawerTarget = string | null | undefined

export function CharacterLibraryBrowser(): React.JSX.Element {
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState<CharacterStatus>(CharacterStatus.ACTIVE)
  const [page, setPage] = useState(1)
  const [target, setTarget] = useState<DrawerTarget>()
  const { data, isLoading, error, refetch } = useCharacters({
    page,
    pageSize: PAGE_SIZE,
    status,
    ...(keyword && { keyword }),
  })
  const archived = status === CharacterStatus.ARCHIVED

  const body = isLoading ? (
    <Skeleton active paragraph={{ rows: 6 }} />
  ) : !data ? (
    <Result
      status="error"
      title={getErrorMessage(error)}
      extra={<Button onClick={() => void refetch()}>重试</Button>}
    />
  ) : data.items.length === 0 ? (
    <Empty
      description={
        archived
          ? '没有已归档的角色'
          : keyword
            ? '没有名称匹配的角色'
            : '还没有角色。新建一个角色，支持上传照片让 AI 自动提取外观与服装，或生成设定图'
      }
    />
  ) : (
    <Flex vertical gap={16}>
      <Row gutter={[12, 12]}>
        {data.items.map(character => (
          <Col key={character.id} {...CARD_COL}>
            <CharacterCard character={character} onOpen={() => setTarget(character.id)} />
          </Col>
        ))}
      </Row>
      <Pagination
        align="end"
        current={page}
        pageSize={PAGE_SIZE}
        total={data.total}
        showSizeChanger={false}
        showTotal={total => `共 ${total} 个角色`}
        onChange={setPage}
      />
    </Flex>
  )

  return (
    <div>
      <PageHeader
        title="角色库"
        description={
          <>
            保存视频中反复出现的人物：外观、服装、性格与说话语气，以及确认过的设定图。{' '}
            <HelpTip title="新建脚本任务时最多选 3 个角色：角色设定会写进脚本提示词；脚本完成后，角色图片自动加为参考图，并绑定到画面描述中出现角色名称的分镜。" />
          </>
        }
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setTarget(null)}>
            新建角色
          </Button>
        }
      />
      <search>
        <Flex gap={8} wrap style={{ marginBottom: 16 }}>
          <Input.Search
            allowClear
            aria-label="搜索角色名称"
            placeholder="搜索角色名称"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            style={{ width: 260 }}
            onChange={event => {
              if (!event.target.value) {
                setKeyword('')
                setPage(1)
              }
            }}
            onSearch={value => {
              setKeyword(value.trim())
              setPage(1)
            }}
          />
          <Segmented<CharacterStatus>
            aria-label="角色状态筛选"
            options={STATUS_OPTIONS}
            value={status}
            onChange={value => {
              setStatus(value)
              setPage(1)
            }}
          />
        </Flex>
      </search>
      {body}
      <CharacterDrawer
        open={target !== undefined}
        characterId={target ?? undefined}
        api={characterDrawerApi}
        onCreated={setTarget}
        onClose={() => setTarget(undefined)}
      />
    </div>
  )
}
