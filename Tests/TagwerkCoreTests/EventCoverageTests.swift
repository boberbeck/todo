import XCTest
@testable import TagwerkCore

final class EventCoverageTests: XCTestCase {
    private let base = Date(timeIntervalSince1970: 1_800_000_000)
    private func at(_ minutes: Double) -> Date { base.addingTimeInterval(minutes * 60) }

    func testSameTitleTrackedDuringEventCoversIt() {
        let event = CalendarEvent(id: "neu@1", title: "CoP: AI & Data Science", start: at(0), end: at(60), calendarID: "c", calendarTitle: "Kalender")
        let task = UUID()
        let other = UUID()
        let titles: [UUID: String] = [task: "cop:  AI & data science ", other: "Ingress prüfen"]
        let lookup: (UUID) -> String? = { titles[$0] }

        // Zeit genau im Termin, Aufgabe nicht über „Termin übernehmen“ entstanden
        XCTAssertTrue(EventCoverage.isCovered(event, entries: [TimeEntry(taskID: task, start: at(0), end: at(60))], taskTitle: lookup, now: at(120)))
        // Etwas später gestartet und noch laufend: deckt den Termin trotzdem ab
        XCTAssertTrue(EventCoverage.isCovered(event, entries: [TimeEntry(taskID: task, start: at(3))], taskTitle: lookup, now: at(50)))
        // Andere Aufgabe zur selben Zeit: der Termin bleibt
        XCTAssertFalse(EventCoverage.isCovered(event, entries: [TimeEntry(taskID: other, start: at(0), end: at(60))], taskTitle: lookup, now: at(120)))
        // Gleicher Titel, aber nur kurz am Rand: der Termin bleibt
        XCTAssertFalse(EventCoverage.isCovered(event, entries: [TimeEntry(taskID: task, start: at(-60), end: at(5))], taskTitle: lookup, now: at(120)))
        // Privater Termin ohne Titel wird nie verglichen
        var hidden = event
        hidden.showsTitle = false
        XCTAssertFalse(EventCoverage.isCovered(hidden, entries: [TimeEntry(taskID: task, start: at(0), end: at(60))], taskTitle: lookup, now: at(120)))
    }
}
