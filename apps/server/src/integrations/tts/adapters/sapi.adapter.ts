/**
 * @file Windows 本地多语种配音适配器
 * @description 使用系统已安装的 System.Speech 语音按任务输出语言匹配对应语种语音包批量朗读，文本仅经标准输入传入普通文本接口。按每句时窗阶梯提速，缺少对应语种语音包时给出明确安装提示。
 */
import { execFile } from 'node:child_process'
import { z } from 'zod'
import { IntegrationError } from '../../integration.error'
import type { TimedSpeech, TtsPort, SynthesizeInput, SynthesizeResult } from '../tts.port'

const SCRIPT = `
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$payload = ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())))
$lang = [string]$payload.language
$prefix = ($lang -split '-')[0]
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
 $voices = $speaker.GetInstalledVoices() | Where-Object { $_.Enabled }
 $voice = $voices | Where-Object { $_.VoiceInfo.Culture.Name -ieq $lang } | Select-Object -First 1
 if (!$voice) {
  $voice = $voices | Where-Object { $_.VoiceInfo.Culture.TwoLetterISOLanguageName -ieq $prefix } | Select-Object -First 1
 }
 if (!$voice) { throw "missing_voice:$lang" }
 $speaker.SelectVoice($voice.VoiceInfo.Name)
 $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(22050,16,1)
 foreach($row in $payload.cues) {
  foreach($rate in 0,1,2,3,4,5,6){
   $stream = [IO.MemoryStream]::new()
   try {
    $speaker.Rate = $rate
    $speaker.SetOutputToAudioStream($stream,$format)
    $speaker.Speak([string]$row.text)
    $speaker.SetOutputToNull()
    $audio = $stream.ToArray()
   } finally { $stream.Dispose() }
   if ($audio.Length -le 44100 * [double]$row.durationSec) { break }
  }
  [Console]::WriteLine([Convert]::ToBase64String($audio))
 }
} finally { $speaker.Dispose() }
`
const COMMAND = Buffer.from(SCRIPT, 'utf16le').toString('base64')

export class SapiTtsAdapter implements TtsPort {
  async synthesizeCues(cues: readonly TimedSpeech[], language = 'zh-CN'): Promise<Buffer[]> {
    if (!cues.length) return []
    try {
      const output = await new Promise<string>((resolve, reject) => {
        const child = execFile(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-EncodedCommand', COMMAND],
          {
            timeout: 90000,
            windowsHide: true,
            maxBuffer: 32 * 1024 * 1024,
            encoding: 'utf8',
          },
          (error, stdout, stderr) => {
            if (error) {
              reject(new Error(stderr || error.message))
              return
            }
            resolve(stdout)
          },
        )
        child.stdin?.on('error', reject)
        child.stdin?.end(Buffer.from(JSON.stringify({ language, cues })).toString('base64'))
      })
      return z
        .array(
          z
            .base64()
            .transform(s => Buffer.from(s, 'base64'))
            .refine(b => b.length > 0 && b.length % 2 === 0),
        )
        .length(cues.length)
        .parse(output.trim().split(/\r?\n/))
    } catch (error) {
      const detail = error instanceof Error ? error.message : ''
      if (detail.includes('missing_voice:')) {
        throw new IntegrationError(
          'tts',
          `本地未安装 ${language} 对应的 Windows 语音包，请安装该语言语音包或关闭旁白后重试合成`,
          false,
        )
      }
      throw new IntegrationError(
        'tts',
        `本地配音失败，请检查 Windows (${language}) 语音包或关闭旁白后重试合成`,
        false,
      )
    }
  }

  async synthesize(input: SynthesizeInput): Promise<SynthesizeResult> {
    const [pcm] = await this.synthesizeCues(
      [{ text: input.text, durationSec: 600 }],
      input.language ?? 'zh-CN',
    )
    if (!pcm) throw new IntegrationError('tts', '未返回语音', false)
    const header = Buffer.from(
      '524946460000000057415645666d742010000000010001002256000044ac0000020010006461746100000000',
      'hex',
    )
    header.writeUInt32LE(pcm.length + 36, 4)
    header.writeUInt32LE(pcm.length, 40)
    return { audio: Buffer.concat([header, pcm]), format: 'wav', durationSec: pcm.length / 44100 }
  }
}
