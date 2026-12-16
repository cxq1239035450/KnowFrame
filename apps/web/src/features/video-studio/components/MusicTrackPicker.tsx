/**
 * @file 音乐库曲目选择
 * @description 成片包装选择“从音乐库选择”配乐时展示：按名称、标签搜索可用的背景音乐，选项显示时长，选中后显示授权说明并可试听。只列出可用曲目；已选曲目被归档时提示重新选择，合成时由服务端再次校验。
 */
import type { Asset } from '@knowframe/shared'
import { Alert, Flex, Select, Typography } from 'antd'
import { useState } from 'react'
import { formatAudioDuration } from '@/lib/asset-library'
import { useLibraryMusic } from '../api/asset-library.api'

interface Props {
  value: string | undefined
  disabled: boolean
  onChange: (assetId: string) => void
}

export function MusicTrackPicker({ value, disabled, onChange }: Props): React.JSX.Element {
  const [keyword, setKeyword] = useState('')
  const { data, isLoading, isFetching, error } = useLibraryMusic(keyword)
  const tracks = data?.items ?? []
  const [picked, setPicked] = useState<Asset>()
  const selected =
    tracks.find(track => track.id === value) ?? (picked?.id === value ? picked : undefined)
  const missing = Boolean(value) && !keyword && !isLoading && !selected

  return (
    <Flex vertical gap={6} style={{ maxWidth: 520 }}>
      <Select
        showSearch
        filterOption={false}
        disabled={disabled}
        loading={isFetching}
        placeholder="选择背景音乐，可按名称或标签搜索"
        value={value}
        onSearch={setKeyword}
        onChange={(id: string) => {
          setPicked(tracks.find(track => track.id === id))
          setKeyword('')
          onChange(id)
        }}
        notFoundContent={
          error ? '音乐库加载失败' : keyword ? '没有匹配的背景音乐' : '音乐库还没有可用的背景音乐'
        }
        options={tracks.map(track => ({
          value: track.id,
          label: `${track.name}（${formatAudioDuration(track.durationSec)}）`,
        }))}
        labelRender={({ label }) => label ?? selected?.name ?? '已选曲目'}
      />
      {!value && (
        <Typography.Text type="warning" style={{ fontSize: 12 }}>
          选好曲目后才会使用音乐库配乐；可在素材库的“背景音乐”中上传有授权的音乐。
        </Typography.Text>
      )}
      {missing && (
        <Alert
          type="warning"
          showIcon
          message="已选的背景音乐已归档或不可用，请重新选择，或改用自动生成配乐。"
        />
      )}
      {selected && (
        <>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            授权说明：{selected.licenseNote || '未填写'}
            。曲目短于成片时循环播放，有旁白时自动压低音量。
          </Typography.Text>
          <audio
            controls
            preload="none"
            src={selected.mediaUrl}
            aria-label={`试听 ${selected.name}`}
            style={{ width: '100%' }}
          />
        </>
      )}
    </Flex>
  )
}
