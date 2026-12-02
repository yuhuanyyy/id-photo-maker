# 证件照制作（余欢开源）

一个纯前端的证件照工作台：上传照片 → 本地智能换底 → 红色网格辅助构图 → 一键导出 480×640、20–40KB 的 JPG。

所有图像处理都在浏览器里完成，照片不上传服务器，断网也能用。

- 在线体验：<https://yuhuanyyy.github.io/id-photo-maker/>
- 技术栈：Vite 7 + React 19 + Tailwind CSS 4 + MediaPipe Tasks Vision（本地抠图）

## 功能

- **本地智能换底**：MediaPipe `selfie_segmenter` 在浏览器内推理，抠出人像后可换浅蓝 / 纯白 / 浅灰底，全程不上传照片。
- **构图辅助**：480×640 比例的红线网格，每格对应 80×80 px，仅辅助取景，不会画进导出图。
- **照片质量检测**：按「缩放到 480px 宽后的拉普拉斯方差」评估清晰度（≥30 清晰、15–29 一般、<15 模糊），同时核对原图分辨率是否达标。
- **规格化导出**：固定 480×640 px，自动压到 20–40KB 的 JPG，可直接用于各类证件照上传。
- **示例照片**：内置一张示例人像，打开即可试全部功能，不需要先上传。

## 本地运行

需要 Node.js 18+（推荐 20 / 22）。

```bash
npm install
npm run dev        # 开发模式，默认 http://localhost:5173
npm run build      # 构建静态产物到 dist/
npm run preview    # 预览构建结果
```

### 一键启动（Windows）

项目根目录提供了两个文件：

| 文件 | 作用 |
| --- | --- |
| `启动证件照.bat` | 双击即可，检查环境 → 起本地服务 → 自动打开浏览器 |
| `start-idphoto.ps1` | 实际逻辑：定位 Python、托管 `dist/` 静态产物 |

启动器直接运行 **已构建的静态版本**，因此第一次使用前需要先跑过一次 `npm run build`（仓库不提交 `dist/`）。
它不依赖 Node.js，只需要系统里有 Python 3（用于起一个本地静态服务）；关闭黑窗口即停止服务。

## 目录结构

```
.
├── src/
│   ├── App.tsx                 # 主界面与交互
│   ├── utils/photo.ts          # 抠图、清晰度检测、导出压缩
│   ├── utils/cn.ts             # className 合并
│   ├── assets/portrait-data.ts # 内置示例照片
│   └── index.css
├── public/
│   ├── wasm/                   # MediaPipe 运行时（.js + .wasm）
│   ├── models/                 # selfie_segmenter.tflite 抠图模型
│   ├── fonts/                  # 方寸黑（SIL OFL 授权）
│   └── images/portrait.jpg
├── tests/                      # Playwright 端到端用例
├── 启动证件照.bat / start-idphoto.ps1
└── vite.config.ts              # 单文件打包（vite-plugin-singlefile）
```

## 部署

站点托管在 GitHub Pages，发布产物放在 `gh-pages` 分支：

```bash
npm run build
# 把 dist/ 的内容推到 gh-pages 分支后，Pages 会自动更新
```

`main` 分支只保留源码与运行时资源（`dist/` 已在 `.gitignore` 中忽略），发布产物单独放在 `gh-pages` 分支，历史更干净。

> 想改成 CI 自动构建：加入 `.github/workflows/deploy.yml`，并把仓库 Pages 的 Source 切到 **GitHub Actions**。
> 注意推送 workflow 文件需要带 `workflow` 权限的 Token。

## 第三方资源

- MediaPipe Tasks Vision 的 wasm 运行时与 `selfie_segmenter.tflite` 模型，来自 Google MediaPipe 官方发布。
- 字体「方寸黑」遵循 SIL Open Font License 1.1，授权文本见 `public/fonts/OFL.txt`。
