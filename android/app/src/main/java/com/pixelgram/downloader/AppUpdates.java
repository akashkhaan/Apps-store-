package com.pixelgram.downloader;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import androidx.core.content.FileProvider;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;

public final class AppUpdates {
    public interface Progress { void update(int percent); }
    @SuppressWarnings("deprecation")
    static long code(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }
    static long installed(Context c) throws Exception {
        return code(c.getPackageManager().getPackageInfo(c.getPackageName(), 0));
    }
    static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setUseCaches(false);
        c.setRequestProperty("Cache-Control", "no-cache");
        return c;
    }
    static JSONObject fetch() throws Exception {
        HttpURLConnection c = open(UpdateRules.BASE + "version.json?t=" + System.currentTimeMillis());
        try {
            if (c.getResponseCode() != 200) throw new IOException("Update check HTTP " + c.getResponseCode());
            try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192]; int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    if (out.size() > 512 * 1024) throw new IOException("Update information too large");
                }
                JSONObject m = new JSONObject(out.toString("UTF-8"));
                if (!UpdateRules.trustedUrl(m.getString("apkUrl"), m.getLong("versionCode"))
                    || !m.getString("sha256").matches("[a-fA-F0-9]{64}") || m.getLong("apkSize") <= 0)
                    throw new IOException("Invalid update information");
                return m;
            }
        } finally { c.disconnect(); }
    }
    @SuppressWarnings("deprecation")
    static File download(Context ctx, JSONObject m, Progress progress) throws Exception {
        long expected = m.getLong("versionCode"), size = m.getLong("apkSize");
        String url = m.getString("apkUrl"), hash = m.getString("sha256");
        if (!UpdateRules.trustedUrl(url, expected) || !hash.matches("[a-fA-F0-9]{64}"))
            throw new IOException("Invalid update information");
        File dir = new File(ctx.getCacheDir(), "updates");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Storage unavailable");
        File apk = new File(dir, "apps-store-update.apk");
        HttpURLConnection c = open(url);
        try {
            if (c.getResponseCode() != 200) throw new IOException("Download HTTP " + c.getResponseCode());
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long done = 0; int last = -1;
            try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                byte[] buf = new byte[65536]; int n;
                while ((n = in.read(buf)) != -1) {
                    done += n;
                    if (done > size) throw new IOException("Unexpected download size");
                    out.write(buf, 0, n); digest.update(buf, 0, n);
                    int pct = (int)(done * 100 / size);
                    if (pct != last) { last = pct; progress.update(pct); }
                }
            }
            if (done != size) throw new IOException("Download incomplete, try again");
            StringBuilder actual = new StringBuilder();
            for (byte b : digest.digest()) actual.append(String.format("%02x", b & 255));
            if (!hash.equalsIgnoreCase(actual.toString())) throw new IOException("Download verification failed");
            PackageInfo archive = ctx.getPackageManager().getPackageArchiveInfo(apk.getAbsolutePath(), android.content.pm.PackageManager.GET_SIGNATURES);
            PackageInfo self = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), android.content.pm.PackageManager.GET_SIGNATURES);
            if (archive == null || !UpdateRules.archiveMatches(archive.packageName, code(self), code(archive), expected))
                throw new IOException("Not a valid newer PixelGram Downloader update");
            if (archive.signatures == null || self.signatures == null || archive.signatures.length != self.signatures.length)
                throw new IOException("Update signing identity changed");
            for (Signature signature : self.signatures) {
                boolean found = false;
                for (Signature candidate : archive.signatures) if (signature.equals(candidate)) found = true;
                if (!found) throw new IOException("Update signing identity changed");
            }
            return apk;
        } catch (Exception e) { apk.delete(); throw e; }
        finally { c.disconnect(); }
    }
    static void install(Context ctx, File apk) {
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName()+".fileprovider", apk);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
    }
    private AppUpdates() {}
}
