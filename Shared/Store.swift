import Foundation

/// 主 App 与键盘扩展共享的配置存储。
/// 优先使用 App Group（签名时若该能力可用则两边互通）；
/// 免费签名签不上 App Group 时自动退回各自容器的 standard UserDefaults（键盘内设置仍可独立使用）。
enum Store {
    static let groupID = "group.com.junshi.gaoqing"

    static let isGroupAvailable: Bool = {
        guard let g = UserDefaults(suiteName: groupID) else { return false }
        // 写一个探针键验证该 suite 真正可用
        g.set(Date().timeIntervalSince1970, forKey: "__probe")
        return g.object(forKey: "__probe") != nil
    }()

    static var d: UserDefaults {
        if isGroupAvailable, let g = UserDefaults(suiteName: groupID) { return g }
        return .standard
    }

    static func get(_ key: String) -> String { d.string(forKey: key) ?? "" }
    static func set(_ key: String, _ value: String) { d.set(value, forKey: key) }

    // MARK: - 配置键
    static let kBase = "jk.base"            // API 地址，如 https://api.deepseek.com/v1 或 http://192.168.0.89:8788/api/llm
    static let kApiKey = "jk.apiKey"        // API Token（可为空：走网关时不需要）
    static let kModel = "jk.model"          // 对话模型
    static let kHeaders = "jk.headers"      // 自定义请求头 JSON，如 {"X-Junshi-Token":"..."}
    static let kProfileOn = "jk.profileOn"  // 是否注入我的档案
    static let kProfile = "jk.profile"      // 我的档案文本
    static let kStyle = "jk.style"          // 表达偏好文本
    static let kMode = "jk.mode"            // 上次使用的模式 ten/dual/advisor

    static var configured: Bool { !get(kBase).isEmpty && !get(kModel).isEmpty }

    /// 生成主 App 网页版可用的 JUNSHI_PRESET（settings 片段）
    static func webPresetJSON() -> String {
        let headers = get(kHeaders)
        let parts = [
            "\"provider\":\"custom\"",
            "\"baseUrl\":\"\(jsonEsc(get(kBase)))\"",
            "\"apiKey\":\"\(jsonEsc(get(kApiKey)))\"",
            "\"model\":\"\(jsonEsc(get(kModel)))\"",
            "\"temperature\":0.85",
            "\"customHeaders\":\"\(jsonEsc(headers))\"",
        ]
        return "{settings:{\(parts.joined(separator: ","))}}"
    }

    static func jsonEsc(_ s: String) -> String {
        var r = ""
        for c in s.unicodeScalars {
            switch c {
            case "\"": r += "\\\""
            case "\\": r += "\\\\"
            case "\n": r += "\\n"
            case "\r": r += "\\r"
            case "\t": r += "\\t"
            default:
                if c.value < 32 { r += String(format: "\\u%04x", c.value) } else { r += String(c) }
            }
        }
        return r
    }
}
