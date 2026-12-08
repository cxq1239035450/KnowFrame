/**
 * @file Remotion CLI 配置
 * @description 后端通过 remotion CLI 渲染 jobs/<jobKey>/index.ts 时生效的配置（rspack、JPEG 帧、覆盖输出）；使用 Node API 渲染时此文件不生效。配置项见 https://remotion.dev/docs/config
 */

import { Config } from "@remotion/cli/config";

Config.setRspack(true);
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setDefaultPremountInSeconds(2);
