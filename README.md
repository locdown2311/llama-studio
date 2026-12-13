<p align="center">
  <img src="assets/icon-256.png" width="96" alt="">
</p>

<h1 align="center">Llama Studio</h1>

<p align="center">
  A lightweight Windows agent workspace for local AI models.<br>
  Run <a href="https://github.com/ggml-org/llama.cpp">llama.cpp</a> with files, tools, MCP connectors, and skills in one app.
</p>

<p align="center">
  <a href="https://github.com/locdown2311/llama-studio/releases/latest"><strong>Download the Windows installer</strong></a> ·
  <a href="#features">Features</a> ·
  <a href="#how-it-saves-tokens">How it saves tokens</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <img src="assets/screenshots/chat.png" width="900" alt="Llama Studio chat with a compact composer and a sample conversation">
</p>

Llama Studio runs a Rust backend and a Vue 3 interface. Use a local model for chat and file work, or choose an OpenAI-compatible API for a conversation or for background tasks. The Windows app uses WebView2 and can keep scheduled work running from the system tray.

## Installation

1. Download `llama-studio-setup-X.Y.Z.exe` from the [latest release](https://github.com/locdown2311/llama-studio/releases/latest).
2. In the first-run guide, choose a llama.cpp engine for your hardware. Available builds may include Vulkan, CUDA, ROCm, SYCL, and CPU.
3. Download a GGUF model from Hugging Face or add a model already on your PC.

The installer defaults to `%LOCALAPPDATA%\Programs\Llama Studio` and installs WebView2 if needed. If you already use llama.cpp, placing `llama-studio.exe` in a subfolder lets the Studio locate `llama-server.exe` and `llama-gui.json`.

Choose **English**, **Português (Brasil)**, or **简体中文** in the welcome dialog or under **Settings → Appearance and language**. Tool and server messages without a Chinese translation use English.

<table>
  <tr>
    <td width="50%"><img src="assets/screenshots/home.png" alt="New task in the light theme"><br><sub>Start a conversation in the light theme.</sub></td>
    <td width="50%"><img src="assets/screenshots/settings.png" alt="Appearance and language controls"><br><sub>Customize the interface and language.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="assets/screenshots/bots.png" alt="Bot list with a selected bot, its schedule, tools, approvals and request field"><br><sub>Review a bot’s schedule and permissions, run it, or adjust it in plain language.</sub></td>
  </tr>
</table>

Screenshots show the Vue interface with sample conversations and bot data.

## Features

### Chat and workspace

- **Flat interface.** Light and dark themes share a compact sidebar, icon actions and a workspace panel you can hide to focus on the conversation.
- **Responsive chat.** The composer collapses when it loses focus on narrow screens. The history rail and history dialog let you jump to messages, inspect tool activity, and review changes from the conversation.
- **Reasoning loop recovery.** If the model keeps repeating itself, Studio asks it to move forward, then temporarily reduces reasoning effort. After a third loop, you can continue or switch models without losing the conversation.
- **Workspace per conversation.** Start without choosing a project folder. Studio creates a conversation workspace under `dados\cadernos`. You can switch to an existing folder or group conversations in a project with shared instructions.
- **Files and Git.** The workspace panel combines the file tree, agent changes, previews, and diffs. Git repositories show added (`A`), modified (`M`), and deleted (`D`) files. You can stage or unstage files and create a commit from the panel.
- **Message queue and background replies.** Write or queue another request while a reply is running. Use the composer to change the model, reasoning mode and budget, connectors, or skills. Context and request meters stay visible.
- **Checkpoints and branches.** Inspect or undo file changes at checkpoints. Fork a conversation into its own workspace and review the changes before applying them back to the original.
- **Attachments and previews.** Drag in files, paste images, dictate with local Whisper, preview HTML and diagrams, or comment directly on a page element. Saved prompts support reusable fields such as `{{topic}}`.
- **Search, export, and comparison.** Search chat history, organize chats with tags, export to Markdown, and compare replies side by side with a second provider.

### Tools, connectors, and agents

- **Built-in tools and MCP.** Read and edit files, run commands, browse the web, and work with apps. Connect MCP servers over stdio, Streamable HTTP, or SSE. Tools are grouped so you can choose what each conversation can use.
- **Automatic resources.** Each message can select connected MCP servers and skills by name, trigger, or capability. Expand the count below the message to see why each resource was selected. Manual selections persist across requests.
- **Optional semantic matching.** In **Settings → Automatic resources**, choose the active local model or a configured API for unmatched requests in Balanced or Liberal mode. This is off by default. An external provider receives part of your typed request and resource catalog and may charge for usage. Matching times out after three seconds.
- **Skills and plugins.** Import `SKILL.md` skills, select them in chat, or turn a completed conversation into a draft skill. Plugin settings show executable hooks and connectors before you enable them.
- **Approvals and isolation.** Control which actions ask for permission. Use the optional auditor, convert a correction into a reusable rule, or isolate workspace commands with WSL2.
- **Plans, goals, and teams.** Start in plan mode, use `/goal` for multi-round work, or create a coordination team. Follow tasks and review their results, logs, and proposed changes.
- **Bots and scheduled tasks.** Describe a bot in plain language, answer follow-up questions and review its tools, schedule and permissions before saving. You can simulate a run, attach files or refine the bot by chat. Email and Telegram integrations are optional.
- **YouTube live alerts.** Try “Notify me when this channel goes live https://www.youtube.com/@example”. Choose an interval in the preview and test page access before saving. Studio checks public video metadata and asks the model to verify new or ambiguous streams with the browser. Streams that start and end between checks can be missed.
- **Page monitoring.** Try “Notify me when this page changes https://example.org/news every 15 minutes”. For public HTTPS pages, Studio can compare a fingerprint of the page text before calling a model. The first reading establishes a baseline. Pages that require JavaScript or sign-in may need the browser instead.
- **Schedules and diagnostics.** Keep Studio running for automatic checks. In **Bots**, use **My bots** to manage automation, **Agenda** to review schedules and planned posts by day, week or month, and **History** to filter recent runs by bot or failure. Minute intervals are separate from daily model budgets. Simulation describes a plan without running its tools. The page access test makes a real read-only request to the selected URL.
- **Project knowledge and memory.** Index project documents and sites, keep notes in the project notebook, share work between project conversations, and review the preferences or rules Studio remembers.

### Models and APIs

- **Local model management.** Install and switch llama.cpp engines, browse Hugging Face quantizations, resume interrupted model downloads, and optionally include a vision projector.
- **Model profiles.** Choose a model per conversation, edit server arguments, and run `llama-bench` to compare batch and thread settings on your PC.
- **Model performance.** Compare response times, reported tokens, tool outcomes, reasoning loops, and user ratings by model, period, and performance profile. The dashboard uses local conversation history. Older steps without a recorded profile stay unclassified.
- **External providers.** Configure one or more OpenAI-compatible APIs and route auditing, exploration, summaries, or background work to them. Set request limits and review model performance. Vision-capable providers can describe images for a text-only model.
- **Settings, backup, and sharing.** Export selected settings, projects, connectors, models, and skills as a `.studio.json` package. Connector secrets are omitted from shared packages. Back up and restore your Studio data from Settings.

### Utilities and media

- **File organization and publishing.** Create folder rules with a preview and undo, plan posts in **Bots → Agenda**, and use the publication workflow for supported Git providers.
- **Optional tools.** Manage utilities such as ripgrep, fd, uv, Bun, and 7-Zip from Studio. Choose optional instruction packs, including [Ponytail](https://github.com/DietrichGebert/ponytail) and [Caveman](https://github.com/JuliusBrussee/caveman).
- **Video projects.** Enable Videos under optional apps to open a [Remotion](https://github.com/remotion-dev/remotion) project, preview edits, transcribe recordings with Whisper, correct captions, and render MP4s. The agent can build scenes or use an edit list for cuts, layouts, overlays, and thumbnails. Check the [Remotion license](https://remotion.dev/license) before commercial use.

## Cloud and mobile web

Host `studio-hub` on an ARM64 or x86_64 server and open Studio in a mobile or desktop browser. When your PC is online, the hub can route work to your local models, files, and tools. When the PC is offline, your synchronized chats remain available with cloud-hosted workspaces and configured APIs. You can opt individual notebooks and projects into two-way file sync. Studio keeps separate Git checkpoints and flags conflicting edits. See the [cloud setup guide](cloud/README.md#sincronizar-pastas) for file limits and exclusions.

## Reading web sources

Use `web_fetch` with a URL and a question to find relevant passages locally. The reader supports HTML, plain text, JSON and PDFs with a text layer. It can retry dynamic pages in a background browser. Scanned PDFs require OCR.

```json
{"url":"https://docs.example.org/guide","query":"CUDA configuration","mode":"relevant","max_chars":6000}
```

- **auto** uses the query when provided and keeps JSON intact. **full** reads the extracted document in order. **relevant** ranks passages using BM25 and includes offsets into the full text.
- **outline**, **links**, **code** and **tables** select specific parts of the page. Continue with the same query and mode using the returned offset. Set **refresh** to true to bypass a cached copy.
- Deep research shares its context budget across questions. Expand the research card to review sources and character counts. Differences between numeric fields are prompts to verify the source.

After building the desktop binary, run `node tests/web-reader.cjs` for a local retrieval comparison using synthetic pages and a PDF. Run `node tests/interface/run.cjs --web-research` for the research flow in Chromium.

## How it saves tokens

| Feature | How it works |
| --- | --- |
| Context cache | Studio reuses llama-server slots and can save session caches to disk when it switches conversations. |
| On-demand tools | Large connector catalogs start with compact tool listings. The model can load the definitions it needs, and long skills start with a summary. |
| Large files | The model gets an outline and line ranges to read instead of repeating the whole file. Command and connector output can be compacted, with the full output kept for inspection. |
| Reasoning modes | Choose direct answers, an economical mode, or a reasoning budget per conversation. |
| Long conversations | Automatic compaction summarizes earlier turns near the context limit. The chat shows cache reuse and can explain why the server reread context. |
| Project learning | Studio can learn which tools a project uses and restore tools on demand. This work draws on [TokenEconomizer](https://github.com/microsoft/TokenEconomizer). |

### Performance profiles

Choose a profile under **Settings → Token savings**. Balanced is the default and uses your existing settings.

| Profile | What changes |
| --- | --- |
| Maximum quality | Suspends speculative reads, unused tool pruning, and automatic shortening of older tool results before summarization. This can increase token usage. |
| Balanced | Uses the configured compaction threshold and optional read optimizations. |
| Speed | Shortens older subagent results sooner and caps the automatic compaction threshold at 60% when enabled. |

The **context A/B test** sends two synthetic requests to the selected model. API charges may apply. The test places a code at the beginning, middle, and end of a log. The shortened version omits the middle code. Compare the number of codes sent and recovered to see whether missing information was removed before inference. Timing depends on cache reuse and server load.

For an offline regression test, run `node tests/interface/run.cjs --benchmark-optimizations` after building the frontend and installing the interface test dependencies and Chromium. This uses simulated model and tool responses. It checks read ordering, summary recovery, and profile behavior without contacting a provider.

## Updates

Windows releases include the installer, the standalone executable, and a UI bundle. Studio checks release checksums before updating. The UI and executable can update independently when their versions are compatible.

## Development

Build the Vue 3 and Tailwind components before compiling the Rust executable. Use Rust and Node.js 24.

```sh
npm ci --prefix frontend
npm run build --prefix frontend
cargo build --release --locked
```

| Directory | Contents |
| --- | --- |
| `src/` | Rust server, model management, desktop window and tray, MCP client, and tools |
| `frontend/` | Vue components and Tailwind styles, built into `ui/components/` |
| `ui/` | Web interface and embedded assets |
| `ui/js/` | Browser scripts loaded in numerical order |
| `ui/i18n/` | English and Simplified Chinese catalogs keyed by the Portuguese source string. Keep placeholders such as `{0}` and `{1}` intact. |
| `tests/` | Interface, routing, script-order, and translation coverage tests |
| `installer/` | Inno Setup configuration |

Run the script-order and translation checks with `npm ci --prefix tests/ordem`, `node tests/ordem/run.cjs`, and `node tests/ordem/traducoes.cjs`.

Command-line options include `--navegador` (open in a browser), `--bandeja` (start in the system tray), and `--iniciar-servidor` (start llama-server). When publishing an application release, keep the package version in `Cargo.toml` and `Cargo.lock` in sync. The Release workflow builds and publishes new versions on `main`.

## License

Llama Studio is licensed under the [GNU GPL v3 or later](LICENSE). Parts adapted from [Unsloth Studio](https://github.com/unslothai/unsloth) retain their AGPL-3.0 licensing under section 13 of the GPL. See [NOTICE](NOTICE) for attribution and third-party notices.
