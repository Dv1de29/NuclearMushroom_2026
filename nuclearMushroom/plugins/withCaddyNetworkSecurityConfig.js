const fs = require('fs');
const path = require('path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
} = require('expo/config-plugins');

const DEFAULT_CERT_PATH = './certs/caddy-root.crt';
const ANDROID_RAW_CERT_NAME = 'caddy_root';
const NETWORK_SECURITY_CONFIG_NAME = 'network_security_config';

function buildNetworkSecurityConfigXml({ allowLocalCleartext }) {
  const cleartextAttr = allowLocalCleartext ? 'true' : 'false';
  return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="${cleartextAttr}">
        <trust-anchors>
            <certificates src="system" />
            <certificates src="@raw/${ANDROID_RAW_CERT_NAME}" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;
}

/**
 * Expo Config Plugin that configures Android `network_security_config.xml` to
 * trust a local Caddy root CA certificate without manually editing `android/`.
 *
 * Gracefully no-ops if the certificate file has not been placed yet so
 * `npm run prebuild` (`expo prebuild --clean`) always succeeds cleanly.
 *
 * Usage in `app.json`:
 *   ["./plugins/withCaddyNetworkSecurityConfig", { "certPath": "./certs/caddy-root.crt" }]
 */
function withCaddyNetworkSecurityConfig(config, props = {}) {
  const certRelativePath = props.certPath || DEFAULT_CERT_PATH;
  const allowLocalCleartext = Boolean(props.allowLocalCleartext);

  // Check existence relative to project root when available (during prebuild).
  const candidateRoot = config._internal?.projectRoot || process.cwd();
  const resolvedCertAtConfigTime = path.resolve(candidateRoot, certRelativePath);

  if (!fs.existsSync(resolvedCertAtConfigTime)) {
    console.log(
      `[withCaddyNetworkSecurityConfig] Cert not found at "${certRelativePath}" — skipping custom Android network_security_config. Place your Caddy root CA cert there and re-run "npm run prebuild" when ready.`,
    );
    return config;
  }

  // 1. Point <application android:networkSecurityConfig="@xml/network_security_config" />
  config = withAndroidManifest(config, (modConfig) => {
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(
      modConfig.modResults,
    );
    mainApplication.$['android:networkSecurityConfig'] =
      `@xml/${NETWORK_SECURITY_CONFIG_NAME}`;
    return modConfig;
  });

  // 2. Copy Caddy CA into res/raw/caddy_root.crt and write res/xml/network_security_config.xml
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const sourceCertPath = path.resolve(projectRoot, certRelativePath);

      if (!fs.existsSync(sourceCertPath)) {
        console.log(
          `[withCaddyNetworkSecurityConfig] Cert missing at "${sourceCertPath}" during android mod — skipping.`,
        );
        return modConfig;
      }

      const resDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
      );
      const rawDir = path.join(resDir, 'raw');
      const xmlDir = path.join(resDir, 'xml');

      fs.mkdirSync(rawDir, { recursive: true });
      fs.mkdirSync(xmlDir, { recursive: true });

      const destCertPath = path.join(rawDir, `${ANDROID_RAW_CERT_NAME}.crt`);
      const destXmlPath = path.join(xmlDir, `${NETWORK_SECURITY_CONFIG_NAME}.xml`);

      fs.copyFileSync(sourceCertPath, destCertPath);
      fs.writeFileSync(
        destXmlPath,
        buildNetworkSecurityConfigXml({ allowLocalCleartext }),
        'utf8',
      );

      // Debug builds load their JavaScript from Metro over plain http (port 8081), which
      // the strict config above blocks. Android uses src/debug/res over src/main/res in
      // debug builds, so only they get cleartext; release builds stay HTTPS-only.
      const debugXmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'debug',
        'res',
        'xml',
      );
      fs.mkdirSync(debugXmlDir, { recursive: true });
      fs.writeFileSync(
        path.join(debugXmlDir, `${NETWORK_SECURITY_CONFIG_NAME}.xml`),
        buildNetworkSecurityConfigXml({ allowLocalCleartext: true }),
        'utf8',
      );

      console.log(
        `[withCaddyNetworkSecurityConfig] Installed Caddy CA from "${certRelativePath}" into Android network_security_config.`,
      );
      return modConfig;
    },
  ]);

  return config;
}

module.exports = withCaddyNetworkSecurityConfig;
