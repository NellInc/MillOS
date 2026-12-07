import Foundation
import CoreGraphics
import CoreText
import ImageIO
import UniformTypeIdentifiers

// ============================================================================
// MillOS Explainer Film — Procedural 1080p 30fps CoreGraphics / CoreText Engine
// 100% deterministic, zero AI video artifacts, synced to Whisper word timings
// ============================================================================

let W: Int = 1920
let H: Int = 1080
let FPS: Double = 30.0
let TOTAL_FRAMES: Int = 5097 // 169.900s exact match to mixed final-audio.wav
let TOTAL_DUR: Double = Double(TOTAL_FRAMES) / FPS

// Measured Chapter Timestamps (from video/explainer-20261207/chapters.json)
let T01_START = 0.00;   let T01_END = 17.95
let T02_START = 17.95;  let T02_END = 45.47
let T03_START = 45.47;  let T03_END = 67.93
let T04_START = 67.93;  let T04_END = 90.43
let T05_START = 90.43;  let T05_END = 113.49
let T06_START = 113.49; let T06_END = 135.79
let T07_START = 135.79; let T07_END = 149.23
let T08_START = 149.23; let T08_END = 162.63
let T09_START = 162.63; let T09_END = TOTAL_DUR

// MARK: - Math & Easing

@inline(__always) func clamp01(_ x: Double) -> Double {
    x < 0 ? 0 : (x > 1 ? 1 : x)
}

@inline(__always) func lerp(_ a: Double, _ b: Double, _ t: Double) -> Double {
    a + (b - a) * t
}

@inline(__always) func smoothstep(_ edge0: Double, _ edge1: Double, _ x: Double) -> Double {
    let t = clamp01((x - edge0) / max(1e-6, edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)
}

@inline(__always) func easeOutCubic(_ x: Double) -> Double {
    let t = clamp01(x)
    let inv = 1.0 - t
    return 1.0 - inv * inv * inv
}

@inline(__always) func ramp(_ t: Double, _ start: Double, _ dur: Double) -> Double {
    easeOutCubic((t - start) / max(1e-4, dur))
}

@inline(__always) func sceneAlpha(_ t: Double, _ start: Double, _ end: Double, fadeIn: Double = 0.72, fadeOut: Double = 0.72) -> Double {
    let aIn = start <= 0.01 ? smoothstep(0.0, 0.95, t) : smoothstep(start - fadeIn * 0.42, start + fadeIn * 0.58, t)
    let aOut = end >= TOTAL_DUR - 0.5 ? (1.0 - smoothstep(TOTAL_DUR - 1.4, TOTAL_DUR - 0.08, t)) : (1.0 - smoothstep(end - fadeOut * 0.58, end + fadeOut * 0.42, t))
    return clamp01(aIn * aOut)
}

let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!

struct RGBA {
    let r: CGFloat
    let g: CGFloat
    let b: CGFloat
    let a: CGFloat

    init(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1.0) {
        self.r = CGFloat(r); self.g = CGFloat(g); self.b = CGFloat(b); self.a = CGFloat(a)
    }

    init(hex: UInt32, a: Double = 1.0) {
        self.r = CGFloat((hex >> 16) & 0xFF) / 255.0
        self.g = CGFloat((hex >> 8) & 0xFF) / 255.0
        self.b = CGFloat(hex & 0xFF) / 255.0
        self.a = CGFloat(a)
    }

    func withAlpha(_ alpha: Double) -> RGBA {
        RGBA(Double(r), Double(g), Double(b), alpha)
    }

    var cgColor: CGColor {
        CGColor(colorSpace: colorSpace, components: [r, g, b, a])!
    }
}

// Unified MillOS Maritime Slate + Luminous Sea-Cyan + Harvest Wheat-Gold Palette
let C_BG       = RGBA(hex: 0x060D18)
let C_TEXT     = RGBA(hex: 0xF1F5F9)
let C_MUTED    = RGBA(hex: 0x9FB2C8)
let C_SUBTLE   = RGBA(hex: 0x64748B)
let C_CYAN     = RGBA(hex: 0x22D3EE)
let C_TEAL     = RGBA(hex: 0x5EEAD4)
let C_GOLD     = RGBA(hex: 0xF5B942)
let C_AMBER    = RGBA(hex: 0xF59E6C)
let C_EMERALD  = RGBA(hex: 0x34D399)
let C_SKY      = RGBA(hex: 0x7CC4FA)
let C_ROSE     = RGBA(hex: 0xF87171)
let C_BORDER   = RGBA(hex: 0x5EEAD4, a: 0.22)
let C_BORDER_W = RGBA(hex: 0xE2E8F0, a: 0.14)

// MARK: - Assets & Fonts

final class Assets {
    var displayBold: CGFont!
    var displayMed: CGFont!
    var bodyReg: CGFont!
    var bodyMed: CGFont!
    var bodySemi: CGFont!
    var monoReg: CGFont!
    var monoMed: CGFont!

    var markImg: CGImage?
    var hallExterior: CGImage?
    var millingFloor: CGImage?
    var deliveryOps: CGImage?
    var hallDusk: CGImage?
    var valleyDusk: CGImage?
    var logisticsPlanner: CGImage?

    var spriteSharp: CGImage!
    var spriteMid: CGImage!
    var spriteBokeh: CGImage!
    var spriteGold: CGImage!

    init(scratchDir: String) {
        let fDir = scratchDir + "/fonts/"
        displayBold = loadFont(fDir + "SpaceGrotesk-Bold.ttf")
        displayMed  = loadFont(fDir + "SpaceGrotesk-Medium.ttf")
        bodyReg     = loadFont(fDir + "Inter-Regular.ttf")
        bodyMed     = loadFont(fDir + "Inter-Medium.ttf")
        bodySemi    = loadFont(fDir + "Inter-SemiBold.ttf")
        monoReg     = loadFont(fDir + "JetBrainsMono-Regular.ttf")
        monoMed     = loadFont(fDir + "JetBrainsMono-Medium.ttf")

        let cDir = scratchDir + "/captures/"
        markImg          = loadImage(cDir + "millos-mark.png")
        hallExterior     = loadImage(cDir + "hall-exterior.png")
        millingFloor     = loadImage(cDir + "milling-floor.png")
        deliveryOps      = loadImage(cDir + "delivery-ops.png")
        hallDusk         = loadImage(cDir + "hall-dusk.png")
        valleyDusk       = loadImage(cDir + "valley-square-dusk.png")
        logisticsPlanner = loadImage(cDir + "logistics-planner.png")

        spriteSharp = makeBokehSprite(size: 28, r: 0.35, g: 0.90, b: 0.96, sharpness: 0.92)
        spriteMid   = makeBokehSprite(size: 40, r: 0.22, g: 0.78, b: 0.86, sharpness: 0.50)
        spriteBokeh = makeBokehSprite(size: 56, r: 0.16, g: 0.56, b: 0.72, sharpness: 0.22)
        spriteGold  = makeBokehSprite(size: 36, r: 0.96, g: 0.76, b: 0.34, sharpness: 0.78)
    }

    private func loadFont(_ path: String) -> CGFont {
        guard let provider = CGDataProvider(filename: path),
              let font = CGFont(provider) else {
            fatalError("Failed to load font: \(path)")
        }
        return font
    }

    private func loadImage(_ path: String) -> CGImage? {
        guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil) else {
            fputs("Warning: missing image \(path)\n", stderr)
            return nil
        }
        return CGImageSourceCreateImageAtIndex(src, 0, nil)
    }

    func ctFont(_ cgFont: CGFont, size: Double) -> CTFont {
        CTFontCreateWithGraphicsFont(cgFont, CGFloat(size), nil, nil)
    }

    private func makeBokehSprite(size: Int, r: Double, g: Double, b: Double, sharpness: Double) -> CGImage {
        let ctx = CGContext(
            data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
            space: colorSpace,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
        )!
        let half = CGFloat(size) * 0.5
        let colors: [CGColor]
        let locs: [CGFloat]
        if sharpness > 0.7 {
            colors = [RGBA(0.96, 0.99, 1.0, 0.98).cgColor, RGBA(r, g, b, 0.82).cgColor, RGBA(r, g, b, 0.16).cgColor, RGBA(r, g, b, 0.0).cgColor]
            locs = [0.0, 0.24, 0.56, 1.0]
        } else if sharpness > 0.35 {
            colors = [RGBA(r, g, b, 0.64).cgColor, RGBA(r, g, b, 0.26).cgColor, RGBA(r, g, b, 0.05).cgColor, RGBA(r, g, b, 0.0).cgColor]
            locs = [0.0, 0.42, 0.78, 1.0]
        } else {
            colors = [RGBA(r, g, b, 0.34).cgColor, RGBA(r, g, b, 0.16).cgColor, RGBA(r, g, b, 0.035).cgColor, RGBA(r, g, b, 0.0).cgColor]
            locs = [0.0, 0.56, 0.84, 1.0]
        }
        let grad = CGGradient(colorsSpace: colorSpace, colors: colors as CFArray, locations: locs)!
        ctx.drawRadialGradient(grad, startCenter: CGPoint(x: half, y: half), startRadius: 0, endCenter: CGPoint(x: half, y: half), endRadius: half, options: [])
        return ctx.makeImage()!
    }
}

// MARK: - CoreGraphics / CoreText Helpers (Top-Left Coordinate System)

func drawText(_ ctx: CGContext, _ text: String, x: Double, y: Double, font: CTFont, color: RGBA,
              tracking: Double = 0, align: Int = 0) -> Double {
    let attrs: [CFString: Any] = [
        kCTFontAttributeName: font,
        kCTForegroundColorAttributeName: color.cgColor,
        kCTKernAttributeName: NSNumber(value: tracking)
    ]
    let line = CTLineCreateWithAttributedString(CFAttributedStringCreate(nil, text as CFString, attrs as CFDictionary)!)
    let w = Double(CTLineGetBoundsWithOptions(line, []).width)
    var drawX = x
    if align == 1 { drawX -= w * 0.5 }
    else if align == 2 { drawX -= w }
    let ascent = Double(CTFontGetAscent(font))

    ctx.saveGState()
    ctx.translateBy(x: CGFloat(drawX), y: CGFloat(y + ascent))
    ctx.scaleBy(x: 1, y: -1)
    ctx.textMatrix = .identity
    ctx.textPosition = .zero
    CTLineDraw(line, ctx)
    ctx.restoreGState()
    return w
}

func drawWrappedText(_ ctx: CGContext, _ text: String, x: Double, y: Double, width: Double,
                     font: CTFont, color: RGBA, lineHeight: Double, tracking: Double = 0, align: Int = 0) -> Double {
    let words = text.split(separator: " ").map(String.init)
    var lines: [String] = []
    var current = ""
    for w in words {
        let candidate = current.isEmpty ? w : current + " " + w
        let attrs: [CFString: Any] = [kCTFontAttributeName: font, kCTKernAttributeName: NSNumber(value: tracking)]
        let line = CTLineCreateWithAttributedString(CFAttributedStringCreate(nil, candidate as CFString, attrs as CFDictionary)!)
        if Double(CTLineGetBoundsWithOptions(line, []).width) > width && !current.isEmpty {
            lines.append(current)
            current = w
        } else {
            current = candidate
        }
    }
    if !current.isEmpty { lines.append(current) }
    for (i, ln) in lines.enumerated() {
        _ = drawText(ctx, ln, x: x, y: y + Double(i) * lineHeight, font: font, color: color, tracking: tracking, align: align)
    }
    return y + Double(lines.count) * lineHeight
}

