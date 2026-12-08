/**
 * @file Remotion 示例入口
 * @description 注册示例根组件；渲染任务的入口是 jobs/<jobKey>/index.ts，由后端 video 模块写入。
 */
import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root";

registerRoot(RemotionRoot);
