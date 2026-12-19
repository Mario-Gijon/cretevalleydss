# DSS deployment with GitLab CI/CD

## What is deployed

The DSS production Compose project contains the DSS frontend, backend, and Decision Models Service. MongoDB remains external. GIS runs in its own Compose project and is deployed after DSS so it can verify and attach to the DSS networks. Model Forge is not deployed. The GIS CI/CD setup and first-deployment order are documented in the GIS repository's docs/DEPLOY.04.md.

The frontend is the only service with a host port. Nginx serves the frontend, proxies /api/ to the backend, and forwards /gis/ to the optional GIS frontend over the shared edge network. The GIS route resolves its target when requested, so DSS starts normally while GIS is absent; requests to /gis/ return a gateway error until GIS is attached. The backend and Decision Models Service have no published host ports. The backend has outbound access for MongoDB Atlas; the Decision Models Service stays on the internal network only. A dedicated internal network is reserved for GIS backend authentication and service calls.

The production frontend omits the Model Forge admin section and redirects direct visits to it. The local development Compose explicitly enables that section and keeps its Model Forge service. GIS integration can be enabled in each runtime environment with `GIS_INTEGRATION_ENABLED=true`; false or missing configuration leaves the DSS workflows available without GIS. `OBJECTIVE_DECISION_V2_ENABLED` explicitly controls creation with objective and expert decision inputs; set the matching frontend build value through Compose. GIS-backed objective execution also requires a model whose verified catalogue declares that capability.

## GitLab pipeline

- A push to protected `desarrollo` starts the development deployment, matching the push-based development workflow.
- A push to protected `main` starts production deployment after the reviewed merge. The CI rules verify the protected branch and push pipeline, but GitLab does not expose a reliable post-merge-versus-direct-push signal to this job. Configure `main` so only authorized maintainers can merge reviewed merge requests, require the prescribed approvals, disable direct pushes and force pushes, and prevent approval bypass. The production job refuses an unprotected ref.
- Jobs from all other branches and pipeline sources, and jobs on unprotected deployment branches, are rejected by rules and by a second branch/job check in the deployment script.
- Separate resource groups serialize development and production deployments. Each job has a 45 minute timeout.
- No runner tag is specified. The UJA must assign a runner that accepts untagged jobs and provides Bash, Git, SSH, ssh-keygen, tar, install, and mktemp.

The runner archives the exact pipeline commit and sends it with the environment file over SSH. The server builds three local images, each tagged with the unique release identifier (commit SHA, pipeline ID, and job ID), then updates its environment-specific Compose project. Separate tags let a repeat deployment of the same commit keep the previous release's rollback images intact. No app image registry is involved, and the deployment user runs Docker without sudo.

The remote script checks all three container health checks for up to five minutes. If an update fails after containers begin changing, it starts the previous release and checks its health before restoring the current-release link. A failed first deployment is stopped. It never uses Compose volume removal or Docker volume pruning. Cleanup retains the current release and the four most recent earlier releases, then attempts to remove only the release-specific images for deleted code releases in that environment.

## GitLab variables

Create these variables twice, with environment scopes exactly desarrollo and production. Keep the values different where they carry environment configuration. Protect both deployment branches so protected file variables are available; keep secret variables protected and masked as appropriate.

| Variable | Type | Purpose |
| --- | --- | --- |
| DSS_SSH_HOST | Variable | UJA deployment host for this environment |
| DSS_SSH_USER | Variable | Unprivileged deployment account |
| DSS_SSH_PORT | Variable | SSH port assigned by UJA |
| DSS_SSH_PRIVATE_KEY | File | Dedicated key accepted for that deployment account |
| DSS_SSH_KNOWN_HOSTS | File | Verified host key entry for the configured host and port |
| DSS_DEPLOY_ROOT | Variable | One directory name under the account home, shared by the two environment scopes |
| DSS_HTTP_BIND | Variable | IPv4 address the reverse proxy can reach on this host |
| DSS_HTTP_PORT | Variable | Host port assigned to this environment by UJA |
| DSS_ENV_FILE | File | Runtime settings and secrets for this environment |

Do not use the Real Jaén SSH identity, runner tag, host, user, paths, or port. Obtain each value from UJA. Verify the SSH host key fingerprint out of band before adding it to DSS_SSH_KNOWN_HOSTS. The private key must not require an interactive passphrase.

