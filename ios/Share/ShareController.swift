import UIKit
import UniformTypeIdentifiers

final class ShareController: UIViewController {
    private var started = false
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !started else { return }; started = true
        let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        for type in [UTType.url.identifier,UTType.plainText.identifier] {
            guard let p = providers.first(where: { $0.hasItemConformingToTypeIdentifier(type) }) else { continue }
            p.loadItem(forTypeIdentifier:type,options:nil){ item,_ in
                let text = (item as? URL)?.absoluteString ?? (item as? String)
                DispatchQueue.main.async { self.confirm(text) }
            }
            return
        }
        confirm(nil)
    }
    private func confirm(_ text: String?) {
        let en = !(Locale.preferredLanguages.first ?? "en").hasPrefix("zh")
        guard let text, !text.isEmpty, text.unicodeScalars.count <= 5000 else {
            let alert = UIAlertController(title:en ? "Select up to 5000 characters" : "请选择不超过 5000 字的文本",message:nil,preferredStyle:.alert)
            alert.addAction(UIAlertAction(title:"OK",style:.default){ _ in self.done() })
            present(alert,animated:true); return
        }
        let prompt = UIAlertController(title:"AI Security Assistant",message:en ? "Keep this selection in a protected handoff until you open the app (valid for 10 minutes)?" : "暂存到受保护的分享区，打开主 App 导入（十分钟内有效）？",preferredStyle:.alert)
        prompt.addAction(UIAlertAction(title:en ? "Cancel" : "取消",style:.cancel){ _ in self.done() })
        prompt.addAction(UIAlertAction(title:en ? "Share" : "分享",style:.default){ _ in
            do {
                let draft = SharedDraft(text:text,expires:Date().addingTimeInterval(600))
                try SecureItems.put(JSONEncoder().encode(draft),"draft",shared:true)
                self.done()
            } catch { self.extensionContext?.cancelRequest(withError:error) }
        })
        present(prompt,animated:true)
    }
    private func done(){extensionContext?.completeRequest(returningItems:nil)}
}