func drawImageAspectFill(_ ctx: CGContext, _ img: CGImage, rect: CGRect, cornerRadius: Double = 0, alpha: Double = 1.0, panY: Double = 0.5) {
    let iw = Double(img.width)
    let ih = Double(img.height)
    guard iw > 0 && ih > 0 else { return }
    let rw = Double(rect.width)
    let rh = Double(rect.height)
    let scale = max(rw / iw, rh / ih)
    let dw = iw * scale
    let dh = ih * scale
    let dx = Double(rect.minX) - (dw - rw) * 0.5
    let dy = Double(rect.minY) - (dh - rh) * clamp01(panY)

    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))
    if cornerRadius > 0 {
        ctx.addPath(CGPath(roundedRect: rect, cornerWidth: CGFloat(cornerRadius), cornerHeight: CGFloat(cornerRadius), transform: nil))
        ctx.clip()
    } else {
        ctx.clip(to: rect)
    }
    ctx.translateBy(x: CGFloat(dx), y: CGFloat(dy + dh))
    ctx.scaleBy(x: 1, y: -1)
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: dw, height: dh))
    ctx.restoreGState()
}

func drawImageAspectFit(_ ctx: CGContext, _ img: CGImage, rect: CGRect, cornerRadius: Double = 0, alpha: Double = 1.0) {
    let iw = Double(img.width)
    let ih = Double(img.height)
    guard iw > 0 && ih > 0 else { return }
    let rw = Double(rect.width)
    let rh = Double(rect.height)
    let scale = min(rw / iw, rh / ih)
    let dw = iw * scale
    let dh = ih * scale
    let dx = Double(rect.minX) + (rw - dw) * 0.5
    let dy = Double(rect.minY) + (rh - dh) * 0.5

    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))
    if cornerRadius > 0 {
        ctx.addPath(CGPath(roundedRect: rect, cornerWidth: CGFloat(cornerRadius), cornerHeight: CGFloat(cornerRadius), transform: nil))
        ctx.clip()
    } else {
        ctx.clip(to: rect)
    }
    ctx.setFillColor(RGBA(hex: 0x050B14).cgColor)
    ctx.fill(rect)
    ctx.translateBy(x: CGFloat(dx), y: CGFloat(dy + dh))
    ctx.scaleBy(x: 1, y: -1)
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: dw, height: dh))
    ctx.restoreGState()
}

func drawImageTopLeft(_ ctx: CGContext, _ img: CGImage, rect: CGRect, alpha: Double = 1.0) {
    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))
    ctx.translateBy(x: rect.minX, y: rect.maxY)
    ctx.scaleBy(x: 1, y: -1)
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: rect.width, height: rect.height))
    ctx.restoreGState()
}

func roundedRectPath(_ rect: CGRect, radius: Double) -> CGPath {
    CGPath(roundedRect: rect, cornerWidth: CGFloat(radius), cornerHeight: CGFloat(radius), transform: nil)
}

func fillRoundedRect(_ ctx: CGContext, _ rect: CGRect, radius: Double, fill: RGBA,
                     stroke: RGBA? = nil, lineWidth: Double = 1.0) {
    let path = roundedRectPath(rect, radius: radius)
    ctx.saveGState()
    ctx.addPath(path)
    ctx.setFillColor(fill.cgColor)
    ctx.fillPath()
    if let st = stroke {
        ctx.addPath(path)
        ctx.setStrokeColor(st.cgColor)
        ctx.setLineWidth(CGFloat(lineWidth))
        ctx.strokePath()
    }
    ctx.restoreGState()
}

func drawGlassCard(_ ctx: CGContext, rect: CGRect, radius: Double = 20, alpha: Double = 1.0,
                   accentBorder: RGBA = C_BORDER, tintTop: RGBA? = nil) {
    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))
    let path = roundedRectPath(rect, radius: radius)

    // Fast layered ambient drop shadow (30x faster than CPU Gaussian blur)
    let s1 = rect.insetBy(dx: -12, dy: -10).offsetBy(dx: 0, dy: 12)
    ctx.addPath(roundedRectPath(s1, radius: radius + 10))
    ctx.setFillColor(RGBA(0, 0, 0, 0.22).cgColor)
    ctx.fillPath()
    let s2 = rect.insetBy(dx: -5, dy: -4).offsetBy(dx: 0, dy: 6)
    ctx.addPath(roundedRectPath(s2, radius: radius + 4))
    ctx.setFillColor(RGBA(0, 0, 0, 0.34).cgColor)
    ctx.fillPath()

    ctx.saveGState()
    ctx.addPath(path)
    ctx.clip()
    let topC = tintTop ?? RGBA(0.082, 0.145, 0.225, 0.90)
    let botC = RGBA(0.030, 0.056, 0.102, 0.96)
    let grad = CGGradient(colorsSpace: colorSpace, colors: [topC.cgColor, botC.cgColor] as CFArray, locations: [0, 1])!
    ctx.drawLinearGradient(grad, start: CGPoint(x: rect.minX, y: rect.minY), end: CGPoint(x: rect.maxX, y: rect.maxY), options: [])

    let sheen = CGGradient(colorsSpace: colorSpace, colors: [
        accentBorder.withAlpha(0.0).cgColor,
        accentBorder.withAlpha(0.65).cgColor,
        accentBorder.withAlpha(0.0).cgColor
    ] as CFArray, locations: [0.0, 0.5, 1.0])!
    ctx.saveGState()
    ctx.clip(to: CGRect(x: rect.minX, y: rect.minY, width: rect.width, height: 2.0))
    ctx.drawLinearGradient(sheen, start: CGPoint(x: rect.minX, y: rect.minY), end: CGPoint(x: rect.maxX, y: rect.minY), options: [])
    ctx.restoreGState()
    ctx.restoreGState()

    ctx.addPath(path)
    ctx.setStrokeColor(accentBorder.cgColor)
    ctx.setLineWidth(1.3)
    ctx.strokePath()
    ctx.restoreGState()
}

func drawShowcaseWindow(_ ctx: CGContext, img: CGImage?, rect: CGRect, title: String, badge: String,
                        assets: Assets, alpha: Double, accent: RGBA = C_CYAN, panY: Double = 0.5, aspectFit: Bool = false) {
    guard alpha > 0.01 else { return }
    drawGlassCard(ctx, rect: rect, radius: 22, alpha: alpha, accentBorder: accent.withAlpha(0.35))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))
    let barH: Double = 40
    let dx = Double(rect.minX) + 18
    let dy = Double(rect.minY) + 20
    for i in 0..<3 {
        ctx.setFillColor(RGBA(0.6, 0.72, 0.84, 0.36).cgColor)
        ctx.fillEllipse(in: CGRect(x: dx + Double(i) * 16, y: dy - 4.5, width: 9, height: 9))
    }
    _ = drawText(ctx, title, x: Double(rect.minX) + 78, y: Double(rect.minY) + 12,
                 font: assets.ctFont(assets.monoReg, size: 13.5), color: C_MUTED, tracking: 0.8)
    _ = drawText(ctx, badge, x: Double(rect.maxX) - 20, y: Double(rect.minY) + 12,
                 font: assets.ctFont(assets.monoMed, size: 12.5), color: accent, tracking: 1.4, align: 2)

    ctx.setStrokeColor(RGBA(0.65, 0.92, 0.98, 0.14).cgColor)
    ctx.setLineWidth(1.0)
    ctx.move(to: CGPoint(x: rect.minX, y: rect.minY + CGFloat(barH)))
    ctx.addLine(to: CGPoint(x: rect.maxX, y: rect.minY + CGFloat(barH)))
    ctx.strokePath()

    let imgRect = CGRect(x: rect.minX + 6, y: rect.minY + CGFloat(barH) + 5, width: rect.width - 12, height: rect.height - CGFloat(barH) - 11)
    if let image = img {
        if aspectFit {
            drawImageAspectFit(ctx, image, rect: imgRect, cornerRadius: 15, alpha: 1.0)
        } else {
            drawImageAspectFill(ctx, image, rect: imgRect, cornerRadius: 15, alpha: 1.0, panY: panY)
        }
    }
    ctx.restoreGState()
}

func drawGlowOrb(_ ctx: CGContext, cx: Double, cy: Double, radius: Double, color: RGBA) {
    let grad = CGGradient(colorsSpace: colorSpace, colors: [
        color.cgColor, color.withAlpha(Double(color.a) * 0.34).cgColor, color.withAlpha(0.0).cgColor
    ] as CFArray, locations: [0.0, 0.44, 1.0])!
    ctx.drawRadialGradient(grad, startCenter: CGPoint(x: cx, y: cy), startRadius: 0, endCenter: CGPoint(x: cx, y: cy), endRadius: CGFloat(radius), options: [])
}

func drawPill(_ ctx: CGContext, text: String, x: Double, y: Double, font: CTFont,
              color: RGBA, bg: RGBA, border: RGBA, padX: Double = 18, padY: Double = 9, alpha: Double = 1.0) -> Double {
    let attrs: [CFString: Any] = [kCTFontAttributeName: font]
    let line = CTLineCreateWithAttributedString(CFAttributedStringCreate(nil, text as CFString, attrs as CFDictionary)!)
    let tw = Double(CTLineGetBoundsWithOptions(line, []).width)
    let th = Double(CTFontGetAscent(font) + CTFontGetDescent(font))
    let rect = CGRect(x: x, y: y, width: tw + padX * 2, height: th + padY * 2)
    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))
    fillRoundedRect(ctx, rect, radius: Double(rect.height) * 0.5, fill: bg, stroke: border, lineWidth: 1.25)
    _ = drawText(ctx, text, x: x + padX, y: y + padY - 1, font: font, color: color)
    ctx.restoreGState()
    return Double(rect.width)
}

func drawGradientRule(_ ctx: CGContext, x: Double, y: Double, width: Double, alpha: Double = 1.0) {
    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))
    let grad = CGGradient(colorsSpace: colorSpace, colors: [C_CYAN.cgColor, C_GOLD.cgColor] as CFArray, locations: [0, 1])!
    ctx.clip(to: CGRect(x: x, y: y, width: width, height: 3.0))
    ctx.drawLinearGradient(grad, start: CGPoint(x: x, y: y), end: CGPoint(x: x + width, y: y), options: [])
    ctx.restoreGState()
}

// MARK: - 3D Silk-Wave Grain Field Backdrop

final class GrainWaveBackdrop {
    let cols = 56
    let rows = 28
    var px: [Double]
    var py: [Double]
    var pa: [Double]
    var pr: [Double]

    init() {
        let n = cols * rows
        px = [Double](repeating: 0, count: n)
        py = [Double](repeating: 0, count: n)
        pa = [Double](repeating: 0, count: n)
        pr = [Double](repeating: 0, count: n)
    }