DSS_ENV_FILE follows .env.production.example. Configure distinct MongoDB Atlas database names, database credentials/URIs, JWT secrets, and origins for development and production. Always set `DSS_TRUSTED_PROXY_CIDR` to the exact institutional reverse proxy source network as seen by the DSS frontend container. For GIS integration, also set the public HTTPS GIS URL (including `/gis/`), the private `GIS_SERVICE_URL`, and the shared `GIS_SERVICE_TOKEN`. The Nginx template accepts `X-Forwarded-Proto` only from the trusted peer and overwrites client-supplied values for both `/api/` and `/gis/`. Do not use a broad client network as the trusted proxy CIDR. Set `OBJECTIVE_DECISION_V2_ENABLED` explicitly; Compose uses the same value to build the frontend. The deployment checks required keys and rejects example placeholders without printing values. Never store real values in the repository or pipeline YAML.

## Account activation and rollback

New signups can sign in immediately. For new accounts, `accountConfirm` indicates that the account is active and provides no evidence of email ownership. Existing accounts keep their stored activation state. Historical inactive accounts remain inactive until an administrator activates them.

An authenticated user can change their email with their current password. The change revokes all of the user's sessions, so they must sign in again with the new address. Expert invitations for registered accounts are delivered through DSS notifications.

Rolling back to a release that sends email may require restoring that release's mail provider settings and credentials through the protected deployment environment. Check the target release's environment template before rollback. Accounts created under the current flow retain their active state, which does not establish that their email address was verified.

The port inside the frontend container remains 80. UJA must choose DSS_HTTP_BIND and DSS_HTTP_PORT for each environment and configure its reverse proxy to forward the existing production hostname https://cretevalleydss.ujaen.es to the production binding. The production host port is intentionally unset in the repository until UJA confirms it.

## Security status

The original audit findings referred to dependency manifests and a Node 20 backend image before the security update in commit dd7475c0. That change updated the JavaScript and Python dependency sets, moved the backend runtime image to Node 24, and validated the production flows. The old audit snapshot should not be presented as the current status; this note does not claim a new dependency audit. A container-level operating-system and Python image scan was not available during that work, so UJA should scan the final server-built images using its existing review process.

## Server prerequisites

UJA must provide:

- Docker Engine, the Docker Compose v2 plugin, and flock available to the deployment user without sudo.
- SSH access from the selected runner to the host and a home directory writable only by that account.
- The host port and bind address for each environment. If the UJA reverse proxy runs on this host, it can use a loopback binding; otherwise UJA must choose a reachable host interface and firewall policy.
- Protected `desarrollo` and `main` branches. Allow the development push workflow on `desarrollo`; require reviewed merge requests and approvals on `main`, restrict merging to authorized maintainers, and disable direct and force pushes to `main`. GitLab branch protection and approval settings are the authorization boundary for production; the repository pipeline cannot prove who reviewed a commit. Also provide runner access to untagged jobs, or agree on a UJA-owned runner tag before enabling the pipeline.
- Separate MongoDB Atlas databases and credentials for desarrollo and production.

## First development deployment

1. UJA provisions the deployment account, Docker permissions, runner, SSH key, verified host key, directory name, bind address, and development port.
2. Add the desarrollo-scoped GitLab variables above. Put development-only MongoDB credentials and JWT secrets in its DSS_ENV_FILE.
3. Ensure the GitLab project has a desarrollo branch and that the deployment runner accepts this job.
4. After the repository changes are reviewed, push the chosen commit to the GitLab desarrollo branch to start the first pipeline.
5. Confirm the job reports all three services healthy, then test the development hostname or assigned port and inspect the server Compose project.

Deploy DSS first in each environment and wait for its healthchecks and shared networks before deploying GIS. For the exact variable list, environment separation, cartographic initialization timeout, rollback limits, and first production sequence, follow docs/DEPLOY.04.md in the GIS repository.

For production, UJA should configure the production-scoped variables and reverse proxy, then allow the main job only after the administrators review and merge the request.

## Local and legacy scripts

docker-compose.dev.yml remains the local hot-reload environment with GIS and Model Forge. The production-style validation should use a separate Compose project and a synthetic database. Do not point it at either Atlas database.

Run `bash scripts/tests/ci-deploy-simulation.sh` for a no-network simulation of GitLab transfer, release extraction, private environment-file preservation, repeated deployment of the same SHA, and rollback. It replaces both SSH and Docker with local stubs. To simulate an uncommitted tree, set `DSS_SIM_COMMIT_SHA` to a local commit object containing that tree.

deploy.sh is an optional direct deployment helper for an operator already logged in to the target host; it uses the same SHA release and rollback script and does not use sudo. GitLab uses scripts/ci-deploy.sh. build_and_push.sh is the earlier Docker Hub workflow and is not called by GitLab; do not run it for this deployment.
