# Code Helper for Windows

Version 11.21.0. A coding helper app that uses free AI services. It writes and changes files in a folder you choose, and runs commands only after you approve them.

## Install
The release ZIP for version 11.21.0 (`Code_Helper_Windows.zip`) is to be published on the [Releases](../../releases) page. Until it is published, download this repository as a ZIP instead (Code → Download ZIP).
1. Download `Code_Helper_Windows.zip` from Releases when it is published.
2. Extract it to a folder (right-click the ZIP, choose Extract All).
3. Double-click `START.bat` in the extracted folder. The first run installs what it needs (internet required). Later runs reinstall dependencies automatically if `package.json` changed or `node_modules` is broken.
4. Press **AI map** or **Keys** and add at least one AI.

## What it does
- Several free AIs, switching when one reaches its limit
- Agent team: planner, coder, reviewer, tester and more
- AI map: AIs are shown as server/bot rows; click one to test it or add its key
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
- Dark blue/grey UI, compact top bar, spelling and word suggestions
- Fix my PC: read-only Windows check for one app, with fixes you approve one by one
- Optional character voices from Voicebox (github.com/jamiepine/voicebox): clips are saved in `voices.js` in the story folder and are included when recording the video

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


## Cybersecurity Toolkit

The Cybersecurity Toolkit adds a guided catalogue of ten defensive security tools:
Nmap, OWASP ZAP, Burp Suite Community, Wireshark, Semgrep, Gitleaks, Trivy,
MobSF, Nuclei and SQLmap. Use **More → Tools → Cybersecurity Toolkit**.

- Tool installation is guided and each installation requires a separate native Windows approval.
- Each assessment requires a fresh authorisation checkbox and a second native approval showing the exact command and scope.
- Automated network checks are limited to localhost and private/link-local IP addresses; public targets are rejected.
- Project scanners operate only on the folder currently selected in Code Helper.
- Commands are assembled from a fixed allowlist and launched without a shell. Arbitrary command text is not accepted.
- Running jobs can be cancelled. Output is saved under the app's user-data folder in `security-reports`; the user can send a report to the configured AI for explanation.
- Burp Suite and Wireshark are opened for manual use. SQLmap is listed for controlled learning but automated SQLmap execution is disabled. MobSF setup pulls its official Docker image after Docker Desktop is installed; APK analysis still requires the local MobSF service workflow.
- Tool package IDs and availability depend on the Windows package source and local environment. Review the package and publisher in the approval dialog. Some tools may require a restart or manual setup after installation.

This toolkit is for systems and projects the user owns or has explicit written permission to assess. It is not an autonomous attack framework.