    func draw(_ ctx: CGContext, t: Double, assets: Assets) {
        let bgGrad = CGGradient(colorsSpace: colorSpace, colors: [
            RGBA(hex: 0x050B14).cgColor,
            RGBA(hex: 0x091322).cgColor,
            RGBA(hex: 0x060D18).cgColor
        ] as CFArray, locations: [0.0, 0.52, 1.0])!
        ctx.drawLinearGradient(bgGrad, start: CGPoint(x: 0, y: 0), end: CGPoint(x: CGFloat(W), y: CGFloat(H)), options: [])

        // Soft maritime + harvest atmospheric glows
        let warmShift = 0.5 + 0.5 * sin(t * 0.14)
        drawGlowOrb(ctx, cx: 420 + sin(t * 0.12) * 80, cy: 260, radius: 560, color: C_CYAN.withAlpha(0.065))
        drawGlowOrb(ctx, cx: 1460, cy: 520 + cos(t * 0.10) * 60, radius: 540, color: C_GOLD.withAlpha(0.045 + warmShift * 0.02))

        // Project 3D wavy architectural mesh
        let cx = Double(W) * 0.52
        let cy = Double(H) * 0.59
        let fov = 1120.0
        let pitch = 0.36

        for r in 0..<rows {
            let v = Double(r) / Double(rows - 1)
            let zBase = 2.0 + v * 9.8
            for c in 0..<cols {
                let idx = r * cols + c
                let u = (Double(c) / Double(cols - 1) - 0.5) * 2.0
                let xW = u * 11.2
                let wave = sin(xW * 0.56 + t * 0.55 + v * 3.8) * 0.48
                         + cos(xW * 0.30 - t * 0.38 + v * 2.4) * 0.34
                let yW = 1.65 + wave
                let yRot = yW * cos(pitch) - zBase * sin(pitch) * 0.12
                let zRot = zBase + yW * sin(pitch) * 0.15
                let s = fov / (zRot * 3.85)
                px[idx] = cx + xW * s
                py[idx] = cy + yRot * s * 0.85
                pa[idx] = sin(v * Double.pi) * (1.0 - abs(u) * 0.42)
                pr[idx] = max(2.0, (1.0 - v * 0.62) * 7.5)
            }
        }

        // Subtle horizon contour lines
        ctx.saveGState()
        ctx.setLineWidth(0.75)
        for r in stride(from: 2, to: rows - 1, by: 3) {
            let rowAlpha = sin(Double(r) / Double(rows - 1) * Double.pi) * 0.075
            ctx.setStrokeColor(C_CYAN.withAlpha(rowAlpha).cgColor)
            let base = r * cols
            ctx.move(to: CGPoint(x: px[base], y: py[base]))
            for c in 1..<cols {
                ctx.addLine(to: CGPoint(x: px[base + c], y: py[base + c]))
            }
            ctx.strokePath()
        }
        ctx.restoreGState()

        // Luminous grain bokeh nodes
        for r in 0..<rows {
            for c in 0..<cols {
                let idx = r * cols + c
                let x = px[idx]; let y = py[idx]
                if x < -40 || x > Double(W) + 40 || y < -40 || y > Double(H) + 40 { continue }
                let a = pa[idx]
                if a < 0.04 { continue }
                let isGold = ((c * 11 + r * 17) % 13 == 0)
                let sprite = isGold ? assets.spriteGold! : (r < 12 ? assets.spriteSharp! : (r < 24 ? assets.spriteMid! : assets.spriteBokeh!))
                let sz = pr[idx] * (isGold ? 1.45 : 1.0)
                drawImageTopLeft(ctx, sprite, rect: CGRect(x: x - sz * 0.5, y: y - sz * 0.5, width: sz, height: sz), alpha: a * (isGold ? 0.82 : 0.52))
            }
        }
    }
}

// MARK: - Orbital MillOS Astrolabe Crest

func drawMillCrest(_ ctx: CGContext, cx: Double, cy: Double, radius: Double, t: Double, assets: Assets, alpha: Double) {
    guard alpha > 0.01 else { return }
    ctx.saveGState()
    ctx.setAlpha(CGFloat(clamp01(alpha)))

    drawGlowOrb(ctx, cx: cx, cy: cy, radius: radius * 1.45, color: C_CYAN.withAlpha(0.14))
    drawGlowOrb(ctx, cx: cx + radius * 0.15, cy: cy - radius * 0.15, radius: radius * 0.9, color: C_GOLD.withAlpha(0.08))

    // Outer calibrated compass ticks
    let outerR = radius * 1.18
    ctx.setStrokeColor(C_CYAN.withAlpha(0.16).cgColor)
    ctx.setLineWidth(1.0)
    ctx.strokeEllipse(in: CGRect(x: cx - outerR, y: cy - outerR, width: outerR * 2, height: outerR * 2))
    for i in 0..<36 {
        let ang = Double(i) * (Double.pi * 2.0 / 36.0) + t * 0.03
        let isMajor = i % 3 == 0
        let r0 = outerR - (isMajor ? 10.0 : 5.0)
        let r1 = outerR + (isMajor ? 4.0 : 0.0)
        ctx.setStrokeColor((isMajor ? C_TEAL : C_CYAN).withAlpha(isMajor ? 0.42 : 0.18).cgColor)
        ctx.setLineWidth(isMajor ? 1.4 : 0.9)
        ctx.move(to: CGPoint(x: cx + cos(ang) * r0, y: cy + sin(ang) * r0))
        ctx.addLine(to: CGPoint(x: cx + cos(ang) * r1, y: cy + sin(ang) * r1))
        ctx.strokePath()
    }

    // Three tilted elliptical telemetry orbits (Zones, SCADA, AI)
    let orbits: [(Double, Double, Double, RGBA, Double)] = [
        (radius * 1.06, radius * 0.40, -0.34, C_CYAN, 0.55),
        (radius * 0.96, radius * 0.36,  0.26, C_GOLD, -0.42),
        (radius * 0.82, radius * 0.48,  1.05, C_TEAL, 0.38),
    ]
    for (idx, (rx, ry, rot, col, spd)) in orbits.enumerated() {
        ctx.saveGState()
        ctx.translateBy(x: CGFloat(cx), y: CGFloat(cy))
        ctx.rotate(by: CGFloat(rot))
        ctx.setStrokeColor(col.withAlpha(0.45).cgColor)
        ctx.setLineWidth(1.6)
        ctx.strokeEllipse(in: CGRect(x: -rx, y: -ry, width: rx * 2, height: ry * 2))

        // Orbiting glowing node
        let ang = t * spd + Double(idx) * 2.1
        let nx = cos(ang) * rx
        let ny = sin(ang) * ry
        drawGlowOrb(ctx, cx: nx, cy: ny, radius: 18, color: col.withAlpha(0.75))
        ctx.setFillColor(C_TEXT.cgColor)
        ctx.fillEllipse(in: CGRect(x: nx - 3.5, y: ny - 3.5, width: 7, height: 7))
        ctx.restoreGState()
    }

    // Center dark glass medallion + MillOS waterwheel-grain mark (seamless blend, zero square edge)
    let medR = radius * 0.46
    let medRect = CGRect(x: cx - medR, y: cy - medR, width: medR * 2, height: medR * 2)
    ctx.setFillColor(RGBA(hex: 0x051015, a: 0.98).cgColor)
    ctx.fillEllipse(in: medRect)

    if let mark = assets.markImg {
        ctx.saveGState()
        ctx.addEllipse(in: medRect.insetBy(dx: 4, dy: 4))
        ctx.clip()
        ctx.setBlendMode(.lighten)
        let mSz = medR * 1.48
        drawImageTopLeft(ctx, mark, rect: CGRect(x: cx - mSz * 0.5, y: cy - mSz * 0.5, width: mSz, height: mSz), alpha: 0.98)
        ctx.restoreGState()
    }
    ctx.setStrokeColor(C_CYAN.withAlpha(0.55).cgColor)
    ctx.setLineWidth(2.0)
    ctx.strokeEllipse(in: medRect)
    ctx.restoreGState()
}

// MARK: - Persistent Top Bar & Progress Footer

func activeChapterLabel(_ t: Double) -> String {
    if t < T02_START { return "01 · LIVING MILL" }
    if t < T03_START { return "02 · FOUR ZONES" }
    if t < T04_START { return "03 · ORDER TO DISPATCH" }
    if t < T05_START { return "04 · SIMULATED SCADA" }
    if t < T06_START { return "05 · DUAL-BRAIN PARTNER" }
    if t < T07_START { return "06 · WORKPLACE LAB" }
    if t < T08_START { return "07 · FIRST-PERSON FLOOR" }
    if t < T09_START { return "08 · OPEN ARCHITECTURE" }
    return "09 · STEP INSIDE"
}

func drawChrome(_ ctx: CGContext, t: Double, assets: Assets) {
    let chromeAlpha = smoothstep(0.0, 1.0, t) * (1.0 - smoothstep(TOTAL_DUR - 1.2, TOTAL_DUR - 0.1, t))
    guard chromeAlpha > 0.01 else { return }
    ctx.saveGState()
    ctx.setAlpha(CGFloat(chromeAlpha))

    if let mark = assets.markImg {
        drawImageTopLeft(ctx, mark, rect: CGRect(x: 78, y: 42, width: 32, height: 32), alpha: 0.95)
    }
    _ = drawText(ctx, "MillOS", x: 122, y: 46, font: assets.ctFont(assets.displayBold, size: 20), color: C_TEXT, tracking: 0.5)
    _ = drawText(ctx, "/  3D GRAIN MILL SIMULATOR", x: 205, y: 50, font: assets.ctFont(assets.monoReg, size: 13), color: C_MUTED, tracking: 1.8)

    _ = drawText(ctx, activeChapterLabel(t), x: Double(W) - 78, y: 50,
                 font: assets.ctFont(assets.monoMed, size: 13), color: C_TEAL.withAlpha(0.88), tracking: 2.2, align: 2)

    // Razor-thin progress bar at bottom edge
    let barY = Double(H) - 18
    let barW = Double(W) - 156
    ctx.setFillColor(RGBA(0.65, 0.85, 0.95, 0.14).cgColor)
    ctx.fill(CGRect(x: 78, y: barY, width: barW, height: 2.5))
    let progW = barW * clamp01(t / TOTAL_DUR)
    if progW > 1 {
        drawGradientRule(ctx, x: 78, y: barY, width: progW, alpha: 0.9)
    }
    ctx.restoreGState()
}

// MARK: - Scene 01: Opening Hero (0.00 - 20.35s)

func drawScene01(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T01_START, T01_END)
    guard a > 0.01 else { return }

    let kA = a * ramp(t, 0.6, 0.8)
    let hA = a * ramp(t, 1.2, 0.9)
    let p1A = a * ramp(t, 5.4, 0.8)
    let p2A = a * ramp(t, 8.8, 0.8)
    let p3A = a * ramp(t, 12.0, 0.8)
    let subA = a * ramp(t, 13.0, 0.9)
    let crestA = a * ramp(t, 0.8, 1.2)

    let lx = 110.0
    _ = drawText(ctx, "BROWSER-BASED 3D INDUSTRIAL DIGITAL TWIN", x: lx, y: 202,
                 font: assets.ctFont(assets.monoMed, size: 16), color: C_TEAL.withAlpha(kA), tracking: 3.2)

    let slideH = (1.0 - ramp(t, 1.2, 0.9)) * 20.0
    _ = drawText(ctx, "A living grain mill", x: lx, y: 248 + slideH,
                 font: assets.ctFont(assets.displayBold, size: 84), color: C_TEXT.withAlpha(hA), tracking: -2.6)
    _ = drawText(ctx, "in your browser.", x: lx, y: 340 + slideH,
                 font: assets.ctFont(assets.displayBold, size: 84), color: C_CYAN.withAlpha(hA), tracking: -2.6)

    drawGradientRule(ctx, x: lx, y: 454, width: 112 * ramp(t, 2.2, 0.8), alpha: hA)

    let pillars: [(String, String, RGBA, Double)] = [
        ("01", "15 interactive machines across 4 zones", C_CYAN, p1A),
        ("02", "122 simulated SCADA tags & live interlocks", C_GOLD, p2A),
        ("03", "Dual-brain partner & bilateral workplace lab", C_SKY, p3A),
    ]
    for (i, (num, label, col, pa)) in pillars.enumerated() {
        let py = 498.0 + Double(i) * 68.0
        let off = (1.0 - pa) * 18.0
        let r = CGRect(x: lx + off, y: py, width: 570, height: 52)
        fillRoundedRect(ctx, r, radius: 13, fill: RGBA(0.05, 0.095, 0.16, 0.78 * pa), stroke: col.withAlpha(0.32 * pa), lineWidth: 1.2)
        ctx.setFillColor(col.withAlpha(pa).cgColor)
        ctx.fillEllipse(in: CGRect(x: lx + off + 18, y: py + 21, width: 10, height: 10))
        _ = drawText(ctx, num, x: lx + off + 38, y: py + 16, font: assets.ctFont(assets.monoMed, size: 16), color: col.withAlpha(pa))
        _ = drawText(ctx, label, x: lx + off + 78, y: py + 14, font: assets.ctFont(assets.bodyMed, size: 20), color: C_TEXT.withAlpha(pa))
    }

    _ = drawWrappedText(ctx, "Turn raw wheat and corn into bagged flour inside an inhabited valley, village, and railway.",
                        x: lx, y: 734, width: 640, font: assets.ctFont(assets.bodyReg, size: 24), color: C_MUTED.withAlpha(subA), lineHeight: 36)

    // Right: luminous orbital crest with subtle real mill preview tucked cleanly below on late beat
    drawMillCrest(ctx, cx: 1385, cy: 500, radius: 248, t: t, assets: assets, alpha: crestA)
}

