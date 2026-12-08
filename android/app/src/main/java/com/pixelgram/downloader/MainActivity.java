package com.pixelgram.downloader;

import android.Manifest;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import com.getcapacitor.BridgeActivity;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean checking = false, downloading = false;
    private long dismissedVersion = 0;
    private File readyApk;
    private AlertDialog dialog;
    private final Runnable periodic = new Runnable() {
        @Override public void run() { check(false); handler.postDelayed(this, 60000); }
    };
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Button updates = new Button(this);
        updates.setText("App update"); updates.setOnClickListener(v -> check(true));
        // Reserve a native header so update controls never cover website buttons.
        ViewGroup content = findViewById(android.R.id.content);
        View website = content.getChildAt(0);
        if (website != null) {
            content.removeView(website);
            LinearLayout shell = new LinearLayout(this); shell.setOrientation(LinearLayout.VERTICAL);
            LinearLayout header = new LinearLayout(this); header.setGravity(android.view.Gravity.CENTER_VERTICAL);
            TextView name = new TextView(this); name.setText("PixelGram Downloader"); name.setTextSize(16);
            int margin = (int)(12 * getResources().getDisplayMetrics().density);
            name.setPadding(margin, 0, margin, 0);
            header.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            header.addView(updates, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            shell.addView(header, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            shell.addView(website, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
            content.addView(shell, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }
        UpdateCheckWorker.schedule(this);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 710);
        if (getBridge() != null) getBridge().getWebView().setDownloadListener((url, userAgent, contentDisposition, mime, length) -> {
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme())) { Toast.makeText(this, "Download browser mein kholkar karo", Toast.LENGTH_LONG).show(); return; }
            try {
                DownloadManager.Request request = new DownloadManager.Request(uri);
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.addRequestHeader("User-Agent", userAgent);
                request.setTitle("PixelGram Downloader download");
                request.setMimeType(mime);
                ((DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(request);
            } catch (Exception e) { Toast.makeText(this, "Download shuru nahi hua: " + e.getMessage(), Toast.LENGTH_LONG).show(); }
        });
    }
    @Override public void onResume() {
        super.onResume();
        if (readyApk != null && canInstall()) { File apk = readyApk; readyApk = null; AppUpdates.install(this, apk); }
        handler.removeCallbacks(periodic); handler.post(periodic);
    }
    @Override public void onPause() { handler.removeCallbacks(periodic); super.onPause(); }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); if (intent.getBooleanExtra("openUpdate", false)) check(true); }
    private void check(boolean manual) {
        if (checking || downloading) return;
        checking = true;
        if (manual) Toast.makeText(this, "Update check ho raha hai…", Toast.LENGTH_SHORT).show();
        io.execute(() -> {
            try {
                JSONObject m = AppUpdates.fetch();
                long latest = m.getLong("versionCode");
                boolean available = UpdateRules.eligible(AppUpdates.installed(this), latest);
                runOnUiThread(() -> {
                    checking = false;
                    if (isFinishing() || isDestroyed()) return;
                    if (available && (manual || latest != dismissedVersion) && (dialog == null || !dialog.isShowing())) showUpdate(m);
                    else if (manual && !available) Toast.makeText(this, "App latest version par hai", Toast.LENGTH_LONG).show();
                });
            } catch (Exception e) {
                runOnUiThread(() -> { checking = false; if (manual) Toast.makeText(this, "Update check nahi hua: " + e.getMessage(), Toast.LENGTH_LONG).show(); });
            }
        });
    }
    private void showUpdate(JSONObject m) {
        StringBuilder text = new StringBuilder("Kya naya hai:\n\n");
        JSONArray history = m.optJSONArray("history");
        try {
            long installed = AppUpdates.installed(this);
            if (history != null) for (int i=0; i<history.length(); i++) {
                JSONObject entry = history.getJSONObject(i);
                if (!UpdateRules.eligible(installed, entry.optLong("versionCode"))) continue;
                text.append(entry.optString("versionName")).append("\n");
                JSONArray notes = entry.optJSONArray("notes");
                if (notes != null) for (int j=0;j<notes.length();j++) text.append("• ").append(notes.optString(j)).append("\n");
                text.append("\n");
            }
        } catch (Exception ignored) {}
        if (history == null) {
            JSONArray notes = m.optJSONArray("notes");
            if (notes != null) for (int i=0;i<notes.length();i++) text.append("• ").append(notes.optString(i)).append("\n");
        }
        dialog = new AlertDialog.Builder(this).setTitle("Naya update — " + m.optString("versionName"))
            .setMessage(text.toString()).setNegativeButton("Baad mein", (d,w) -> dismissedVersion=m.optLong("versionCode"))
            .setPositiveButton("Update", (d,w) -> download(m)).create();
        dialog.setOnCancelListener(d -> dismissedVersion=m.optLong("versionCode")); dialog.show();
    }
    private boolean canInstall() { return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls(); }
    private void download(JSONObject m) {
        if (downloading) return;
        downloading = true;
        dialog = new AlertDialog.Builder(this).setTitle("Update download").setMessage("0%").setCancelable(false).create(); dialog.show();
        io.execute(() -> {
            try {
                File apk = AppUpdates.download(this, m, pct -> runOnUiThread(() -> { if (dialog != null) dialog.setMessage(pct + "%"); }));
                runOnUiThread(() -> {
                    downloading=false; dialog.dismiss();
                    if (canInstall()) AppUpdates.install(this, apk);
                    else { readyApk=apk; new AlertDialog.Builder(this).setTitle("Install permission")
                        .setMessage("PixelGram Downloader ke liye Allow from this source on karo; phir wapas aao.")
                        .setPositiveButton("Settings", (d,w) -> startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:"+getPackageName()))))
                        .setNegativeButton("Baad mein", (d,w) -> readyApk=null).show(); }
                });
            } catch (Exception e) { runOnUiThread(() -> { downloading=false; if (dialog != null) dialog.dismiss(); Toast.makeText(this, "Update nahi hua: " + e.getMessage(), Toast.LENGTH_LONG).show(); }); }
        });
    }
}
