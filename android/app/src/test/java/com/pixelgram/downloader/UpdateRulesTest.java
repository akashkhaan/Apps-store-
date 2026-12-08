package com.pixelgram.downloader;
import org.junit.Test;
import static org.junit.Assert.*;
public class UpdateRulesTest {
    @Test public void publicUpdatesWorkWithoutPrivateSourceAccess() {
        assertTrue(UpdateRules.trustedUrl("https://raw.githubusercontent.com/akashkhaan/apps-store-updates/main/apk/apps-store-102.apk",102));
        assertFalse(UpdateRules.trustedUrl("https://raw.githubusercontent.com/akashkhaan/Apps-store-/main/apk/apps-store-102.apk",102));
    }
    @Test public void onlyNewerVersionsAreOffered() {
        assertTrue(UpdateRules.eligible(101,102)); assertFalse(UpdateRules.eligible(102,102)); assertFalse(UpdateRules.eligible(103,102));
    }
    @Test public void preservePackageIdentityAndExactPublishedVersion() {
        assertTrue(UpdateRules.archiveMatches("com.pixelgram.downloader",101,102,102));
        assertFalse(UpdateRules.archiveMatches("com.other.app",101,102,102));
        assertFalse(UpdateRules.archiveMatches("com.pixelgram.downloader",101,103,102));
    }
}
