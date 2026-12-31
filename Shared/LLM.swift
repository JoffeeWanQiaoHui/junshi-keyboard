import Foundation

/// 调用 OpenAI 兼容 /chat/completions 接口生成回复，并把结果拆成可上屏的条目。
enum LLM {

    enum Mode: String, CaseIterable {
        case ten = "10条"
        case dual = "双版本"
        case advisor = "军师"

        var systemPrompt: String {
            switch self {
            case .ten:
                return "你是高情商接话军师。根据用户提供的对话语境，给出 10 条可以直接发送的高情商回复参考。要求：每条一条，以【标签】开头（标签用 2-6 个字概括语气，如【自然】【幽默】【进阶】），后跟回复内容；内容简短口语、适合微信发送；互相有明显差异；最后可以附一行简短思路说明。"
            case .dual:
                return "你是高情商接话军师。给出两个版本的回复：版本A（稳妥安全，普通关系适用）和版本B（拉近距离，关系较近适用）。每个版本一条可直接发送的回复，以【版本A】/【版本B】开头，各自后面附一行简短说明。"
            case .advisor:
                return "你是恋爱与社交军师。针对用户描述的情况：先一句话判断局势，再给出 3 个可选做法（每个一行，说明这样做的好处），最后给出一条此刻最推荐直接发送的话（以【直接发】开头）。语言简短接地气，不要长篇大论。"
            }
        }
    }

    struct Config {
        let base: String
        let apiKey: String
        let model: String
        let headers: [String: String]

        static func fromStore() -> Config {
            var headers: [String: String] = [:]
            let raw = Store.get(Store.kHeaders)
            if let data = raw.data(using: .utf8),
               let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                for (k, v) in obj { headers[k] = String(describing: v) }
            }
            var base = Store.get(Store.kBase).trimmingCharacters(in: .whitespacesAndNewlines)
            if base.hasSuffix("/") { base = String(base.dropLast()) }
            return Config(base: base,
                          apiKey: Store.get(Store.kApiKey).trimmingCharacters(in: .whitespacesAndNewlines),
                          model: Store.get(Store.kModel).trimmingCharacters(in: .whitespacesAndNewlines),
                          headers: headers)
        }

        var endpoint: String { base + "/chat/completions" }
    }

    struct GenError: LocalizedError {
        let msg: String
        var errorDescription: String? { msg }
    }

    /// 生成回复，返回拆好的条目（标签, 内容）
    static func generate(mode: Mode, input: String, completion: @escaping (Result<[(String, String)], Error>) -> Void) {
        let cfg = Config.fromStore()
        guard !cfg.base.isEmpty else {
            completion(.failure(GenError(msg: "还没有配置 API 地址，请点 ⚙ 填写（或在主 App 里配置后同步）")))
            return
        }
        guard !cfg.model.isEmpty else {
            completion(.failure(GenError(msg: "还没有配置模型名称，请点 ⚙ 填写")))
            return
        }

        var profile = Store.get(Store.kProfileOn) == "1" ? Store.get(Store.kProfile) : ""
        let style = Store.get(Store.kStyle)
        var sys = mode.systemPrompt
        if !profile.isEmpty { sys += "\n\n我的档案（供参考，让回复贴合我的情况）：\n" + profile }
        if !style.isEmpty { sys += "\n\n我的表达偏好（尽量遵守）：\n" + style }

        let body: [String: Any] = [
            "model": cfg.model,
            "stream": false,
            "temperature": 0.85,
            "messages": [
                ["role": "system", "content": sys],
                ["role": "user", "content": input.isEmpty ? "（用户没有补充说明，按常见场景给出通用参考）" : input],
            ],
        ]

        guard let url = URL(string: cfg.endpoint) else {
            completion(.failure(GenError(msg: "API 地址格式不正确：\(cfg.endpoint)")))
            return
        }
        var req = URLRequest(url: url, timeoutInterval: 90)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !cfg.apiKey.isEmpty { req.setValue("Bearer " + cfg.apiKey, forHTTPHeaderField: "Authorization") }
        for (k, v) in cfg.headers { req.setValue(v, forHTTPHeaderField: k) }
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)

        URLSession.shared.dataTask(with: req) { data, resp, err in
            if let err = err {
                completion(.failure(GenError(msg: "网络错误：\(err.localizedDescription)。请检查网络与 API 地址；若在键盘设置里看不到网络权限，请到 设置→键盘 开启\"允许完全访问\"。")))
                return
            }
            let http = resp as? HTTPURLResponse
            guard let data = data else {
                completion(.failure(GenError(msg: "服务无返回（\((http?.statusCode ?? 0))）")))
                return
            }
            guard (200...299).contains(http?.statusCode ?? 0) else {
                let detail = String(data: data, encoding: .utf8) ?? ""
                completion(.failure(GenError(msg: "接口返回 \(http?.statusCode ?? 0)：\(detail.prefix(180))")))
                return
            }
            guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let choices = obj["choices"] as? [[String: Any]],
                  let msg0 = choices.first?["message"] as? [String: Any],
                  let content = msg0["content"] as? String, !content.isEmpty else {
                completion(.failure(GenError(msg: "返回内容解析失败，请稍后重试")))
                return
            }
            completion(.success(splitItems(mode: mode, content: content)))
        }.resume()
    }

    /// 把模型输出拆成 (标签, 内容) 列表
    static func splitItems(mode: Mode, content: String) -> [(String, String)] {
        let text = content.trimmingCharacters(in: .whitespacesAndNewlines)
        // 1) 【标签】内容
        var items: [(String, String)] = []
        if let regex = try? NSRegularExpression(pattern: "【([^】]{1,12})】\\s*([^\\n【]+)") {
            let ns = text as NSString
            let matches = regex.matches(in: text, range: NSRange(location: 0, length: ns.length))
            for m in matches {
                let tag = ns.substring(with: m.range(at: 1)).trimmingCharacters(in: .whitespaces)
                let body = ns.substring(with: m.range(at: 2)).trimmingCharacters(in: .whitespaces)
                if !body.isEmpty { items.append((tag.isEmpty ? "参考" : tag, body)) }
            }
        }
        if !items.isEmpty { return items }

        // 2) 数字编号行
        let lines = text.components(separatedBy: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let numbered = lines.compactMap { line -> String? in
            if let r = line.range(of: "^\\s*\\d+[\\.、）\\)]\\s*", options: .regularExpression) {
                return String(line[r.upperBound...])
            }
            return nil
        }
        if numbered.count >= 2 {
            return numbered.map { ($0.count > 8 ? "参考" : "参考", $0) }
        }

        // 3) 兜底：整段作为一条（军师模式常用）
        if mode == .advisor { return [("军师", text)] }
        return [("参考", text)]
    }
}
