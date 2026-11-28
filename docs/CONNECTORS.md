# Apex connectors

Apex currently enables eight connectors from **Settings → Connectors**: GitHub, GitLab, Vercel, Netlify, Supabase, Neon, MongoDB, and Browser Use Cloud. Tokens and connection strings entered for these connectors are validated before the connector is turned on; database credentials are stored by the local server and only masked previews are returned to the browser.

The larger catalog shown in the same panel is labelled **Connectable**. Those services are documented but not silently enabled because they need user-owned OAuth clients, consent-screen verification, and server-side token storage.

Repository import accepts HTTPS URLs from GitHub, GitLab, and Bitbucket. Private repositories use a user-owned access token that Apex validates once, encrypts with AES-256-GCM in the local bridge vault, and never returns to the renderer except as a masked preview. Cloning happens in the local bridge, so the token is not placed in chat artifacts, WebContainer cookies, or generated files. Google, Microsoft, Slack, and Meta remain **Connectable** until user-owned app registrations are configured.

## Phased rollout

### Phase 1 — cloud save

| Service | Auth | Narrow scopes | Apex value |
| --- | --- | --- | --- |
| Google Drive | Desktop OAuth client, authorization code + PKCE, loopback redirect | `drive.file`, `drive.appdata` | Save Apex code, exports, and generated app data to files Apex creates or opens |
| Microsoft OneDrive | Entra public client, delegated auth code + PKCE | `User.Read`, `offline_access`, `Files.ReadWrite.AppFolder` | Save generated files to an Apex app folder |

Avoid broad `drive`, `drive.readonly`, and `Files.ReadWrite.All` unless a feature genuinely needs them.

### Phase 2 — data and notifications

- **Google Sheets / Microsoft Excel:** read and write approved workbook rows for dashboards and imports. Use `spreadsheets.readonly`, `spreadsheets`, `drive.file`, `Files.Read`, or `Files.ReadWrite.AppFolder`.
- **Slack:** incoming webhook for simple notifications, or OAuth v2 with `chat:write` and selected history scopes. Slack requires an HTTPS redirect URI and app review for public distribution.
- **Telegram Bot:** BotFather token, Bot API `sendMessage` and `getUpdates`; no OAuth consent screen. Good for local notifications, but it cannot act as the user’s personal account.

### Phase 3 — context

- **Google Calendar:** `calendar.events`, `calendar.events.readonly`, `calendar.calendarlist.readonly`, `calendar.freebusy`.
- **Outlook Calendar:** delegated `Calendars.Read` or `Calendars.ReadWrite`.
- **YouTube Data API v3:** API key for public reads; `youtube.readonly` or `youtube.upload` for private data and uploads. Respect the shared 10,000-unit daily quota and low `search.list` / `videos.insert` limits.

### Phase 4 — outbound and business workflows

- **Gmail:** `gmail.send` for send-only flow. Read/modify/full-mail scopes are restricted and are not defaults.
- **Outlook Mail / Teams:** delegated `Mail.Send`, `Mail.Read`, `Team.ReadBasic.All`, `ChannelMessage.Send`.
- **Google Docs, Slides, Forms, Tasks, Keep:** limited to the exact API scopes needed by the workflow. Keep is niche and should not be used as primary storage.
- **WhatsApp Cloud API:** official Meta business connector with `business_management`, `whatsapp_business_messaging`, and `whatsapp_business_management`; requires WABA, business verification, and a public HTTPS webhook for inbound events.
- **Instagram Graph API:** professional accounts only; `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_comments`, and `instagram_business_manage_messages`. Messaging starts only after the user initiates.
- **Facebook Graph API:** basic `public_profile` and `email` only at first; advanced permissions require Login Review.

## Explicitly not recommended

**WhatsApp via Baileys** is an unofficial WhatsApp Web session automation library. It uses QR/pairing sessions and persisted keys, is not authorized by WhatsApp, and carries account-ban and Terms-of-Service risk. Apex lists it for awareness but does not ship it as a default connector.

## Security rules for implementation

- Desktop OAuth clients are public clients: system browser, PKCE `S256`, `state`, loopback redirect, no embedded WebView, and no client secret in Apex.
- Access and refresh tokens stay in encrypted server-side storage. The browser receives only status and masked previews.
- Every connector action is review-first: generated apps and Apex itself show the exact file/message/event before applying a write.
- Request the narrowest scope that supports the task. Sensitive and restricted Google scopes require verification and a public privacy policy; enterprise Microsoft scopes can still be blocked by tenant administrators.
- Never bake a real key into source, prompts, images, artifacts, or logs.

The typed catalog lives in `vendor/bolt/app/lib/common/integrationCatalog.ts` and is rendered in `vendor/bolt/app/components/@settings/tabs/connectors/ConnectorsTab.tsx`.
