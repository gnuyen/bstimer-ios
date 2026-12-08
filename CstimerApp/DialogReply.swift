/// Sends an answer to WebKit exactly once: a JS dialog's (alert/confirm/prompt) or a bridge
/// message's reply. WebKit raises an exception, crashing the app, when a dialog's completion
/// handler is released uncalled (e.g. the window went away while a confirm() was on screen) or
/// when a message reply is sent twice. Later sends are ignored; if it is released unanswered,
/// deinit sends the fallback. Used on the main thread only.
final class DialogReply<Value> {
    private var reply: ((Value) -> Void)?
    private let fallback: Value
    init(fallback: Value, _ reply: @escaping (Value) -> Void) {
        self.fallback = fallback
        self.reply = reply
    }
    func send(_ value: Value) {
        guard let r = reply else { return }
        self.reply = nil
        r(value)
    }
    deinit {
        if let r = reply {
            r(fallback)
        }
    }
}
