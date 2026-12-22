# Task attribution

Apply the Prisma migration before deploying the API. Existing tasks have no inferred creator. History starts with the first recorded write and is removed when the task is deleted. This is an owner-visible task history, not a permanent security log. Direct SQL, older API builds and indirect database cascades are outside its coverage. Upgrade all writers together.

## Trust boundary

The API validates the Auth0 access token for its issuer and audience and continues enforcing scopes and ownership. The outer subject resolves to the local user ID saved on each event. Only the current actor in the signed act claim can identify an agent. The server snapshots its registered subject and display name. Request fields, headers, profiles, nested actors and token display names do not supply identity.

The existing device flow provides a user and application. A shared MCP login or a public client ID cannot distinguish agents. Configured web/mobile client tokens without delegation are labeled as direct client activity. This indicates the user session and client, without proving a human was at the keyboard. Keep shared and broker client IDs out of direct and legacy client lists.

## Label local applications

Register one Auth0 Native application per host with Device Code and Refresh Token enabled. Use the same MCP program for each host. Set GOAL_TRACKER_MCP_CLIENT_ID to its public client ID in the host environment for login, stdio, status and logout. Run login separately per host. Dedicated production logins use a SHA-256 suffix derived from the client ID on both the credential and lock paths. Unset this option to retain the previous shared login. Do not use a delegated token with this option.

Configure AUTH0_TASK_CLIENTS in the AUTH0_TASK_CLIENTS GitHub Actions repository variable for automated deployments or the API host's Compose .env for manual deployments as a JSON object mapping public client IDs to application labels. For example:

    AUTH0_TASK_CLIENTS='{"first-client":"Codex","second-client":"Antigravity","third-client":"Muse","fourth-client":"Dot"}'

The API labels registrations using signed azp or client_id. Keep these IDs out of all direct and legacy lists. This grants no additional scopes. Missing or unknown registrations remain unverified. An unrecognized act never falls back to an application label. Public client IDs can be reused, and caches under one OS user are readable by that user. These labels cannot verify individual apps or subagents. Independently secured credentials and issuer-controlled delegation are required for verified agent attribution.

## Enable named agents

1. Confirm tenant support for [Auth0 delegated authorization](https://auth0.com/changelog?version=v202651) and [agent identity](https://auth0.com/blog/on-behalf-of-is-a-pattern-token-exchange-is-the-standard/). Token Vault connections for third-party APIs alone do not provide a Goal Tracker actor. Leave attribution unconfigured if the issuer cannot securely bind the agent.
2. Use a trusted exchange service that authenticates each agent with a separate isolated credential, validates the user grant, and restricts audience and scopes. Enforce the credential-to-actor binding at issuance. Never accept an agent-selected subject. Require a tenant-unique stable act.sub, with act.iss omitted for local subjects or equal to the configured Auth0 issuer. Inspect the resulting validated access token profile for the exchange application [azp or client_id](https://support.auth0.com/center/s/article/receive-the-client-id-claim-instead-of-the-azp-claim-in-an-auth0-access-token).
3. Configure AUTH0_TASK_AGENTS on the API with a JSON array such as the example below. Replace placeholders with actual issuer-controlled subjects and client IDs. Restart the API. Unknown combinations remain unverified and changing names only affects future writes.

    [{"clientId":"broker-client","subject":"agent-1","name":"Atlas"},{"clientId":"broker-client","subject":"agent-2","name":"Nova"}]

4. Launch one production MCP stdio process per agent with GOAL_TRACKER_DELEGATED_TOKEN injected by the trusted host. Pin the HTTPS API URL in the launcher. Keep TLS verification enabled. Use isolated OS accounts or containers with no access to other agents' process environments, credentials, or shared token caches. Keep credentials out of prompts, files in the checkout, and logs. Bearer tokens can be replayed by anyone who obtains them. Restart with a new short-lived token on expiry. The login and status commands manage only device credentials.
5. Under one test account, create a task as Atlas, edit and complete as Nova, then retry completion. Confirm the creator, latest updater and three events in web task details and MCP get_task. Check that a shared login produces an unverified event and another owner cannot read the task.
