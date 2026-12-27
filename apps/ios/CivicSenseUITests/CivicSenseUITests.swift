import XCTest

/// Runs against the in-app mock, so no server is needed.
final class CivicSenseUITests: XCTestCase {
    private var app: XCUIApplication!
    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-mock", "-onboarded", "NO", "-language", "en", "-appLock", "NO", "-AppleLanguages", "(en)"]
        app.launch()
    }
    private func signIn() {
        for _ in 0 ..< 3 { app.buttons["onboarding.next"].tap() }
        let email = app.textFields["Email"]
        XCTAssertTrue(email.waitForExistence(timeout: 5))
        email.tap()
        email.typeText("asha@demo.civicsense.example")
        app.secureTextFields["Password"].tap()
        app.secureTextFields["Password"].typeText("any-password-1")
        app.buttons["auth.submit"].tap()
        XCTAssertTrue(app.tabBars.buttons["Report"].waitForExistence(timeout: 5))
    }
    func testOnboardingSignInAndTabs() {
        signIn()
        XCTAssertTrue(app.staticTexts["Deep pothole near the bus stop"].waitForExistence(timeout: 5))
        for tab in ["Explore", "Report", "Activity", "Profile", "Home"] { app.tabBars.buttons[tab].tap() }
    }
    func testOpensAReportAndItsTimeline() {
        signIn()
        app.tabBars.buttons["Activity"].tap()
        let row = app.staticTexts["Three streetlights not working"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        row.tap()
        XCTAssertTrue(app.staticTexts["CS-2026-000002"].waitForExistence(timeout: 5))
    }
    func testWritingAReportReachesTheMap() {
        signIn()
        app.tabBars.buttons["Report"].tap()
        XCTAssertFalse(app.buttons["report.next"].isEnabled)
        let text = app.descendants(matching: .any)["report.text"].firstMatch
        text.tap()
        text.typeText("Deep pothole near the stop")
        app.buttons["report.next"].tap()
        XCTAssertTrue(app.buttons["Use my location"].waitForExistence(timeout: 5))
        XCTAssertFalse(app.buttons["report.analyze"].isEnabled)
    }
    func testAccessibilityAudit() throws {
        signIn()
        try app.performAccessibilityAudit(for: [.sufficientElementDescription, .trait])
    }
}
