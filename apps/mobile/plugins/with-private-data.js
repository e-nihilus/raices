const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withAppDelegate,
  withMainActivity,
} = require("expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

const domains = [
  "root",
  "file",
  "database",
  "sharedpref",
  "external",
  "device_root",
  "device_file",
  "device_database",
  "device_sharedpref",
];
const exclusions = domains
  .map((domain) => `<exclude domain="${domain}" path="." />`)
  .join("\n");

function insert(source, before, code) {
  if (source.includes(code)) return source;
  if (!source.includes(before))
    throw Error(
      "La plantilla nativa de Expo ha cambiado. Revisa las protecciones de Origins.",
    );
  return source.replace(before, code + "\n    " + before);
}
module.exports = function withPrivateData(config) {
  config = withAndroidManifest(config, (mod) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(
      mod.modResults,
    );
    app.$["android:allowBackup"] = "false";
    app.$["android:fullBackupContent"] = "@xml/origins_backup";
    app.$["android:dataExtractionRules"] = "@xml/origins_extraction";
    return mod;
  });
  config = withDangerousMod(config, [
    "android",
    async (mod) => {
      const folder = path.join(
        mod.modRequest.platformProjectRoot,
        "app/src/main/res/xml",
      );
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(
        path.join(folder, "origins_backup.xml"),
        `<full-backup-content>${exclusions}</full-backup-content>`,
      );
      await fs.writeFile(
        path.join(folder, "origins_extraction.xml"),
        `<data-extraction-rules>
      <cloud-backup>${exclusions}</cloud-backup>
      <device-transfer>${exclusions}</device-transfer>
    </data-extraction-rules>`,
      );
      return mod;
    },
  ]);
  config = withMainActivity(config, (mod) => {
    mod.modResults.contents = insert(
      mod.modResults.contents,
      "super.onCreate(null)",
      `if (android.os.Build.VERSION.SDK_INT >= 33) {
      setRecentsScreenshotEnabled(false)
    } else {
      window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }`,
    );
    return mod;
  });
  return withAppDelegate(config, (mod) => {
    const code = `let fm = FileManager.default
    if let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first {
      do {
        for name in ["OriginsPrivate", "ExpoAudio"] {
          var folder = docs.appendingPathComponent(name, isDirectory: true)
          try fm.createDirectory(at: folder, withIntermediateDirectories: true)
          try fm.setAttributes([.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication], ofItemAtPath: folder.path)
          var values = URLResourceValues()
          values.isExcludedFromBackup = true
          try folder.setResourceValues(values)
        }
        // Originals imported by earlier versions were stored directly in Documents.
        for var file in try fm.contentsOfDirectory(at: docs, includingPropertiesForKeys: nil) {
          if UUID(uuidString: file.deletingPathExtension().lastPathComponent) != nil &&
              ["m4a", "webm", "mp3", "wav"].contains(file.pathExtension.lowercased()) {
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try file.setResourceValues(values)
          }
        }
      } catch {
        NSLog("Origins: no se pudo completar la exclusión de copias locales")
      }
    }
    NotificationCenter.default.addObserver(self, selector: #selector(originsCover), name: UIApplication.willResignActiveNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(originsReveal), name: UIApplication.didBecomeActiveNotification, object: nil)`;
    let source = insert(
      mod.modResults.contents,
      "let delegate = ReactNativeDelegate()",
      code,
    );
    source = insert(
      source,
      "var reactNativeDelegate: ExpoReactNativeFactoryDelegate?",
      `private var originsShields: [UIView] = []
  @objc private func originsCover() {
    guard originsShields.isEmpty else { return }
    for scene in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }) {
      for host in scene.windows where !host.isHidden {
        let cover = UIView(frame: host.bounds)
        cover.backgroundColor = .systemBackground
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        host.addSubview(cover)
        originsShields.append(cover)
      }
    }
  }
  @objc private func originsReveal() {
    for cover in originsShields { cover.removeFromSuperview() }
    originsShields.removeAll()
  }
  `,
    );
    mod.modResults.contents = source;
    return mod;
  });
};
