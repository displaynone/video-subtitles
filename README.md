# Video Subtitles Studio (Electron + TypeScript + React)

Desktop application for:

1. Selecting a video
2. Running local `whisper` for transcription
3. Generating `.ass` subtitles
4. Customizing the ASS font/style (including Google Fonts)
5. Generating the final video with burned-in subtitles

## Requirements

- Node.js 18+
- `whisper` installed locally and available in PATH
- `ffmpeg` installed locally and available in PATH

Example Whisper installation (Linux):

```bash
pip install -U openai-whisper
```

## Installation

```bash
npm install
npm start
```

`npm start` builds TypeScript/React and then opens Electron.

## App workflow

- Select the video and output folder.
- If you already have `.ass` subtitles, load them in `Existing ASS (optional, skips Whisper)`.
- Adjust the Whisper model/language.
- If you do not have Internet access, configure `Whisper models folder` to use models you have already downloaded.
- Configure the ASS style.
- If you enable `Download ZIP from Google Fonts`, the app will try to download the family from `https://fonts.google.com/download?family=...` and use it for the burn-in.
- Run `Generate subtitles and burn video`.

## Technical notes

- A temporary directory is used for intermediate files (`.srt`, `.ass`).
- If you load an existing `.ass` file, it is used directly and Whisper is not run.
- The final video is generated as `NAME.subtitled.mp4`.
- If a Google Fonts family does not include `.ttf/.otf` files in the ZIP, the process will fail with an error message.
- The app displays the exact `[whisper-cmd] ...` command for manual debugging.

## Structure

- `src/main.ts`: Electron window and IPC
- `src/preload.ts`: secure bridge for the renderer
- `src/renderer.tsx`: React UI and configuration submission
- `src/videoPipeline.ts`: whisper/ffmpeg execution and ASS styling
- `src/contracts.ts`: types shared between processes
- `src/index.html`, `src/styles.css`: renderer shell and styles
- `dist/`: compiled output (generated during the build)
