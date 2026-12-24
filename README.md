# awesome-backlog-mcp

A [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for the [Nulab Backlog](https://backlog.com) API. Enables AI assistants like Claude to manage issues, comments, wikis, pull requests, and notifications directly in your Backlog workspace.

## Features

- **31 tools** carefully designed for AI tool-selection accuracy
- Covers the full Backlog workflow: issues, comments, wikis, git, notifications
- Reports in one call: issues by status, assignee and milestone, overdue issues, hours
- Smart `preview` mode before applying status changes — AI confirms assignee and fields with you first
- Custom fields, subtasks, attachments and user notifications on issue create/update
- Unknown arguments are rejected, so a mistyped option is never silently ignored
- Pagination and response truncation for large result sets
- Both `markdown` and `json` response formats

## Requirements

- Node.js >= 18
- A [Backlog](https://backlog.com) account with API key

## Installation

### Using npx (recommended)

No installation needed. Configure your MCP client to run it directly:

```json
{
  "mcpServers": {
    "backlog": {
      "command": "npx",
      "args": ["awesome-backlog-mcp"],
      "env": {
        "BACKLOG_HOST": "yourspace.backlog.com",
        "BACKLOG_API_KEY": "your-api-key"
      }
    }
  }
}
```

### Using npm global install

```bash
npm install -g awesome-backlog-mcp
```

Then configure:

```json
{
  "mcpServers": {
    "backlog": {
      "command": "awesome-backlog-mcp",
      "env": {
        "BACKLOG_HOST": "yourspace.backlog.com",
        "BACKLOG_API_KEY": "your-api-key"
      }
    }
  }
}
```

## Configuration

| Environment Variable | Required | Description |
|---|---|---|
| `BACKLOG_HOST` | Yes | Your Backlog space hostname, e.g. `yourspace.backlog.com` |
| `BACKLOG_API_KEY` | Yes | Your Backlog API key (Settings → Personal Settings → API) |

## Claude Desktop Setup

Edit `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "backlog": {
      "command": "npx",
      "args": ["awesome-backlog-mcp"],
      "env": {
        "BACKLOG_HOST": "yourspace.backlog.com",
        "BACKLOG_API_KEY": "your-api-key"
      }
    }
  }
}
```

Restart Claude Desktop after saving.

## Available Tools

### Space & Users
| Tool | Description |
|---|---|
| `backlog_get_space` | Get space information (name, timezone, language) |
| `backlog_get_myself` | Get the authenticated user's profile |
| `backlog_get_users` | List all space users or users in a specific project, optionally filtered by name |

### Projects
| Tool | Description |
|---|---|
| `backlog_get_projects` | List all projects or get a single project |
| `backlog_get_project_config` | Get all project config in one call: project ID, statuses, issue types, priorities, categories, versions, custom fields |
| `backlog_get_project_activities` | Get the recent activity log of a project |
| `backlog_get_user_activities` | Get what one person did across all projects, e.g. for a daily report |

### Issues
| Tool | Description |
|---|---|
| `backlog_search_issues` | Search and filter issues, including "mine", "unassigned" and "not closed" |
| `backlog_get_issue_report` | Get totals for a project: status, workload, milestones, overdue issues, hours |
| `backlog_get_issue` | Get full details of a single issue |
| `backlog_create_issue` | Create a new issue |
| `backlog_update_issue` | Update an issue (with preview/confirm flow for status changes) |
| `backlog_delete_issue` | Delete an issue |

### Comments
| Tool | Description |
|---|---|
| `backlog_get_comments` | List comments on an issue, including status and other field changes |
| `backlog_add_comment` | Add a comment to an issue |
| `backlog_update_comment` | Update a comment |
| `backlog_delete_comment` | Delete a comment |

### Wiki
| Tool | Description |
|---|---|
| `backlog_get_wikis` | List wiki pages or get a single page with content |
| `backlog_create_wiki` | Create a new wiki page |
| `backlog_update_wiki` | Update a wiki page |

### Git & Pull Requests
| Tool | Description |
|---|---|
| `backlog_get_git_repositories` | List git repositories in a project |
| `backlog_get_pull_requests` | List pull requests or get a single PR |
| `backlog_add_pull_request` | Create a pull request |
| `backlog_update_pull_request` | Update a pull request |
| `backlog_get_pull_request_comments` | List comments on a pull request |
| `backlog_add_pull_request_comment` | Add a comment to a pull request |

### Notifications
| Tool | Description |
|---|---|
| `backlog_get_notifications` | List notifications or get unread count |
| `backlog_mark_notification_as_read` | Mark one notification as read, or reset the unread counter |

### Attachments
| Tool | Description |
|---|---|
| `backlog_get_issue_attachments` | List the attachments of an issue |
| `backlog_download_attachment` | Download an attachment to a temporary folder and return its path |
| `backlog_upload_attachment` | Upload a file; returns an attachment ID for use in issue create/update and comments |

## Usage Examples

### Search issues assigned to me

```
Find all open issues assigned to me in the MYPROJ project
```

### Write a weekly or daily report

```
Give me a weekly report for MYPROJ: progress by milestone, who is overloaded, what is overdue
```

```
What did I do today? Write my daily report
```

### Create an issue with custom fields

```
Create a bug in MYPROJ: title "Login fails on Safari", priority High, assign to me
```

### Update issue status with confirmation

When you ask Claude to change an issue's status, it will:
1. Show a **preview** of current state and proposed changes
2. Ask you to confirm the assignee and any additional fields
3. Apply the update only after your confirmation

### Get project configuration

```
What issue types and statuses are available in the MYPROJ project?
```

## Security

- The API key is sent only to your Backlog host, in a request header, and never appears in tool output.
- Files that look like credentials (`.env`, SSH and cloud credentials, private keys) are not uploaded.
- To keep the AI from deleting anything, deny the delete tools in your MCP client. In Claude Code, add this to `settings.json`:

```json
{
  "permissions": {
    "deny": ["mcp__backlog__backlog_delete_issue", "mcp__backlog__backlog_delete_comment"]
  }
}
```

## Development

```bash
# Clone and install
git clone https://github.com/kaeltrn/awesome-backlog-mcp.git
cd awesome-backlog-mcp
npm install

# Build
npm run build

# Test (runs against a local stand-in for the Backlog API, no account needed)
npm test

# Dev mode (auto-reload)
npm run dev
```

## License

MIT
