<h1 align="center"><img src="docs/assets/download.gif" alt="" width="42" height="42" align="absmiddle"> Douyin Saver</h1>

<p align="center"><a href="README.md">Español</a> &nbsp;·&nbsp; <strong>English</strong> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a></p>

Save Douyin videos, photos and Live Photos in **Chrome, Brave or Edge**. Download individual files or a whole gallery as a ZIP without re-encoding.

<p align="center"><strong><a href="https://github.com/zvrqyn/douyin-saver/releases/download/v3.0.0/DOUYIN_SAVER_v3.zip">Download ZIP · v3.0.0</a></strong> &nbsp;·&nbsp; <a href="https://github.com/zvrqyn/douyin-saver/releases/tag/v3.0.0">Release notes</a> &nbsp;·&nbsp; <a href="docs/assets/video.webp">View the video panel</a></p>

<p align="center"><img src="docs/assets/panel.webp" width="650" alt="Gallery panel with two black-and-white illustrations and a download button"></p>

The download panel and toolbar popup are in English. Post captions appear as written.

> **What quality can I download?** Douyin Saver compares the versions available in your session to find the **Best available quality**. In two tests, [Douyin defaulted to 1080p](docs/INVESTIGACION.md#videos) and the extension [saved both videos in **4K at 60 fps**](docs/PRUEBAS.md#resultado-de-las-pruebas-reales).

## Installation

You need a browser based on Chromium 116 or later. Installation requires no build step or Node.js.

1. Download the ZIP and extract it to a folder you can keep.
2. Open `chrome://extensions`, `brave://extensions` or `edge://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder containing **`manifest.json`**.
4. Refresh any [Douyin](https://www.douyin.com/) tabs you already had open. The extension appears as **抖音セーバー**.

If you’ve already loaded this folder, click **Reload** on the extension card and refresh your Douyin tabs. Keep only one copy enabled.

## Your first download

Open a post and click the **blue arrow**. On a video, look below **关注** (Follow), to the right of **推荐视频** (Recommended videos). In a gallery, look below the description, next to the recommendations and comments tabs.

Each numbered row shows the file format. A Live Photo takes two rows, first the still image and then the clip. You can save them separately.

For one file, use its row arrow. If there are multiple rows and at least one is available, click **Download** to open the menu. Paths start in your browser’s download folder.

| Action | What you get | Destination |
| --- | --- | --- |
| Down arrow over the tray | The file in that row. | `douyin/` |
| **Download** → **ZIP** | All files in post order. **ZIP** is disabled if any file is unavailable. | `douyin/douyin_note_<ID>.zip` |
| **Download** → **Individual** | Select one or more rows and click **Download** again to save them separately. | `douyin/<ID>/` |

`<ID>` is the post ID. **Individual** uses that subfolder even for a single selection. Chrome adds a suffix if a file name already exists.

In **Individual**, click a row to select or clear it. Click **Select all** to select every available row. The button changes to **Deselect all** so you can clear the selection. The footer counts your selections and enables **Download** once you select a row. Click **Cancel** to exit without downloading.

To prevent duplicates, each row arrow stays disabled for **1.4 seconds** after its file is saved. You can still use other available arrows.

## Progress and retries

- **Individual** processes up to three files at once. The arrow moves once when a download starts, stays blue while the file transfers and turns into a check mark when the file is saved. Hover over the icon to see the row’s status. **ZIP** has one indicator for the entire archive.
- The footer shows overall progress, data received and a percentage when the total size is known. At 100%, the extension may still be verifying files, creating the ZIP or saving the download.
- For one file, the confirmation shows its type (photo, video or Live Photo clip), the row number if there are several rows and the resolution if verified in the file. For multiple files or a ZIP, it shows the number of files saved.
- If a file fails in **Individual**, the others continue. Click **Retry** to download only the failed files again or rebuild a failed ZIP in full. Click **Done** to dismiss the message.

Click the top handle, click outside or press **Esc** to close the panel. **Esc** first closes an open menu or exits selection mode. Switching posts also closes the panel.

## Frequently asked questions

<details>
<summary>Where’s the arrow if there’s no sidebar?</summary>

If you’re on a profile, open a post first. Look above the heart or at the start of the post title. The arrow may briefly appear in the bottom-right corner while the controls load. Switching to the expanded player or full screen closes the panel and hides the arrow. Exit that mode to bring it back. Where Douyin supports keyboard shortcuts, **Y** toggles the expanded player and **H** toggles full screen.

The extension icon in your browser toolbar shows the current tab’s status. Click the card title for details.

</details>

<details>
<summary>Where can I check progress after closing the panel? Is there a time limit?</summary>

Downloads continue in the background. Reopen the panel on the same post without refreshing the page to check progress. The file appears in your browser’s download manager at the final saving stage.

If no data arrives for 30 consecutive seconds, the extension stops that attempt and tries another URL if available. A download can take longer than four minutes as long as data keeps arriving.

</details>

<details>
<summary>What if I see an error or the video won’t play?</summary>

Wait for the post to load, complete any checks on Douyin and click **Retry**. Hover over the message for details. If the file list changed, reopen the panel. If a link expired, refresh the post.

Some 4K MP4 files require a player that supports HEVC and, in some cases, HDR. The message indicates when Douyin Saver uses a fallback version. Douyin Saver skips versions flagged as watermarked. Text or logos embedded in the picture remain visible.

</details>

<details>
<summary>What data does the extension use?</summary>

Douyin Saver reads the open post and downloads files from Douyin’s servers. Your browser creates the ZIP on your device. The extension doesn’t request access to your cookies or browsing history. [Review permissions](docs/ARQUITECTURA.md#permisos-y-datos).

</details>

## Project structure

```text
DOUYIN_SAVER_v3/
├── manifest.json   Extension settings and permissions
├── core/           Post parsing and quality selection
├── ui/             Download button, panel and toolbar popup
├── download/       File transfers, validation and ZIP creation
├── icons/          Browser icons
├── tests/          Local tests
└── docs/           Architecture, research and test results
```

To move the download button, start with [`ui/anchor.js`](ui/anchor.js). To see how Douyin Saver selects the best available quality, read [`core/catalog.js`](core/catalog.js).

With Node.js 24, run the tests from the project root without installing any packages.

```sh
node --test tests/*.test.mjs
```

The technical guides are in Spanish.

[Architecture](docs/ARQUITECTURA.md) · [Quality selection](docs/INVESTIGACION.md#criterio-de-calidad) · [Tests and limitations](docs/PRUEBAS.md) · [Verified files](docs/EVIDENCIA.json)

## License

[MIT License](LICENSE) · © 2026 zvrqyn · [Third-party notices](docs/LICENCIAS.md)