// MARK: - Scene 02: Four Production Zones (20.35 - 51.43s)

func drawScene02(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T02_START, T02_END)
    guard a > 0.01 else { return }

    let headA = a * ramp(t, T02_START + 0.3, 0.7)
    _ = drawText(ctx, "FOUR PRODUCTION ZONES", x: 110, y: 124,
                 font: assets.ctFont(assets.monoMed, size: 15), color: C_TEAL.withAlpha(headA), tracking: 3.0)
    _ = drawText(ctx, "From raw storage to 42 bags a minute.", x: 110, y: 156,
                 font: assets.ctFont(assets.displayBold, size: 54), color: C_TEXT.withAlpha(headA), tracking: -1.5)

    // Determine which zone is currently spoken (measured whisper timing inside 20.35..51.43)
    let activeZone: Int
    if t < 27.6 { activeZone = 0 }        // Silos Alpha-Epsilon
    else if t < 36.1 { activeZone = 1 }   // Roller Mills R.M. 101-104
    else if t < 40.4 { activeZone = 2 }   // Elevated Plansifters A-C
    else { activeZone = 3 }               // Packer Lines 1-3

    // Top Interactive Flow Diagram (4 zone nodes connected by animated grain streams)
    let zones: [(String, String, String, String, RGBA)] = [
        ("ZONE 01", "5 Silos", "Alpha to Epsilon", "Real-time grain level tracking", C_CYAN),
        ("ZONE 02", "4 Roller Mills", "R.M. 101 to 104", "RPM, temperature & vibration", C_TEAL),
        ("ZONE 03", "3 Plansifters", "A, B, C · y = 9m", "Oscillating flour grading", C_GOLD),
        ("ZONE 04", "3 Packer Lines", "42 bags / min", "Sealed flour pallets to dispatch", C_EMERALD),
    ]

    let cardW = 368.0
    let gap = 74.0
    let startX = 110.0
    let rowY = 252.0

    // Animated connecting grain streams between zone cards
    for i in 0..<3 {
        let x0 = startX + Double(i) * (cardW + gap) + cardW
        let x1 = x0 + gap
        let yMid = rowY + 86.0
        let lit = i < activeZone ? 0.85 : 0.25
        ctx.saveGState()
        ctx.setAlpha(CGFloat(a))
        ctx.setStrokeColor(C_CYAN.withAlpha(0.28).cgColor)
        ctx.setLineWidth(4.0)
        ctx.move(to: CGPoint(x: x0, y: yMid))
        ctx.addLine(to: CGPoint(x: x1, y: yMid))
        ctx.strokePath()

        // Flowing luminous grain beads
        for p in 0..<3 {
            let frac = (t * 0.85 + Double(p) / 3.0).truncatingRemainder(dividingBy: 1.0)
            let bx = lerp(x0 + 6, x1 - 6, frac)
            drawGlowOrb(ctx, cx: bx, cy: yMid, radius: 12, color: (i == 2 ? C_GOLD : C_CYAN).withAlpha(lit))
            ctx.setFillColor(C_TEXT.withAlpha(lit).cgColor)
            ctx.fillEllipse(in: CGRect(x: bx - 3, y: yMid - 3, width: 6, height: 6))
        }
        ctx.restoreGState()
    }

    for (i, (kicker, title, spec, detail, col)) in zones.enumerated() {
        let enter = ramp(t, T02_START + 0.6 + Double(i) * 0.22, 0.7)
        let isFocused = (i == activeZone)
        let cx = startX + Double(i) * (cardW + gap)
        let rect = CGRect(x: cx, y: rowY + (1.0 - enter) * 18.0, width: cardW, height: 172)
        drawGlassCard(ctx, rect: rect, radius: 18, alpha: a * enter,
                      accentBorder: col.withAlpha(isFocused ? 0.85 : 0.22),
                      tintTop: isFocused ? col.withAlpha(0.22) : nil)
        ctx.saveGState()
        ctx.setAlpha(CGFloat(a * enter))
        _ = drawText(ctx, kicker, x: cx + 24, y: Double(rect.minY) + 22, font: assets.ctFont(assets.monoMed, size: 13), color: col, tracking: 2.2)
        _ = drawText(ctx, title, x: cx + 24, y: Double(rect.minY) + 48, font: assets.ctFont(assets.displayBold, size: 30), color: C_TEXT, tracking: -0.6)
        _ = drawText(ctx, spec, x: cx + 24, y: Double(rect.minY) + 92, font: assets.ctFont(assets.monoReg, size: 15), color: isFocused ? C_TEXT : C_MUTED)
        _ = drawText(ctx, detail, x: cx + 24, y: Double(rect.minY) + 124, font: assets.ctFont(assets.bodyReg, size: 16), color: C_MUTED)
        ctx.restoreGState()
    }

    // Lower Half: Framed live Milling Hall capture + Right Callout Metrics Card
    let winA = a * ramp(t, T02_START + 1.4, 0.9)
    let imgToShow = (activeZone == 0) ? assets.hallExterior : assets.millingFloor
    let winTitle = (activeZone == 0) ? "ZONE 01 · SILO BATTERY & GLASS MILLING HALL" : "ZONES 02-04 · ROLLER MILLS, PLANSIFTERS & CONVEYORS"
    drawShowcaseWindow(ctx, img: imgToShow, rect: CGRect(x: 110, y: 462, width: 1060, height: 548),
                       title: winTitle, badge: "LIVE 3D FLOOR", assets: assets, alpha: winA, accent: C_CYAN)

    let sideRect = CGRect(x: 1206, y: 462, width: 604, height: 548)
    drawGlassCard(ctx, rect: sideRect, radius: 22, alpha: winA, accentBorder: C_GOLD.withAlpha(0.32))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(winA))
    _ = drawText(ctx, "LIVE PRODUCTION PROFILE", x: 1242, y: 498, font: assets.ctFont(assets.monoMed, size: 14), color: C_GOLD, tracking: 2.4)
    _ = drawText(ctx, "Every stage stays visible.", x: 1242, y: 530, font: assets.ctFont(assets.displayBold, size: 34), color: C_TEXT, tracking: -0.8)
    _ = drawWrappedText(ctx, "Click any silo, roller mill, plansifter, or packer in the 3D hall to inspect live telemetry, active work orders, and maintenance headroom.",
                        x: 1242, y: 586, width: 530, font: assets.ctFont(assets.bodyReg, size: 20), color: C_MUTED, lineHeight: 30)

    let stats: [(String, String, RGBA)] = [
        ("15", "Interactive machines with live load", C_CYAN),
        ("4", "Connected vertical & floor zones", C_TEAL),
        ("42 / min", "Peak packer line bagging cadence", C_GOLD),
    ]
    for (i, (val, lbl, col)) in stats.enumerated() {
        let sy = 716.0 + Double(i) * 84.0
        fillRoundedRect(ctx, CGRect(x: 1242, y: sy, width: 532, height: 68), radius: 14,
                        fill: RGBA(0.03, 0.06, 0.11, 0.85), stroke: col.withAlpha(0.28), lineWidth: 1.2)
        _ = drawText(ctx, val, x: 1266, y: sy + 16, font: assets.ctFont(assets.displayBold, size: 30), color: col)
        _ = drawText(ctx, lbl, x: 1412, y: sy + 23, font: assets.ctFont(assets.bodyMed, size: 17.5), color: C_TEXT)
    }
    ctx.restoreGState()
}

// MARK: - Scene 03: Order to Dispatch Execution (51.43 - 77.61s)

func drawScene03(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T03_START, T03_END)
    guard a > 0.01 else { return }

    let headA = a * ramp(t, T03_START + 0.3, 0.7)
    _ = drawText(ctx, "ORDER TO DISPATCH EXECUTION", x: 110, y: 124,
                 font: assets.ctFont(assets.monoMed, size: 15), color: C_GOLD.withAlpha(headA), tracking: 3.0)
    _ = drawText(ctx, "Commercial orders drive physical flow.", x: 110, y: 156,
                 font: assets.ctFont(assets.displayBold, size: 54), color: C_TEXT.withAlpha(headA), tracking: -1.5)

    // Left Column: Recipe routing & logistics interlock pipeline
    let leftX = 110.0
    let rCardA = a * ramp(t, T03_START + 1.0, 0.8)
    drawGlassCard(ctx, rect: CGRect(x: leftX, y: 256, width: 676, height: 220), radius: 20, alpha: rCardA, accentBorder: C_GOLD.withAlpha(0.36))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(rCardA))
    _ = drawText(ctx, "RECIPE ROUTING & MASS CONSERVATION", x: leftX + 28, y: 284, font: assets.ctFont(assets.monoMed, size: 13.5), color: C_GOLD, tracking: 2.0)

    // Two clean recipe rows
    let recipes: [(String, String, String, RGBA)] = [
        ("WHEAT COMMITMENT", "Roller Mills -> Plansifters -> Strong Flour", "Batch genealogy preserved", C_CYAN),
        ("CORN COMMITMENT",  "Roller Mills -> Plansifters -> Fine Semolina", "Mass conserved to release", C_GOLD),
    ]
    for (i, (src, pathTxt, note, col)) in recipes.enumerated() {
        let ry = 322.0 + Double(i) * 72.0
        fillRoundedRect(ctx, CGRect(x: leftX + 28, y: ry, width: 620, height: 58), radius: 12,
                        fill: RGBA(0.03, 0.06, 0.11, 0.86), stroke: col.withAlpha(0.30), lineWidth: 1.1)
        _ = drawText(ctx, src, x: leftX + 46, y: ry + 11, font: assets.ctFont(assets.monoMed, size: 12.5), color: col, tracking: 1.4)
        _ = drawText(ctx, pathTxt, x: leftX + 46, y: ry + 30, font: assets.ctFont(assets.bodyMed, size: 17), color: C_TEXT)
        _ = drawText(ctx, note, x: leftX + 632, y: ry + 20, font: assets.ctFont(assets.bodyReg, size: 14), color: C_MUTED, align: 2)
    }
    ctx.restoreGState()

    // Interlock Checklist Card (lights up sequentially with narration!)
    let ilA = a * ramp(t, T03_START + 9.0, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: leftX, y: 504, width: 676, height: 506), radius: 20, alpha: ilA, accentBorder: C_EMERALD.withAlpha(0.34))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(ilA))
    _ = drawText(ctx, "LIVE LOGISTICS INTERLOCKS", x: leftX + 28, y: 534, font: assets.ctFont(assets.monoMed, size: 13.5), color: C_EMERALD, tracking: 2.0)

    let gates: [(String, String, Double, RGBA)] = [
        ("01  Quality Release Gate", "Finished pallets stay held until lab release clears", T03_START + 10.0, C_TEAL),
        ("02  Crewed Forklift Dispatch", "Autonomous paths yield to trucks & bay states", T03_START + 14.5, C_CYAN),
        ("03  Docked Truck Interlock", "Shipping trucks load strictly while docked at bay", T03_START + 18.0, C_GOLD),
        ("04  Departed Manifest Credit", "Revenue credits only when the manifest departs", T03_START + 21.0, C_EMERALD),
    ]
    for (i, (title, desc, triggerT, col)) in gates.enumerated() {
        let gy = 582.0 + Double(i) * 100.0
        let lit = ramp(t, triggerT, 0.7)
        fillRoundedRect(ctx, CGRect(x: leftX + 28, y: gy, width: 620, height: 82), radius: 14,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: col.withAlpha(0.18 + lit * 0.55), lineWidth: 1.3)
        _ = drawText(ctx, title, x: leftX + 48, y: gy + 16, font: assets.ctFont(assets.displayBold, size: 22), color: C_TEXT)
        _ = drawText(ctx, desc, x: leftX + 48, y: gy + 47, font: assets.ctFont(assets.bodyReg, size: 16.5), color: C_MUTED)
        _ = drawPill(ctx, text: lit > 0.5 ? "VERIFIED" : "WAITING", x: leftX + 516, y: gy + 24,
                     font: assets.ctFont(assets.monoMed, size: 12.5),
                     color: lit > 0.5 ? col : C_SUBTLE,
                     bg: (lit > 0.5 ? col : C_SUBTLE).withAlpha(0.14),
                     border: (lit > 0.5 ? col : C_SUBTLE).withAlpha(0.45), padX: 14, padY: 7)
    }
    ctx.restoreGState()

    // Right Column: Framed 16:9 real Order-to-Dispatch capture (100% uncropped) + Shift Economics Footer
    let winA = a * ramp(t, T03_START + 1.5, 0.9)
    drawShowcaseWindow(ctx, img: assets.deliveryOps, rect: CGRect(x: 822, y: 256, width: 988, height: 604),
                       title: "OPERATIONS CAMPAIGN · RIVERSIDE BAKERS' COOPERATIVE", badge: "6,000 KG ORDER",
                       assets: assets, alpha: winA, accent: C_GOLD, aspectFit: true)
    drawGlassCard(ctx, rect: CGRect(x: 822, y: 884, width: 988, height: 126), radius: 18, alpha: winA, accentBorder: C_CYAN.withAlpha(0.30))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(winA))
    _ = drawText(ctx, "SHIFT RESULT ACCOUNTING", x: 854, y: 908, font: assets.ctFont(assets.monoMed, size: 13.5), color: C_TEAL, tracking: 2.0)
    _ = drawWrappedText(ctx, "Revenue, energy, maintenance, waste, demurrage, and late penalties reconcile directly against departed manifests across desktop and mobile views.",
                        x: 854, y: 938, width: 924, font: assets.ctFont(assets.bodyReg, size: 18), color: C_TEXT, lineHeight: 27)
    ctx.restoreGState()
}

