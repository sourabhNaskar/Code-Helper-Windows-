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


## Claude-Red security reference integration

This branch adds the MIT-licensed Claude-Red v0.3.0 catalogue from
https://github.com/SnailSploit/claude-red (79 entries across 23 categories).
The upstream catalogue and its MIT license are retained in `security-skills/`.

Code Helper selects a small set of defensive reference profiles for relevant
security questions. The current integration deliberately does not load or
execute the upstream offensive playbooks. Active testing must be limited to
systems the user owns or has explicit written permission to assess; commands
remain subject to Code Helper's existing approval flow. Credential theft,
phishing deployment, persistence, stealth/evasion, malware, keylogging,
destructive activity and data exfiltration are excluded from the assistant
profile instructions.

All 79 upstream `SKILL.md` documents are bundled under `security-skills/library/`, grouped by category. The renderer can retrieve the full text of an individual skill through `getSecuritySkill(name)`; the catalogue is available through `getSecuritySkills()`. The documents are reference material and are not automatically executed or injected wholesale into agent prompts.
