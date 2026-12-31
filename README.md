# MDFinch

轻量的 Windows Markdown 查看器。使用 Neutralinojs、原生 TypeScript、HTML、CSS、Vite、markdown-it 和 KaTeX。

## 使用

从 `release` 文件夹解压 Windows 便携 ZIP，双击 `MDFinch.exe`。运行环境为 **Windows x64** 和 **WebView2 Runtime**。

启动时窗口居中，默认大小为 1200 × 800，跟随 Windows 显示缩放。屏幕较小时窗口会自动缩小。使用标题栏右上角的 Windows 按钮可以最大化或还原窗口。

1. 点击「打开」或按 `Ctrl+O`。在应用内浏览文件夹、点击文档，也可以粘贴完整路径。支持中文目录、中文文件名和 UTF-8 编码的 `.md`、`.markdown`。
2. 用「阅读」「分栏」「源码」切换视图。分栏会在编辑时更新预览。
3. 左侧「文件」列出当前目录的 Markdown，「大纲」可以跳转到文档标题。用 `Ctrl+J` 切换侧栏，`Ctrl+K` 打开大纲。
4. 点击「保存」或按 `Ctrl+S`，写回当前文件。

预览支持常见 Markdown 正文、代码块、表格、相对路径图片，以及使用美元符号标记的行内和块级公式。图片和公式资源从本地加载。链接显示为文本，Markdown 内嵌 HTML 按文本处理。保存时保留 UTF-8 BOM 和检测到的换行格式。发现文件在其他程序中改变时，界面会提示你保留当前编辑。

## Windows 打开方式

- **打开一次**。右键点击 `.md` 或 `.markdown` 文件，选择「打开方式」→「选择其他应用」，浏览到解压后的 `MDFinch.exe`，选择「仅此一次」。
- **双击打开**。在同一个 Windows 对话框里选择「始终」，或在「设置」→「应用」→「默认应用」里为对应扩展名选择 MDFinch。

也可以在最终存放 EXE 的文件夹里运行下面的可选脚本，让 MDFinch 出现在当前用户的「打开方式」列表中。默认应用由你在 Windows 中选择。移动便携版后，在新位置重新运行登记脚本。

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\register-open-with.ps1
~~~

撤销时运行下面这条。如果已经把 MDFinch 设成默认应用，先在 Windows 中选好新的默认应用。

~~~powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\register-open-with.ps1 -Remove
~~~

也可以从 PowerShell 启动并打开指定文档。路径含空格时使用双引号。

~~~powershell
.\MDFinch.exe "D:\笔记\项目 说明.md"
~~~

## 开发和打包

在项目文件夹中用 PowerShell 运行。Node.js 使用 `22.12` 或更新的 `22.x`，或者使用 Vite 支持的较新 LTS。Neutralinojs 使用预编译框架。

~~~powershell
npm.cmd ci
npm.cmd run setup
npm.cmd run dev
~~~

首次安装时，npm 下载项目依赖，Neutralinojs CLI 下载匹配的框架文件。应用启动后的 Markdown 预览和编辑可以离线完成。

~~~powershell
npm.cmd run check
npm.cmd run package:windows
~~~

打包命令会在 `release/` 生成 Windows x64 ZIP。ZIP 中的可执行文件已经嵌入界面及公式所需的资源。

## 源码

| 路径 | 职责 |
| --- | --- |
| `index.html` 和 `src/style.css` | 单窗口界面和排版 |
| `src/main.ts` | 打开、预览、编辑和保存的交互 |
| `src/document.ts` | Markdown 文件读写 |
| `src/file-picker.ts` | 应用内文件选择 |
| `src/markdown.ts` | Markdown、图片和公式渲染 |
| `neutralino.config.json` | 桌面窗口、框架版本和本机 API |
| `scripts/package-windows.mjs` | Windows 便携 ZIP 打包 |
| `scripts/register-open-with.ps1` | 可选的当前用户「打开方式」登记 |

文件侧栏、大纲和源码阅读模式参考了 [MarkText 的编辑器结构](https://github.com/marktext/marktext/blob/develop/packages/website/content/docs/dev/ARCHITECTURE.md)。

启动时参考 [MarkText 的主题底色处理](https://github.com/marktext/marktext/pull/4718)，在载入样式表前设置页面底色。窗口显示前采用 [AssettoLauncher 的两次绘制回调和超时保护](https://github.com/Zelbrad/AssettoLauncher/blob/f67433e8e2df4ce6f4ce9905fbc43cadefcda4ca/resources/js/overlay.js#L32-L41)，避免隐藏窗口暂停绘制时一直等待。
