import AVFoundation
import SwiftUI
import UIKit

/// Owns the capture session. All session work happens on one queue, as AVFoundation expects.
final class CameraController: NSObject, AVCapturePhotoCaptureDelegate, @unchecked Sendable {
    let session = AVCaptureSession()
    private let output = AVCapturePhotoOutput()
    private let queue = DispatchQueue(label: "camera")
    private var onPhoto: ((UIImage?) -> Void)?

    func start() async -> Bool {
        guard await AVCaptureDevice.requestAccess(for: .video) else { return false }
        return await withCheckedContinuation { k in
            queue.async { [self] in
                if session.inputs.isEmpty {
                    session.beginConfiguration()
                    session.sessionPreset = .photo
                    guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
                          let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input), session.canAddOutput(output)
                    else {
                        session.commitConfiguration()
                        return k.resume(returning: false)
                    }
                    session.addInput(input)
                    session.addOutput(output)
                    session.commitConfiguration()
                }
                session.startRunning()
                k.resume(returning: true)
            }
        }
    }
    func stop() { queue.async { [self] in session.stopRunning() } }
    func capture(_ done: @escaping (UIImage?) -> Void) {
        queue.async { [self] in
            guard session.isRunning else { return DispatchQueue.main.async { done(nil) } }
            onPhoto = done
            output.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
        }
    }
    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let image = photo.fileDataRepresentation().flatMap(UIImage.init(data:))
        queue.async { [self] in
            let done = onPhoto
            onPhoto = nil
            DispatchQueue.main.async { done?(image) }
        }
    }
}

private struct CameraPreview: UIViewRepresentable {
    final class Layer: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var video: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }
    let session: AVCaptureSession
    func makeUIView(context: Context) -> Layer {
        let v = Layer()
        v.video.session = session
        v.video.videoGravity = .resizeAspectFill
        return v
    }
    func updateUIView(_ v: Layer, context: Context) {}
}

struct CameraScreen: View {
    let onPhoto: (UIImage) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var camera = CameraController()
    @State private var available: Bool?
    @State private var busy = false
    @State private var shots = 0

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if available == true { CameraPreview(session: camera.session).ignoresSafeArea().accessibilityHidden(true) }
            if available == false {
                ContentUnavailableView("Camera unavailable", systemImage: "camera", description: Text("Allow camera access in Settings, or choose a photo from your library."))
                    .foregroundStyle(.white)
            }
            VStack {
                HStack {
                    Button { dismiss() } label: { Image(systemName: "xmark").font(.title2).padding(14).background(.ultraThinMaterial, in: Circle()) }
                        .accessibilityLabel("Close camera")
                    Spacer()
                }
                Spacer()
                Text("Stand back, keep the problem in view, and avoid faces and number plates.")
                    .font(.callout).padding(12).background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12)).padding(.bottom, 12)
                Button {
                    busy = true
                    shots += 1
                    camera.capture { image in
                        busy = false
                        if let image { onPhoto(image); dismiss() }
                    }
                } label: { Circle().fill(.white).frame(width: 74, height: 74).overlay(Circle().stroke(.black.opacity(0.6), lineWidth: 2).padding(6)) }
                    .disabled(available != true || busy)
                    .accessibilityLabel("Take photo")
            }
            .padding()
        }
        .sensoryFeedback(.impact, trigger: shots)
        .task { available = await camera.start() }
        .onDisappear { camera.stop() }
    }
}
