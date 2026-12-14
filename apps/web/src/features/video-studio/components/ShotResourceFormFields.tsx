/**
 * @file 分镜资源类别与名称输入区
 * @description 渲染分镜资源的人物/道具/场景单选组、资源名称输入框、重名校验告警与跨分镜同步改名说明。
 */
import { EnvironmentOutlined, InboxOutlined, UserOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  VideoResourceKind,
  type VideoShotResource,
} from '@knowframe/shared'
import { Input, Radio } from 'antd'
import { useId } from 'react'
import { RESOURCE_LABELS } from '../shot-resources'

const KINDS = [
  { value: VideoResourceKind.PERSON, icon: <UserOutlined /> },
  { value: VideoResourceKind.PROP, icon: <InboxOutlined /> },
  { value: VideoResourceKind.SCENE, icon: <EnvironmentOutlined /> },
]

interface Props {
  kind: VideoResourceKind
  name: string
  nameError?: string
  original?: VideoShotResource
  focusName: boolean
  disabled: boolean
  full: boolean
  onKindChange: (kind: VideoResourceKind) => void
  onNameChange: (name: string) => void
  onSave: () => void
}

export function ShotResourceFormFields({
  kind,
  name,
  nameError,
  original,
  focusName,
  disabled,
  full,
  onKindChange,
  onNameChange,
  onSave,
}: Props): React.JSX.Element {
  const inputId = useId()
  return (
    <>
      <Radio.Group
        className="srp-kinds"
        aria-label="资源类型"
        value={kind}
        disabled={disabled || full}
      >
        {KINDS.map(({ value, icon }) => (
          <Radio.Button
            key={value}
            value={value}
            className={`srp-kind-${value}`}
            onChange={() => onKindChange(value)}
          >
            {icon} {RESOURCE_LABELS[value]}
          </Radio.Button>
        ))}
      </Radio.Group>
      <div>
        <label htmlFor={inputId}>资源名称</label>
        <Input
          id={inputId}
          autoFocus={focusName}
          disabled={disabled || full}
          value={name}
          maxLength={40}
          showCount
          status={nameError ? 'error' : undefined}
          placeholder="与分镜正文中的名称一致"
          onChange={event => onNameChange(event.target.value)}
          onPressEnter={event => {
            if (event.nativeEvent.isComposing) return
            event.preventDefault()
            onSave()
          }}
        />
        {nameError && <div role="alert">{nameError}</div>}
        {original && name.trim() !== original.name && (
          <div className="srp-caption">
            改名会同步更新本任务所有分镜中对「{original.name}」的引用。
          </div>
        )}
      </div>
      {full && (
        <div role="alert">
          本任务最多关联 {VIDEO_MAX_REFERENCE_IMAGES} 个资源，请先解除一项关联。
        </div>
      )}
    </>
  )
}
