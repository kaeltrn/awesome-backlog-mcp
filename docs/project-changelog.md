# Changelog

## 1.2.0 — 2026-12-24

### Security

- **High** — Updated zod to version 4 (CVE-2023-54404). With this, no known vulnerability is left in the dependencies. Minimum versions in `package.json` now exclude the vulnerable releases.
- **Medium** — The API key is sent in the `Backlog-API-Key` header, as Backlog recommends, instead of the URL, where it could end up in access logs. Redirects are not followed, so the key cannot reach another server.
- **Medium** — Files that look like credentials (`.env`, SSH and cloud credentials, private keys) are not uploaded. A text in an issue could otherwise talk the AI into publishing them.
- The personal Claude Code settings file is no longer part of the repository. It allowed commands such as `git push` for everyone who cloned it.

### Added

- `backlog_get_issue_report`: issues by status, assignee and milestone, overdue issues, hours spent and estimated, in one call.
- `backlog_get_user_activities`: what one person did across all projects, e.g. for a daily report.
- `backlog_search_issues`: `assignee` ("me" or "unassigned") and `exclude_closed`, which also works with custom statuses.

### Changed

- Issue lists show type, milestone and hours.
- Activities show which fields were changed, and the key of deleted issues.

## 1.1.4 — 2026-12-24

### Security

- **High** — Attachment lists no longer contain a download link with the API key. Use the new `backlog_download_attachment` to get a file. If such a link was ever shared, create a new API key.
- **Low** — IDs and keys are encoded in request paths. Before, an issue key like `../projects/DEMO` turned "delete issue" into "delete project".
- Updated dependencies with known vulnerabilities (axios, form-data, MCP SDK). One advisory remains: it needs zod 4, a breaking upgrade.

### Fixed — wrong or lost data

- Unknown arguments are rejected. Before, they were dropped while the tool reported success.
- Create/update issue and add comment accept `attachment_id` and `notified_user_id`; issues also accept `parent_issue_id`.
- Update issue can clear dates, hours, resolution and parent (`null`) and categories, versions and milestones (`[]`).
- Update issue accepts resolution `0` ("Fixed").
- Custom fields: list values are readable, and multi-select values are sent as separate items.
- Create issue works with `status_id`: the status is set with a follow-up update. Before, the whole create failed, because Backlog rejects parameters it does not know.
- Update pull request no longer offers `status_id`. Backlog's API rejects it, which made the whole update fail; close or merge in Backlog.
- Update preview lists every requested change, including categories, versions and milestones.
- Long wiki pages and issue descriptions can be read completely with `content_offset` / `description_offset`.
- Long JSON results are valid JSON and report how many items were left out. Texts over 1000 characters are shortened in such lists.
- Search filters are fully described to the AI. Three of them were published as references that not every client can read, so the AI had to guess the type.
- Activity type 21 is "PR deleted", not "PR merged".
- Values that Backlog drops without an error are reported: unknown category, version, milestone and custom field IDs, and files whose upload ID was already used.
- Dates that do not exist (`2026-02-30`) and unknown sort fields are refused. Backlog would store another day, or ignore the sorting.
- Uploads work for file names with emoji, which are replaced by `_`. Folders and empty files are refused with a clear message.

### Fixed — missing information

- Issue details show the numeric ID (needed as `parent_issue_id`), parent, resolution, hours and attachments. Comments show field changes, with `assignee`, `category` and `dueDate` instead of Backlog's internal names.
- Notifications: the unread filter and count work, paging uses `max_id`, and pull request notifications show the pull request.
- Project config includes the project ID, and one failing section no longer hides the others.
- Users can be filtered by name with `keyword`.
- Errors are flagged as errors, include Backlog's reason, and say how long to wait after hitting the rate limit.
- Unclear Backlog messages are explained, e.g. for subtask rules, updates that change nothing, features that are turned off, and deleting an issue that has subtasks.
- Empty keyword searches mention that new issues can take about a minute to become searchable.
- `BACKLOG_HOST` can be an address copied from the browser.
- Dates no longer shift by a day west of UTC.

### Changed inputs and output

- `backlog_get_notifications`: `offset` replaced by `max_id` (Backlog never supported `offset` here).
- Comment lists: `count` is limited to 100; Backlog rejects more.
- `backlog_update_pull_request`: `status_id` removed.
- JSON output is compact, and has no `download_url` for attachments.
