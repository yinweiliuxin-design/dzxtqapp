import UIKit
import WebKit

/// 个人信息保护提示, shown before anything loads from the network, with the same wording as the web page.
/// "不同意" offers basic mode (practice, tuning and recording on the phone, no sign-in, sync or community).
/// iOS apps may not quit themselves, so there is no "exit" button: basic mode is the way to decline.
final class PrivacyGateViewController: UIViewController, UITextViewDelegate {
    private let onDecision: (String) -> Void

    init(onDecision: @escaping (String) -> Void) {
        self.onDecision = onDecision
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .formSheet
        isModalInPresentation = true
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        let title = UILabel()
        title.text = "个人信息保护提示"
        title.font = .preferredFont(forTextStyle: .title2)
        title.adjustsFontForContentSizeCategory = true
        title.accessibilityTraits = .header

        let text = UITextView()
        text.isEditable = false
        text.isScrollEnabled = true
        text.backgroundColor = .clear
        text.delegate = self
        text.attributedText = body()
        text.adjustsFontForContentSizeCategory = true
        text.linkTextAttributes = [.foregroundColor: UIColor(red: 0.18, green: 0.35, blue: 0.55, alpha: 1)]

        let accept = UIButton(type: .system)
        accept.setTitle("同意", for: .normal)
        accept.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        accept.backgroundColor = UIColor(red: 0.18, green: 0.35, blue: 0.55, alpha: 1)
        accept.setTitleColor(.white, for: .normal)
        accept.layer.cornerRadius = 12
        accept.addTarget(self, action: #selector(acceptTapped), for: .touchUpInside)

        let decline = UIButton(type: .system)
        decline.setTitle("不同意", for: .normal)
        decline.titleLabel?.font = .preferredFont(forTextStyle: .body)
        decline.addTarget(self, action: #selector(declineTapped), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [title, text, accept, decline])
        stack.axis = .vertical
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 24),
            stack.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -24),
            stack.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -16),
            accept.heightAnchor.constraint(greaterThanOrEqualToConstant: 50),
            decline.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
        ])
    }

    private func body() -> NSAttributedString {
        let font = UIFont.preferredFont(forTextStyle: .body)
        let style = NSMutableParagraphStyle()
        style.lineSpacing = 4
        style.paragraphSpacing = 8
        let plain: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: UIColor.label, .paragraphStyle: style]
        let out = NSMutableAttributedString()
        func add(_ value: String) { out.append(NSAttributedString(string: value, attributes: plain)) }
        func link(_ id: String) {
            guard let page = ShellConfig.legal.first(where: { $0.id == id }), let url = URL(string: "silvio-legal:" + id) else { return }
            var attributes = plain
            attributes[.link] = url
            out.append(NSAttributedString(string: "《" + page.title + "》", attributes: attributes))
        }
        add("欢迎使用 " + ShellConfig.name + "。使用前请阅读")
        link("terms"); add("和"); link("privacy")
        add("，未满 14 周岁的用户还请和监护人一起阅读"); link("children"); add("。\n")
        for point in ShellConfig.consentPoints { add("•  " + point + "\n") }
        add("你可以随时在“设置 → 关于与协议”中查看这些文件或撤回同意。")
        return out
    }

    func textView(_ textView: UITextView, shouldInteractWith url: URL, in characterRange: NSRange, interaction: UITextItemInteraction) -> Bool {
        if url.scheme == "silvio-legal", let page = ShellConfig.legal.first(where: { "silvio-legal:" + $0.id == url.absoluteString }) {
            present(LegalViewController.wrapped(page), animated: true)
        }
        return false
    }

    @objc private func acceptTapped() { onDecision("accepted") }

    @objc private func declineTapped() {
        let privacy = ShellConfig.legal.first(where: { $0.id == "privacy" })?.title ?? "隐私政策"
        let choice = UIAlertController(
            title: "不同意也可以使用基本功能",
            message: "你仍然可以使用调音、练习、曲库、学习和录音等本机功能，这些功能不需要上传个人信息。\n\n登录、云同步和社区需要你同意《\(privacy)》后才能使用。之后可以在“设置 → 使用模式”中重新选择。",
            preferredStyle: .alert)
        choice.addAction(UIAlertAction(title: "同意并使用全部功能", style: .default) { [weak self] _ in self?.onDecision("accepted") })
        choice.addAction(UIAlertAction(title: "仅使用基本功能", style: .cancel) { [weak self] _ in self?.onDecision("declined") })
        present(choice, animated: true)
    }
}

/// One legal page from the app's own files, with JavaScript and network loads off, so it works before any
/// consent and offline. Links to the other legal pages work; web links open in Safari.
final class LegalViewController: UIViewController, WKNavigationDelegate {
    private let page: LegalPage
    private var folder: URL? { Bundle.main.url(forResource: "legal", withExtension: nil) }

    static func wrapped(_ page: LegalPage) -> UINavigationController {
        let navigation = UINavigationController(rootViewController: LegalViewController(page: page))
        navigation.modalPresentationStyle = .pageSheet
        return navigation
    }

    init(page: LegalPage) {
        self.page = page
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        title = page.title
        view.backgroundColor = .systemBackground
        navigationItem.rightBarButtonItem = UIBarButtonItem(title: "关闭", style: .done, target: self, action: #selector(close))
        let configuration = WKWebViewConfiguration()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        configuration.websiteDataStore = .nonPersistent()
        let web = WKWebView(frame: view.bounds, configuration: configuration)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        view.addSubview(web)
        if let folder = folder {
            let file = folder.appendingPathComponent(page.file)
            if ShellPolicy.isBundledLegal(file, folder: folder) { web.loadFileURL(file, allowingReadAccessTo: folder) }
        }
    }

    @objc private func close() { dismiss(animated: true) }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = navigationAction.request.url
        if let folder = folder, ShellPolicy.isBundledLegal(url, folder: folder) { decisionHandler(.allow); return }
        decisionHandler(.cancel)
        if ShellPolicy.isExternalHTTPS(url) || ShellPolicy.isTrusted(url), let url = url { UIApplication.shared.open(url) }
        else if navigationAction.navigationType == .linkActivated { close() }   // "返回应用" and other links leave the page.
    }
}
