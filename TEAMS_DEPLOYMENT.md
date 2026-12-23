# Mission Insights in Microsoft Teams

This guide covers the production application, not the separate read-only Teams test. Production users may be able to update workflows, generate reports, or send notifications according to their ArcGIS and service permissions.

## Before deployment

1. Review the code, manifest, privacy and terms notices, and current production state. Obtain separate approval for the commit, push/deployment, and Teams installation.
2. The existing ArcGIS OAuth registration is used for both standalone and Teams sign-in. Preserve its current redirect URLs. The app uses the following exact URLs:
   - `https://jonpedder.github.io/ca_security_ops/`
   - `https://jonpedder.github.io/ca_security_ops/index.html`
   - `https://jonpedder.github.io/ca_security_ops/approval.html`
   - `https://jonpedder.github.io/ca_security_ops/settings.html`
   - `https://jonpedder.github.io/ca_security_ops/teams-oauth-callback.html`
3. Before release, check the URLs against the existing registration and actual deployment. The owner confirmed the Settings redirect was added. Obtain approval before any further changes to the shared registration.
4. Pushing the GitHub Pages source branch can automatically deploy to production. Confirm the rollback commit and service-owner approval first. Confirm the deployed callback, configuration, privacy, and terms URLs are reachable before installing the package.
5. The production package has its own Teams app ID; it does not replace the test app. It opts into private and shared channels, including potentially external channel members. These channel types were not tested in the test rollout; review access and test them separately before use.

## Package

Create a ZIP containing only `teams-app/manifest.json`, `teams-app/color.png`, and `teams-app/outline.png`, placed at the ZIP root, not in a subfolder. Validate the manifest against its declared Microsoft schema, verify the ZIP entries, and inspect its contents before sharing. Version 1.1.0 retains the existing production app ID and changes its personal tab to the persistent host. Obtain approval before updating the installed app.

## Install as a personal app

Teams labels can vary by version and tenant. Follow your organization's app policies:

1. Open Teams desktop or [Teams in a browser](https://teams.microsoft.com/) and sign in to the intended organization.
2. Select **Apps** in the left rail. Select **Manage your apps**, then **Upload an app** and **Upload a custom app**.
3. In the file picker, select the production ZIP itself, not the extracted folder or the test ZIP.
4. Review the app name and permissions. If Teams reports validation errors or requests unexpected permissions, stop and ask the app owner or administrator. If upload is unavailable or blocked, contact the Teams administrator; do not bypass policy.
5. With approval, select **Add**, then **Open**. Later, find it under **Apps > Manage your apps**, expand the app, and select its personal scope.
6. Select the app's sign-in button. Confirm the ArcGIS or organization sign-in prompt is expected, then complete sign-in. Do not share passwords, authorization codes, tokens, or complete OAuth URLs.

## Add a channel tab

1. Choose an approved team and channel. Other channel members may see the tab; service permissions still determine what each user can access or change.
2. Open that channel and select **+** to add a tab. Find **Mission Insights**. If prompted to add the app to the team, confirm the selected team and obtain approval before proceeding.
3. Review the configuration page and select **Save**. Open the new tab and sign in with an authorized ArcGIS account. Existing channel tabs can retain their previous configuration; add a new approved tab for the persistent host rather than assuming an app update changes them.
4. For private or shared channels, confirm the organization's policy and test membership and access separately, including external users where applicable. Do not assume standard-channel results prove those cases work.

## Validate and operate

- Test the personal app and a new standard channel tab in both Teams desktop and Teams browser. Verify sign-in, expected operational data, Operations, Approval and Settings navigation, sign-out, and refresh. A separate tab can require its own first sign-in.
- The Teams host keeps its credential in memory while its child pages navigate. Operations, Approval, and Settings show the sign-in screen and block application interaction until authentication succeeds. Operational data loads after sign-in; service-side permissions remain the authorization boundary. Shared GitHub Pages paths are not a security isolation boundary.
- In Teams, the host asks ArcGIS for a 12-hour refresh token and keeps it, with the ArcGIS SDK identity state, in this origin's `localStorage` (`mission-insights-teams-arcgis-refresh-v1` and `mission-insights-teams-identity-v1`). The host renews the 30-minute access token before expiry and again when the tab becomes visible or Teams resumes it, so users sign in about once every 12 hours. Signing out removes both keys and revokes the refresh token. ArcGIS refusing renewal returns the sign-in screen; a network failure keeps the session and retries after 60 seconds. Teams desktop may also keep the tab suspended for about 30 minutes. Because the GitHub Pages origin is shared, any page on `jonpedder.github.io` could read these keys; accept that risk or move to a dedicated origin.
- Long-idle check after any change: sign in, leave the tab for more than 45 minutes in another Teams area, then return. The app should restore without a sign-in prompt in both Teams desktop and Teams browser.
- Script imports carry `?v=` version strings because GitHub Pages lets browsers cache files for 10 minutes. Bump the version on every changed file and on every file that imports it.
- Test standalone browser sign-in, navigation, sign-out, and refresh separately. Standalone pages do not use the Teams refresh token.
- Use an account and data appropriate for testing. Avoid workflow changes, notifications, and credit-consuming tools unless explicitly approved. Test write behavior only under a separately approved operational plan.
- Record pass, fail, and untested cases without passwords, codes, tokens, full authorization URLs, or sensitive operational details. If a token is exposed, stop and follow the organization's incident procedure.
- Hosted code changes may appear without a new Teams ZIP; manifest or app-configuration changes require the organization's app-update process. Review the package version and existing installations before updating or removing them.
- If rollout fails, follow the approved rollback plan for the prior production commit and Teams package. Changes to a shared ArcGIS OAuth registration require separate approval.

## Session renewal

Ported on December 23, 2026 from the Mission Insights test app, where the
long-idle tab-switch test passed in Teams browser (8:36 to 9:25) and Teams
desktop (9:28 to about 10:34). Production results are recorded here once
tested. A full Teams restart, refresh-token expiry after 12 hours, and
private/shared channels remain untested.

## Persistent-host test results

The owner reported successful Operations, Approval, and Settings navigation
without another sign-in in personal and standard-channel test tabs in Teams
desktop and browser. Test sign-out and standalone browser navigation also
worked. Refresh, expiry, private/shared channels, and external-member access
were not verified for the new host.

## Previous verified rollout

On December 19, 2026, the app owner confirmed standalone Operations and Approval loading. In Teams desktop and browser, the owner confirmed personal-app and standard-channel Operations and Approval loading, and that personal-app and standard-channel sign-out returned to the authentication gate. Channel-tab refresh either loaded the app or offered sign-in again.

Those results preceded the persistent-host update. Private and shared channels, external-member access, standalone sign-out and refresh, and production write/notification actions were not tested. No silent sign-in or session-persistence guarantee is implied.

Microsoft references: [upload a custom app](https://learn.microsoft.com/en-us/microsoftteams/platform/concepts/deploy-and-publish/apps-upload) and [custom app policies](https://learn.microsoft.com/en-us/microsoftteams/teams-custom-app-policies-and-settings).
