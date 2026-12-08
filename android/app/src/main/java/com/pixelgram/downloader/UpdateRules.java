package com.pixelgram.downloader;
public final class UpdateRules {
    public static final String PACKAGE = "com.pixelgram.downloader";
    public static final String BASE = "https://raw.githubusercontent.com/akashkhaan/apps-store-updates/main/";
    public static boolean trustedUrl(String url, long code) {
        return (BASE + "apk/apps-store-" + code + ".apk").equals(url);
    }
    public static boolean eligible(long installed, long latest) { return latest > installed; }
    public static boolean archiveMatches(String pkg, long installed, long actual, long expected) {
        return PACKAGE.equals(pkg) && actual == expected && eligible(installed, actual);
    }
    private UpdateRules() {}
}
