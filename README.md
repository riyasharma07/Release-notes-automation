# Slack Release Notes Automation

Automated Slack release notes generator that fetches sprint data from Azure DevOps and posts formatted release notes to a Slack channel.

## Features

- 🔄 **Automated Scheduling**: Posts release notes on a configurable schedule
- 📊 **Sprint Analysis**: Fetches work items by status (Done, Closed, Released)
- 🎨 **Rich Slack Formatting**: Beautiful, formatted messages with work item details
- ⚙️ **Configurable**: Easy configuration via environment variables
- 🔍 **Progress Tracking**: View current sprint progress and work item counts
- 🧪 **Testing**: Built-in service connection testing

## Prerequisites

- Node.js 16+ 
- Azure DevOps Personal Access Token (PAT)
- Slack Bot Token
- Azure DevOps project access

## Setup

### 1. Clone and Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy the example environment file and fill in your details:

```bash
cp env.example .env
```

Edit `.env` with your configuration:

```env
# Azure DevOps Configuration
AZURE_DEVOPS_ORG=flick2know
AZURE_DEVOPS_PROJECT=Online%20DMS
AZURE_DEVOPS_TEAM=DMS%20Platinum-TW
AZURE_DEVOPS_PAT=your_personal_access_token_here

# Slack Configuration
SLACK_BOT_TOKEN=xoxb-your-slack-bot-token-here
SLACK_CHANNEL=#release-notes

# Sprint Configuration
SPRINT_START_DATE=2024-09-19
SPRINT_END_DATE=2024-10-03
TIMEZONE=Asia/Kolkata

# Release Notes Settings
INCLUDE_TASK_DESCRIPTIONS=true
INCLUDE_ASSIGNEES=true
POST_SCHEDULE=0 9 * * 1-5
```

### 3. Azure DevOps Setup

1. Go to [Azure DevOps](https://dev.azure.com/flick2know)
2. Navigate to User Settings → Personal Access Tokens
3. Create a new token with **Work Items (Read)** permissions
4. Copy the token to your `.env` file

### 4. Slack Setup

1. Go to [Slack API](https://api.slack.com/apps)
2. Create a new app for your workspace
3. Add the following OAuth scopes:
   - `chat:write`
   - `chat:write.public`
4. Install the app to your workspace
5. Copy the Bot User OAuth Token to your `.env` file
6. Invite the bot to your target channel

## Usage

### Test Connections

```bash
npm run test
```

### View Sprint Progress

```bash
npm run progress
```

### Post Release Notes Immediately

```bash
npm run post
```

### Start Automation Service

```bash
npm start
```

The automation will:
- Test all service connections
- Schedule release notes posting based on your `POST_SCHEDULE`
- Run continuously until stopped

## Configuration Options

### Sprint Settings

- `SPRINT_START_DATE`: Start date of the sprint (YYYY-MM-DD)
- `SPRINT_END_DATE`: End date of the sprint (YYYY-MM-DD)
- `TIMEZONE`: Timezone for scheduling (e.g., Asia/Kolkata)

### Release Notes Settings

- `INCLUDE_TASK_DESCRIPTIONS`: Include work item descriptions in posts
- `INCLUDE_ASSIGNEES`: Include assignee information in posts
- `POST_SCHEDULE`: Cron expression for posting schedule

### Cron Schedule Examples

- `0 9 * * 1-5`: 9 AM on weekdays
- `0 17 * * 5`: 5 PM on Fridays
- `0 9 1 * *`: 9 AM on the 1st of every month

## Project Structure

```
src/
└── index.js               # Main application entry point
```

## API Endpoints Used

### Azure DevOps REST API
- `GET /_apis/work/teamsettings/iterations` - Get sprint information
- `GET /_apis/wit/wiql` - Query work items
- `GET /_apis/wit/workitems` - Get work item details

### Slack Web API
- `POST /chat.postMessage` - Post messages to channels

## Troubleshooting

### Common Issues

1. **Authentication Errors**
   - Verify your Azure DevOps PAT has correct permissions
   - Check your Slack bot token is valid

2. **No Work Items Found**
   - Verify sprint dates are correct
   - Check work item statuses match your project

3. **Slack Posting Fails**
   - Ensure bot is invited to the target channel
   - Verify bot has `chat:write` permissions

### Debug Mode

Run with debug logging:

```bash
DEBUG=* npm start
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - see LICENSE file for details


