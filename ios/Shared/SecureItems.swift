import Foundation
import Security

enum SecureItems {
    static func query(_ name: String, shared: Bool) -> [String: Any] {
        var q: [String: Any] = [kSecClass as String:kSecClassGenericPassword,
            kSecAttrService as String:shared ? "assistant.share.v1" : "assistant.private.v1",
            kSecAttrAccount as String:name]
        if shared { q[kSecAttrAccessGroup as String] = Bundle.main.object(forInfoDictionaryKey:"ShareKeychainGroup") as? String }
        return q
    }
    static func check(_ status: OSStatus) throws {
        if status != errSecSuccess { throw NSError(domain:NSOSStatusErrorDomain,code:Int(status)) }
    }
    static func put(_ data: Data, _ name: String, shared: Bool = false) throws {
        var q = query(name,shared:shared)
        let attrs: [String: Any] = [kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(q as CFDictionary,attrs as CFDictionary)
        if status == errSecItemNotFound {
            q.merge(attrs){_, new in new}
            try check(SecItemAdd(q as CFDictionary,nil))
        } else { try check(status) }
    }
    static func get(_ name: String, shared: Bool = false) throws -> Data? {
        var q = query(name,shared:shared)
        q[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary,&result)
        if status == errSecItemNotFound { return nil }
        try check(status)
        return result as? Data
    }
    static func remove(_ name: String, shared: Bool = false) throws {
        let status = SecItemDelete(query(name,shared:shared) as CFDictionary)
        if status != errSecItemNotFound { try check(status) }
    }
}
struct SharedDraft: Codable {
    let text: String
    let expires: Date
}

