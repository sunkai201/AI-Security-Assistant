import SwiftUI
import WebKit

@main struct AssistantApp: App {
    var body: some Scene { WindowGroup { MainView().ignoresSafeArea(.container, edges:.bottom) } }
}
struct MainView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Host { Host() }
    func updateUIViewController(_ controller: Host, context: Context) {}
}

final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

final class Host: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    private var browser: WKWebView!
    private var privacyCover: UIView?
    private var jobs: [String: Task<Void,Never>] = [:]
    private let main = Bundle.main.url(forResource:"index",withExtension:"html",subdirectory:"site")!
    private let session = URLSession(configuration:.ephemeral,delegate:NoRedirect(),delegateQueue:nil)
    override func viewDidLoad(){
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"assistant")
        browser = WKWebView(frame:.zero,configuration:config)
        browser.navigationDelegate=self; browser.uiDelegate=self; view=browser
        browser.loadFileURL(main,allowingReadAccessTo:main.deletingLastPathComponent())
        NotificationCenter.default.addObserver(self,selector:#selector(active),name:UIApplication.didBecomeActiveNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(inactive),name:UIApplication.willResignActiveNotification,object:nil)
    }
    @objc private func inactive(){
        guard privacyCover == nil else {return}
        let cover=UIView(frame:view.bounds)
        cover.autoresizingMask=[.flexibleWidth,.flexibleHeight]
        cover.backgroundColor = .systemBackground
        view.addSubview(cover);privacyCover=cover
    }
    @objc private func active(){
        privacyCover?.removeFromSuperview();privacyCover=nil
        browser.evaluateJavaScript("window.dispatchEvent(new Event('incomingShare'))")
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy)->Void){
        let url=navigationAction.request.url
        decisionHandler(url?.isFileURL == true && url?.path == main.path ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView,runJavaScriptConfirmPanelWithMessage message:String,
                 initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void){
        let alert=UIAlertController(title:nil,message:message,preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:NSLocalizedString("Cancel",comment:""),style:.cancel){_ in completionHandler(false)})
        alert.addAction(UIAlertAction(title:"OK",style:.default){_ in completionHandler(true)})
        present(alert,animated:true)
    }
    func userContentController(_ controller: WKUserContentController,didReceive message:WKScriptMessage,
                               replyHandler reply:@escaping(Any?,String?)->Void){
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.path==main.path,
              let m=message.body as? [String:Any],let action=m["action"] as? String else {reply(nil,"invalid");return}
        let provider=m["provider"] as? String ?? "cloud", id=m["id"] as? String ?? ""
        guard ["openai","gemini","cloud"].contains(provider) else {reply(nil,"invalid");return}
        do {
            switch action {
            case "credential":
                let en=m["english"] as? Bool == true
                let alert=UIAlertController(title:provider,message:en ? "Add or replace credential" : "添加或更换凭据",preferredStyle:.alert)
                alert.addTextField{$0.isSecureTextEntry=true;$0.autocorrectionType = .no}
                alert.addAction(UIAlertAction(title:en ? "Cancel":"取消",style:.cancel){_ in reply(false,nil)})
                alert.addAction(UIAlertAction(title:"OK",style:.default){_ in
                    guard let key=alert.textFields?.first?.text,!key.isEmpty else {reply(false,nil);return}
                    do {try SecureItems.put(Data(key.utf8),provider);reply(true,nil)}catch{reply(nil,"storage")}
                })
                present(alert,animated:true)
            case "deleteKey":try SecureItems.remove(provider);reply(true,nil)
            case "history":guard let s=m["value"] as? String else {reply(nil,"invalid");return}
                try SecureItems.put(Data(s.utf8),"history");reply(true,nil)
            case "readHistory":reply(try SecureItems.get("history").flatMap{String(data:$0,encoding:.utf8)},nil)
            case "share":
                guard let data=try SecureItems.get("draft",shared:true) else {reply(nil,nil);return}
                let draft=try JSONDecoder().decode(SharedDraft.self,from:data)
                try SecureItems.remove("draft",shared:true)
                reply(draft.expires>Date() ? draft.text:nil,nil)
            case "clear":
                for name in ["openai","gemini","cloud","history"] {try SecureItems.remove(name)}
                try SecureItems.remove("draft",shared:true);reply(true,nil)
            case "cancel":jobs[id]?.cancel();reply(true,nil)
            case "request":
                guard let body=m["payload"] as? [String:Any],!id.isEmpty else {reply(nil,"invalid");return}
                jobs[id]=Task { @MainActor in
                    defer {jobs[id]=nil}
                    do {reply(try await call(provider,body,m["verify"] as? Bool == true),nil)}
                    catch {reply(["error":["code":(error as? URLError)?.code == .timedOut ? "MODEL_TIMEOUT":"MODEL_ERROR"]],nil)}
                }
            default:reply(nil,"invalid")
            }
        } catch {reply(nil,"storage")}
    }
    private func call(_ provider:String,_ body:[String:Any],_ verify:Bool) async throws -> Any {
        let endpoints=["openai":"https://api.openai.com/v1","gemini":"https://generativelanguage.googleapis.com/v1beta/openai"]
        guard let origin=endpoints[provider] ?? (Bundle.main.object(forInfoDictionaryKey:"GatewayOrigin") as? String),
              let base=URL(string:origin),base.scheme=="https",base.host != nil else {throw URLError(.badURL)}
        let path=provider=="cloud" ? "api/v1/analyses":verify ? "models":"chat/completions"
        var request=URLRequest(url:base.appendingPathComponent(path));request.timeoutInterval=35
        if let data=try SecureItems.get(provider),let key=String(data:data,encoding:.utf8){request.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")}
        else if provider != "cloud"{throw URLError(.userAuthenticationRequired)}
        if !verify {
            request.httpMethod="POST";request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            request.httpBody=try JSONSerialization.data(withJSONObject:body)
        }
        let (bytes,response)=try await session.bytes(for:request)
        let ok=(200..<300).contains((response as? HTTPURLResponse)?.statusCode ?? 0)
        if verify{return ["verified":ok]}
        var data=Data()
        for try await byte in bytes{guard data.count<262144 else{throw URLError(.dataLengthExceedsMaximum)};data.append(byte)}
        if !ok && provider != "cloud"{throw URLError(.badServerResponse)}
        return try JSONSerialization.jsonObject(with:data)
    }
}
