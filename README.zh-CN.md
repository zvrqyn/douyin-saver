<h1 align="center"><img src="docs/assets/download.gif" alt="" width="42" height="42" align="absmiddle"> Douyin Saver</h1>

<p align="center"><a href="README.md">Español</a> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong></p>

用 **Chrome、Brave 或 Edge** 保存抖音视频、图片和实况照片。可以单独下载，也可以将整组图文打包为 ZIP，无需转码。

<p align="center"><strong><a href="https://github.com/zvrqyn/douyin-saver/releases/download/v3.0.0/DOUYIN_SAVER_v3.zip">下载 ZIP 安装包 · v3.0.0</a></strong> &nbsp;·&nbsp; <a href="https://github.com/zvrqyn/douyin-saver/releases/tag/v3.0.0">版本说明</a> &nbsp;·&nbsp; <a href="docs/assets/video.webp">查看视频下载面板</a></p>

<p align="center"><img src="docs/assets/panel.webp" width="650" alt="图文面板中的两张黑白插画和下载按钮"></p>

下载面板和浏览器工具栏中的扩展弹窗均为英文，作品文案保留原文。

> **能下载多高的画质？** 扩展会比较当前会话中可用的版本，选出最佳画质（**Best available quality**）。实测中，有两条视频[默认播放画质为 1080p](docs/INVESTIGACION.md#videos)，扩展[将这两条视频保存为 **4K 60 fps**](docs/PRUEBAS.md#resultado-de-las-pruebas-reales)。

## 安装

需要 Chromium 116 或更高版本，无需安装 Node.js 或编译扩展。

1. 下载并解压 ZIP 安装包。安装后请保留解压出的文件夹。
2. 打开 `chrome://extensions`、`brave://extensions` 或 `edge://extensions`，开启**开发者模式**。
3. 点击**加载已解压的扩展程序**，选择包含 `manifest.json` 的文件夹。
4. 刷新已打开的[抖音](https://www.douyin.com/)标签页。扩展在浏览器中显示为 **抖音セーバー**。

如果已加载过该文件夹，更新后请点击扩展卡片上的**重新加载**，再刷新抖音页面。只启用一个副本即可。

## 第一次下载

打开作品，点击右侧栏的**蓝色下载箭头**。视频页的箭头在“关注”下方、“推荐视频”右侧。图文页的箭头在作品描述下方，靠近“推荐”和“评论”标签。

每行显示文件编号和格式。实况照片占相邻两行，先是静态图片，再是视频片段，可以分别下载。

只有一个文件时，点击该行的下载箭头。列表有多行且至少一行可用时，点击 **Download**（下载）打开菜单。下表中的路径均相对于浏览器的下载目录。

| 操作 | 保存内容 | 保存位置 |
| --- | --- | --- |
| 点击行内带托盘的向下箭头 | 仅保存该行的文件。 | `douyin/` |
| **Download** → **ZIP** | 按作品顺序打包全部文件。只要有一个文件不可用，**ZIP** 就会禁用。 | `douyin/douyin_note_<ID>.zip` |
| **Download** → **Individual** | 勾选一行或多行，再次点击 **Download**，分别保存所选文件。 | `douyin/<ID>/` |

`<ID>` 代表作品 ID。使用 **Individual** 时，即使只选一个文件，也会保存到以作品 ID 命名的子文件夹中。遇到同名文件时，Chrome 会自动添加序号。

在 **Individual** 模式下，点击一行即可勾选或取消勾选。点击 **Select all** 可选中所有可用项，按钮随即变为 **Deselect all**（取消全选）。面板底部显示已选数量，选中至少一项后即可点击 **Download**。点击 **Cancel** 可退出选择模式，不会开始下载。

为避免重复下载，文件保存成功后，该行箭头会停用 **1.4 秒**。其他可用行的箭头仍可使用。

## 下载进度与重试

- **Individual** 最多同时处理三个文件。下载开始时，箭头会动一次，传输期间保持蓝色，保存成功后变为对勾。将鼠标悬停在图标上即可查看该行的状态。**ZIP** 只显示整个压缩包的进度。
- 面板底部显示总体进度和已接收的数据量。仅在已知总大小时显示百分比。达到 100% 后，扩展可能仍在校验文件、创建 ZIP 压缩包或保存文件。
- 保存单个文件后，提示会注明文件类型（图片、视频或实况照片的视频片段）。列表有多行时会显示行号，能从文件中核实分辨率时也会显示分辨率。保存多个文件或 ZIP 时，提示会显示已保存的文件数量。
- 在 **Individual** 模式下，单个文件下载失败不会影响其他文件。点击 **Retry**（重试）只会重试失败的文件。如果失败的是 ZIP，则会重新打包全部文件。点击 **Done**（完成）可关闭提示。

点击顶部短横条、点击面板外的空白处或按 **Esc** 均可关闭面板。若菜单已展开或正在选择文件，按 **Esc** 会先收起菜单或退出选择模式。切换作品时面板会自动关闭。

## 常见问题

<details>
<summary>找不到蓝色箭头怎么办？</summary>

在作者主页请先点开作品。没有侧栏时，看看点赞爱心上方或标题开头。控件加载时，箭头可能暂时出现在右下角。进入网页全屏或全屏模式后，面板会关闭，箭头也会隐藏。退出该模式后，箭头会重新出现。若播放器支持快捷键，可分别按 **Y** 或 **H** 切换这两种模式。

点击浏览器工具栏中的扩展图标可查看当前标签页的状态，点击卡片标题可展开详情。

</details>

<details>
<summary>关闭面板后如何查看进度？下载有时间限制吗？</summary>

关闭面板后，下载会在后台继续。无需刷新页面，重新打开同一作品的面板即可查看进度。文件进入最后的保存阶段时，才会出现在浏览器的下载管理器中。

如果连续 30 秒未收到数据，扩展会结束本次尝试，并在有备用地址时尝试下一个地址。只要持续收到数据，下载就可以超过 4 分钟。

</details>

<details>
<summary>下载报错或视频无法播放怎么办？</summary>

等作品加载完成，在抖音页面完成必要的验证后，点击 **Retry**（重试）。将鼠标悬停在提示上可查看原因。文件列表有变动时，请重新打开面板。链接过期时，请刷新页面。

部分 4K 视频需要播放器支持 HEVC 解码，有些还需要 HDR 支持。如果使用了备用版本，提示中会注明。扩展会跳过已标记为带水印的版本，画面中已有的文字或标志仍会保留。

</details>

<details>
<summary>扩展会读取哪些数据？</summary>

扩展读取当前作品，从抖音服务器下载文件，在本地生成 ZIP。无需访问 Cookie 或浏览历史。[查看权限说明](docs/ARQUITECTURA.md#permisos-y-datos)

</details>

## 项目结构

```text
DOUYIN_SAVER_v3/
├── manifest.json   扩展配置与权限
├── core/           读取作品、选择画质
├── ui/             下载按钮、面板和扩展弹窗
├── download/       下载、校验和 ZIP 打包
├── icons/          浏览器扩展图标
├── tests/          本地测试
└── docs/           架构、调研与测试结果
```

调整按钮位置请看 [`ui/anchor.js`](ui/anchor.js)，了解画质选择逻辑请看 [`core/catalog.js`](core/catalog.js)。

使用 Node.js 24 在项目根目录运行测试，无需安装依赖。

```sh
node --test tests/*.test.mjs
```

以下技术文档以西班牙语编写。

[架构](docs/ARQUITECTURA.md) · [画质选择依据](docs/INVESTIGACION.md#criterio-de-calidad) · [测试与限制](docs/PRUEBAS.md) · [文件验证记录](docs/EVIDENCIA.json)

## 许可协议

[MIT 许可协议](LICENSE) · © 2026 zvrqyn · [第三方声明](docs/LICENCIAS.md)
