## Release Notes Automation - Approach & Design

### Goal
Automatically fetch closed, high-level work items from Azure DevOps for a date window and post a clean, readable summary in Slack under a workflow-triggered webhook, with optional grouping/filtering by board (area path).

### Architecture
- Node.js single-file script: `src/index.js`
- Env-based configuration loaded via `dotenv` from project `.env`
- Data source: Azure DevOps REST API (WIQL + Work Items)
- Delivery: Slack Workflow webhook (or Slack Bot API as fallback)

### Key Design Choices
- Env normalization: accept both new (`AZURE_ORG_URL`, `AZURE_PROJECT`, `AZURE_PAT`) and legacy keys.
- Slack transport flexibility: send to `SLACK_WORKFLOW_WEBHOOK` or to `chat.postMessage` with `SLACK_BOT_TOKEN` and `SLACK_CHANNEL`.
- Output shaping: limit to high-level items (`User Story`, `Product Backlog Item`, `Bug`) instead of all tasks; grouped by `System.AreaPath` for multi-team visibility.
- Safe output size: truncate long lists per group with an "…and N more" indicator.
- Links: each item includes a deep link to `_workitems/edit/<id>`.

### Data Flow
1. Build WIQL query to select closed/done stories in the sprint window.
2. Execute WIQL to get IDs, then fetch item details in bulk.
3. Optionally filter by area (`AZURE_AREA_FILTER`).
4. Group items by `System.AreaPath` and render a readable Slack message.
5. Post to Slack workflow webhook with both `text` and `message` fields.

### Configuration (.env)
- `AZURE_ORG_URL` (e.g., https://dev.azure.com/yourOrg)
- `AZURE_PROJECT` (plain project name)
- `AZURE_PAT`
- `SPRINT_START`, `SPRINT_END` (YYYY-MM-DD)
- Slack (choose one):
  - `SLACK_WORKFLOW_WEBHOOK`
  - `SLACK_BOT_TOKEN` + `SLACK_CHANNEL`
- Optional:
  - `AZURE_AREA_FILTER` (substring match on `System.AreaPath`)

### Slack Workflow Integration
- Trigger: "From a webhook". Use the webhook URL in `.env` as `SLACK_WORKFLOW_WEBHOOK`.
- Variables: You can either
  - Insert Variable → "Insert all data" (simple), or
  - Define a variable named `message` in the webhook (via Example HTTP body) and insert that variable in the message step.

### WIQL (high-level items only)
```
SELECT [System.Id], [System.Title], [System.State], [System.WorkItemType], [System.AssignedTo], [System.AreaPath]
FROM workitems
WHERE
  [System.TeamProject] = '<AZURE_PROJECT>'
  AND [System.WorkItemType] IN ('User Story', 'Product Backlog Item', 'Bug')
  AND [System.State] IN ('Closed', 'Done', 'Resolved')
  AND [System.ChangedDate] >= '<SPRINT_START>'
  AND [System.ChangedDate] <= '<SPRINT_END>'
ORDER BY [System.ChangedDate] DESC
```

### Message Format
- Header with sprint dates and optional filter badge
- One section per `System.AreaPath` (team/board)
- Bullets of `Title (ID)` with a link to open the item

### Commands
```
npm start                # Run with .env
AZURE_AREA_FILTER='Team' npm start   # Ad-hoc filter by area
```

### Future Enhancements
- Group by Epic and nest stories underneath
- Add item state emojis and owners
- Support date presets (e.g., current sprint) via Azure iterations API
- Optional markdown section blocks via Slack Bot API formatting

### References
- Azure DevOps Org: `https://dev.azure.com/flick2know/`
- Project boards (example): `https://dev.azure.com/flick2know/Online%20DMS/_sprints/taskboard/...`


