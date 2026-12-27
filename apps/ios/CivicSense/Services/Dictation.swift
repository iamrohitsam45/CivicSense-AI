import AVFoundation
import Observation
import Speech

/// Turns speech into text. Only the text is sent to CivicSense. Recognition stays on the phone when the language supports it.
@MainActor @Observable
final class Dictation {
    private(set) var listening = false
    private(set) var transcript = ""
    var error: String?
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?

    // Speech and audio call back on their own threads, so those closures are marked @Sendable to leave the main actor.
    func start(locale: Locale) async {
        error = nil
        transcript = ""
        let speech = await withCheckedContinuation { k in SFSpeechRecognizer.requestAuthorization { @Sendable status in k.resume(returning: status) } }
        guard speech == .authorized, await AVAudioApplication.requestRecordPermission() else {
            error = String(localized: "Allow the microphone and speech recognition in Settings, or type instead.")
            return
        }
        guard let recognizer = SFSpeechRecognizer(locale: locale), recognizer.isAvailable else {
            error = String(localized: "Voice input is not available for this language right now. You can type instead.")
            return
        }
        do {
            let audio = AVAudioSession.sharedInstance()
            try audio.setCategory(.record, mode: .measurement, options: .duckOthers)
            try audio.setActive(true, options: .notifyOthersOnDeactivation)
            let r = SFSpeechAudioBufferRecognitionRequest()
            r.shouldReportPartialResults = true
            r.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
            let input = engine.inputNode
            input.removeTap(onBus: 0)
            input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { @Sendable buffer, _ in r.append(buffer) }
            engine.prepare()
            try engine.start()
            request = r
            listening = true
            task = recognizer.recognitionTask(with: r) { @Sendable [weak self] result, failure in
                let text = result?.bestTranscription.formattedString
                let done = failure != nil || result?.isFinal == true
                Task { @MainActor in
                    guard let self else { return }
                    if let text { self.transcript = text }
                    if done { self.stop() }
                }
            }
        } catch {
            self.error = String(localized: "The microphone could not start. You can type instead.")
            stop()
        }
    }
    func stop() {
        guard listening || engine.isRunning else { return }
        listening = false
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        request = nil
        task?.finish()
        task = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
