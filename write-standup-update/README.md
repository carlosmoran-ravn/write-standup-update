# Write standup update

Use the Claude Code skill to draft a Slack standup update from your Clockify entries, Linear tickets, and GitHub PRs. The bundled Clockify CLI also prints time entries grouped by ticket ID for a day or date range. Reports use the time zone in your Clockify profile.

## Set up your API key

1. Sign in to Clockify. Open your profile menu in the upper right and choose **Preferences**.
2. In **Advanced**, open **Manage API keys** and select **Generate new**.
3. Name the key, select **Generate**, and copy it before closing the dialog. Clockify only displays the full key when you create it.
4. Open or create `.env` in the repository root. Paste the key after `CLOCKIFY_API_KEY=` and save the file.

   ```dotenv
   CLOCKIFY_API_KEY=paste_your_key_here
   ```

See [Clockify’s API key instructions](https://clockify.me/help/getting-started/manage-your-profile-settings#generate-api-key) for screenshots. Git ignores `.env`.

## Run a report

Use Node.js 22.18 or newer and run these commands from the repository root. Node runs the TypeScript directly. [Node.js TypeScript documentation](https://nodejs.org/docs/latest-v22.x/api/typescript.html)

```sh
node write-standup-update/cli/main.mts                                 # Previous workday
node write-standup-update/cli/main.mts -date today
node write-standup-update/cli/main.mts -date 2026-11-03
node write-standup-update/cli/main.mts -from 2026-11-02 -to 2026-11-06   # Both dates included
node write-standup-update/cli/main.mts -from 2026-11-02                 # Through today
node write-standup-update/cli/main.mts -env /path/to/.env -date yesterday
node write-standup-update/cli/main.mts --help
```

The CLI checks the environment for `CLOCKIFY_API_KEY` first. It then checks the file passed with `-env` or, by default, `.env` next to `main.mts` followed by `.env` in the working directory. It also accepts the legacy spelling `CLOCKYFY_API_KEY`.

If you use a custom TLS certificate bundle, set `SSL_CERT_FILE` to its PEM file path before running the CLI.

## Use the Claude Code skill

Install the `write-standup-update` folder under your personal `~/.claude/skills/` directory. Set `CLOCKIFY_API_KEY` in Claude Code’s environment or put `.env` alongside the installed `cli/main.mts`. [Claude Code skill locations](https://code.claude.com/docs/en/skills#choose-where-skills-load)

If you already maintain a personal copy, you can point its Clockify command to this repository’s `write-standup-update/cli/main.mts` by absolute path. Pass the absolute path to the repository’s `.env` with `-env`.

Run `/write-standup-update` in Claude Code. Add any notes for Today after the command. The skill uses `lc`, `gh`, and `jq` to check Linear tickets and GitHub PRs. [Standup workflow](SKILL.md)