// MARK: - Scene 04: Simulated SCADA & ISA-18.2 (77.61 - 103.85s)

func drawScene04(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T04_START, T04_END)
    guard a > 0.01 else { return }

    let headA = a * ramp(t, T04_START + 0.3, 0.7)
    _ = drawText(ctx, "SIMULATED INDUSTRIAL TELEMETRY", x: 110, y: 124,
                 font: assets.ctFont(assets.monoMed, size: 15), color: C_CYAN.withAlpha(headA), tracking: 3.0)
    _ = drawText(ctx, "122 SCADA tags with control-room discipline.", x: 110, y: 156,
                 font: assets.ctFont(assets.displayBold, size: 52), color: C_TEXT.withAlpha(headA), tracking: -1.4)

    // Top 4 KPI Glass Tiles
    let kpis: [(String, String, RGBA)] = [
        ("122", "Live SCADA tags", C_CYAN),
        ("24h", "Historian retention", C_TEAL),
        ("ISA-18.2", "Alarm state model", C_GOLD),
        ("6", "Protocol adapters", C_SKY),
    ]
    for (i, (val, lbl, col)) in kpis.enumerated() {
        let ka = a * ramp(t, T04_START + 0.8 + Double(i) * 0.25, 0.7)
        let kx = 110.0 + Double(i) * 432.0
        drawGlassCard(ctx, rect: CGRect(x: kx, y: 248, width: 404, height: 124), radius: 18, alpha: ka, accentBorder: col.withAlpha(0.38))
        ctx.saveGState()
        ctx.setAlpha(CGFloat(ka))
        _ = drawText(ctx, val, x: kx + 28, y: 270, font: assets.ctFont(assets.displayBold, size: 46), color: col, tracking: -1.0)
        _ = drawText(ctx, lbl, x: kx + 28, y: 328, font: assets.ctFont(assets.bodyMed, size: 19), color: C_MUTED)
        ctx.restoreGState()
    }

    // Left Large Card: Animated 24h Multi-Channel Historian Waveform
    let hCardA = a * ramp(t, T04_START + 3.0, 0.9)
    let plotCard = CGRect(x: 110, y: 404, width: 1030, height: 604)
    drawGlassCard(ctx, rect: plotCard, radius: 22, alpha: hCardA, accentBorder: C_CYAN.withAlpha(0.32))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(hCardA))
    _ = drawText(ctx, "HISTORIAN TREND STREAM · 24H ROLLING BUFFER", x: 146, y: 438,
                 font: assets.ctFont(assets.monoMed, size: 14), color: C_TEAL, tracking: 2.0)
    _ = drawPill(ctx, text: "SIMULATED SCADA", x: 936, y: 430, font: assets.ctFont(assets.monoMed, size: 12.5),
                 color: C_EMERALD, bg: C_EMERALD.withAlpha(0.14), border: C_EMERALD.withAlpha(0.45), padX: 14, padY: 6)

    let gx = 148.0; let gy = 496.0; let gw = 954.0; let gh = 330.0
    fillRoundedRect(ctx, CGRect(x: gx, y: gy, width: gw, height: gh), radius: 14,
                    fill: RGBA(0.024, 0.048, 0.088, 0.92), stroke: C_BORDER_W, lineWidth: 1.0)

    // Gridlines
    ctx.setStrokeColor(RGBA(0.55, 0.72, 0.85, 0.12).cgColor)
    ctx.setLineWidth(1.0)
    for row in 1..<5 {
        let y = gy + Double(row) * (gh / 5.0)
        ctx.move(to: CGPoint(x: gx + 12, y: y)); ctx.addLine(to: CGPoint(x: gx + gw - 12, y: y)); ctx.strokePath()
    }

    // 3 live animated telemetry curves (RM103 Temp, Sifter A Osc, Line 3 Throughput)
    let channels: [(String, RGBA, Double, Double, Double)] = [
        ("RM103.BEARING_TEMP  68.4 C", C_GOLD, 0.34, 0.22, 1.4),
        ("SIFTER_A.OSC_HZ     4.82 Hz", C_CYAN, 0.56, 0.16, 2.1),
        ("PACKER_03.RATE      41.8 bag/m", C_EMERALD, 0.76, 0.12, 1.0),
    ]
    for (idx, (tagLabel, col, baseFrac, amp, freq)) in channels.enumerated() {
        ctx.setStrokeColor(col.withAlpha(0.92).cgColor)
        ctx.setLineWidth(2.6)
        let steps = 110
        for s in 0...steps {
            let u = Double(s) / Double(steps)
            let x = gx + 18 + u * (gw - 36)
            let phase = u * 9.0 - t * freq + Double(idx) * 1.9
            let spike = (idx == 0 && u > 0.62 && u < 0.74) ? sin((u - 0.62) / 0.12 * Double.pi) * 0.18 : 0.0
            let yNorm = clamp01(baseFrac - spike + sin(phase) * amp * 0.45 + cos(phase * 1.9) * amp * 0.22)
            let y = gy + 24 + yNorm * (gh - 48)
            if s == 0 { ctx.move(to: CGPoint(x: x, y: y)) }
            else { ctx.addLine(to: CGPoint(x: x, y: y)) }
        }
        ctx.strokePath()

        let lx = 152.0 + Double(idx) * 322.0
        fillRoundedRect(ctx, CGRect(x: lx, y: 856, width: 304, height: 50), radius: 11,
                        fill: RGBA(0.03, 0.06, 0.11, 0.9), stroke: col.withAlpha(0.35), lineWidth: 1.1)
        ctx.setFillColor(col.cgColor)
        ctx.fillEllipse(in: CGRect(x: lx + 14, y: 876, width: 10, height: 10))
        _ = drawText(ctx, tagLabel, x: lx + 34, y: 873, font: assets.ctFont(assets.monoMed, size: 13.5), color: C_TEXT)
    }

    _ = drawWrappedText(ctx, "Honest scope: MillOS simulates industrial telemetry for exploration and training without claiming formal certification or physical plant control.",
                        x: 152, y: 928, width: 940, font: assets.ctFont(assets.bodyReg, size: 17.5), color: C_MUTED, lineHeight: 26)
    ctx.restoreGState()

    // Right Column: ISA-18.2 Alarm State Machine + Protocol Adapters
    let rCardA = a * ramp(t, T04_START + 8.0, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 1176, y: 404, width: 634, height: 310), radius: 22, alpha: rCardA, accentBorder: C_GOLD.withAlpha(0.36))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(rCardA))
    _ = drawText(ctx, "ISA-18.2 ALARM LIFECYCLE", x: 1212, y: 438, font: assets.ctFont(assets.monoMed, size: 14), color: C_GOLD, tracking: 2.0)

    let states: [(String, RGBA)] = [("NORM", C_EMERALD), ("UNACK", C_ROSE), ("ACK", C_GOLD), ("RTN", C_CYAN)]
    let activeSt = Int((t - T04_START) / 2.2) % 4
    for (i, (st, col)) in states.enumerated() {
        let sx = 1212.0 + Double(i) * 144.0
        let lit = (i == activeSt)
        fillRoundedRect(ctx, CGRect(x: sx, y: 492, width: 122, height: 74), radius: 14,
                        fill: col.withAlpha(lit ? 0.24 : 0.08), stroke: col.withAlpha(lit ? 0.9 : 0.32), lineWidth: lit ? 2.0 : 1.1)
        _ = drawText(ctx, st, x: sx + 61, y: 518, font: assets.ctFont(assets.monoMed, size: 18), color: lit ? C_TEXT : col, align: 1)
    }
    _ = drawWrappedText(ctx, "Inject faults directly on any machine to watch alarm acknowledgement, shelving, and return-to-normal clearance propagate across the control room.",
                        x: 1212, y: 594, width: 560, font: assets.ctFont(assets.bodyReg, size: 18), color: C_MUTED, lineHeight: 28)
    ctx.restoreGState()

    let pCardA = a * ramp(t, T04_START + 13.0, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 1176, y: 742, width: 634, height: 266), radius: 22, alpha: pCardA, accentBorder: C_SKY.withAlpha(0.32))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(pCardA))
    _ = drawText(ctx, "6 DEVELOPMENT PROTOCOL ADAPTERS", x: 1212, y: 774, font: assets.ctFont(assets.monoMed, size: 14), color: C_SKY, tracking: 2.0)
    let adapters = ["Simulation", "MQTT", "OPC-UA", "Modbus TCP", "PI Historian", "REST Bridge"]
    for (i, ad) in adapters.enumerated() {
        let colIdx = i % 3; let rowIdx = i / 3
        let ax = 1212.0 + Double(colIdx) * 190.0
        let ay = 824.0 + Double(rowIdx) * 68.0
        fillRoundedRect(ctx, CGRect(x: ax, y: ay, width: 174, height: 50), radius: 12,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: C_SKY.withAlpha(0.30), lineWidth: 1.1)
        _ = drawText(ctx, ad, x: ax + 87, y: ay + 16, font: assets.ctFont(assets.monoMed, size: 15), color: C_TEXT, align: 1)
    }
    ctx.restoreGState()
}

