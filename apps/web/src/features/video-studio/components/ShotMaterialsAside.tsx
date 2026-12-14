/**
 * @file 大屏分镜图片素材栏
 * @description 在大屏编辑右侧常驻展示本任务的参考图与产品设定图。参考图可改名、查看或插入已关联的资源名称并发起关联；设定图只供查看，随参考图一起发给视频模型，不需要在分镜中关联。
 */
import { CloseOutlined, EnterOutlined, LinkOutlined } from '@ant-design/icons'
import {
  type ProductViewSet,
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoReferenceImage,
  VideoReferenceRole,
  type VideoShotResource,
} from '@knowframe/shared'
import { Button, Image, Skeleton, Tag, Tooltip } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { RESOURCE_LABELS } from '../shot-resources'
import { ReferenceImageName } from './ReferenceImageName'

interface Props {
  generationId: string
  references: VideoReferenceImage[]
  resources: VideoShotResource[]
  active: Set<string>
  views: { data?: ProductViewSet; isLoading: boolean; error: unknown }
  disabled: boolean
  locked: boolean
  onLink: (imageId: string) => void
  onOpen: (name: string) => void
  onInsert: (name: string) => void
  onClose: () => void
}

export function ShotMaterialsAside(p: Props): React.JSX.Element {
  const images = p.references.filter(
    image => image.generationId === p.generationId && image.role === VideoReferenceRole.REFERENCE,
  )
  const full = p.resources.length >= VIDEO_MAX_REFERENCE_IMAGES
  return (
    <section className="shot-materials" aria-label="图片素材">
      <header className="shot-materials-head">
        <strong>图片素材</strong>
        <Tooltip title="收起图片素材">
          <Button
            type="text"
            size="small"
            icon={<CloseOutlined />}
            aria-label="收起图片素材"
            onClick={p.onClose}
          />
        </Tooltip>
      </header>
      <div className="shot-materials-group">
        <div className="shot-materials-title">
          参考图
          <span>
            {images.length}/{VIDEO_MAX_REFERENCE_IMAGES}
          </span>
        </div>
        {images.length ? (
          <ul className="shot-materials-list">
            {images.map((image, index) => {
              const linked = p.resources.filter(item => item.imageId === image.id)
              return (
                <li key={image.id} className="shot-material">
                  <Image src={image.imageUrl} alt={'参考图 ' + (index + 1)} />
                  <div className="shot-material-info">
                    <ReferenceImageName
                      image={image}
                      index={index}
                      disabled={p.locked}
                      className="shot-material-name"
                    />
                    <div className="shot-material-links">
                      {linked.map(item => (
                        <span key={item.name} className="shot-material-link">
                          <button
                            type="button"
                            disabled={p.disabled || p.locked}
                            aria-label={'查看关联 ' + item.name}
                            title={RESOURCE_LABELS[item.kind] + ' · ' + item.name}
                            className={
                              'shot-chip is-' +
                              item.kind +
                              (p.active.has(item.name) ? '' : ' is-unused')
                            }
                            onClick={() => p.onOpen(item.name)}
                          >
                            {item.name}
                          </button>
                          <Tooltip title="插入到光标处">
                            <Button
                              type="text"
                              size="small"
                              icon={<EnterOutlined />}
                              disabled={p.disabled || p.locked}
                              aria-label={'插入名称 ' + item.name}
                              onClick={() => p.onInsert(item.name)}
                            />
                          </Tooltip>
                        </span>
                      ))}
                      {!linked.length && <span className="shot-material-hint">未关联</span>}
                    </div>
                    <Tooltip
                      title={full ? `本任务最多关联 ${VIDEO_MAX_REFERENCE_IMAGES} 个资源` : ''}
                    >
                      <Button
                        size="small"
                        icon={<LinkOutlined />}
                        disabled={p.disabled || p.locked || full}
                        aria-label={'关联到分镜 ' + (image.name?.trim() || '参考图 ' + (index + 1))}
                        onClick={() => p.onLink(image.id)}
                      >
                        关联到分镜
                      </Button>
                    </Tooltip>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="shot-material-hint">
            还没有参考图。可在“素材准备”上传，或点击底部“关联文件”上传。
          </p>
        )}
      </div>
      <div className="shot-materials-group">
        <div className="shot-materials-title">
          产品设定图
          {p.views.data?.current?.imageUrl && (
            <Tag color={p.views.data.confirmed ? 'success' : 'default'}>
              {p.views.data.confirmed ? '已确认' : '待确认'}
            </Tag>
          )}
        </div>
        <ProductSheet views={p.views} />
      </div>
    </section>
  )
}

function ProductSheet({ views }: Pick<Props, 'views'>): React.JSX.Element {
  if (views.isLoading) return <Skeleton.Image active />
  if (!views.data)
    return <p className="shot-material-hint">设定图读取失败：{getErrorMessage(views.error)}</p>
  const current = views.data.current
  if (!current?.imageUrl)
    return (
      <p className="shot-material-hint">
        {views.data.running ? '设定图生成中…' : '还没有设定图，可在“素材准备”生成或上传。'}
      </p>
    )
  return (
    <>
      <div className="shot-material-sheet">
        <Image src={current.imageUrl} alt="产品设定图" />
      </div>
      <p className="shot-material-hint">设定图会随参考图一起发给视频模型，无需在分镜中关联。</p>
    </>
  )
}
