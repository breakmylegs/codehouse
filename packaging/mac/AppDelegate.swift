// Codehouse on a Mac: the app that holds the window, the menu bar icon and the Host. The Mac counterpart of
// packaging/CodehouseApp.cs. Closing the window keeps Codehouse running, so a request that needs you still reaches you
// (the Dock icon bounces and a notification says so, never what the request is). Quit stops the Host and the Approver.
import AppKit
import IOKit.ps
import IOKit.pwr_mgt
import ServiceManagement
import UserNotifications

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate, UNUserNotificationCenterDelegate {
  private let check: Bool
  private let version: String
  private var main: MainWindow!
  private var host: HostProcess?
  private var status: NSStatusItem?
  private var url: String?
  private var quitting = false
  private var awake: IOPMAssertionID = 0
  private var log: [String] = []
  private var startedAt = Date()
  private var stage = "Starting Codehouse"
  private var stageSince = Date()
  private var clock: Timer?
  private var quick: QuickPanel?
  private var notch: NotchWing?
  private var notchItem: NSMenuItem?
  private var quickItem: NSMenuItem?
  private let hotkey = GlobalHotkey()
  private var popouts: [String: PopoutWindow] = [:]
  /// The requests that have a notification now, by the notification's id.
  private var noticeIds = Set<String>()
  /// The main page listens (it said shell-ready), so a folder from the Finder can be passed on.
  private var pageReady = false
  private var folderWaiting: String?
  /// E-041: the Dock icon's menu, as the page last sent it (recent folders and launch profiles).
  private var dockEntries: [DockMenu.Entry] = []
  /// The exit code for --check.
  private(set) var exitCode: Int32 = 0

  init(check: Bool) {
    self.check = check
    version = Bundle.main.object(forInfoDictionaryKey: "CodehouseVersion") as? String ?? "0.0.0-mac"
  }

  // MARK: starting

  func applicationDidFinishLaunching(_ notification: Notification) {
    main = MainWindow(check: check)
    main.onLoaded = { [weak self] ok, detail in self?.pageLoaded(ok, detail) }
    main.onMessage = { [weak self] m in self?.pageSaid(m) }
    GlobalHotkey.onPress = { [weak self] in self?.openQuick() }
    if check {
      say("Codehouse \(version) check")
      DispatchQueue.main.asyncAfter(deadline: .now() + 240) { [weak self] in
        self?.finish(1, "Check failed: it did not finish in 4 minutes.")
      }
    } else {
      buildMenu()
      buildStatusItem()
      main.window.makeKeyAndOrderFront(nil)
      NSApp.activate(ignoringOtherApps: true)
      if Bundle.main.bundleIdentifier != nil {
        UNUserNotificationCenter.current().delegate = self
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        registerNoticeButtons()
      }
      watchPresence()
      // The Finder's "New Codehouse Session Here" (Info.plist's NSServices), registered again in case it is new.
      NSApp.servicesProvider = self
      NSUpdateDynamicServices()
      clock = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.showStage() }
    }
    startHost()
  }

  private func startHost() {
    startedAt = Date()
    log.removeAll()
    step("Reading your PATH")
    DispatchQueue.global().async { [self] in
      let path = ShellPath.read()
      let developerDir = DeveloperTools.fallback()
      DispatchQueue.main.async { [self] in
        if let developerDir {
          remember("[mac] Xcode's licence has not been accepted, so git and the other developer tools use \(developerDir)")
        }
        let h = HostProcess(version: version, path: path, developerDir: developerDir)
        h.onEvent = { [weak self] e in self?.hostSaid(e) }
        h.onLog = { [weak self] line in self?.remember(line) }
        h.onExit = { [weak self] code in self?.hostExited(code) }
        host = h
        step("Loading Codehouse's code")
        do { try h.start() } catch { fail("Could not start the Host: \(error)") }
      }
    }
  }

  private func hostSaid(_ e: HostEvent) {
    switch e {
    case .ready(let u):
      url = u
      step("Opening the window")
      say("Ready: \(HostClient.parts(u)?.base ?? "")")
      if check {
        HostClient.check(u) { [self] ok, message in
          if !ok { return finish(1, "Check failed: \(message).") }
          say("Host check passed: \(message).")
          main.open(u)
        }
      } else {
        main.open(u)
      }
    case .attention(let notice): attention(notice)
    case .settled(let id): settle(id)
    case .restart: restart("Starting again")
    case .progress(let text): step(text)
    case .awake(let on, let screen): keepAwake(on, screen: screen)
    case .applyUpdate(let updater, let plan): startUpdater(updater, plan)
    case .other(let line): remember(line)
    }
  }

  private func pageLoaded(_ ok: Bool, _ detail: String) {
    if check {
      say("Window page: \(detail)")
      guard ok else {
        return finish(
          1,
          "Check failed: the window did not show the interface, the page was not ready for the Mac's sidebar material, its toolbar under the title bar did not work, or its bridge to the page answered something other than Codehouse's own page.")
      }
      return checkNotch { [self] notchOk in
        finish(
          notchOk ? 0 : 1,
          notchOk
            ? "Check passed: the window loaded the interface from the packaged Host, and the wing beside the notch loaded its page."
            : "Check failed: the wing beside the notch did not load its page, or showed with nothing waiting.")
      }
    }
    clock?.invalidate()
    clock = nil
    guard ok else { return }
    sayIfRestarted()
    prepareQuick()
    prepareNotch()
  }

  // MARK: what waits on you, beside the notch (owner, 14 Nov)

  private static let notchKey = "Codehouse shows requests beside the notch"
  private var notchOn: Bool { UserDefaults.standard.object(forKey: Self.notchKey) as? Bool ?? true }

  private func prepareNotch() {
    guard let url, notchOn else { return }
    let n = notch ?? NotchWing()
    n.onOpen = { [weak self] id in
      self?.showWindow()
      self?.main.tell("open-request:\(id)")
    }
    notch = n
    n.prepare(url)
  }

  @objc private func toggleNotch() {
    UserDefaults.standard.set(!notchOn, forKey: Self.notchKey)
    if notchOn { prepareNotch() } else { notch?.putAway() }
  }

  /// --check: the wing loads its page, and with nothing waiting it says to hide.
  private func checkNotch(done: @escaping (Bool) -> Void) {
    guard let url else { return done(false) }
    let n = NotchWing()
    notch = n
    var answered = false
    n.onSaid = { [self] m in
      guard !answered, m.hasPrefix("notch") else { return }
      answered = true
      say("Notch wing: said \(m)")
      done(m == "notch:hide")
    }
    n.prepare(url)
    DispatchQueue.main.asyncAfter(deadline: .now() + 20) {
      guard !answered else { return }
      answered = true
      done(false)
    }
  }

  // MARK: what the page asks of the window

  private func pageSaid(_ m: String) {
    if m == "attention" {
      attention(nil)
    } else if m == "shell-ready" {
      pageReady = true
      passFolderOn()
    } else if m.hasPrefix("notify-open:") {
      // A request the notification's button could not answer: the window, on it.
      let id = String(m.dropFirst("notify-open:".count))
      if RequestNotice.validId(id) { openRequest(id) }
    } else if m == "voice" {
      // The Mac's own dictation, in the box that has the focus (the page focuses the prompt box first), as Win+H
      // does on Windows. macOS types the words; Codehouse hears nothing.
      NSApp.perform(Selector(("startDictation:")), with: nil)
    } else if m.hasPrefix("jumplist:") {
      if let list = DockMenu.parse(m, isFolder: FinderFolder.isFolder) { dockEntries = list }
    } else if m.hasPrefix("hotkey:") {
      setHotkey(String(m.dropFirst("hotkey:".count)))
    } else if m.hasPrefix("popout:") {
      popOut(String(m.dropFirst("popout:".count)))
    } else if m == "drag-window" {
      main.dragWindow(posting: main.checkDrag ?? [])
    } else if m == "zoom-window" {
      main.titleDoubleClick()
    } else if m == "theme:dark" || m == "theme:light" {
      // The page's theme can differ from the Mac's (Settings, Appearance): the windows' own chrome follows the page.
      let look = NSAppearance(named: m == "theme:dark" ? .darkAqua : .aqua)
      for w in [main.window] + popouts.values.map(\.window) + [quick?.window].compactMap({ $0 }) { w.appearance = look }
    }
  }

  // MARK: a session in its own window (B16)

  /// Opens a session in a window of its own, or brings its window forward if it has one. Only a session id becomes
  /// part of the address. When the window closes, the main window is told, and shows the session again.
  private func popOut(_ session: String) {
    guard let url, PopoutWindow.isSessionId(session) else { return }
    if let open = popouts[session] {
      open.window.makeKeyAndOrderFront(nil)
      return
    }
    let w = PopoutWindow(session: session)
    popouts[session] = w
    w.onClose = { [weak self] in
      self?.popouts.removeValue(forKey: session)
      self?.main.tell("popin:\(session)")
    }
    w.open(url)
  }

  // MARK: the quick prompt (W1-15)

  private func prepareQuick() {
    guard let url else { return }
    let q = quick ?? QuickPanel()
    q.onSent = { [weak self] sent in
      // What the quick prompt sent: the main window on that session, with your words in it.
      self?.showWindow()
      self?.main.tell("open-session:\(sent)")
    }
    quick = q
    q.prepare(url)
  }

  /// The shortcut or the menu bar: the quick prompt over what you are doing, or the window if it is not ready yet.
  @objc private func openQuick() {
    if let quick, quick.ready { quick.open() } else { showWindow() }
  }

  /// The page asks for a shortcut (or none, with an empty text) and is told how that went, as on Windows.
  private func setHotkey(_ text: String) {
    if text.trimmingCharacters(in: .whitespaces).isEmpty {
      hotkey.release()
      quickItem?.title = "Quick Prompt"
      return main.tell("hotkey-off")
    }
    switch Shortcut.parse(text) {
    case .failure(let e):
      main.tell("hotkey-bad:\(e.message)")
    case .success(let s):
      if hotkey.hold(s) {
        quickItem?.title = "Quick Prompt (\(s.text))"
        main.tell("hotkey-ok:\(s.text)")
      } else {
        let free = s.alternatives { [hotkey] in hotkey.isFree($0) }
        main.tell("hotkey-clash:" + ([s.text] + free).joined(separator: "|"))
      }
    }
  }

  // MARK: the start-up picture

  private func step(_ text: String) {
    guard !text.isEmpty, text != stage else { return }
    stage = text
    stageSince = Date()
    showStage()
  }

  private func showStage() {
    let total = Int(Date().timeIntervalSince(startedAt))
    let now = Int(Date().timeIntervalSince(stageSince))
    var text = "\(stage)  (\(now) s)"
    if total > 20 { text += "\nThe first start after installing is the slowest." }
    main?.say(text)
  }

  /// The in-app update (owner, 18 Nov): starts the updater the Host copied into its updates folder, then quits so it can
  /// swap the apps (packaging/mac/codehouse-update.sh). Only that script with that plan is ever run, never another path.
  private func startUpdater(_ updater: String, _ plan: String) {
    let dir = Paths.dataDir.appendingPathComponent("updates").standardizedFileURL.path
    guard updater == dir + "/codehouse-update.sh", plan == dir + "/plan.txt",
      FileManager.default.fileExists(atPath: updater)
    else {
      remember("[update] refused an updater that is not in Codehouse's updates folder: \(updater)")
      return
    }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/bin/sh")
    p.arguments = [updater, plan, String(ProcessInfo.processInfo.processIdentifier)]
    p.standardInput = FileHandle.nullDevice
    p.standardOutput = FileHandle.nullDevice
    p.standardError = FileHandle.nullDevice
    do {
      try p.run()
    } catch {
      remember("[update] could not start the updater: \(error.localizedDescription)")
      return
    }
    remember("[update] switching versions: Codehouse quits and opens again")
    // Not from here: this runs in a block on the main queue, and quitting waits for the Host to stop, whose news comes
    // back on that same queue. Asked from the run loop instead, as the Quit menu asks it.
    NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0)
  }

  private func remember(_ line: String) {
    log.append(line)
    if log.count > 200 { log.removeFirst(log.count - 120) }
    if check { say(line) }
  }

  private var tail: String { log.suffix(12).joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines) }

  private func say(_ text: String) {
    guard check else { return }
    print("[gatehouse] \(text)")
    fflush(stdout)
  }

  private func fail(_ message: String) {
    let t = tail
    if check { return finish(1, message + (t.isEmpty ? "" : "\n" + t)) }
    clock?.invalidate()
    clock = nil
    main.fail(message + (t.isEmpty ? "" : "\n\nWhat it said:\n" + t) + "\n\nQuit Codehouse (Command-Q) and open it again.")
    showWindow()
  }

  private func finish(_ code: Int32, _ message: String) {
    say(message)
    exitCode = code
    quitting = true
    keepAwake(false)
    let done: () -> Void = { exit(code) }
    if let host { host.stop(then: done) } else { done() }
  }

  // MARK: the Host stopping and starting again

  private func hostExited(_ code: Int32) {
    keepAwake(false)
    if quitting { return }
    if check { return finish(1, "Check failed: the Host stopped.\n" + tail) }
    // Starting again would meet the same Codehouse on the same port. Owner, 15 Dec: the Host now stops with code 3 when
    // another Codehouse holds this data folder (instance-lock.ts), before it takes the port; never started again.
    if code == 3 || log.contains(where: { $0.contains("EADDRINUSE") }) {
      return fail(
        "Another Codehouse is already running on this Mac, perhaps one started with npm start in Terminal. Stop that one, then open Codehouse again."
      )
    }
    let how = "code \(code)"
    appendLine("host.log", "\(ISO8601DateFormatter().string(from: Date())) the Host stopped unexpectedly with \(how)")
    // Started again by itself, at most three times in ten minutes: open sessions come back as after an update.
    if takeRestart() {
      try? how.write(to: restartedMarker, atomically: true, encoding: .utf8)
      return restart("Codehouse stopped unexpectedly, so it is starting again")
    }
    fail(
      "Codehouse stopped unexpectedly, with \(how). It started again by itself three times in ten minutes, so it is waiting for you now."
    )
  }

  private func restart(_ text: String) {
    clock?.invalidate()
    main.showStarting(text)
    stage = text
    stageSince = Date()
    clock = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.showStage() }
    // The new Host has a new token, so the other windows' pages would be refused: they open again from the new one.
    // Its requests are new too, so the notifications of the old ones go, and the new page says when it listens.
    pageReady = false
    clearNotices()
    for w in popouts.values { w.window.close() }
    quick?.putAway()
    notch?.putAway()
    let again = { [weak self] in
      self?.url = nil
      self?.startHost()
    }
    if let host { host.stop(then: again) } else { again() }
  }

  private var restartedMarker: URL { Paths.dataDir.appendingPathComponent("restarted-after-stop.txt") }

  private func takeRestart() -> Bool {
    let file = Paths.dataDir.appendingPathComponent("host-restarts.txt")
    let f = ISO8601DateFormatter()
    let now = Date()
    let recent = ((try? String(contentsOf: file, encoding: .utf8)) ?? "")
      .split(separator: "\n").map(String.init)
      .filter { f.date(from: $0).map { now.timeIntervalSince($0) < 600 } ?? false }
    if recent.count >= 3 { return false }
    try? (recent + [f.string(from: now)]).joined(separator: "\n").write(to: file, atomically: true, encoding: .utf8)
    return true
  }

  private func sayIfRestarted() {
    guard let how = try? String(contentsOf: restartedMarker, encoding: .utf8) else { return }
    try? FileManager.default.removeItem(at: restartedMarker)
    notify(
      id: "restarted", title: "Codehouse started again",
      body: "It stopped unexpectedly (\(how.trimmingCharacters(in: .whitespacesAndNewlines))) and started again by itself. Open sessions came back.")
  }

  private func appendLine(_ name: String, _ line: String) {
    let file = Paths.dataDir.appendingPathComponent(name)
    try? FileManager.default.createDirectory(at: Paths.dataDir, withIntermediateDirectories: true)
    if let h = try? FileHandle(forWritingTo: file) {
      h.seekToEndOfFile()
      h.write((line + "\n").data(using: .utf8)!)
      try? h.close()
    } else {
      try? (line + "\n").write(to: file, atomically: true, encoding: .utf8)
    }
  }

  // MARK: something needs you

  /// The Dock icon bounces until you come to Codehouse, and a notification says that something needs your decision.
  /// It never says what: a notification can show on a locked screen. Owner, 25 Nov: it says how risky, and has Deny,
  /// and Allow once for a permission below High (RequestNotice, MacEvents.swift). Allow once asks for the Mac to be
  /// unlocked first; Deny does not, as a deny is never slowed. A button goes to the page, which answers as a row of
  /// Approvals does (apps/web/src/lib/notify-mac.ts), so the Host checks and audits it as any answer from the desktop.
  private func attention(_ notice: RequestNotice?) {
    if NSApp.isActive && main.window.isKeyWindow { return }
    NSApp.requestUserAttention(.criticalRequest)
    NSApp.dockTile.badgeLabel = "!"
    setStatusImage(attention: true)
    guard let notice else { return notify(id: "attention", title: "Codehouse", body: "Something needs your decision") }
    noticeIds.insert(notice.identifier)
    notify(
      id: notice.identifier, title: "Codehouse", body: notice.body, category: notice.category,
      info: ["id": notice.id, "kind": notice.kind, "band": notice.band, "allow": notice.allow])
  }

  /// A request was decided (here, on the phone, or by a timeout): its notification goes.
  private func settle(_ id: String) {
    let identifier = "request-\(id)"
    guard noticeIds.remove(identifier) != nil, Bundle.main.bundleIdentifier != nil else { return }
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [identifier])
  }

  private func clearNotices() {
    guard !noticeIds.isEmpty, Bundle.main.bundleIdentifier != nil else { return }
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: Array(noticeIds))
    noticeIds.removeAll()
  }

  /// Deny first, so the button macOS shows by itself is the safe one.
  private func registerNoticeButtons() {
    let deny = UNNotificationAction(identifier: RequestNotice.denyAction, title: "Deny", options: [])
    let allow = UNNotificationAction(
      identifier: RequestNotice.allowAction, title: "Allow Once", options: [.authenticationRequired])
    UNUserNotificationCenter.current().setNotificationCategories([
      UNNotificationCategory(identifier: RequestNotice.allowCategory, actions: [deny, allow], intentIdentifiers: []),
      UNNotificationCategory(identifier: RequestNotice.denyCategory, actions: [deny], intentIdentifiers: []),
    ])
  }

  private func notify(id: String, title: String, body: String, category: String? = nil, info: [String: Any] = [:]) {
    guard Bundle.main.bundleIdentifier != nil else { return }
    let c = UNMutableNotificationContent()
    c.title = title
    c.body = body
    c.sound = .default
    if let category { c.categoryIdentifier = category }
    c.userInfo = info
    // The same id each time, so a new one replaces the last rather than piling up.
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: c, trigger: nil))
  }

  /// The window, on Approvals with that request.
  private func openRequest(_ id: String) {
    showWindow()
    main.tell("open-request:\(id)")
  }

  // MARK: the Dock icon's menu (E-041)

  /// New Session, Open the Next Decision, Pause Every Session, then the recent folders and launch profiles the page
  /// sent. Nothing in it can allow anything; the page does each one as Windows' jump list does.
  func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
    let menu = NSMenu()
    func add(_ title: String, _ action: String) {
      let item = NSMenuItem(title: title, action: #selector(dockChose(_:)), keyEquivalent: "")
      item.target = self
      item.representedObject = action
      menu.addItem(item)
    }
    add("New Session", "menu:new")
    add("Open the Next Decision", "menu:next")
    add("Pause Every Session", "menu:pause")
    for (kind, heading) in [("folder", "Recent Folders"), ("profile", "Launch Profiles")] {
      let some = dockEntries.filter { $0.kind == kind }
      if some.isEmpty { continue }
      menu.addItem(.separator())
      let head = NSMenuItem(title: heading, action: nil, keyEquivalent: "")
      head.isEnabled = false
      menu.addItem(head)
      for e in some { add(e.name, kind == "folder" ? "folder:\(e.value)" : "menu:profile:\(e.value)") }
    }
    return menu
  }

  @objc private func dockChose(_ item: NSMenuItem) {
    guard let action = item.representedObject as? String else { return }
    if action.hasPrefix("folder:") {
      openFolder([String(action.dropFirst("folder:".count))])
    } else if action.hasPrefix("menu:"), DockMenu.validAction(String(action.dropFirst("menu:".count))), pageReady {
      showWindow()
      main.tell(action)
    }
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let notice = (response.notification.request.content.userInfo as? [String: Any]).flatMap(RequestNotice.from)
    let action = response.actionIdentifier
    DispatchQueue.main.async {
      if let notice, let m = notice.message(for: action) {
        self.main.tell(m)
      } else if action == UNNotificationDefaultActionIdentifier {
        if let notice { self.openRequest(notice.id) } else { self.showWindow() }
      }
    }
    completionHandler()
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .sound])
  }

  func applicationDidBecomeActive(_ notification: Notification) {
    NSApp.dockTile.badgeLabel = nil
    setStatusImage(attention: false)
    if Bundle.main.bundleIdentifier != nil {
      UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["attention"])
    }
  }

  // MARK: the screen locking, sleep, wake and power, for the Host (owner, 25 Nov)

  /// Each goes to the Host as it happens (apps/host/src/presence-mac.ts): locked or asleep, what waits only while you
  /// are here goes to the phone now; on waking, the Relay tries again and updates are looked for; a power change is
  /// read at once. None of it allows anything.
  private func watchPresence() {
    let screen = DistributedNotificationCenter.default()
    screen.addObserver(forName: .init("com.apple.screenIsLocked"), object: nil, queue: .main) { [weak self] _ in
      self?.host?.tell(.locked)
    }
    screen.addObserver(forName: .init("com.apple.screenIsUnlocked"), object: nil, queue: .main) { [weak self] _ in
      self?.host?.tell(.unlocked)
    }
    let workspace = NSWorkspace.shared.notificationCenter
    workspace.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { [weak self] _ in
      self?.host?.tell(.sleep)
    }
    workspace.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
      self?.host?.tell(.wake)
    }
    PowerWatch.start { [weak self] in self?.host?.tell(.power) }
  }

  // MARK: a folder from the Finder (owner, 25 Nov)

  /// A folder dropped on the Dock icon, chosen in Open With, or given to open -a Codehouse (Info.plist's
  /// CFBundleDocumentTypes, as an alternate, so the Finder still opens folders itself).
  func application(_ application: NSApplication, open urls: [URL]) {
    openFolder(urls.filter(\.isFileURL).map(\.path))
  }

  /// The Finder's Services menu: New Codehouse Session Here (Info.plist's NSServices, NSMessage newSession).
  @objc(newSession:userData:error:)
  func newSession(_ pboard: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
    let urls = pboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
    openFolder(urls.map(\.path))
  }

  /// The start-session form with the folder filled in, once the page listens. Nothing starts until you say what to do,
  /// and the Host's own checks of a session's folder apply as to any other.
  private func openFolder(_ paths: [String]) {
    guard !check, let folder = FinderFolder.pick(paths, isFolder: FinderFolder.isFolder) else { return }
    folderWaiting = folder
    passFolderOn()
  }

  private func passFolderOn() {
    guard pageReady, let folder = folderWaiting else { return }
    folderWaiting = nil
    showWindow()
    main.tell("open-folder:\(folder)")
  }

  // MARK: keep the computer awake while a session works

  /// No idle sleep while a session works (owner, 4 Nov). Closing the lid still sleeps, as on Windows. Owner, 25 Dec:
  /// unless switched off, no idle display sleep either, so the screen does not lock; the display assertion also keeps
  /// the system awake. Changing between the two lets go of the one held and takes the other.
  private var awakeScreen = false
  private func keepAwake(_ on: Bool, screen: Bool = false) {
    if awake != 0 && (!on || screen != awakeScreen) {
      IOPMAssertionRelease(awake)
      awake = 0
    }
    if on && awake == 0 {
      let kind = screen ? kIOPMAssertionTypePreventUserIdleDisplaySleep : kIOPMAssertionTypePreventUserIdleSystemSleep
      IOPMAssertionCreateWithName(
        kind as CFString, IOPMAssertionLevel(kIOPMAssertionLevelOn),
        "Codehouse: a session is working" as CFString, &awake)
      awakeScreen = screen
    }
  }

  // MARK: the window, the menus and the menu bar icon

  @objc func showWindow() {
    if main.window.isMiniaturized { main.window.deminiaturize(nil) }
    main.window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    showWindow()
    return true
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    guard !quitting, let host, host.isRunning else { return .terminateNow }
    quitting = true
    keepAwake(false)
    host.stop { NSApp.reply(toApplicationShouldTerminate: true) }
    return .terminateLater
  }

  func applicationWillTerminate(_ notification: Notification) {
    keepAwake(false)
  }

  private func buildStatusItem() {
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    item.button?.toolTip = "Codehouse"
    let menu = NSMenu()
    menu.addItem(withTitle: "Open Codehouse", action: #selector(showWindow), keyEquivalent: "").target = self
    let q = menu.addItem(withTitle: "Quick Prompt", action: #selector(openQuick), keyEquivalent: "")
    q.target = self
    quickItem = q
    menu.addItem(.separator())
    let wing = menu.addItem(withTitle: "Show Requests Beside the Notch", action: #selector(toggleNotch), keyEquivalent: "")
    wing.target = self
    notchItem = wing
    let login = menu.addItem(withTitle: "Open at Login", action: #selector(toggleLogin), keyEquivalent: "")
    login.target = self
    loginItem = login
    menu.addItem(.separator())
    menu.addItem(withTitle: "Quit Codehouse", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "")
    menu.delegate = self
    item.menu = menu
    status = item
    setStatusImage(attention: false)
  }

  private func setStatusImage(attention: Bool) {
    guard let button = status?.button else { return }
    let name = attention ? "attention" : "normal"
    let image = NSImage(size: NSSize(width: 16, height: 16))
    for px in [16, 32] {
      if let file = Bundle.main.url(forResource: "tray-\(name)-\(px)", withExtension: "png"),
        let rep = NSImageRep(contentsOf: file)
      {
        rep.size = NSSize(width: 16, height: 16)
        image.addRepresentation(rep)
      }
    }
    button.image = image.representations.isEmpty ? nil : image
    if button.image == nil { button.title = "CH" }
  }

  @objc private func zoomIn() { main.zoom(by: 0.1) }
  @objc private func zoomOut() { main.zoom(by: -0.1) }
  @objc private func actualSize() { main.zoom(by: nil) }

  @objc private func showData() {
    NSWorkspace.shared.open(Paths.dataDir)
  }

  // MARK: open at login

  private var loginItem: NSMenuItem?

  /// The tick shows what macOS has now, read each time the menu opens: you can also change it in System Settings,
  /// General, Login Items.
  func menuWillOpen(_ menu: NSMenu) {
    notchItem?.state = notchOn ? .on : .off
    loginItem?.state = SMAppService.mainApp.status == .enabled ? .on : .off
  }

  @objc private func toggleLogin() {
    let service = SMAppService.mainApp
    do {
      if service.status == .enabled { try service.unregister() } else { try service.register() }
    } catch {
      let a = NSAlert()
      a.messageText = "Codehouse could not change whether it opens at login"
      a.informativeText =
        "\(error.localizedDescription)\n\nYou can add it yourself in System Settings, General, Login Items."
      a.runModal()
    }
    if service.status == .requiresApproval { SMAppService.openSystemSettingsLoginItems() }
  }

  private func buildMenu() {
    let bar = NSMenu()

    let app = NSMenu(title: "Codehouse")
    app.addItem(withTitle: "About Codehouse", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
    app.addItem(.separator())
    let services = NSMenu(title: "Services")
    app.addItem(withTitle: "Services", action: nil, keyEquivalent: "").submenu = services
    NSApp.servicesMenu = services
    app.addItem(.separator())
    app.addItem(withTitle: "Hide Codehouse", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
    let others = app.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
    others.keyEquivalentModifierMask = [.command, .option]
    app.addItem(withTitle: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
    app.addItem(.separator())
    app.addItem(withTitle: "Quit Codehouse", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    bar.addItem(withTitle: "Codehouse", action: nil, keyEquivalent: "").submenu = app

    // Without these, Command-C, V, X, A and Z do nothing in the page.
    let edit = NSMenu(title: "Edit")
    edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
    edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
    edit.addItem(.separator())
    edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    let plain = edit.addItem(withTitle: "Paste and Match Style", action: #selector(NSTextView.pasteAsPlainText(_:)), keyEquivalent: "V")
    plain.keyEquivalentModifierMask = [.command, .option, .shift]
    edit.addItem(withTitle: "Delete", action: #selector(NSText.delete(_:)), keyEquivalent: "")
    edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    bar.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu = edit

    // Command-comma, K and the number keys are left to the page, which has its own shortcuts for them.
    let view = NSMenu(title: "View")
    view.addItem(withTitle: "Actual Size", action: #selector(actualSize), keyEquivalent: "0").target = self
    view.addItem(withTitle: "Zoom In", action: #selector(zoomIn), keyEquivalent: "+").target = self
    view.addItem(withTitle: "Zoom Out", action: #selector(zoomOut), keyEquivalent: "-").target = self
    view.addItem(.separator())
    let full = view.addItem(withTitle: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
    full.keyEquivalentModifierMask = [.command, .control]
    bar.addItem(withTitle: "View", action: nil, keyEquivalent: "").submenu = view

    let window = NSMenu(title: "Window")
    window.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
    window.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
    window.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    window.addItem(.separator())
    window.addItem(withTitle: "Codehouse", action: #selector(showWindow), keyEquivalent: "").target = self
    window.addItem(withTitle: "Bring All to Front", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: "")
    bar.addItem(withTitle: "Window", action: nil, keyEquivalent: "").submenu = window
    NSApp.windowsMenu = window

    let help = NSMenu(title: "Help")
    help.addItem(withTitle: "Show Codehouse's Data Folder", action: #selector(showData), keyEquivalent: "").target = self
    bar.addItem(withTitle: "Help", action: nil, keyEquivalent: "").submenu = help
    NSApp.helpMenu = help

    NSApp.mainMenu = bar
  }
}

/// Told by macOS when the power source or the battery's charge changes (IOKit's power sources notification), so the
/// Host reads it at once instead of at its next look two minutes later.
enum PowerWatch {
  private static var onChange: (() -> Void)?
  private static var source: CFRunLoopSource?

  static func start(_ f: @escaping () -> Void) {
    onChange = f
    guard source == nil, let s = IOPSNotificationCreateRunLoopSource({ _ in PowerWatch.onChange?() }, nil) else { return }
    let loop = s.takeRetainedValue()
    source = loop
    CFRunLoopAddSource(CFRunLoopGetMain(), loop, .defaultMode)
  }
}
