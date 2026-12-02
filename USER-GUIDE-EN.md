# AI Security Assistant · Android 1.0.0

Install the signed release APK on Android 8.0 or later and open **大学生 AI 信息安全助手**. For English, open **设置** (Settings) and select **English**. Language changes preserve your draft. Tap the question mark at the top right for help.

1. Pick the fictional reading-circle notice and select **Analyse**. Check the registration deadline and event time. Try the funding SMS for a fee and credential request, then the incomplete email for an ambiguous deadline.
2. For your own draft, choose SMS, email or URL. Local rules work offline. URL inspection shows the parsed hostname and other structural details. General text mode extracts a local summary and time expressions. Sharing text from another Android app opens an editable draft.
3. To keep a result, enable history saving, review the fields and select **Save result**. Open **History** to search or delete it. Turning saving off keeps previously saved records.
4. Online analysis sends the submitted content to the selected service. OpenAI and Gemini require a personal provider key entered in the app settings. For another compatible service, choose Custom API and enter its HTTPS base URL, model ID and key. Select the service on the input screen before submitting. This release ships without a platform gateway. For the USB setup, follow [the project instructions](README.md). Use fictional data for demonstrations. Cancelling stops waiting for a result. Data already transmitted may have reached the provider.

## Limits

A fictional demo result illustrates the interface. Local rules can miss suspicious requests and flag ordinary notices. Sender identity and attachments remain unverified. URL inspection leaves the site unopened, the short-link destination unresolved and reputation unchecked. Verify payment or credential requests through a campus channel you find independently. A service error produces no verdict.

## Android 1.2 notification review

Home shows protection status and the selected SMS source. Open an alert and choose **Review with AI** to edit its masked preview before submitting. For optional background checks, configure Custom API first, then authorize the source and destination in notification protection settings. The default limit is five attempts per local day. You can pause this separately from local screening. Hidden previews cannot be reviewed automatically.

## Android 1.3: Outlook and Microsoft 365

In Settings, select Outlook / Microsoft 365. For an unconfigured build, enter the registered project Application (client) ID. Complete the Microsoft sign-in in your browser with the code shown, allow app notifications, then tap Sync now. The app checks new Inbox subjects and previews locally. Background checks are periodic. Disconnect in the same screen to remove the local token and sync position. This release was tested with a fictional Graph service; live sign-in awaits app registration.
