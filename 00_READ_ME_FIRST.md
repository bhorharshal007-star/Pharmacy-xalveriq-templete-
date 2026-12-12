# Start here — simple Claude Code workflow

This is an instruction kit, not the built application. You do not need to paste all prompts or install any plugins first.

## Recommended: extract once, paste one line

1. On your PC download the ZIP and extract it into a NEW folder named `Xalveriq-Pharmacy-Solutions` (not inside the existing Xalveriq marketing website). Ensure the selected folder directly contains `CLAUDE.md` and `01_BUILD_MASTER.md` rather than an extra nested directory. Keep the hidden `.claude` folder.
2. Open Claude Code Desktop → New session. Use the folder selector under the input to select this new folder. Choose Local and your available Opus model; High effort if offered, otherwise Medium is fine. Use normal approval permissions. No worktree required for a new empty project; consider one when editing an existing Git repository.
3. Paste ONLY this message and send it:

   `Read CLAUDE.md and 01_BUILD_MASTER.md from this selected folder. Execute the master prompt now. Build and test the real application, phase by phase. Maintain docs/IMPLEMENTATION_STATUS.md. Do not deploy or spend money.`

   Claude should inspect the project and implement files, not only reply with code in chat. Approve ordinary local package/file/build actions after checking them. Do not approve paid services, external deployments, credential disclosure or destructive operations.
4. When Claude returns, read its final report. If unfinished or interrupted, use the resume command below in the SAME folder. If it has completed all build phases, move to QA instead.
5. Open the localhost URL it actually reports; use the documented seed/login instructions. Verify: search a medicine → log in → upload sample spreadsheet → preview → publish → refresh public site → download QR. Do not assume a compile equals functional completion.

## Order of messages (one at a time)

| File | When | Paste this short instruction |
| --- | --- | --- |
| `01_BUILD_MASTER.md` | First session | Read CLAUDE.md and 01_BUILD_MASTER.md. Execute the master prompt now. |
| `02_RESUME.md` | Only if incomplete/interrupted | Read and execute 02_RESUME.md. Continue from the last verified checkpoint. |
| `03_INDEPENDENT_QA.md` | Once the build is complete | Read and execute 03_INDEPENDENT_QA.md. Run the real checks and fix confirmed defects. |
| `04_XALVERIQ_INTEGRATION.md` | After demo is verified; switch to existing parent website folder | Read the attached 04_XALVERIQ_INTEGRATION.md and implement it in this existing Xalveriq repository. |
| `05_CLIENT_DELIVERY.md` | Only after a paying customer and verified advance | Read and execute 05_CLIENT_DELIVERY.md, with a private preview first. |

For QA, a fresh session in the same folder is helpful; for integration, create a fresh Local session with the *existing Xalveriq website* directory. Copy `04_XALVERIQ_INTEGRATION.md` into that project if the app doesn't support attaching it (choose a unique filename if needed; never overwrite existing rules). Integration should link a real approved demo URL or show a request-demo CTA if no public URL exists. The parent site and pharmacy app remain separate.

## Alternative: drag and drop individual Markdown files

Select the new local folder first. If your Desktop version supports Markdown attachment, drag only `01_BUILD_MASTER.md` into the composer, then type `Read the attached master prompt and execute it in the selected local folder. Save the specification as 01_BUILD_MASTER.md and create persistent CLAUDE.md rules.` Send. If attaching is not supported, copy the file into the project folder and refer to it by name (recommended). Repeat for resume/QA only when appropriate. Do not drag the ZIP into chat expecting it to install everything; extract it first. The ZIP method includes the reusable skills and persistent rules automatically as local files.

## Plugins and skills

No plugin is mandatory. Local file tools and terminal/build/test tools are enough to begin. Optional: Frontend Design, Playwright/browser testing, Security Guidance, Context7 docs lookup, Code Review. Check the Plugins panel for actual availability and review permissions. Do not install everything or start paid services. The included project skills live under `.claude/skills/<skill>/SKILL.md`; Claude Code can discover them in the selected folder. Start a new session if newly copied skills aren't visible. You can ask by name or try `/pharmacy-testing`, `/inventory-import`, `/security-audit`, `/new-client` etc. Do not run all skills manually; the master already asks Claude to use appropriate ones.

## Afterward

The first objective is a verified local demo for Google Meet; no domain or paid hosting needed. A public read-only demo and customer deployments require separate approval and suitable commercial hosting. No real pharmacy information until owner permission. No regulatory guarantee until original circular and amendments verified. The kit provides instructions, not code, certification, verified plugin installation or working deployment.