// MARK: - Scene 05: Dual-Brain AI Partner (103.85 - 130.85s)

func drawScene05(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T05_START, T05_END)
    guard a > 0.01 else { return }

    let headA = a * ramp(t, T05_START + 0.3, 0.7)
    _ = drawText(ctx, "HIERARCHICAL AI PARTNER", x: 110, y: 124,
                 font: assets.ctFont(assets.monoMed, size: 15), color: C_CYAN.withAlpha(headA), tracking: 3.0)
    _ = drawText(ctx, "Fast heuristics paired with strategic foresight.", x: 110, y: 156,
                 font: assets.ctFont(assets.displayBold, size: 52), color: C_TEXT.withAlpha(headA), tracking: -1.4)

    // Left Tier: Tactical 6s Heuristic Loop
    let tA = a * ramp(t, T05_START + 3.2, 0.8)
    drawGlassCard(ctx, rect: CGRect(x: 110, y: 262, width: 516, height: 344), radius: 22, alpha: tA, accentBorder: C_CYAN.withAlpha(0.45))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(tA))
    _ = drawPill(ctx, text: "TACTICAL · 6s LOOP", x: 142, y: 294, font: assets.ctFont(assets.monoMed, size: 13.5),
                 color: C_CYAN, bg: C_CYAN.withAlpha(0.14), border: C_CYAN.withAlpha(0.48), padX: 16, padY: 7)
    _ = drawText(ctx, "Deterministic Rules", x: 142, y: 354, font: assets.ctFont(assets.displayBold, size: 32), color: C_TEXT)
    _ = drawWrappedText(ctx, "Runs offline at zero token cost. Catches overheating bearings, triggers preventive work orders, and maintains bay safety interlocks.",
                        x: 142, y: 404, width: 452, font: assets.ctFont(assets.bodyReg, size: 19), color: C_MUTED, lineHeight: 29)
    _ = drawText(ctx, "Question: What is happening right now?", x: 142, y: 544, font: assets.ctFont(assets.monoMed, size: 15), color: C_TEAL)
    ctx.restoreGState()

    // Right Tier: Strategic 45s Model (WebGPU or BYOK in page memory only)
    let sA = a * ramp(t, T05_START + 8.0, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 664, y: 262, width: 516, height: 344), radius: 22, alpha: sA, accentBorder: C_GOLD.withAlpha(0.48))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(sA))
    _ = drawPill(ctx, text: "STRATEGIC · 45s LOOP", x: 696, y: 294, font: assets.ctFont(assets.monoMed, size: 13.5),
                 color: C_GOLD, bg: C_GOLD.withAlpha(0.14), border: C_GOLD.withAlpha(0.48), padX: 16, padY: 7)
    _ = drawText(ctx, "Contextual Model", x: 696, y: 354, font: assets.ctFont(assets.displayBold, size: 32), color: C_TEXT)
    _ = drawWrappedText(ctx, "Runs locally via on-device WebGPU or with your own API key held strictly in page memory (cleared on reload). Reasons across shifts, weather, and cascades.",
                        x: 696, y: 404, width: 452, font: assets.ctFont(assets.bodyReg, size: 19), color: C_MUTED, lineHeight: 29)
    _ = drawText(ctx, "Question: Why, and what should we weigh?", x: 696, y: 544, font: assets.ctFont(assets.monoMed, size: 15), color: C_GOLD)
    ctx.restoreGState()

    // Rightmost Tall Panel: Live Priced Partner Proposal Card
    let propA = a * ramp(t, T05_START + 15.0, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 1218, y: 262, width: 592, height: 744), radius: 24, alpha: propA, accentBorder: C_TEAL.withAlpha(0.55), tintTop: C_CYAN.withAlpha(0.16))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(propA))
    _ = drawText(ctx, "PARTNER PROPOSAL · REVIEWABLE", x: 1254, y: 300, font: assets.ctFont(assets.monoMed, size: 14), color: C_TEAL, tracking: 2.2)
    _ = drawText(ctx, "Cascade & Storm Plan", x: 1254, y: 336, font: assets.ctFont(assets.displayBold, size: 36), color: C_TEXT, tracking: -0.8)
    _ = drawWrappedText(ctx, "Silo Delta at 87% is feeding Mill 103 vibration while a storm front arrives within 2 hours.",
                        x: 1254, y: 394, width: 520, font: assets.ctFont(assets.bodyReg, size: 20), color: C_MUTED, lineHeight: 30)

    let steps: [(String, String, RGBA)] = [
        ("STEP 1 · IMMEDIATE", "Divert Delta intake to Silo Epsilon to relieve Mill 103", C_CYAN),
        ("STEP 2 · SHORT-TERM", "Boost Packer Line 3 by 15% using quality headroom", C_TEAL),
        ("STEP 3 · PREPARATION", "Stage outbound pallets indoors ahead of 14:00 storm", C_GOLD),
    ]
    for (i, (k, txt, col)) in steps.enumerated() {
        let sy = 502.0 + Double(i) * 102.0
        fillRoundedRect(ctx, CGRect(x: 1254, y: sy, width: 520, height: 84), radius: 14,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: col.withAlpha(0.32), lineWidth: 1.2)
        _ = drawText(ctx, k, x: 1276, y: sy + 15, font: assets.ctFont(assets.monoMed, size: 12.5), color: col, tracking: 1.6)
        _ = drawText(ctx, txt, x: 1276, y: sy + 42, font: assets.ctFont(assets.bodyMed, size: 17.5), color: C_TEXT)
    }

    // Approval bar: Proposals, never silent overrides
    fillRoundedRect(ctx, CGRect(x: 1254, y: 836, width: 520, height: 132), radius: 16,
                    fill: RGBA(0.04, 0.09, 0.15, 0.92), stroke: C_EMERALD.withAlpha(0.42), lineWidth: 1.3)
    _ = drawText(ctx, "PRICED TRADE-OFF · NO SILENT OVERRIDES", x: 1278, y: 860, font: assets.ctFont(assets.monoMed, size: 13), color: C_EMERALD, tracking: 1.8)
    _ = drawWrappedText(ctx, "Every proposal names its machine target, cost trade-off, and reasoning so you approve, modify, or decline.",
                        x: 1278, y: 890, width: 472, font: assets.ctFont(assets.bodyReg, size: 17), color: C_TEXT, lineHeight: 25)
    ctx.restoreGState()

    // Bottom Left Banner: Three Operating Modes
    let modeA = a * ramp(t, T05_START + 11.5, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 110, y: 642, width: 1070, height: 364), radius: 22, alpha: modeA, accentBorder: C_BORDER)
    ctx.saveGState()
    ctx.setAlpha(CGFloat(modeA))
    _ = drawText(ctx, "THREE OPERATING MODES · PRIVACY BY ARCHITECTURE", x: 146, y: 676,
                 font: assets.ctFont(assets.monoMed, size: 14), color: C_CYAN, tracking: 2.0)

    let modes: [(String, String, String, RGBA)] = [
        ("Heuristic", "Tactical 6s only", "100% offline, deterministic, zero API key needed", C_CYAN),
        ("Strategic", "Model 45s only", "Evaluate pure multi-shift reasoning & planning", C_GOLD),
        ("Hybrid", "Both layers active", "Full autonomy loop with reviewable proposal cards", C_EMERALD),
    ]
    for (i, (m, sub, desc, col)) in modes.enumerated() {
        let mx = 146.0 + Double(i) * 338.0
        fillRoundedRect(ctx, CGRect(x: mx, y: 726, width: 318, height: 242), radius: 16,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: col.withAlpha(i == 2 ? 0.65 : 0.25), lineWidth: i == 2 ? 1.8 : 1.1)
        _ = drawText(ctx, m, x: mx + 24, y: 754, font: assets.ctFont(assets.displayBold, size: 28), color: col)
        _ = drawText(ctx, sub, x: mx + 24, y: 794, font: assets.ctFont(assets.monoMed, size: 14), color: C_TEXT)
        _ = drawWrappedText(ctx, desc, x: mx + 24, y: 836, width: 270, font: assets.ctFont(assets.bodyReg, size: 17.5), color: C_MUTED, lineHeight: 27)
    }
    ctx.restoreGState()
}

// MARK: - Scene 06: Bilateral Workplace Lab & Chronicle (130.85 - 159.13s)

func drawScene06(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T06_START, T06_END)
    guard a > 0.01 else { return }

    let headA = a * ramp(t, T06_START + 0.3, 0.7)
    _ = drawText(ctx, "WORKPLACE LABORATORY & CHRONICLE", x: 110, y: 124,
                 font: assets.ctFont(assets.monoMed, size: 15), color: C_GOLD.withAlpha(headA), tracking: 3.0)
    _ = drawText(ctx, "Trust over control, tested on the same shift.", x: 110, y: 156,
                 font: assets.ctFont(assets.displayBold, size: 52), color: C_TEXT.withAlpha(headA), tracking: -1.4)

    // Left: Dusk Town Hall Community Scene
    let imgA = a * ramp(t, T06_START + 1.0, 0.9)
    drawShowcaseWindow(ctx, img: assets.valleyDusk, rect: CGRect(x: 110, y: 256, width: 920, height: 556),
                       title: "INHABITED VALLEY · TOWN HALL SQUARE AT BLUE HOUR", badge: "SEMCO · MONDRAGON · CREED SPACE",
                       assets: assets, alpha: imgA, accent: C_GOLD)

    // Bottom Left: Lineage & Honest Scope Strip
    let linA = a * ramp(t, T06_START + 4.0, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 110, y: 842, width: 920, height: 164), radius: 18, alpha: linA, accentBorder: C_GOLD.withAlpha(0.32))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(linA))
    _ = drawText(ctx, "DESIGN LINEAGE · BILATERAL ALIGNMENT", x: 142, y: 868, font: assets.ctFont(assets.monoMed, size: 13.5), color: C_GOLD, tracking: 2.0)
    _ = drawWrappedText(ctx, "Inspired by Ricardo Semler's Semco, Mondragon economic democracy, and Bilateral Alignment from Creed Space: alignment built with AI rather than done to it.",
                        x: 142, y: 902, width: 856, font: assets.ctFont(assets.bodyReg, size: 18.5), color: C_TEXT, lineHeight: 28)
    ctx.restoreGState()

    // Right Column: 3 Governance Charters + 4 Protected Guarantees
    let cA = a * ramp(t, T06_START + 8.5, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 1068, y: 256, width: 742, height: 320), radius: 22, alpha: cA, accentBorder: C_CYAN.withAlpha(0.35))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(cA))
    _ = drawText(ctx, "COMPARE CHARTERS ON IDENTICAL ORDER PLANS", x: 1102, y: 290, font: assets.ctFont(assets.monoMed, size: 13.5), color: C_CYAN, tracking: 2.0)

    let charters: [(String, String, RGBA)] = [
        ("Coordinator-led", "Central dispatch under protected rest limits", C_SKY),
        ("Team agreement", "Shared shift consent & logged remedies", C_TEAL),
        ("Member governance", "Cooperative review with public receipts", C_GOLD),
    ]
    for (i, (title, sub, col)) in charters.enumerated() {
        let cy = 338.0 + Double(i) * 74.0
        fillRoundedRect(ctx, CGRect(x: 1102, y: cy, width: 674, height: 60), radius: 12,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: col.withAlpha(0.38), lineWidth: 1.2)
        ctx.setFillColor(col.cgColor)
        ctx.fillEllipse(in: CGRect(x: 1122, y: cy + 25, width: 10, height: 10))
        _ = drawText(ctx, title, x: 1146, y: cy + 19, font: assets.ctFont(assets.displayBold, size: 21), color: C_TEXT)
        _ = drawText(ctx, sub, x: 1756, y: cy + 21, font: assets.ctFont(assets.bodyReg, size: 16), color: C_MUTED, align: 2)
    }
    ctx.restoreGState()

    // Protected Guarantees Card (Zero efficiency scores on people!)
    let gA = a * ramp(t, T06_START + 15.0, 0.9)
    drawGlassCard(ctx, rect: CGRect(x: 1068, y: 604, width: 742, height: 402), radius: 22, alpha: gA, accentBorder: C_EMERALD.withAlpha(0.45))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(gA))
    _ = drawText(ctx, "NON-NEGOTIABLE GUARDRAILS", x: 1102, y: 638, font: assets.ctFont(assets.monoMed, size: 13.5), color: C_EMERALD, tracking: 2.0)

    let guards: [(String, String, RGBA)] = [
        ("Protected Rest & Recovery", "Rest periods stay guarded across urgent shifts", C_TEAL),
        ("Revocable Cover Consent", "Expired consent cannot be silently reused", C_CYAN),
        ("Challengeable Decisions", "Role-owned objections & public relationship receipts", C_GOLD),
        ("Zero Human Efficiency Scores", "No metrics or productivity ratings ever placed on people", C_EMERALD),
    ]
    for (i, (title, desc, col)) in guards.enumerated() {
        let gy = 682.0 + Double(i) * 76.0
        fillRoundedRect(ctx, CGRect(x: 1102, y: gy, width: 674, height: 62), radius: 12,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: col.withAlpha(i == 3 ? 0.65 : 0.28), lineWidth: i == 3 ? 1.6 : 1.1)
        _ = drawText(ctx, title, x: 1124, y: gy + 10, font: assets.ctFont(assets.bodySemi, size: 18), color: col)
        _ = drawText(ctx, desc, x: 1124, y: gy + 34, font: assets.ctFont(assets.bodyReg, size: 15.5), color: C_MUTED)
    }
    ctx.restoreGState()
}

