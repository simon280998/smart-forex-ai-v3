import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let manifest = await readFile(manifestPath, 'utf8');
if (!manifest.includes('android.permission.REQUEST_INSTALL_PACKAGES')) manifest = manifest.replace('<application', '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    <application');
// Replace any stale updater provider entry so its authority and metadata are always paired.
manifest = manifest.replace(/<provider\b[\s\S]*?<\/provider>/g, block => block.includes('.apkprovider') ? '' : block);
const provider = [
  '        <provider',
  '            android:name="androidx.core.content.FileProvider"',
  '            android:authorities="\${applicationId}.apkprovider"',
  '            android:exported="false"',
  '            android:grantUriPermissions="true">',
  '            <meta-data',
  '                android:name="android.support.FILE_PROVIDER_PATHS"',
  '                android:resource="@xml/apk_file_paths" />',
  '        </provider>'
].join('\n');
manifest = manifest.replace('</application>', provider + '\n    </application>');
await writeFile(manifestPath, manifest);
const xmlDir = 'android/app/src/main/res/xml';
await mkdir(xmlDir, { recursive: true });
await writeFile(join(xmlDir, 'apk_file_paths.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<paths xmlns:android="http://schemas.android.com/apk/res/android"><cache-path name="apk_updates" path="updates/" /></paths>\n`);
async function findMainActivity(dir) { for (const item of await readdir(dir, { withFileTypes: true })) { const path = join(dir, item.name); if (item.isDirectory()) { const found = await findMainActivity(path); if (found) return found; } else if (item.name === 'MainActivity.java') return path; } return null; }
const mainPath = await findMainActivity('android/app/src/main/java');
if (!mainPath) throw new Error('MainActivity.java not found');
let main = await readFile(mainPath, 'utf8');
const packageName = main.match(/^package\s+([\w.]+);/m)?.[1];
if (!packageName) throw new Error('Cannot determine Android package name');
const pluginDir = join('android/app/src/main/java', ...packageName.split('.'));
await mkdir(pluginDir, { recursive: true });
const pluginPath = join(pluginDir, 'ApkUpdaterPlugin.java');
const plugin = `package ${packageName};

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    @PluginMethod public void downloadAndInstall(PluginCall call) {
        String urlText = call.getString("url");
        if (urlText == null || !urlText.startsWith("https://")) { call.reject("Alamat pembaruan tidak valid."); return; }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            getActivity().startActivity(settings);
            call.reject("Izinkan pemasangan aplikasi dari sumber ini, lalu tekan Update lagi."); return;
        }
        saveCall(call);
        executor.execute(() -> {
            File apk = null; HttpURLConnection connection = null;
            try {
                File folder = new File(getContext().getCacheDir(), "updates");
                if (!folder.exists() && !folder.mkdirs()) throw new Exception("Folder unduhan tidak dapat dibuat.");
                apk = new File(folder, "Smart-Forex-AI-V3-update.apk");
                connection = (HttpURLConnection) new URL(urlText).openConnection();
                connection.setInstanceFollowRedirects(true); connection.setConnectTimeout(20000); connection.setReadTimeout(60000);
                connection.setRequestProperty("User-Agent", "SmartForexAI-V3-Updater");
                int code = connection.getResponseCode(); if (code < 200 || code >= 300) throw new Exception("Unduhan gagal (HTTP " + code + ").");
                try (InputStream in = connection.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) { byte[] buffer = new byte[16384]; int count; while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count); }
                if (apk.length() < 1024) throw new Exception("File APK tidak lengkap.");
                try (InputStream check = new java.io.FileInputStream(apk)) { if (check.read() != 0x50 || check.read() != 0x4b) throw new Exception("File yang diunduh bukan APK yang valid."); }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".apkprovider", apk);
                Intent install = new Intent(Intent.ACTION_VIEW); install.setDataAndType(uri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().runOnUiThread(() -> { try { getActivity().startActivity(install); JSObject result = new JSObject(); result.put("status", "installer_opened"); call.resolve(result); } catch (Exception e) { call.reject("Tidak dapat membuka pemasang Android: " + e.getMessage()); } });
            } catch (Exception e) { if (apk != null) apk.delete(); call.reject("Pembaruan gagal: " + e.getMessage()); }
            finally { if (connection != null) connection.disconnect(); }
        });
    }
}
`;
await writeFile(pluginPath, plugin);
if (!main.includes('registerPlugin(ApkUpdaterPlugin.class)')) {
  const anchor = 'super.onCreate(savedInstanceState);';
  if (main.includes(anchor)) {
    main = main.replace(anchor, 'registerPlugin(ApkUpdaterPlugin.class);\n        ' + anchor);
  } else {
    const classAnchor = 'public class MainActivity extends BridgeActivity {';
    if (!main.includes(classAnchor)) throw new Error('MainActivity class declaration not found');
    main = main.replace(/^package [^;]+;\s*/m, match => match + '\nimport android.os.Bundle;\n');
    main = main.replace(classAnchor, classAnchor + '\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n        registerPlugin(ApkUpdaterPlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
  }
  await writeFile(mainPath, main);
}
console.log('Native APK updater plugin configured.');