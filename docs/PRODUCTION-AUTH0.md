# Auth0 settings for production deployment

Set these repository Actions variables using the existing Auth0 applications and API configuration.

| Variable | Value |
| --- | --- |
| `AUTH0_DOMAIN` | Tenant domain for the web app without a URL scheme |
| `AUTH0_AUDIENCE` | API identifier configured in Auth0 |
| `AUTH0_WEB_CLIENT_ID` | Client ID for the web single-page application |
| `AUTH0_MOBILE_CLIENT_ID` | Client ID used by the native Android app |

The web workflow injects the web settings at build time. The API workflow passes the two client IDs into the server's API service using a temporary Compose override. Deploy All calls these same workflows.

New API builds deploy by image digest. A change limited to the workflow YAML leaves the current API running. To deploy an image already built by Actions, dispatch **Deploy API** with its full commit SHA as `api_image_tag`. The workflow uses an image present on the server under that exact tag or pulls it from GHCR when absent. The deployment waits for the image health check when available. Older images without a health check are checked for container startup.