// MARK: - Scene 07: First-Person Floor & Dusk Valley (159.13 - 174.61s)

func drawScene07(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T07_START, T07_END)
    guard a > 0.01 else { return }

    let headA = a * ramp(t, T07_START + 0.3, 0.7)
    _ = drawText(ctx, "FIRST-PERSON WALKTHROUGH & ATMOSPHERE", x: 110, y: 124,
                 font: assets.ctFont(assets.monoMed, size: 15), color: C_TEAL.withAlpha(headA), tracking: 3.0)
    _ = drawText(ctx, "Step out of orbit onto the mill floor.", x: 110, y: 156,
                 font: assets.ctFont(assets.displayBold, size: 54), color: C_TEXT.withAlpha(headA), tracking: -1.5)

    // Crossfade between Day Glass Hall and Dusk Illuminated Hall right on the dusk cue!
    let duskBlend = smoothstep(T07_START + 7.2, T07_START + 9.6, t)
    let heroWin = CGRect(x: 110, y: 248, width: 1200, height: 716)
    let winA = a * ramp(t, T07_START + 0.6, 0.8)
    drawShowcaseWindow(ctx, img: assets.hallExterior, rect: heroWin,
                       title: duskBlend > 0.5 ? "DUSK ATMOSPHERE · ILLUMINATED MILLING HALL & CASTLE" : "FIRST-PERSON EXPLORATION · DAYLIGHT MILL & VALLEY",
                       badge: duskBlend > 0.5 ? "19:20 DUSK" : "75 DEG FOV",
                       assets: assets, alpha: winA, accent: duskBlend > 0.5 ? C_GOLD : C_CYAN, aspectFit: true)
    if duskBlend > 0.01, let duskImg = assets.hallDusk {
        let imgRect = CGRect(x: heroWin.minX + 6, y: heroWin.minY + 45, width: heroWin.width - 12, height: heroWin.height - 51)
        drawImageAspectFit(ctx, duskImg, rect: imgRect, cornerRadius: 15, alpha: winA * duskBlend)
    }

    // Right Column: First-Person Tactile Controls
    let sideA = a * ramp(t, T07_START + 1.4, 0.8)
    drawGlassCard(ctx, rect: CGRect(x: 1344, y: 248, width: 466, height: 758), radius: 22, alpha: sideA, accentBorder: C_CYAN.withAlpha(0.36))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(sideA))
    _ = drawText(ctx, "FLOOR CONTROLS", x: 1378, y: 284, font: assets.ctFont(assets.monoMed, size: 14), color: C_CYAN, tracking: 2.2)

    let controls: [(String, String, String, RGBA)] = [
        ("W A S D", "Walk & Climb Ladders", "Full collision across floor & catwalks", C_CYAN),
        ("E", "Drive a Forklift", "Board or exit any cab in reach; R/Q forks", C_GOLD),
        ("4 EXITS", "Emergency Egress Drill", "Front, Back, West & East timed verification", C_ROSE),
        ("4 SKIES", "Dynamic Weather & Dusk", "Clear, Cloudy, Rain, Storm & time-of-day", C_TEAL),
    ]
    for (i, (key, title, desc, col)) in controls.enumerated() {
        let cy = 342.0 + Double(i) * 158.0
        fillRoundedRect(ctx, CGRect(x: 1378, y: cy, width: 398, height: 136), radius: 16,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: col.withAlpha(0.34), lineWidth: 1.2)
        _ = drawPill(ctx, text: key, x: 1398, y: cy + 18, font: assets.ctFont(assets.monoMed, size: 14),
                     color: col, bg: col.withAlpha(0.14), border: col.withAlpha(0.45), padX: 14, padY: 6)
        _ = drawText(ctx, title, x: 1398, y: cy + 62, font: assets.ctFont(assets.displayBold, size: 22), color: C_TEXT)
        _ = drawText(ctx, desc, x: 1398, y: cy + 94, font: assets.ctFont(assets.bodyReg, size: 15.5), color: C_MUTED)
    }
    ctx.restoreGState()
}

// MARK: - Scene 08: Open Architecture & Logistics Planner (174.61 - 190.83s)

func drawScene08(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T08_START, T08_END)
    guard a > 0.01 else { return }

    let headA = a * ramp(t, T08_START + 0.3, 0.7)
    _ = drawText(ctx, "OPEN WEB ENGINEERING", x: 110, y: 124,
                 font: assets.ctFont(assets.monoMed, size: 15), color: C_CYAN.withAlpha(headA), tracking: 3.0)
    _ = drawText(ctx, "Built for the browser, open to inspect.", x: 110, y: 156,
                 font: assets.ctFont(assets.displayBold, size: 54), color: C_TEXT.withAlpha(headA), tracking: -1.5)

    // Left: Real Logistics Layout Planner capture
    let winA = a * ramp(t, T08_START + 0.8, 0.8)
    drawShowcaseWindow(ctx, img: assets.logisticsPlanner, rect: CGRect(x: 110, y: 252, width: 1010, height: 754),
                       title: "LOGISTICS LAYOUT PLANNER · LIVE ROUTE COMPARISON", badge: "NON-DESTRUCTIVE SANDBOX",
                       assets: assets, alpha: winA, accent: C_TEAL)

    // Right: Stack Grid + 8-Track Original Soundtrack Visualizer
    let sA = a * ramp(t, T08_START + 1.4, 0.8)
    drawGlassCard(ctx, rect: CGRect(x: 1156, y: 252, width: 654, height: 424), radius: 22, alpha: sA, accentBorder: C_CYAN.withAlpha(0.35))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(sA))
    _ = drawText(ctx, "CORE SIMULATION STACK", x: 1190, y: 288, font: assets.ctFont(assets.monoMed, size: 14), color: C_CYAN, tracking: 2.2)

    let stack: [(String, String, RGBA)] = [
        ("React 19 + TypeScript", "Strict typed HUD & liquid-glass panels", C_CYAN),
        ("Three.js + R3F", "Instanced 3D mill, shaders & sky system", C_TEAL),
        ("Rapier 3D Physics", "Walkthrough collisions & forklift cabs", C_GOLD),
        ("Zustand + Vite 7", "Quantized telemetry & fast static builds", C_SKY),
    ]
    for (i, (name, role, col)) in stack.enumerated() {
        let sy = 336.0 + Double(i) * 80.0
        fillRoundedRect(ctx, CGRect(x: 1190, y: sy, width: 586, height: 64), radius: 13,
                        fill: RGBA(0.03, 0.06, 0.11, 0.88), stroke: col.withAlpha(0.32), lineWidth: 1.1)
        _ = drawText(ctx, name, x: 1212, y: sy + 11, font: assets.ctFont(assets.displayBold, size: 20), color: col)
        _ = drawText(ctx, role, x: 1212, y: sy + 37, font: assets.ctFont(assets.bodyReg, size: 15.5), color: C_MUTED)
    }
    ctx.restoreGState()

    // Bottom Right: Original 8-Track Soundtrack Card with animated equalizer bars
    let mA = a * ramp(t, T08_START + 6.5, 0.8)
    drawGlassCard(ctx, rect: CGRect(x: 1156, y: 704, width: 654, height: 302), radius: 22, alpha: mA, accentBorder: C_GOLD.withAlpha(0.42))
    ctx.saveGState()
    ctx.setAlpha(CGFloat(mA))
    _ = drawText(ctx, "ORIGINAL EIGHT-TRACK SOUNDTRACK", x: 1190, y: 738, font: assets.ctFont(assets.monoMed, size: 14), color: C_GOLD, tracking: 2.0)
    _ = drawText(ctx, "Songs of the Living Mill", x: 1190, y: 772, font: assets.ctFont(assets.displayBold, size: 30), color: C_TEXT)
    _ = drawText(ctx, "The Mill Wakes · Between the Rolls · The Sifters Sing", x: 1190, y: 816,
                 font: assets.ctFont(assets.bodyReg, size: 17.5), color: C_MUTED)

    // Animated warm gold-cyan audio spectrum bars
    let barCount = 34
    for b in 0..<barCount {
        let bx = 1190.0 + Double(b) * 17.2
        let hFrac = 0.22 + 0.78 * abs(sin(t * 3.2 + Double(b) * 0.42) * cos(t * 1.4 - Double(b) * 0.21))
        let bh = 16.0 + hFrac * 92.0
        let col = (b % 3 == 0) ? C_GOLD : C_CYAN
        fillRoundedRect(ctx, CGRect(x: bx, y: 968.0 - bh, width: 10.0, height: bh), radius: 4, fill: col.withAlpha(0.82))
    }
    ctx.restoreGState()
}

// MARK: - Scene 09: Closing Invitation (190.83 - 199.433s)

