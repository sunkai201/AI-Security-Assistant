# iOS build and device verification

Use macOS with Xcode, an iOS 16+ SDK, Node/npm and XcodeGen. The Windows build verifies the web bundle and property lists only.

1. From ios/, run `npm ci`, `npm run bundle`, then `xcodegen generate`. The site folder reference must include index.html, app.js and style.css. Rebundle after every shared UI change.
2. Open AISecurityAssistant.xcodeproj. Select a development team for Assistant, Share and Filter. Use available bundle identifiers under the same team. If you change identifiers, align the shared Keychain group in both entitlements and the ShareKeychainGroup Info.plist value.
3. Configure Keychain Sharing for Assistant and Share. Leave their private groups first and give only the transfer group to both. Set GATEWAY_ORIGIN in the Assistant build settings to the HTTPS origin of your own gateway for cloud tests.
4. Build the Assistant scheme. Inspect the app bundle for both embedded .appex targets. Install on a development device. Use a fictional test selection in Safari or another app with a share sheet. Choose Share, confirm the transfer, manually open the main app and review the draft.
5. Check cancellation, a missing/expired selection, secure key replacement/deletion, both direct provider requests, manual history, language selection, and clearing all local data. Test incoming shares while the main app is already running.
6. For a device filter trial, enable the extension in the system message-filter settings. It applies narrow offline rules only to eligible messages provided by IdentityLookup. Messages from known contacts and iMessage are outside this feature. The filter does not contact a server or write message text.

Use the Keychain cleanup control before uninstalling. The ten-minute handoff expiry is enforced at import; a suspended extension cannot schedule deletion at an exact wall-clock instant. The next import discards expired data. Release signing, entitlement provisioning, physical-device testing and App Store submission have not been performed here.
