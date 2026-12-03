// What the Mac tells Codehouse and what Codehouse may say back, kept apart from AppKit so it is tested as compiled
// (apps/host/test/mac-events-mac.test.ts, through test/events/main.swift). Owner, 25 Nov:
//   - a request's notification has Deny, and Allow once for a permission below High, from the Host's own say
//     (apps/host/src/notify-mac.ts); it never says what the request is, only how risky
//   - a folder from the Finder (its Services menu, a drop on the Dock icon, open -a Codehouse <folder>) opens the
//     start-session form with it filled in, as a folder opened from a terminal does on Windows (T-002)
//   - the screen locking, sleep, wake and power changes go to the Host as one line each (apps/host/src/presence-mac.ts)
import Foundation

/// What the Host's "attention" line says of a request: never the command, a path or the project. The one exception
/// (O34): a chat's offer to its code session carries a redacted summary (who offers it, to whom, its first line and
/// why), so it can be judged; it is still decided in the window.
struct RequestNotice: Equatable {
  let id: String
  let kind: String
  let band: String
  let allow: Bool
  var summary: String = ""

  static let allowCategory = "codehouse-request-allow"
  static let denyCategory = "codehouse-request-deny"
  static let denyAction = "deny"
  static let allowAction = "allow"

  /// From the line's fields, or nil when the id is not one the Host makes (letters, digits and dashes).
  static func from(_ j: [String: Any]) -> RequestNotice? {
    guard let id = j["id"] as? String, validId(id), let kind = j["kind"] as? String else { return nil }
    let band = j["band"] as? String ?? ""
    return RequestNotice(
      id: id, kind: kind, band: ["low", "moderate", "high", "severe"].contains(band) ? band : "",
      allow: j["allow"] as? Bool == true && kind == "permission",
      summary: kind == "permission" ? clean(j["summary"] as? String ?? "") : "")
  }

  /// One line of at most 200 characters, with no control characters.
  static func clean(_ s: String) -> String {
    let one = String(s.unicodeScalars.map { CharacterSet.controlCharacters.contains($0) ? " " : Character($0) }).trimmingCharacters(in: .whitespaces)
    return one.count > 200 ? String(one.prefix(197)) + "..." : one
  }

  static func validId(_ id: String) -> Bool {
    !id.isEmpty && id.count <= 64 && id.unicodeScalars.allSatisfy { CharacterSet.alphanumerics.contains($0) && $0.isASCII || $0 == "-" }
  }

  /// The notification's own id, so a decided request's is taken away.
  var identifier: String { "request-\(id)" }

  /// Deny and Allow once, Deny alone, or no buttons (a question or a plan needs reading in the window).
  var category: String? {
    guard kind == "permission" else { return nil }
    return allow ? Self.allowCategory : Self.denyCategory
  }

  var body: String {
    switch kind {
    case "question": return "Claude has a question for you"
    case "plan": return "A plan is waiting for your approval"
    default:
      if !summary.isEmpty { return summary }
      return band.isEmpty ? "Something needs your decision" : "A \(band) risk request needs your decision"
    }
  }

  /// What the page is told for a button: notify-deny:<id> or notify-allow:<id>; nil for anything else.
  func message(for action: String) -> String? {
    if action == Self.denyAction && category != nil { return "notify-deny:\(id)" }
    if action == Self.allowAction && category == Self.allowCategory { return "notify-allow:\(id)" }
    return nil
  }
}

enum FinderFolder {
  /// The first real folder among `paths`, as the page takes one: an absolute path of at most 1000 characters with no
  /// line break. Nil when there is none: a file cannot be a project.
  static func pick(_ paths: [String], isFolder: (String) -> Bool) -> String? {
    paths.first { p in
      p.hasPrefix("/") && p.count <= 1000 && !p.contains(where: { $0 == "\n" || $0 == "\r" }) && isFolder(p)
    }
  }

  static func isFolder(_ path: String) -> Bool {
    var dir: ObjCBool = false
    return FileManager.default.fileExists(atPath: path, isDirectory: &dir) && dir.boolValue
  }
}

/// E-041: the Dock icon's menu, from the page's "jumplist:" message (the same one Windows' jump list reads,
/// packaging/JumpList.cs): lines of kind, value and name, separated by tabs. A folder must be a full path that is a
/// folder; a profile an id of letters, digits, _ and -; a name 80 characters at most with no control characters. At
/// most eight of each. Nil when it is not the message.
enum DockMenu {
  struct Entry: Equatable {
    let kind: String
    let value: String
    let name: String
  }

  static func validId(_ id: String) -> Bool {
    !id.isEmpty && id.count <= 64 && id.unicodeScalars.allSatisfy { CharacterSet.alphanumerics.contains($0) && $0.isASCII || $0 == "_" || $0 == "-" }
  }

  /// Whether a menu action is one Codehouse knows: new, next, pause or profile:<id>.
  static func validAction(_ a: String) -> Bool {
    if a == "new" || a == "next" || a == "pause" { return true }
    return a.hasPrefix("profile:") && validId(String(a.dropFirst("profile:".count)))
  }

  static func parse(_ m: String, isFolder: (String) -> Bool) -> [Entry]? {
    guard m.hasPrefix("jumplist:"), m.count <= 64000 else { return nil }
    var out: [Entry] = []
    var folders = 0, profiles = 0
    for line in m.dropFirst("jumplist:".count).split(separator: "\n", omittingEmptySubsequences: true) {
      let p = line.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
      guard p.count == 3 else { continue }
      let name = p[2].trimmingCharacters(in: .whitespaces)
      guard !name.isEmpty, name.count <= 80, !name.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) }) else { continue }
      if p[0] == "folder", folders < 8, FinderFolder.pick([p[1]], isFolder: isFolder) != nil {
        out.append(Entry(kind: "folder", value: p[1], name: name))
        folders += 1
      } else if p[0] == "profile", profiles < 8, validId(p[1]) {
        out.append(Entry(kind: "profile", value: p[1], name: name))
        profiles += 1
      }
    }
    return out
  }
}

/// A line for the Host's input. Only these words: the Host ignores anything else.
enum MacSignal: String {
  case locked, unlocked, sleep, wake, power

  var line: String { "{\"event\":\"\(rawValue)\"}\n" }
}