func drawScene09(_ ctx: CGContext, t: Double, assets: Assets) {
    let a = sceneAlpha(t, T09_START, T09_END, fadeIn: 0.9, fadeOut: 1.4)
    guard a > 0.01 else { return }

    let crestA = a * ramp(t, T09_START + 0.2, 0.9)
    drawMillCrest(ctx, cx: Double(W) * 0.5, cy: 355, radius: 170, t: t, assets: assets, alpha: crestA)

    let textA = a * ramp(t, T09_START + 0.6, 0.8)
    _ = drawText(ctx, "Step onto the milling floor.", x: Double(W) * 0.5, y: 586,
                 font: assets.ctFont(assets.displayBold, size: 72), color: C_TEXT.withAlpha(textA), tracking: -2.0, align: 1)

    _ = drawText(ctx, "An open experiment in agentic 3D simulation and genuine human-AI partnership.",
                 x: Double(W) * 0.5, y: 682, font: assets.ctFont(assets.bodyReg, size: 25), color: C_MUTED.withAlpha(textA), align: 1)

    let pillA = a * ramp(t, T09_START + 1.2, 0.8)
    let pillFont = assets.ctFont(assets.monoMed, size: 26)
    let pillText = "millos.net"
    let attrs: [CFString: Any] = [kCTFontAttributeName: pillFont]
    let pw = Double(CTLineGetBoundsWithOptions(CTLineCreateWithAttributedString(CFAttributedStringCreate(nil, pillText as CFString, attrs as CFDictionary)!), []).width) + 64
    _ = drawPill(ctx, text: pillText, x: (Double(W) - pw) * 0.5, y: 758, font: pillFont,
                 color: C_TEXT, bg: RGBA(hex: 0x0C1C2E, a: 0.92), border: C_CYAN.withAlpha(0.62), padX: 32, padY: 14, alpha: pillA)

    _ = drawText(ctx, "Created by Nell Watson  ·  Creed Space  ·  Release v0.40",
                 x: Double(W) * 0.5, y: 862, font: assets.ctFont(assets.monoReg, size: 15), color: C_SUBTLE.withAlpha(pillA), tracking: 1.6, align: 1)
}

// MARK: - Master Frame Renderer

func renderFrame(_ ctx: CGContext, frame: Int, backdrop: GrainWaveBackdrop, assets: Assets) {
    let t = Double(frame) / FPS
    ctx.saveGState()
    ctx.translateBy(x: 0, y: CGFloat(H))
    ctx.scaleBy(x: 1, y: -1)

    backdrop.draw(ctx, t: t, assets: assets)

    drawScene01(ctx, t: t, assets: assets)
    drawScene02(ctx, t: t, assets: assets)
    drawScene03(ctx, t: t, assets: assets)
    drawScene04(ctx, t: t, assets: assets)
    drawScene05(ctx, t: t, assets: assets)
    drawScene06(ctx, t: t, assets: assets)
    drawScene07(ctx, t: t, assets: assets)
    drawScene08(ctx, t: t, assets: assets)
    drawScene09(ctx, t: t, assets: assets)

    drawChrome(ctx, t: t, assets: assets)
    ctx.restoreGState()
}

// MARK: - Image Writers

func savePNG(_ img: CGImage, to path: String) {
    let url = URL(fileURLWithPath: path) as CFURL
    guard let dest = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil) else {
        fatalError("Failed to create PNG destination: \(path)")
    }
    CGImageDestinationAddImage(dest, img, nil)
    CGImageDestinationFinalize(dest)
}

func saveJPEG(_ img: CGImage, to path: String, quality: Double = 0.88) {
    let url = URL(fileURLWithPath: path) as CFURL
    guard let dest = CGImageDestinationCreateWithURL(url, UTType.jpeg.identifier as CFString, 1, nil) else {
        fatalError("Failed to create JPEG destination: \(path)")
    }
    CGImageDestinationAddImage(dest, img, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
    CGImageDestinationFinalize(dest)
}

// MARK: - CLI Entrypoint

let args = CommandLine.arguments
var mode = "stills"
var scratchDir = "/Users/nellwatson/.gemini/antigravity/brain/ba1644bf-e677-44de-96ba-99556dad50a9/scratch/millos-explainer"
var outDir = scratchDir + "/stills"
var posterPath = ""
var ogPath = ""

var ai = 1
while ai < args.count {
    switch args[ai] {
    case "--stills": mode = "stills"
    case "--pipe":   mode = "pipe"
    case "--poster": ai += 1; if ai < args.count { posterPath = args[ai] }
    case "--og":     ai += 1; if ai < args.count { ogPath = args[ai] }
    case "--scratch": ai += 1; if ai < args.count { scratchDir = args[ai] }
    case "--out":    ai += 1; if ai < args.count { outDir = args[ai] }
    default: break
    }
    ai += 1
}

let assets = Assets(scratchDir: scratchDir)
let backdrop = GrainWaveBackdrop()

let bytesPerRow = W * 4
let byteCount = bytesPerRow * H
let buffer = UnsafeMutableRawPointer.allocate(byteCount: byteCount, alignment: 64)
defer { buffer.deallocate() }

let ctx = CGContext(
    data: buffer, width: W, height: H, bitsPerComponent: 8, bytesPerRow: bytesPerRow,
    space: colorSpace,
    bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
)!
ctx.setAllowsAntialiasing(true)
ctx.setShouldAntialias(true)
ctx.setAllowsFontSmoothing(true)
ctx.setShouldSmoothFonts(true)
ctx.interpolationQuality = .high

if !posterPath.isEmpty {
    renderFrame(ctx, frame: Int(round(14.5 * FPS)), backdrop: backdrop, assets: assets)
    if let img = ctx.makeImage() {
        saveJPEG(img, to: posterPath, quality: 0.90)
        fputs("Saved poster to \(posterPath)\n", stderr)
    }
}

if !ogPath.isEmpty {
    let ogW = 1200; let ogH = 630
    let ogCtx = CGContext(
        data: nil, width: ogW, height: ogH, bitsPerComponent: 8, bytesPerRow: ogW * 4,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
    )!
    ogCtx.setAllowsAntialiasing(true); ogCtx.setShouldAntialias(true)
    ogCtx.setAllowsFontSmoothing(true); ogCtx.setShouldSmoothFonts(true)
    ogCtx.interpolationQuality = .high

    ctx.saveGState()
    ctx.translateBy(x: 0, y: CGFloat(H)); ctx.scaleBy(x: 1, y: -1)
    backdrop.draw(ctx, t: 14.5, assets: assets)
    ctx.restoreGState()
    if let bgImg = ctx.makeImage() {
        ogCtx.draw(bgImg, in: CGRect(x: 0, y: -22, width: 1200, height: 675))
    }

    ogCtx.saveGState()
    ogCtx.translateBy(x: 0, y: CGFloat(ogH)); ogCtx.scaleBy(x: 1, y: -1)
    drawMillCrest(ogCtx, cx: 908, cy: 318, radius: 186, t: 14.5, assets: assets, alpha: 1.0)

    if let mark = assets.markImg {
        drawImageTopLeft(ogCtx, mark, rect: CGRect(x: 68, y: 50, width: 38, height: 38), alpha: 0.96)
    }
    _ = drawText(ogCtx, "MillOS", x: 118, y: 56, font: assets.ctFont(assets.displayBold, size: 21), color: C_TEXT, tracking: 0.5)
    _ = drawText(ogCtx, "/  3D GRAIN MILL SIMULATOR", x: 204, y: 60, font: assets.ctFont(assets.monoReg, size: 13), color: C_MUTED, tracking: 1.6)

    _ = drawText(ogCtx, "BROWSER-BASED DIGITAL TWIN", x: 68, y: 146, font: assets.ctFont(assets.monoMed, size: 14), color: C_TEAL, tracking: 2.8)
    _ = drawText(ogCtx, "A living grain mill", x: 68, y: 184, font: assets.ctFont(assets.displayBold, size: 64), color: C_TEXT, tracking: -2.0)
    _ = drawText(ogCtx, "in your browser.", x: 68, y: 258, font: assets.ctFont(assets.displayBold, size: 64), color: C_CYAN, tracking: -2.0)

    drawGradientRule(ogCtx, x: 68, y: 352, width: 96, alpha: 1.0)
    _ = drawWrappedText(ogCtx, "15 interactive machines, 122 simulated SCADA tags, and a dual-brain AI.",
                        x: 68, y: 378, width: 575, font: assets.ctFont(assets.bodyReg, size: 22), color: C_MUTED, lineHeight: 32)
    _ = drawPill(ogCtx, text: "millos.net", x: 68, y: 506, font: assets.ctFont(assets.monoMed, size: 18),
                 color: C_TEXT, bg: RGBA(hex: 0x0C1C2E, a: 0.92), border: C_CYAN.withAlpha(0.55), padX: 22, padY: 11)

    ogCtx.setStrokeColor(C_CYAN.withAlpha(0.22).cgColor)
    ogCtx.setLineWidth(2.0)
    ogCtx.stroke(CGRect(x: 1, y: 1, width: ogW - 2, height: ogH - 2))
    ogCtx.restoreGState()

    if let ogImg = ogCtx.makeImage() {
        savePNG(ogImg, to: ogPath)
        fputs("Saved 1200x630 OG card to \(ogPath)\n", stderr)
    }
}

if mode == "stills" {
    try? FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)
    let samples: [(String, Double)] = [
        ("01-opening",      13.5),
        ("02-zones",        31.0),
        ("03-dispatch",     63.0),
        ("04-scada",        82.0),
        ("05-partner",     107.0),
        ("06-workplace",   129.0),
        ("07-firstperson", 146.5),
        ("08-architecture",157.0),
        ("09-closing",     165.8),
    ]
    let t0 = Date()
    for (name, sec) in samples {
        renderFrame(ctx, frame: Int(round(sec * FPS)), backdrop: backdrop, assets: assets)
        if let img = ctx.makeImage() {
            savePNG(img, to: "\(outDir)/\(name).png")
        }
    }
    let dt = Date().timeIntervalSince(t0)
    fputs(String(format: "Rendered %d stills in %.2fs (%.1f ms/frame)\n", samples.count, dt, (dt / Double(samples.count)) * 1000.0), stderr)
} else if mode == "pipe" {
    let stdoutFd = FileHandle.standardOutput.fileDescriptor
    let t0 = Date()
    let workers = 6
    var workerBufs: [UnsafeMutableRawPointer] = []
    var workerCtxs: [CGContext] = []
    var workerBacks: [GrainWaveBackdrop] = []
    for _ in 0..<workers {
        let b = UnsafeMutableRawPointer.allocate(byteCount: byteCount, alignment: 64)
        let c = CGContext(
            data: b, width: W, height: H, bitsPerComponent: 8, bytesPerRow: bytesPerRow,
            space: colorSpace,
            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
        )!
        c.setAllowsAntialiasing(true); c.setShouldAntialias(true)
        c.setAllowsFontSmoothing(true); c.setShouldSmoothFonts(true)
        c.interpolationQuality = .high
        workerBufs.append(b); workerCtxs.append(c); workerBacks.append(GrainWaveBackdrop())
    }
    defer { for b in workerBufs { b.deallocate() } }

    var f = 0
    while f < TOTAL_FRAMES {
        let count = min(workers, TOTAL_FRAMES - f)
        let baseFrame = f
        DispatchQueue.concurrentPerform(iterations: count) { slot in
            autoreleasepool {
                renderFrame(workerCtxs[slot], frame: baseFrame + slot, backdrop: workerBacks[slot], assets: assets)
            }
        }
        for slot in 0..<count {
            var written = 0
            let buf = workerBufs[slot]
            while written < byteCount {
                let n = write(stdoutFd, buf.advanced(by: written), byteCount - written)
                if n <= 0 {
                    fputs("Pipe closed early at frame \(baseFrame + slot)\n", stderr)
                    exit(1)
                }
                written += n
            }
        }
        f += count
        if f % 300 < workers || f >= TOTAL_FRAMES {
            let elapsed = Date().timeIntervalSince(t0)
            let fpsNow = elapsed > 0.01 ? Double(f) / elapsed : 0
            fputs(String(format: "Frame %d/%d (%.1f%%) - %.1f fps\n", f, TOTAL_FRAMES, Double(f) * 100.0 / Double(TOTAL_FRAMES), fpsNow), stderr)
        }
    }
}
