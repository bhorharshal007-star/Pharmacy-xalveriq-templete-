# Resume the existing pharmacy application (only if development stops or pauses)

Claude Code: continue the **same** local pharmacy project, not the main Xalveriq repository. Read `CLAUDE.md`, `01_BUILD_MASTER.md`, `docs/IMPLEMENTATION_STATUS.md`, architecture/PRD if present, package scripts and Git status. If the tracker is missing, reconstruct it from the actual files and test results; do not assume tasks are complete. Preserve unrelated changes and working modules.

1. Identify the last verified phase, outstanding blockers and next executable task. Run the relevant checks to validate the checkpoint.
2. Implement the next incomplete feature from the master specification, including real persistence and backend integration where needed.
3. Run unit/integration/browser checks appropriate to the change, fix confirmed failures, retest, and update the tracker with exact commands, results and unresolved issues.
4. Continue through the remaining acceptance gates. Do not regenerate working features or stop at a plan. If usage or context runs low, save a precise checkpoint again.
5. Return the actual local startup command, URLs, demo readiness and remaining work. Do not deploy, push, purchase services or expose real client data. Do not mark unexecuted tests as passed.
