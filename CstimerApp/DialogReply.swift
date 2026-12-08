/// Sends a JS dialog's answer to WebKit exactly once. WebKit raises an exception (crashing the
/// app) if a dialog's completion handler is released without being called, e.g. when the window
/// goes away while a confirm() is on screen. If the dialog is released untouched, deinit sends
/// the fallback answer instead. Used on the main thread only.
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
