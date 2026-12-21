import XCTest
@testable import Silvio

/// The same rules as android-source/tests/NativePolicyTest.java.
final class ShellPolicyTests: XCTestCase {
    func testOnlyTheSiteOpensInsideTheApp() {
        let origin = "https://" + ShellConfig.host
        XCTAssertTrue(ShellPolicy.isTrusted(URL(string: origin + "/#account")))
        XCTAssertTrue(ShellPolicy.isTrusted(URL(string: origin + ":443/path")))
        XCTAssertTrue(ShellPolicy.isTrusted(ShellPolicy.startURL))
        for bad in ["http://" + ShellConfig.host, origin + ".evil.test", "https://evil@" + ShellConfig.host, origin + ":444",
                    "javascript:alert(1)", "file:///etc/hosts", "data:text/html,x", "silvio-legal:terms"] {
            XCTAssertFalse(ShellPolicy.isTrusted(URL(string: bad)), bad)
        }
        XCTAssertTrue(ShellPolicy.isExternalHTTPS(URL(string: "https://example.com/page")))
        XCTAssertFalse(ShellPolicy.isExternalHTTPS(URL(string: origin)))
        XCTAssertFalse(ShellPolicy.isExternalHTTPS(URL(string: "http://example.com")))
        XCTAssertFalse(ShellPolicy.isExternalHTTPS(URL(string: "https://user:pass@example.com")))
        XCTAssertTrue(ShellPolicy.isTrustedBlob(URL(string: "blob:" + origin + "/2c1f8a3e-0000-4000-8000-000000000000")))
        XCTAssertFalse(ShellPolicy.isTrustedBlob(URL(string: "blob:https://example.com/2c1f8a3e")))
    }

    func testLegalPagesComeFromTheAppFolderOnly() {
        let folder = URL(fileURLWithPath: "/app/Silvio.app/legal", isDirectory: true)
        XCTAssertTrue(ShellPolicy.isBundledLegal(folder.appendingPathComponent("privacy.html"), folder: folder))
        XCTAssertTrue(ShellPolicy.isBundledLegal(URL(string: folder.absoluteString + "privacy.html#rights"), folder: folder))
        XCTAssertFalse(ShellPolicy.isBundledLegal(folder.appendingPathComponent("../Info.plist"), folder: folder))
        XCTAssertFalse(ShellPolicy.isBundledLegal(folder.appendingPathComponent("sub/privacy.html"), folder: folder))
        XCTAssertFalse(ShellPolicy.isBundledLegal(folder.appendingPathComponent("privacy.js"), folder: folder))
        XCTAssertFalse(ShellPolicy.isBundledLegal(URL(string: "https://" + ShellConfig.host + "/legal/privacy.html"), folder: folder))
    }

    func testThePageLearnsTheAnswerFromTheUserAgent() {
        XCTAssertEqual(ShellPolicy.userAgentSuffix(edition: "cn", version: "0.29.9", consentVersion: "2026-12-21", decision: "accepted"),
                       "SilvioShell/cn-ios/0.29.9 SilvioConsent/2026-12-21/accepted")
        XCTAssertEqual(ShellPolicy.userAgentSuffix(edition: "cn", version: "0.29.9", consentVersion: "2026-12-21", decision: nil), "SilvioShell/cn-ios/0.29.9")
        XCTAssertFalse(ShellPolicy.userAgentSuffix(edition: "cn", version: "0.29.9", consentVersion: "2026-12-21", decision: "maybe").contains("SilvioConsent"))
        XCTAssertFalse(ShellPolicy.userAgentSuffix(edition: "cn", version: "0.29.9", consentVersion: "bad version/x", decision: "accepted").contains("SilvioConsent"))
        XCTAssertTrue(ShellPolicy.consentNeeded(storedVersion: nil, storedDecision: nil, currentVersion: "2026-12-21"))
        XCTAssertFalse(ShellPolicy.consentNeeded(storedVersion: "2026-12-21", storedDecision: "declined", currentVersion: "2026-12-21"))
        XCTAssertTrue(ShellPolicy.consentNeeded(storedVersion: "2026-01-01", storedDecision: "accepted", currentVersion: "2026-12-21"))
    }

    func testSavedFileNamesAreSafe() {
        XCTAssertFalse(ShellPolicy.fileName("../../录音\\secret.wav").contains("/"))
        XCTAssertFalse(ShellPolicy.fileName("...secret").hasPrefix("."))
        XCTAssertEqual(ShellPolicy.fileName(" "), "Silvio-export.bin")
        XCTAssertEqual(ShellPolicy.fileName(String(repeating: "a", count: 500)).count, 120)
        XCTAssertEqual(ShellPolicy.fileName("练习 2026-12-21.webm"), "练习 2026-12-21.webm")
    }
}
