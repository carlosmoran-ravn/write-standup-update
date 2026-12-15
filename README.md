# Write standup update

Use this skill in Codex or Claude Code to draft a Slack standup update from your Clockify entries, Linear tickets, and GitHub PRs. The bundled Clockify CLI also prints time entries grouped by ticket ID for a day or date range. Reports use the time zone in your Clockify profile.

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
node cli/main.mts                                 # Previous workday
node cli/main.mts -date today
node cli/main.mts -date 2026-11-03
node cli/main.mts -from 2026-11-02 -to 2026-11-06   # Both dates included
node cli/main.mts -from 2026-11-02                 # Through today
node cli/main.mts -env /path/to/.env -date yesterday
node cli/main.mts --help
```

The CLI checks the environment for `CLOCKIFY_API_KEY` first. It then checks the file passed with `-env` or, by default, `.env` next to `main.mts` followed by `.env` in the working directory.

If you use a custom TLS certificate bundle, set `SSL_CERT_FILE` to its PEM file path before running the CLI.

## Set up VS Code

Run `npm ci --prefix cli` from the repository root to install the Node type definitions used by the CLI’s TypeScript project.

## Use the Codex skill

From the repository root, link this checkout into your personal Codex skills so it is available from other projects.

```sh
mkdir -p "$HOME/.agents/skills"
ln -s "$PWD" "$HOME/.agents/skills/write-standup-update"
```

In the Codex CLI or IDE, type `$write-standup-update` in the prompt, or open the skill picker with `/skills`. In the ChatGPT desktop app, type `@` in the composer and select `write-standup-update`. Add any notes for Today after the skill mention. Restart Codex if the skill picker does not show it. [Codex skill invocation](https://learn.chatgpt.com/docs/build-skills#how-chatgpt-and-codex-use-skills)

The skill uses the Clockify API key from your environment or the checkout's `.env`. It uses `lc`, `gh`, and `jq` to check Linear tickets and GitHub PRs. [Standup workflow](SKILL.md)

## Use the Claude Code skill

To install the bundled skill, link this checkout at `~/.claude/skills/write-standup-update`. Set `CLOCKIFY_API_KEY` in Claude Code’s environment or put `.env` alongside `cli/main.mts`. [Claude Code skill locations](https://code.claude.com/docs/en/skills#choose-where-skills-load)

If you already maintain a personal copy, you can point its Clockify command to this repository’s `cli/main.mts` by absolute path. Pass the absolute path to the repository’s `.env` with `-env`.

Run `/write-standup-update` in Claude Code. Add any notes for Today after the command. The skill uses `lc`, `gh`, and `jq` to check Linear tickets and GitHub PRs. [Standup workflow](SKILL.md)
