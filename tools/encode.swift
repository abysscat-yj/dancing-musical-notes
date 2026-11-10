// 用 macOS 自带的 AVFoundation 把 JPEG 帧序列 + WAV 合成为 H.264/AAC MP4（无需 ffmpeg）
// 用法: swift tools/encode.swift <frames目录> <audio.wav> <输出.mp4> [fps=60] [码率Mbps=40]
import AVFoundation
import CoreGraphics
import ImageIO

let args = CommandLine.arguments
guard args.count >= 4 else { print("usage: encode.swift framesDir audio.wav out.mp4 [fps] [mbps]"); exit(1) }
let framesDir = args[1], wavPath = args[2], outPath = args[3]
let fps = Int32(args.count > 4 ? args[4] : "60") ?? 60
let mbps = Int(args.count > 5 ? args[5] : "40") ?? 40

let files = (try! FileManager.default.contentsOfDirectory(atPath: framesDir)).filter { $0.hasSuffix(".jpg") }.sorted()
guard let firstSrc = CGImageSourceCreateWithURL(URL(fileURLWithPath: framesDir + "/" + files[0]) as CFURL, nil),
      let first = CGImageSourceCreateImageAtIndex(firstSrc, 0, nil) else { print("no frames"); exit(1) }
let W = first.width, H = first.height

let outURL = URL(fileURLWithPath: outPath)
try? FileManager.default.removeItem(at: outURL)
let writer = try! AVAssetWriter(outputURL: outURL, fileType: .mp4)

let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
  AVVideoCompressionPropertiesKey: [
    AVVideoAverageBitRateKey: mbps * 1_000_000,
    AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    AVVideoExpectedSourceFrameRateKey: fps, AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2,
  ],
  AVVideoColorPropertiesKey: [
    AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
  ],
])
vIn.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: vIn, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H,
])
writer.add(vIn)

// 音频（可选）
var reader: AVAssetReader? = nil
var rOut: AVAssetReaderTrackOutput? = nil
var aIn: AVAssetWriterInput? = nil
if FileManager.default.fileExists(atPath: wavPath) {
  let asset = AVURLAsset(url: URL(fileURLWithPath: wavPath))
  if let track = asset.tracks(withMediaType: .audio).first {
    let fmt = track.formatDescriptions.first as! CMAudioFormatDescription
    let sr = CMAudioFormatDescriptionGetStreamBasicDescription(fmt)!.pointee.mSampleRate
    let r = try! AVAssetReader(asset: asset)
    let o = AVAssetReaderTrackOutput(track: track, outputSettings: [
      AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
    ])
    r.add(o)
    let i = AVAssetWriterInput(mediaType: .audio, outputSettings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: sr, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 256_000,
    ])
    i.expectsMediaDataInRealTime = false
    writer.add(i)
    reader = r; rOut = o; aIn = i
  }
}

writer.startWriting()
reader?.startReading()
writer.startSession(atSourceTime: .zero)

let group = DispatchGroup()
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
var idx = 0
var vDone = false
group.enter()
vIn.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
  while vIn.isReadyForMoreMediaData && !vDone {
    if idx >= files.count { vDone = true; vIn.markAsFinished(); group.leave(); return }
    autoreleasepool {
      let url = URL(fileURLWithPath: framesDir + "/" + files[idx])
      let src = CGImageSourceCreateWithURL(url as CFURL, nil)!
      let img = CGImageSourceCreateImageAtIndex(src, 0, nil)!
      var pb: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &pb)
      let buf = pb!
      CVBufferSetAttachment(buf, kCVImageBufferCGColorSpaceKey, cs, .shouldPropagate)
      CVPixelBufferLockBaseAddress(buf, [])
      let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buf), width: W, height: H, bitsPerComponent: 8,
                          bytesPerRow: CVPixelBufferGetBytesPerRow(buf), space: cs,
                          bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
      ctx.draw(img, in: CGRect(x: 0, y: 0, width: W, height: H))
      CVPixelBufferUnlockBaseAddress(buf, [])
      adaptor.append(buf, withPresentationTime: CMTime(value: CMTimeValue(idx), timescale: fps))
      if idx % 600 == 0 { print("encoded \(idx)/\(files.count)") }
      idx += 1
    }
  }
}
if let aIn = aIn, let rOut = rOut {
  var aDone = false
  group.enter()
  aIn.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
    while aIn.isReadyForMoreMediaData && !aDone {
      if let sb = rOut.copyNextSampleBuffer() { aIn.append(sb) }
      else { aDone = true; aIn.markAsFinished(); group.leave(); return }
    }
  }
}
group.wait()
let sem = DispatchSemaphore(value: 0)
writer.finishWriting { sem.signal() }
sem.wait()
if writer.status == .completed { print("done: \(outPath) (\(files.count) frames, \(W)x\(H)@\(fps))") }
else { print("failed: \(String(describing: writer.error))"); exit(2) }
