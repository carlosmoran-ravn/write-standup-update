---
name: write-standup-update
description: "Writes the developer's daily standup update for Slack in their fixed format: Yesterday, Today and Blockers, one short line per ticket with its ID, a short title and where it stands, with no PR links. Builds Yesterday from the developer's Clockify time entries (via the local clockify CLI), a time-tracker screenshot, or the previous working day's Linear and GitHub activity, checks every ticket's title and state, and asks about anything it can't place. Use it whenever the developer asks for a standup, a daily update, or a summary of what they did yesterday, or pastes a time-tracker screenshot for standup, even if they don't say 'standup'. Invoke with /write-standup-update [notes for Today]."
---

# Write standup update

**Before doing anything, tell the developer what this skill will do:**

> "Writing your standup update. I'll pull yesterday's Clockify entries, check each ticket in Linear and GitHub, draft Yesterday, Today and Blockers, and show it to you before anything is posted."

## The format

```text
Yesterday:

Worked on CLAW-1545 Show what needs attention in the briefing. It's deployed to prod.
Addressed review feedback on CLAW-1546 Write the briefing's AI sections from one call. Both PRs are in review.
Worked on CLAW-1559 Polish the briefing panel. Opened the backend and frontend PRs; the backend one is stacked on CLAW-1546's.

Today:

Get CLAW-1546 and CLAW-1559 reviewed and address feedback.
Rebase CLAW-1544's backend PR onto main.
Start working on CLAW-1514 Build execution plan for V3 API Pre-Signed Upload Support.

Blockers:

None
```

- **One line per ticket:** `{verb} {TICKET_ID} {short title}. {Where it stands.}`
- **Short title:** the Linear title with its domain prefix dropped (`API - `, `Frontend - `, `API + Frontend - `, `Infra - `). Drop anything after a colon too. Keep the rest of the wording as Linear has it.
- **Verbs:** `Worked on`, `Started working on`, `Addressed review feedback on`, `Fixed`.
- **Where it stands:** one short clause, taken from the ticket's Linear state and its PRs.
  - Examples: `It's deployed to prod.`, `Both PRs are in review.`, `Opened the backend and frontend PRs.`, `The PR is merged.`
  - When a PR waits on another, say so in a few words: `the backend one is stacked on CLAW-1546's`.
  - When the state and PRs say nothing concrete (no PR yet, a plain In Progress), don't fill the gap with `No PR yet.` or similar. Ask the developer (see Step 3).
- **Plain text only.** No PR links, no URLs, no markdown and no emoji: it's pasted into Slack as is.
- **Leave out meetings and code reviews:** standups, retros, planning, refinement, 1:1s, and reviews of someone else's PRs.
- **Blockers:** `None`, unless the developer names one or a ticket sits in a blocked state.
- **Keep it short.** If one line needs a second sentence, cut detail instead.
- **Monday:** the first heading is `Friday:`, not `Yesterday:` (see Step 1).

## Step 1: Work out the days

- **Yesterday** is the previous working day. The bundled CLI computes this by default in the time zone of the developer's Clockify profile.
- **On Monday,** the section covers Friday through Sunday, so weekend work isn't lost, and its heading reads `Friday:` instead of `Yesterday:`. Everything this skill says about Yesterday applies to it.
- **Today** is today in the developer's time zone.

## Step 2: Gather yesterday's work

Use these sources, best first:

