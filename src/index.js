import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

// Support both the current env keys and the ones shown in env.example
const AZURE_ORG_URL = process.env.AZURE_ORG_URL || process.env.AZURE_DEVOPS_ORG || process.env.AZURE_DEVOPS_URL;
const AZURE_PROJECT = process.env.AZURE_PROJECT || process.env.AZURE_DEVOPS_PROJECT;
const AZURE_PAT = process.env.AZURE_PAT || process.env.AZURE_DEVOPS_PAT;

// Slack options: either a Workflow webhook or Bot token + channel
const SLACK_WORKFLOW_WEBHOOK = process.env.SLACK_WORKFLOW_WEBHOOK;
const SLACK_BOT_TOKEN = process.env.SLACK_BOT_TOKEN;
const SLACK_CHANNEL = process.env.SLACK_CHANNEL;

// Sprint window (accept both names)
const SPRINT_START = process.env.SPRINT_START || process.env.SPRINT_START_DATE;
const SPRINT_END = process.env.SPRINT_END || process.env.SPRINT_END_DATE;
// Optional area/team filter (matches System.AreaPath)
const AREA_FILTER = process.env.AZURE_AREA_FILTER || process.env.AZURE_TEAM || process.env.AZURE_DEVOPS_TEAM;
// Summary mode: 'list' (default) or 'detailed'
const SUMMARY_MODE = (process.env.SUMMARY_MODE || 'list').toLowerCase();

// Minimal validation
if (!AZURE_ORG_URL || !AZURE_PROJECT || !AZURE_PAT) {
  console.error("Missing Azure config. Check .env entries for AZURE_ORG_URL, AZURE_PROJECT, AZURE_PAT");
  process.exit(1);
}

if (!SLACK_WORKFLOW_WEBHOOK && !(SLACK_BOT_TOKEN && SLACK_CHANNEL)) {
  console.warn("No Slack configuration found. Set SLACK_WORKFLOW_WEBHOOK or SLACK_BOT_TOKEN and SLACK_CHANNEL.");
}

// build safe URLs
const org = AZURE_ORG_URL.replace(/\/$/, "");
const projectEncoded = encodeURIComponent(AZURE_PROJECT);

