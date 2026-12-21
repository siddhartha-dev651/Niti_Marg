# NitiMarg scheme directory

Use Node.js 22 or newer. Run `npm ci`, `npm test` and `npm run build`. The browser and Capacitor files are in `dist/`. Serve only that directory as static content. Vercel uses the handlers under `api/`. The Netlify functions expose the same routes on the existing site.

## Configuration

Keep local values in the ignored `.env` file. Configure the deployed backend separately in Vercel or Netlify. The build reads only `PUBLIC_API_BASE_URL` into the client.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL, with or without the REST suffix `/rest/v1/` |
| `SUPABASE_ANON_KEY` | Public read key or publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side service role or secret key for writes |
| `SEARCH_API_KEY` | Tavily key for [domain-restricted search](https://docs.tavily.com/documentation/api-reference/endpoint/search) |
| `GEMINI_API_KEY` | Gemini key for extracting scheme details, fallback web search and Form Saathi |
| `SYNC_SECRET` | Private random token shared only between the backend and the daily GitHub workflow |
| `PUBLIC_API_BASE_URL` | Leave empty for same-origin web hosting. For Capacitor, set the deployed HTTPS origin without `/api` and rebuild before copying `dist/` |

The existing tables need `SELECT` for `anon` and `SELECT, INSERT, UPDATE` for `service_role`. Keep the public read policies and RLS enabled. No schema or seed changes are needed. See [Supabase Data API privileges](https://supabase.com/docs/guides/api/securing-your-api) if the API returns error 42501.

## Search and updates

- `GET /api/search?q=kisan&state=Central&category=Agriculture` searches the existing full-text vector, including keywords. If fewer than two hits match, the API also checks common typos across up to 300 recent rows in the filtered directory. An empty query only browses the directory. The special state value `others` excludes Central and Uttar Pradesh.
- The UI sends `phase=instant` to show database matches first. When `needsLive` is true it repeats the query without that parameter. This second request checks the threshold again and can call Tavily and Gemini. The server takes each URL from the allowed Tavily sources, verifies quoted details, and upserts by slug without replacing existing records. A provider outage returns available matches with `warning=unavailable`. A failed save returns verified results with `warning=save_failed`.
- Without a Tavily key, the server requests a live Google Search through Gemini. It displays a separate answer only if all cited sources pass the government domain checks and all claims have citation support. The answer and search suggestions stay out of Supabase and bookmarks under [Google's grounding terms](https://ai.google.dev/gemini-api/terms#grounding-with-google-search). Set the Tavily key to enable automatic saving. A provider quota error returns `warning=busy` and retains the directory matches.
- `GET /api/updates` returns the 30 most recent announcements. The feed identifies the publisher. When only a headline is available, it supplies the update instead of inferring eligibility.
- The production build embeds `assets/offline-fallback-schemes.json` in the page. Once the page and its JavaScript load, offline search needs no additional request. Capacitor bundles both files.

## Daily refresh

1. Deploy the API and set a random `SYNC_SECRET` on the backend. The sync route refuses unauthenticated requests.
2. In the GitHub repository under **Settings → Secrets and variables → Actions**, create a repository secret named `SYNC_SECRET` with the same value and a repository variable named `PUBLIC_API_BASE_URL` containing the deployed HTTPS origin. The workflow needs that origin even when the website uses same-origin requests.
3. Put `.github/workflows/sync-schemes.yml` on the default branch. Run **Actions → Sync scheme announcements → Run workflow** to verify the deployment. The daily schedule is 01:17 UTC (06:47 IST).

The workflow calls `POST /api/sync-updates` with a bearer token. It fetches PIB and Google News RSS, normalizes links, and upserts by `official_url`. One unavailable feed produces a warning. If both fail or a database write fails, the job fails. Review the Google News RSS usage notice before distributing the feed.

## NitiMarg for Android

The app ID is `com.nitimarg.app`. Use Node 22+, JDK 21 and Android SDK Platform 36. Run `npm ci` before the first build. The Android project is already initialized. Run `npm run icons` only after editing the paths in `assets/nitimarg.svg`. It regenerates the launcher and splash resources.

1. Deploy the repository root to Vercel using the included `vercel.json`. Set the backend variables from the table above in Vercel, including a valid Tavily key and a Gemini key with available quota. Keep the Supabase write key and provider credentials off the client. The `netlify/functions` adapters are for Netlify only. The Vercel AI handler imports the shared implementation from that directory.
2. Test `/api/updates` and `/api/search?q=kisan&phase=instant` on the deployed domain and configure the daily refresh as described above.
3. Set `PUBLIC_API_BASE_URL` in the local ignored `.env` to your deployed HTTPS origin, without a path. Rebuild and sync after changing it. With this value empty, the website uses same-origin routes and Android uses only the bundled scheme directory. Updates and AI need a working backend.
4. Run these commands in PowerShell at the project root. Set `JAVA_HOME` to your JDK 21 directory and `ANDROID_HOME` to the Android SDK if they are missing. The optional Gradle property keeps temporary files outside OneDrive.

```powershell
npm test
npm run android:sync
Set-Location android
$buildRoot = "$env:USERPROFILE\.gradle\nitimarg-local"
.\gradlew.bat :app:assembleDebug "-PlocalBuildRoot=$buildRoot"
.\gradlew.bat :app:assembleRelease "-PlocalBuildRoot=$buildRoot"
```

The debug APK is at `$buildRoot\app\outputs\apk\debug\app-debug.apk`. The release task produces an unsigned APK under `$buildRoot\app\outputs\apk\release`. Without the property, Gradle writes under `android/app/build/outputs/apk/`.

For a signed release, run `npm run android:open` from the project root after syncing. In Android Studio choose **Build → Generate Signed Bundle / APK → APK**, choose the app module and your private keystore, then select **release**. Store the keystore and passwords outside the repository. Check launch, system bars, back navigation, official links, online results and airplane mode on an Android device before distributing a signed build.
