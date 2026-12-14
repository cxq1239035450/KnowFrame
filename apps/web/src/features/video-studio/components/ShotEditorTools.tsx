/**
 * @file 大屏分镜工具栏与资源栏
 * @description 显示当前镜头、选词操作和图片素材栏开关，底部按类别列出本任务已关联的图片。仅用接口提供的图片地址预览。
 */
import {
  CloseOutlined,
  FileAddOutlined,
  LeftOutlined,
  FileImageOutlined,
  LinkOutlined,
  PictureOutlined,
  PlusOutlined,
  RightOutlined,
  SearchOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import {
  VIDEO_MAX_SHOT_VISUAL,
  type VideoShotResource,
  type VideoReferenceImage,
} from '@knowframe/shared'
import { Button, Popover, Select, Switch, Tooltip } from 'antd'
import { RESOURCE_LABELS } from '../shot-resources'

const sizes = [12, 14, 16, 18, 20, 24].map(value => ({ value, label: value + 'px' }))

interface ToolbarProps {
  index: number
  count: number
  duration: string
  limited: boolean
  changeShot: (offset: number) => void
  enabled: boolean
  setEnabled: (value: boolean) => void
  fontSize: number
  setFontSize: (value: number) => void
  onSearch: () => void
  onTemplate?: () => void
  materialsOpen: boolean
  onToggleMaterials: () => void
  onClose: () => void
}
export function ShotEditorTools(p: ToolbarProps): React.JSX.Element {
  return (
    <header className="shot-editor-head">
      <div className="shot-editor-info">
        <div className="shot-editor-title">
          <Button
            type="text"
            size="small"
            icon={<LeftOutlined />}
            aria-label="上一分镜"
            disabled={!p.index || p.limited}
            onClick={() => p.changeShot(-1)}
          />
          <h2 id="shot-editor-heading">
            分镜 {p.index + 1} <small>/ {p.count}</small>
          </h2>
          <Button
            type="text"
            size="small"
            icon={<RightOutlined />}
            aria-label="下一分镜"
            disabled={p.index + 1 >= p.count || p.limited}
            onClick={() => p.changeShot(1)}
          />
          <span>{p.duration}</span>
        </div>
        <span className="shot-editor-hint">
          大屏编辑 · Alt + ← → 切换分镜 · Ctrl + F 搜索替换 · Esc 退出
        </span>
      </div>
      <div className="shot-editor-settings">
        {p.onTemplate && (
          <Tooltip title="在文末追加人物、场景、运镜等分镜提纲">
            <Button
              aria-label="追加模板"
              type="text"
              icon={<FileAddOutlined />}
              onClick={p.onTemplate}
            >
              <span className="shot-template-caption">追加模板</span>
            </Button>
          </Tooltip>
        )}
        <Tooltip title={p.materialsOpen ? '收起图片素材' : '展开图片素材'}>
          <Button
            aria-label="图片素材"
            aria-pressed={p.materialsOpen}
            type={p.materialsOpen ? 'primary' : 'text'}
            ghost={p.materialsOpen}
            icon={<FileImageOutlined />}
            onClick={p.onToggleMaterials}
          >
            <span className="shot-template-caption">图片素材</span>
          </Button>
        </Tooltip>
        <Tooltip title="搜索替换 (Ctrl + F)">
          <Button
            aria-label="搜索替换"
            type="text"
            icon={<SearchOutlined />}
            onClick={p.onSearch}
          />
        </Tooltip>
        <label>
          <span>高亮</span>
          <Switch aria-label="高亮" checked={p.enabled} onChange={p.setEnabled} />
        </label>
        <label>
          <span>字号</span>
          <Select
            aria-label="字号"
            value={p.fontSize}
            onChange={p.setFontSize}
            options={sizes}
            popupMatchSelectWidth={90}
          />
        </label>
        <Tooltip title="返回分镜，保留草稿">
          <Button
            aria-label="退出大屏编辑"
            type="text"
            icon={<CloseOutlined />}
            onClick={p.onClose}
            disabled={p.limited}
          />
        </Tooltip>
      </div>
    </header>
  )
}

interface StripProps {
  resources: VideoShotResource[]
  images: VideoReferenceImage[]
  active: Set<string>
  disabled: boolean
  selection: string
  size: number
  onOpen: (name?: string) => void
}
export function ShotResourceStrip(p: StripProps): React.JSX.Element {
  return (
    <footer className="shot-editor-footer">
      <div className="shot-strip" aria-label="文件关联">
        {p.resources.map(item => {
          const index = p.images.findIndex(image => image.id === item.imageId)
          const image = p.images[index]
          const used = p.active.has(item.name)
          return (
            <Popover
              key={item.name}
              placement="topLeft"
              mouseEnterDelay={0.15}
              content={
                <div className="shot-chip-preview">
                  {image && <img alt={item.name} src={image.imageUrl} />}
                  <strong>
                    {RESOURCE_LABELS[item.kind]} · {item.name}
                  </strong>
                  <div>
                    {image
                      ? image.name?.trim() || item.fileName || '参考图 ' + (index + 1)
                      : '图片已失效，点击重新关联'}
                  </div>
                  {image && !used && <div>本镜未引用，可点击插入名称</div>}
                </div>
              }
            >
              <button
                type="button"
                aria-label={'查看关联文件 ' + item.name}
                disabled={p.disabled}
                onClick={() => p.onOpen(item.name)}
                className={
                  'shot-chip ' +
                  (image ? 'is-' + item.kind : 'is-missing') +
                  (used ? '' : ' is-unused')
                }
              >
                {image ? <PictureOutlined /> : <WarningOutlined />}
                {item.name}
              </button>
            </Popover>
          )
        })}
        {!p.resources.length && (
          <span className="shot-empty-hint">选中文字，将人物、道具或场景关联到参考图</span>
        )}
      </div>
      <div className="shot-strip-actions">
        <Button
          type={p.selection ? 'primary' : 'default'}
          size="small"
          icon={p.selection ? <LinkOutlined /> : <PlusOutlined />}
          onClick={() => p.onOpen(p.selection || undefined)}
          disabled={p.disabled}
        >
          {p.selection ? '关联选词' : '关联文件'}
        </Button>
        <span className="shot-char-count" aria-label="当前分镜字数">
          {p.size} / {VIDEO_MAX_SHOT_VISUAL}
        </span>
      </div>
    </footer>
  )
}
