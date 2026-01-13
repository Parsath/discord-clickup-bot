# 🎫 ClickUp Ticket Bot - Quick Guide

Create ClickUp tickets directly from Discord using the `/ticket` command.

---

## Usage

Type `/ticket` in any channel, then fill in the options:

| Field | Required | Description |
|-------|----------|-------------|
| **title** | ✅ | Ticket title |
| **description** | ✅ | Detailed description of the task/bug |
| **tag** | ✅ | `Front-end` or `Back-end` |
| **priority** | ✅ | `Low`, `Normal`, `High`, or `Urgent` |
| **list** | ❌ | Sprint to add the ticket to (defaults to current sprint) |
| **assignee** | ❌ | Team member to assign the ticket to |
| **created_by** | ❌ | Who reported/requested this ticket |
| **parent** | ❌ | Parent task ID or URL to create as subtask |

---

## Example

```
/ticket title: Fix login button description: Button doesn't respond on mobile tag: Front-end priority: High
```

---

## Notes

- If no **list** is selected, the ticket goes to the **most recent sprint**
- If no **assignee** is selected, the ticket is unassigned
- If no **created_by** is selected, your Discord username is used
- **parent** accepts:
  - Custom task ID: `DEV-12063`
  - Internal task ID: `abc123xyz`
  - Full URL: `https://app.clickup.com/t/abc123` or `https://app.clickup.com/t/9012415700/DEV-12063`
- After creating, the bot replies with a direct link to the ClickUp task

---

😏 *3mor at your service*