async function fetchClosedStories() {
  // Focus on high-level items only (User Story or Product Backlog Item, plus optionally Bugs)
  const wiqlQuery = { query: `
    SELECT [System.Id], [System.Title], [System.State], [System.WorkItemType], [System.AssignedTo], [System.AreaPath]
    FROM workitems
    WHERE
      [System.TeamProject] = '${AZURE_PROJECT}'
      AND [System.WorkItemType] IN ('User Story', 'Product Backlog Item', 'Bug')
      AND [System.State] IN ('Closed', 'Done', 'Resolved')
      AND [System.ChangedDate] >= '${SPRINT_START}'
      AND [System.ChangedDate] <= '${SPRINT_END}'
    ORDER BY [System.ChangedDate] DESC
  ` };

  const wiqlUrl = `${org}/${projectEncoded}/_apis/wit/wiql?api-version=7.0`;
  console.log("WIQL URL:", wiqlUrl);

  try {
    const wiqlRes = await axios.post(wiqlUrl, wiqlQuery, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(":" + AZURE_PAT).toString("base64")}`,
      },
    });

    const workItems = (wiqlRes.data.workItems || []).map(i => i.id);
    if (workItems.length === 0) return [];

    const ids = workItems.join(",");
    const fields = [
      'System.Title',
      'System.WorkItemType',
      'System.State',
      'System.AssignedTo',
      'System.AreaPath',
      'System.Description',
      'Microsoft.VSTS.Common.AcceptanceCriteria'
    ].map(encodeURIComponent).join(',');
    const detailsUrl = `${org}/${projectEncoded}/_apis/wit/workitems?ids=${ids}&fields=${fields}&api-version=7.0`;
    const detailsRes = await axios.get(detailsUrl, {
      headers: { Authorization: `Basic ${Buffer.from(":" + AZURE_PAT).toString("base64")}` },
    });

    let items = detailsRes.data.value.map(item => ({
      id: item.id,
      title: item.fields["System.Title"],
      type: item.fields["System.WorkItemType"],
      assignedTo: item.fields["System.AssignedTo"]?.displayName || "Unassigned",
      areaPath: item.fields["System.AreaPath"] || "",
      state: item.fields["System.State"],
      descriptionHtml: item.fields["System.Description"] || "",
      acceptanceHtml: item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"] || "",
    }));

    if (AREA_FILTER) {
      const needle = AREA_FILTER.toLowerCase();
      items = items.filter(it => it.areaPath.toLowerCase().includes(needle));
    }

    return items;
  } catch (err) {
    console.error("Error fetching work items:", err.response?.data || err.message);
    return [];
  }
}

async function postToSlackWorkflow(text, payload = {}) {
  if (SLACK_WORKFLOW_WEBHOOK) {
    try {
      const res = await axios.post(SLACK_WORKFLOW_WEBHOOK, { text, message: text, ...payload }, {
        headers: { "Content-Type": "application/json" },
        timeout: 7000,
      });
      console.log("Slack workflow called, status:", res.status);
      return;
    } catch (err) {
      console.error("Failed to call Slack workflow:", err.response?.status, err.response?.data || err.message);
    }
  }

  if (SLACK_BOT_TOKEN && SLACK_CHANNEL) {
    try {
      const res = await axios.post(
        "https://slack.com/api/chat.postMessage",
        { channel: SLACK_CHANNEL, text },
        {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            Authorization: `Bearer ${SLACK_BOT_TOKEN}`,
          },
          timeout: 7000,
        }
      );
      if (!res.data?.ok) {
        console.error("Slack API error:", res.data);
      } else {
        console.log("Slack message posted to", SLACK_CHANNEL);
      }
    } catch (err) {
      console.error("Failed to post to Slack API:", err.response?.status, err.response?.data || err.message);
    }
    return;
  }

  console.warn("No Slack webhook or bot token configured — skipping Slack post.");
}

function buildWorkItemUrl(id) {
  return `${org}/${projectEncoded}/_workitems/edit/${id}`;
}

function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<\/(p|div|br|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatDetailedStory(item) {
  const check = (v) => (v ? ':white_check_mark:' : ':x:');
  const description = stripHtml(item.descriptionHtml);
  const acceptance = stripHtml(item.acceptanceHtml);

  // naive parsing heuristics (optional headings inside description)
  const sections = {
    problem: '',
    solution: '',
    settings: '',
    flow: '',
  };
  const text = description;
  // split by headings-like markers
  const parts = text.split(/\n(?=\s*(Problem|Solution|Setting|User Flow)\b[:|-]?)/i);
  if (parts.length > 1) {
    for (let i = 0; i < parts.length; i++) {
      const seg = parts[i];
      if (/^\s*Problem\b/i.test(seg)) sections.problem = parts[i + 1]?.trim() || '';
      if (/^\s*Solution\b/i.test(seg)) sections.solution = parts[i + 1]?.trim() || '';
      if (/^\s*Setting/i.test(seg)) sections.settings = parts[i + 1]?.trim() || '';
      if (/^\s*User Flow\b/i.test(seg)) sections.flow = parts[i + 1]?.trim() || '';
    }
  }

  const acceptancePresent = Boolean(acceptance);

  return [
    `:bookmark_tabs: *${item.title}* (ID:${item.id}) → <${buildWorkItemUrl(item.id)}|open>`,
    `:label: Type: ${item.type}   :bust_in_silhouette: Owner: ${item.assignedTo}   :triangular_flag_on_post: State: ${item.state}`,
    '',
    sections.problem ? `• *Problem*: ${sections.problem}` : description ? `• *Problem*: ${description}` : '',
    sections.solution ? `• *Solution*: ${sections.solution}` : '',
    sections.settings ? `• *Settings*: ${sections.settings}` : '',
    sections.flow ? `• *User Flow*: ${sections.flow}` : '',
    acceptancePresent ? `• *Acceptance Criteria*:\n${acceptance}` : '',
    '',
    `*Status*: ${check(/\bdone|closed|resolved/i.test(item.state))}`,
  ].filter(Boolean).join('\n');
}

function formatReleaseMessage(items) {
  if (!items.length) {
    return `:hourglass_flowing_sand: No closed stories found (${SPRINT_START} → ${SPRINT_END})`;
  }

  // Group by area path (board/team)
  const groups = new Map();
  for (const it of items) {
    const key = it.areaPath || "(Unknown Area)";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }

  const header = `:rocket: Release Summary (${SPRINT_START} → ${SPRINT_END})`;
  const sections = [];

  for (const [area, list] of groups) {
    const topN = list.slice(0, SUMMARY_MODE === 'detailed' ? 10 : 20);
    const lines = SUMMARY_MODE === 'detailed'
      ? topN.map(formatDetailedStory)
      : topN.map(item => `• ${item.title} (ID:${item.id}) → <${buildWorkItemUrl(item.id)}|open>`);
    const moreNote = list.length > topN.length ? `\n…and ${list.length - topN.length} more` : "";
    sections.push([`*${area}*`, lines.join("\n\n"), moreNote].filter(Boolean).join("\n"));
  }

  if (AREA_FILTER) {
    sections.unshift(`:label: Filtered by area contains “${AREA_FILTER}”`);
  }

  return [header, "", sections.join("\n\n")].join("\n");
}

// main
(async () => {
  const stories = await fetchClosedStories();
  const message = formatReleaseMessage(stories);
  await postToSlackWorkflow(message, { data: { items: stories } });
})();
