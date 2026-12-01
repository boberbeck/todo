import XCTest
@testable import TagwerkCore

final class MicrosoftGraphTests: XCTestCase {
    private let config = GraphConfig(tenant: " firma.onmicrosoft.com ", clientID: "1111-2222")

    func testAuthorizeURLUsesPKCEAndMinimalScopes() throws {
        let url = try XCTUnwrap(MicrosoftGraph.authorizeURL(config: config, state: "s1", codeChallenge: "abc_-"))
        XCTAssertEqual(url.host, "login.microsoftonline.com")
        XCTAssertEqual(url.path, "/firma.onmicrosoft.com/oauth2/v2.0/authorize")
        let items = Dictionary(uniqueKeysWithValues: (URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []).map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(items["client_id"], "1111-2222")
        XCTAssertEqual(items["redirect_uri"], "tagwerk://auth")
        XCTAssertEqual(items["code_challenge_method"], "S256")
        XCTAssertEqual(items["code_challenge"], "abc_-")
        XCTAssertEqual(items["state"], "s1")
        XCTAssertEqual(items["scope"], "offline_access User.Read Mail.ReadBasic Calendars.ReadBasic")
        XCTAssertFalse(MicrosoftGraph.scopes.contains("Mail.Send"), "nur lesen")
        XCTAssertFalse(GraphConfig(tenant: "x", clientID: " ").isComplete)
    }

    func testTokenRequestsAndParsing() throws {
        let request = MicrosoftGraph.tokenRequest(config: config, code: "c+d", verifier: "v")
        XCTAssertEqual(request.httpMethod, "POST")
        XCTAssertEqual(request.url?.absoluteString, "https://login.microsoftonline.com/firma.onmicrosoft.com/oauth2/v2.0/token")
        let body = String(decoding: request.httpBody ?? Data(), as: UTF8.self)
        XCTAssertTrue(body.contains("grant_type=authorization_code"))
        XCTAssertTrue(body.contains("code=c%2Bd"), body)
        XCTAssertTrue(body.contains("redirect_uri=tagwerk%3A%2F%2Fauth"), body)
        XCTAssertTrue(body.contains("code_verifier=v"))
        let refresh = String(decoding: MicrosoftGraph.refreshRequest(config: config, refreshToken: "r").httpBody ?? Data(), as: UTF8.self)
        XCTAssertTrue(refresh.contains("grant_type=refresh_token") && refresh.contains("refresh_token=r"))

        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let tokens = try MicrosoftGraph.parseTokens(Data(#"{"access_token":"A","refresh_token":"R","expires_in":3600}"#.utf8), now: now)
        XCTAssertEqual(tokens.accessToken, "A")
        XCTAssertEqual(tokens.refreshToken, "R")
        XCTAssertEqual(tokens.expiresAt, now.addingTimeInterval(3480), "zwei Minuten Puffer")
        let denied = #"{"error":"invalid_grant","error_description":"AADSTS65001: The user or administrator has not consented.\r\nTrace ID: x"}"#
        XCTAssertThrowsError(try MicrosoftGraph.parseTokens(Data(denied.utf8), now: now)) { error in
            XCTAssertEqual((error as? GraphError)?.description, "AADSTS65001: The user or administrator has not consented.")
        }
    }

    func testFlaggedMailsBecomeInboxTasksOnce() throws {
        let request = MicrosoftGraph.flaggedMailRequest(token: "T")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer T")
        let query = URLComponents(url: try XCTUnwrap(request.url), resolvingAgainstBaseURL: false)?.queryItems ?? []
        XCTAssertEqual(query.first { $0.name == "$filter" }?.value, "flag/flagStatus eq 'flagged'")

        let json = """
        {"value":[
          {"id":"m1","subject":"=?iso-8859-2?Q?Angebot_f=FCr_Q1?=","from":{"emailAddress":{"name":"Max Muster","address":"max@example.com"}},
           "receivedDateTime":"2026-11-30T08:15:00Z","webLink":"https://outlook.office365.com/owa/?ItemID=m1","flag":{"flagStatus":"flagged"}},
          {"id":"m2","subject":"","from":{"emailAddress":{"address":"noreply@example.com"}},"receivedDateTime":"2026-12-01T07:00:00Z","flag":{"flagStatus":"flagged"}},
          {"id":"m3","subject":"Erledigt","flag":{"flagStatus":"complete"}}
        ]}
        """
        let messages = try MicrosoftGraph.parseMessages(Data(json.utf8))
        XCTAssertEqual(messages.count, 3)
        XCTAssertEqual(messages[0].fromName, "Max Muster")
        XCTAssertFalse(messages[2].isFlagged)

        let existing = [TaskItem(title: "schon da", source: .mail, externalID: "m9")]
        let tasks = MailImport.newTasks(from: messages, existing: existing, alreadyImported: [], now: Date())
        XCTAssertEqual(tasks.map(\.externalID), ["m2", "m1"], "neueste zuerst, erledigte nicht")
        XCTAssertEqual(tasks[1].title, "Angebot für Q1")
        XCTAssertEqual(tasks[1].notes, "Von: Max Muster")
        XCTAssertEqual(tasks[1].externalURL, "https://outlook.office365.com/owa/?ItemID=m1")
        XCTAssertEqual(tasks[1].source, .mail)
        XCTAssertNil(tasks[1].plannedDate, "landet im Eingang")
        XCTAssertEqual(tasks[0].title, "Mail ohne Betreff")
        XCTAssertEqual(tasks[0].notes, "Von: noreply@example.com")

        // einmal übernommen: nicht noch einmal, auch wenn die Aufgabe gelöscht wurde
        XCTAssertTrue(MailImport.newTasks(from: messages, existing: tasks, alreadyImported: [], now: Date()).isEmpty)
        XCTAssertTrue(MailImport.newTasks(from: messages, existing: [], alreadyImported: ["m1", "m2"], now: Date()).isEmpty)
    }

    func testCalendarViewEvents() throws {
        let start = Date(timeIntervalSince1970: 1_800_000_000)
        let request = MicrosoftGraph.calendarViewRequest(token: "T", start: start, end: start.addingTimeInterval(86400))
        XCTAssertEqual(request.value(forHTTPHeaderField: "Prefer"), "outlook.timezone=\"UTC\"")
        XCTAssertTrue(request.url?.absoluteString.contains("/me/calendarView?") == true)
        let json = """
        {"value":[
          {"id":"e1","subject":"CIS Weekly","start":{"dateTime":"2026-12-01T10:00:00.0000000","timeZone":"UTC"},
           "end":{"dateTime":"2026-12-01T11:00:00.0000000","timeZone":"UTC"},"isAllDay":false,"sensitivity":"normal"},
          {"id":"e2","subject":"Arzt","start":{"dateTime":"2026-12-01T14:00:00.0000000"},"end":{"dateTime":"2026-12-01T15:00:00.0000000"},"sensitivity":"private"},
          {"id":"e3","subject":"Abgesagt","isCancelled":true,"start":{"dateTime":"2026-12-01T16:00:00"},"end":{"dateTime":"2026-12-01T17:00:00"}}
        ]}
        """
        let events = try MicrosoftGraph.parseEvents(Data(json.utf8))
        XCTAssertEqual(events.map(\.title), ["CIS Weekly", "Arzt"], "abgesagte fallen weg")
        XCTAssertEqual(events[0].id, "outlook:e1")
        XCTAssertEqual(events[0].start, MicrosoftGraph.parseISO("2026-12-01T10:00:00Z"))
        XCTAssertEqual(events[0].end.timeIntervalSince(events[0].start), 3600)
        XCTAssertTrue(events[0].showsTitle)
        XCTAssertFalse(events[1].showsTitle, "private Termine nur als belegt")
        XCTAssertThrowsError(try MicrosoftGraph.parseEvents(Data(#"{"error":{"code":"ErrorAccessDenied","message":"Access is denied."}}"#.utf8))) { error in
            XCTAssertEqual((error as? GraphError)?.description, "ErrorAccessDenied: Access is denied.")
        }
    }
}
