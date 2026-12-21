import Foundation

struct LegalPage {
    let id: String
    let title: String
    let file: String
}

/// Platform-independent rules, the same as the Android app's NativePolicy: the site's own host only,
/// the legal pages packed in the app, and the marker the page reads to know it runs in the app.
enum ShellPolicy {
    static let maxDownloadBytes: Int64 = 100 * 1024 * 1024

    static var origin: String { "https://" + ShellConfig.host }
    static var startURL: URL { URL(string: origin + ShellConfig.startPath)! }

    /// https on the site's own host, default port, no user name or password in the address.
    static func isTrusted(_ url: URL?) -> Bool {
        guard let url = url, url.scheme?.lowercased() == "https", let host = url.host?.lowercased() else { return false }
        return host == ShellConfig.host && url.user == nil && url.password == nil && (url.port == nil || url.port == 443)
    }

    /// Any other https address: opened in Safari, never inside the app.
    static func isExternalHTTPS(_ url: URL?) -> Bool {
        guard let url = url, url.scheme?.lowercased() == "https", url.host != nil else { return false }
        return url.user == nil && url.password == nil && (url.port == nil || url.port == 443) && !isTrusted(url)
    }

    /// blob: addresses made by the site's own pages (used for saving recordings and exports).
    static func isTrustedBlob(_ url: URL?) -> Bool {
        guard let url = url, url.scheme?.lowercased() == "blob" else { return false }
        let inner = String(url.absoluteString.dropFirst("blob:".count))
        return isTrusted(URL(string: inner))
    }

    /// Only name.html files directly inside the app's legal folder.
    static func isBundledLegal(_ url: URL?, folder: URL) -> Bool {
        guard let url = url, url.isFileURL else { return false }
        let name = url.lastPathComponent
        return url.deletingLastPathComponent().standardizedFileURL.path == folder.standardizedFileURL.path
            && name.range(of: "^[a-z0-9-]{1,40}\\.html$", options: .regularExpression) != nil
    }

    /// Added to the system user agent. The page (editions/cn/edition.js) reads it and does not ask for consent again.
    static func userAgentSuffix(edition: String, version: String, consentVersion: String, decision: String?) -> String {
        var suffix = "SilvioShell/\(edition)-ios/\(version)"
        if let decision = decision, decision == "accepted" || decision == "declined",
           consentVersion.range(of: "^[0-9A-Za-z.-]{1,32}$", options: .regularExpression) != nil {
            suffix += " SilvioConsent/\(consentVersion)/\(decision)"
        }
        return suffix
    }

    /// The privacy dialog shows until there is an answer to the current policy version.
    static func consentNeeded(storedVersion: String?, storedDecision: String?, currentVersion: String) -> Bool {
        !(storedVersion == currentVersion && (storedDecision == "accepted" || storedDecision == "declined"))
    }

    /// A file name that is safe to save: no folders, no control characters, no leading dots, at most 120 characters.
    static func fileName(_ value: String?) -> String {
        let unsafe = CharacterSet(charactersIn: "/\\:*?\"<>|").union(.controlCharacters)
        var name = (value ?? "").components(separatedBy: unsafe).joined(separator: "_").trimmingCharacters(in: .whitespaces)
        while name.hasPrefix(".") { name.removeFirst() }
        if name.count > 120 { name = String(name.prefix(120)) }
        return name.isEmpty ? "Silvio-export.bin" : name
    }
}
