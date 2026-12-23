import UIKit
import WebKit

/// The web app in a WKWebView.
/// - Nothing is loaded until the person has answered the privacy dialog (PrivacyGateViewController).
/// - Only the site's own domain opens inside the app; other https links open in Safari.
/// - Files the page saves (recordings, exports) go through the system "Save to Files" sheet.
/// - Camera and microphone are given to the site's own pages only; the page explains why before it asks.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, UIDocumentPickerDelegate {
    private enum Keys {
        static let version = "silvio.consentVersion"
        static let decision = "silvio.consentDecision"
        static let answeredAt = "silvio.consentAt"
    }
    private static let background = UIColor(red: 0.957, green: 0.969, blue: 0.984, alpha: 1)

    private var webView: WKWebView?
    private let content = UIView()
    private let progress = UIProgressView(progressViewStyle: .bar)
    private let errorPanel = UIView()
    private var progressObserver: NSKeyValueObservation?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var exported: URL?
    private var gateShown = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Self.background
        buildLayout()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard webView == nil, !gateShown else { return }
        let defaults = UserDefaults.standard
        if ShellPolicy.consentNeeded(storedVersion: defaults.string(forKey: Keys.version), storedDecision: defaults.string(forKey: Keys.decision), currentVersion: ShellConfig.consentVersion) {
            gateShown = true
            let gate = PrivacyGateViewController { [weak self] decision in
                self?.record(decision)
                self?.dismiss(animated: true) { self?.startWeb() }
            }
            present(gate, animated: true)
        } else {
            startWeb()
        }
    }

    private func record(_ decision: String) {
        let defaults = UserDefaults.standard
        defaults.set(ShellConfig.consentVersion, forKey: Keys.version)
        defaults.set(decision, forKey: Keys.decision)
        defaults.set(Date().timeIntervalSince1970, forKey: Keys.answeredAt)
    }

    // MARK: - Layout

    private func buildLayout() {
        let bar = UIView()
        let title = UILabel()
        title.text = ShellConfig.name
        title.font = .preferredFont(forTextStyle: .footnote)
        title.textColor = .secondaryLabel
        let menu = UIButton(type: .system)
        menu.setTitle("•••", for: .normal)
        menu.titleLabel?.font = .systemFont(ofSize: 20, weight: .semibold)
        menu.accessibilityLabel = "应用菜单"
        menu.menu = appMenu()
        menu.showsMenuAsPrimaryAction = true

        for item in [bar, title, menu, progress, content] as [UIView] { item.translatesAutoresizingMaskIntoConstraints = false }
        view.addSubview(bar); bar.addSubview(title); bar.addSubview(menu)
        view.addSubview(progress); view.addSubview(content)
        progress.isHidden = true
        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            bar.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            bar.heightAnchor.constraint(equalToConstant: 40),
            title.leadingAnchor.constraint(equalTo: bar.leadingAnchor, constant: 16),
            title.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
            menu.trailingAnchor.constraint(equalTo: bar.trailingAnchor, constant: -8),
            menu.centerYAnchor.constraint(equalTo: bar.centerYAnchor),
            menu.widthAnchor.constraint(greaterThanOrEqualToConstant: 44),
            menu.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            progress.topAnchor.constraint(equalTo: bar.bottomAnchor),
            progress.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progress.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            content.topAnchor.constraint(equalTo: progress.bottomAnchor),
            content.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            content.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            content.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        let message = UILabel()
        message.text = "页面暂时无法打开\n\n首次使用需要连接网络。请检查网络后重试。"
        message.numberOfLines = 0
        message.textAlignment = .center
        message.textColor = .secondaryLabel
        let retry = UIButton(type: .system)
        retry.setTitle("重新加载", for: .normal)
        retry.addTarget(self, action: #selector(reload), for: .touchUpInside)
        let stack = UIStackView(arrangedSubviews: [message, retry])
        stack.axis = .vertical
        stack.spacing = 16
        stack.alignment = .center
        stack.translatesAutoresizingMaskIntoConstraints = false
        errorPanel.backgroundColor = Self.background
        errorPanel.translatesAutoresizingMaskIntoConstraints = false
        errorPanel.isHidden = true
        errorPanel.addSubview(stack)
        content.addSubview(errorPanel)
        NSLayoutConstraint.activate([
            errorPanel.topAnchor.constraint(equalTo: content.topAnchor),
            errorPanel.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            errorPanel.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            errorPanel.bottomAnchor.constraint(equalTo: content.bottomAnchor),
            stack.centerYAnchor.constraint(equalTo: errorPanel.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: errorPanel.leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: errorPanel.trailingAnchor, constant: -32),
        ])
    }

    private func appMenu() -> UIMenu {
        let legal = ShellConfig.legal.map { page in
            UIAction(title: page.title) { [weak self] _ in self?.present(LegalViewController.wrapped(page), animated: true) }
        }
        return UIMenu(children: [
            UIAction(title: "重新加载", image: UIImage(systemName: "arrow.clockwise")) { [weak self] _ in self?.reload() },
            UIAction(title: "在 Safari 中打开", image: UIImage(systemName: "safari")) { [weak self] _ in
                UIApplication.shared.open(self?.webView?.url.flatMap { ShellPolicy.isTrusted($0) ? $0 : nil } ?? ShellPolicy.startURL)
            },
            UIMenu(title: "协议与隐私", image: UIImage(systemName: "doc.text"), children: legal),
            UIAction(title: "应用权限设置", image: UIImage(systemName: "gearshape")) { _ in
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            },
            UIAction(title: "关于", image: UIImage(systemName: "info.circle")) { [weak self] _ in
                let about = UIAlertController(title: "关于 " + ShellConfig.name, message: ShellConfig.aboutText, preferredStyle: .alert)
                about.addAction(UIAlertAction(title: "知道了", style: .default))
                self?.present(about, animated: true)
            },
        ])
    }

    // MARK: - Web view

    private func startWeb() {
        guard webView == nil else { return }
        let configuration = WKWebViewConfiguration()
        // The site is the app-bound domain (Info.plist WKAppBoundDomains): its service worker runs, nothing else loads.
        configuration.limitsNavigationsToAppBoundDomains = true
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.applicationNameForUserAgent = "Mobile/15E148 " + ShellPolicy.userAgentSuffix(
            edition: ShellConfig.edition, version: ShellConfig.version,
            consentVersion: ShellConfig.consentVersion, decision: UserDefaults.standard.string(forKey: Keys.decision))
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = Self.background
        if #available(iOS 16.4, *) { web.isInspectable = false }
        web.translatesAutoresizingMaskIntoConstraints = false
        content.insertSubview(web, belowSubview: errorPanel)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: content.topAnchor),
            web.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: content.bottomAnchor),
        ])
        progressObserver = web.observe(\.estimatedProgress, options: [.new]) { [weak self] web, _ in
            self?.progress.progress = Float(web.estimatedProgress)
            self?.progress.isHidden = web.estimatedProgress >= 1
        }
        webView = web
        web.load(URLRequest(url: ShellPolicy.startURL))
    }

    @objc private func reload() {
        errorPanel.isHidden = true
        guard let web = webView else { startWeb(); return }
        if let url = web.url, ShellPolicy.isTrusted(url) { web.reload() } else { web.load(URLRequest(url: ShellPolicy.startURL)) }
    }

    private func showError() {
        progress.isHidden = true
        errorPanel.isHidden = false
        content.bringSubviewToFront(errorPanel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, preferences: WKWebpagePreferences, decisionHandler: @escaping (WKNavigationActionPolicy, WKWebpagePreferences) -> Void) {
        let url = navigationAction.request.url
        if navigationAction.shouldPerformDownload, ShellPolicy.isTrusted(url) || ShellPolicy.isTrustedBlob(url) {
            decisionHandler(.download, preferences); return
        }
        // Links that ask for a new window (target="_blank", window.open) open here or in Safari.
        if navigationAction.targetFrame == nil {
            if ShellPolicy.isTrusted(url), let url = url { webView.load(URLRequest(url: url)) }
            else if ShellPolicy.isExternalHTTPS(url), let url = url { UIApplication.shared.open(url) }
            decisionHandler(.cancel, preferences); return
        }
        if ShellPolicy.isTrusted(url) || ShellPolicy.isTrustedBlob(url) || (url?.scheme == "about" && navigationAction.targetFrame?.isMainFrame == false) {
            decisionHandler(.allow, preferences); return
        }
        if navigationAction.targetFrame?.isMainFrame == true, ShellPolicy.isExternalHTTPS(url), let url = url {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel, preferences)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if let http = navigationResponse.response as? HTTPURLResponse,
           let disposition = http.value(forHTTPHeaderField: "Content-Disposition"), disposition.lowercased().hasPrefix("attachment") {
            decisionHandler(.download); return
        }
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { errorPanel.isHidden = true }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { progress.isHidden = true }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    private func failed(_ error: Error) {
        let error = error as NSError
        // Cancelled loads and loads turned into downloads are not failures.
        if error.code == NSURLErrorCancelled || (error.domain == "WebKitErrorDomain" && error.code == 102) { return }
        showError()
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }

    // MARK: - Camera, microphone and dialogs

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let ownSite = origin.protocol == "https" && origin.host.lowercased() == ShellConfig.host && (origin.port == 0 || origin.port == 443)
        // The page has already explained why (editions/cn/edition.js); iOS still asks the first time.
        decisionHandler(ownSite && frame.isMainFrame ? .grant : .deny)
    }

    private func presentPanel(_ alert: UIAlertController, frame: WKFrameInfo, otherwise: @escaping () -> Void) {
        guard ShellPolicy.isTrusted(frame.request.url) || frame.securityOrigin.host.lowercased() == ShellConfig.host,
              presentedViewController == nil, viewIfLoaded?.window != nil else { otherwise(); return }
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default) { _ in completionHandler() })
        presentPanel(alert, frame: frame) { completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in completionHandler(true) })
        presentPanel(alert, frame: frame) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { [weak alert] _ in completionHandler(alert?.textFields?.first?.text) })
        presentPanel(alert, frame: frame) { completionHandler(nil) }
    }

    // MARK: - Saving files

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        if response.expectedContentLength > ShellPolicy.maxDownloadBytes {
            completionHandler(nil); notify("文件超过 100 MB，无法保存。"); return
        }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("exports", isDirectory: true).appendingPathComponent(UUID().uuidString, isDirectory: true)
        do { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) } catch { completionHandler(nil); notify("无法准备保存位置，请重试。"); return }
        let destination = folder.appendingPathComponent(ShellPolicy.fileName(suggestedFilename))
        downloads[ObjectIdentifier(download)] = destination
        completionHandler(destination)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        picker.delegate = self
        exported = file
        if presentedViewController == nil { present(picker, animated: true) } else { cleanUpExport() }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if let file = downloads.removeValue(forKey: ObjectIdentifier(download)) { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        notify("保存失败，请检查可用空间后重试。")
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { cleanUpExport(); notify("文件已保存。") }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { cleanUpExport() }
    private func cleanUpExport() {
        if let file = exported { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        exported = nil
    }

    private func notify(_ message: String) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default))
        if presentedViewController == nil { present(alert, animated: true) }
    }
}
