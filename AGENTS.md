<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Download percentages derive only from received bytes and verified file size; completion means a browser file handoff, never detected Android installation. Why: websites cannot reliably open, uninstall, or identify arbitrary installed APKs.
- Browser upload selections are copied into owned, chunk-read Files immediately; upload progress comes only from transport events. Why: mobile file-provider handles can expire while an admin fills in the form.
- APK autofill parses owned Files with the locally bundled browser APK reader loaded on selection; extracted raster icons remain replaceable and unsupported icons require manual selection. Why: avoids SSR/Node dependencies and never substitutes a fake icon.
- Admin rights come only from `public.user_roles` checked via `has_role()`; never from email, signup data, or client state. Why: prevents privilege escalation.
- All privileged writes (create release, approve/reject/revoke, download counting) go through server functions in `src/lib/store.functions.ts` that re-check admin; RLS also blocks direct writes. Why: hidden UI is not security.
- APKs live in the private `apks` bucket at immutable `{appId}/{releaseId}.apk` paths; public downloads only via 2-minute signed links for the app's current approved release. Why: pending/rejected binaries must never be reachable.
- Media bucket is private; storage policy only lets anyone sign icons/screenshots of approved apps. Why: workspace blocks public buckets.
- Download count = one issued link per client (IP+UA hash) per release per day, incremented only by the service-role `record_download` function. Why: no public increments.

- Android wraps the configured HTTPS website with Capacitor; the native updater reads only a separate public updates repository. Why: source privacy must not block installed apps and no GitHub credential belongs in an APK.
- Release builds reuse the encrypted Actions signing identity and derive version codes from workflow run numbers; publication is append-only and rejects stale reruns. Why: Android updates preserve app data only with stable package/signing and monotonic versions.
- Native update installation requires exact package, version, SHA-256 and installed signing-certificate matches before opening Android's installer. Why: a manifest alone is not authority to replace the installed app.