1. **Clockify, through the bundled CLI.**

   ```bash
   node "${CLAUDE_SKILL_DIR}/cli/main.mts"
   ```

   - Use Node.js 22.18 or newer. The CLI contacts `api.clockify.me`. If the environment uses a custom TLS certificate bundle, set `SSL_CERT_FILE` to its PEM file path.
   - `-date YYYY-MM-DD` picks a day. `-date today` lists today's entries, which belong to Today only if the developer says so.
   - On Monday, append `-from YYYY-MM-DD -to yesterday`, using Friday's date for `-from`.
   - Let the CLI load `CLOCKIFY_API_KEY` from the environment or `.env`. [API key setup](README.md#set-up-your-api-key)
   - Build Yesterday from the **By ticket** section: one ticket, one line, however many entries it has.
   - An entry like `Code review CLAW-1463 ...` is a review of someone else's ticket: leave it out.
   - Entries under **No ticket ID** are meetings: leave them out. Ask about one that doesn't read as a meeting.
   - If the CLI fails, show the developer its error and fall back to the sources below.
2. **A time-tracker screenshot, if the developer gives one.** Read every entry under the previous day with the same rules as above. It overrides Clockify where the two disagree.
3. **Without Clockify or a screenshot,** the PRs the developer authored that were updated that day:

   ```bash
   gh search prs --owner livsafe --author @me --updated ">={YYYY-MM-DD}" --json repository,number,title,state,isDraft,updatedAt
   ```

   Plus the Linear tickets assigned to them that changed that day (see Step 4 for how to list them).
4. **Anything the developer adds** in their message.

Never invent work. List only what a source shows, and ask about an entry you can't place.

## Step 3: Check each ticket

For every ticket ID in Yesterday, read its title and state:

```bash
lc issue get {TICKET_ID} --json | jq -r '"\(.identifier) | \(.state.name) | \(.title)"'
```

Use `lc` configured for the developer's Linear workspace.

Read the ticket's PRs in both app repos to word where it stands:

```bash
gh pr list --repo livsafe/liv-app-backend --state all --search '"{TICKET_ID}" in:title' --json number,state,isDraft,mergeStateStatus,title
gh pr list --repo livsafe/liv-app-frontend --state all --search '"{TICKET_ID}" in:title' --json number,state,isDraft,mergeStateStatus,title
```

Keep only titles that start with `{TICKET_ID} `, and skip `[ephemeral]` companion PRs.

If a ticket has no PR and its state is just In Progress (or anything else that doesn't say where the work stands), ask the developer before drafting, with the `AskUserQuestion` tool rather than a chat question:

- One question per such ticket, all in a single call (the tool takes up to four; batch the rest into a second call). The question names the ticket and its short title and asks where it stands or what got done, so the developer can add context.
- `header` is the ticket ID (it fits the 12-character limit).
- Two or three options with likely clauses, such as `Working on the implementation` or `Opening the PR today`. The tool adds an Other choice, where the developer types their own context.
- Use the chosen or typed answer as the clause, reworded only to fit the line.

## Step 4: Draft Today

List the developer's open tickets. `lc issue list --state "In Progress"` matches only one team's state, so list by assignee id and filter on the state name instead:

```bash
lc issue list --assignee {USER_ID} --limit 250 --json \
  | jq -r '.[] | select(.state.name | IN("In Progress", "In Code Review")) | "\(.identifier) | \(.state.name) | \(.title)"'
```

The developer's user id is `.assignee.id` on any ticket assigned to them.

Then write one line per action:

- **Tickets with PRs in review:** `Get {ID} and {ID} reviewed and address feedback.` Group them on one line.
- **A PR with conflicts** (`mergeStateStatus` is `DIRTY`): `Rebase {ID}'s backend PR onto main.`
- **What the developer says they'll start:** find it among their assigned tickets by its title words and use its ID and short title: `Start working on {ID} {short title}.`

A Today line you inferred, rather than one the developer told you, gets flagged for them to confirm.

## Step 5: Hand it over

1. Show the message in a `text` code block, ready to copy as is.
2. Under it, in one or two lines, name anything you inferred or couldn't place, such as a time entry with no ticket or a guessed Today line.
3. Offer to copy it to the clipboard with `pbcopy`. Don't overwrite the clipboard unasked: it may still hold something the developer hasn't pasted.

When the developer asks for changes ("shorter", "add X to Today", "drop the links"), edit the message and show it whole again.
