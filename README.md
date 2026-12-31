# Code Helper for Windows

A coding helper app that uses free AI services. It writes and changes files in a folder you choose, and runs commands only after you approve them.

## Install
1. Open [Releases](../../releases) and download `Code_Helper_Windows.zip`.
2. Extract it to a folder.
3. Double-click `START.bat`. The first run installs what it needs (internet required).
4. Press **AI map** or **Keys** and add at least one AI.

## What it does
- Several free AIs, switching when one reaches its limit
- Agent team: planner, coder, reviewer, tester and more
- AI map: AIs orbit a ring; click one to test it or add its key
- Makes EXE and APK files (APK needs Android Studio, installed separately)
- Built-in FreeLLMAPI engine
- Tests made web pages and sends errors to the AI to fix (you approve each save)
- Daily AI limit meter
- Your own skills, and per-project rules in SKILL.md
- Reads PDF, Word and Excel files; edits Word and Excel as a new copy
- Live preview, search old chats, one-press update
- Anime maker: a team of AIs writes and directs, painted (Cloudflare) or drawn scenes, voices and music
- Painted characters blink and talk, with a Fix face window
- Project notes: PROJECT_NOTES.md in each project keeps goal and save history
- Menu groups and shorter top-bar labels
- Whole app metallic black, compact top bar, spelling and word suggestions
- Fix my PC: read-only Windows check for one app, with fixes you approve one by one
- Optional character voices from Voicebox (github.com/jamiepine/voicebox), saved into the video

PDF reading uses Mozilla PDF.js (Apache-2.0, see vendor/pdfjs/LICENSE).

## Please note
- Free AI services can read what you send. Do not send office or personal data.
- Free AIs make mistakes. Read every command before you approve it.

## Credits
The built-in engine is [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) by Tashfeen Ahmed, MIT licence (see `engine/LICENSE_FreeLLMAPI.txt`).

## Version 11.20.0
- AI choice: each AI is scored by job fit, daily limit left and recent failures.
- Writing help: about 800 words and more spelling fixes.
- Project notes: each save records the AI's reason, and Goal and Decisions are never trimmed.
- AI map: robots hop when a test passes and shake when it fails; a first-time guide shows when no key is saved.
- Windows checklist: see WINDOWS_TEST.md (needs a real Windows PC).


## Optional Reverse Engineering module (REA)
- The experimental `code-helper-11.21.0-rea-integration` branch adds a **Reverse Engineering** menu action.
- Place the official Windows x64 `rea.exe` at `tools/rea/rea.exe`. The app does not download or install it automatically.
- Select a file in the app and confirm the analysis. REA is launched as a separate process with the selected file as its argument; the sample is not launched by Code Helper. Reports are written beside the selected file by REA.
- REA's deterministic mode works offline when no `OPENROUTER_API_KEY` is configured. Leave that key unset to avoid optional AI/network analysis.
- Get the source and review its instructions/license at https://github.com/mytechnotalent/rea. Build the Windows binary from source using the official README; this app does not bundle upstream binaries.
- Only analyse files you own or are authorized to inspect. Treat reports and extracted strings as potentially sensitive.
