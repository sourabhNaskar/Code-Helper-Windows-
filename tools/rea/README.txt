# REA Windows setup (optional)

1. Read the official project README and license: https://github.com/mytechnotalent/rea
2. Review the source code and build the Windows x64 release yourself using the project's documented Rust build steps.
3. Copy the reviewed executable to this folder as `rea.exe`.
4. Code Helper expects the final path `tools/rea/rea.exe`.

Code Helper does not download or execute an installer. The Reverse Engineering menu asks you to choose a target and confirm each analysis. REA's deterministic mode is offline when no AI API key is configured. Do not set `OPENROUTER_API_KEY` unless you explicitly want optional remote AI analysis.

Packaging workflow trigger: branch update committed to request a Windows setup ZIP build.
