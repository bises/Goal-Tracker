# Projects through MCP

The MCP exposes project listing, detail, creation, updates, and direct membership changes. `list_project_items` returns item IDs and current project IDs for membership changes. A membership write includes the previously observed project ID and rejects conflicting changes; repeating an already applied assignment is safe. Project creation is not retry-safe after an uncertain response: list projects before retrying. Updating requires the name; omit description to retain it or pass null to clear it.

The project API retains its existing web-client access. Other clients need `read:projects` in addition to `read:ideas read:goals read:tasks`. Writes also require `write:projects` and `write:ideas write:goals write:tasks`; MCP writes additionally require `GOAL_TRACKER_ALLOW_WRITES=true`. No scope defaults or existing token grants change automatically.

Before using these tools in production, create and grant the two project permissions in Auth0, include them and the required existing permissions in the MCP's `AUTH0_SCOPES`, and reauthenticate the MCP client. Deploy the API through the normal workflow first, then rebuild and restart each MCP host or client. Connected integrations may need their tool catalog refreshed. Check read-only and write-scoped accounts separately. Do not record tokens in the repository.

Project recap is intentionally not included: the shared recap query and its ordering are still Milestone 3 decisions. Project detail only includes directly linked records and must not be presented as a recap or as a complete view of tasks reached through goals.
