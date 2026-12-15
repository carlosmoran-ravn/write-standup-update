# Clockify time report

Print your Clockify time entries, grouped by ticket ID, for a day or date range. Dates and times use the time zone in your Clockify profile.

## Set up your API key

1. Sign in to Clockify. Open your profile menu in the upper right and choose **Preferences**.
2. In **Advanced**, open **Manage API keys** and select **Generate new**.
3. Name the key, select **Generate**, and copy it before closing the dialog. Clockify only displays the full key when you create it.
4. Open or create `.env` in this project folder. Paste the key after `CLOCKIFY_API_KEY=` and save the file.

   ```dotenv
   CLOCKIFY_API_KEY=paste_your_key_here
   ```

See [Clockify’s API key instructions](https://clockify.me/help/getting-started/manage-your-profile-settings#generate-api-key) for screenshots. Git ignores `.env`.

## Run a report

Use Node.js 22.18 or newer. Node runs the TypeScript directly without package installation or a build step. [Node.js TypeScript documentation](https://nodejs.org/docs/latest-v22.x/api/typescript.html)

```sh
node main.mts                                     # Previous workday
node main.mts -date today
node main.mts -date 2026-11-03
node main.mts -from 2026-11-02 -to 2026-11-06       # Both dates included
node main.mts -from 2026-11-02                     # Through today
node main.mts -env /path/to/.env -date yesterday
node main.mts --help
```

The CLI checks the environment for `CLOCKIFY_API_KEY` first. It then checks the file passed with `-env` or, by default, `.env` next to `main.mts` followed by `.env` in the working directory. It also accepts the legacy spelling `CLOCKYFY_API_KEY`.

If you use a custom TLS certificate bundle, set `SSL_CERT_FILE` to its PEM file path before running the CLI.
