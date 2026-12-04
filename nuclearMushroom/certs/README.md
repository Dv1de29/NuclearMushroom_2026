# Local Caddy Root CA Certificate

To make the Android dev client trust your local Caddy HTTPS reverse proxy (`https://10.0.2.2`):

1. Export Caddy's local root CA certificate (e.g. from your Caddy container at `/data/caddy/pki/authorities/local/root.crt`) and place it at:
   `nuclearMushroom/certs/caddy-root.crt`
2. Rebuild native Android configuration with:
   ```bash
   npm run prebuild
   npm run android
   ```

The Expo config plugin (`plugins/withCaddyNetworkSecurityConfig.js`) automatically embeds `caddy-root.crt` as `@raw/caddy_root` and wires `android:networkSecurityConfig="@xml/network_security_config"` without manual edits to `android/`. If `caddy-root.crt` is not present, the plugin safely no-ops.
