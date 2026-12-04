import XCTest
@testable import TagwerkCore

final class SpotifyLinkTests: XCTestCase {
    func testLinksBecomeURIs() {
        XCTAssertEqual(SpotifyLink.uri(from: "https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6?si=abc123"), "spotify:playlist:37i9dQZF1DX8NTLI2TtZa6")
        XCTAssertEqual(SpotifyLink.uri(from: "open.spotify.com/intl-de/album/4aawyAB9vmqN3uQ7FjRGTy"), "spotify:album:4aawyAB9vmqN3uQ7FjRGTy")
        XCTAssertEqual(SpotifyLink.uri(from: "  spotify:playlist:37i9dQZF1DX8NTLI2TtZa6 "), "spotify:playlist:37i9dQZF1DX8NTLI2TtZa6")
        XCTAssertEqual(SpotifyLink.uri(from: "spotify:user:someone:playlist:37i9dQZF1DX8NTLI2TtZa6"), "spotify:playlist:37i9dQZF1DX8NTLI2TtZa6")
        XCTAssertNil(SpotifyLink.uri(from: "https://www.youtube.com/watch?v=abc"))
        XCTAssertNil(SpotifyLink.uri(from: "https://open.spotify.com/"))
        XCTAssertNil(SpotifyLink.uri(from: ""))
        XCTAssertEqual(SpotifyLink.kindLabel(of: "spotify:show:xyz"), "Podcast")
    }
}
