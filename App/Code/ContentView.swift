import SwiftUI
import WebKit

struct RootView: View {
    @State private var tab = 0

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack { WebFeatureView() }
                .tabItem { Label("完整功能", systemImage: "bubble.left.and.bubble.right") }
                .tag(0)
            NavigationStack { KeyboardGuideView() }
                .tabItem { Label("键盘", systemImage: "keyboard") }
                .tag(1)
        }
    }
}

// MARK: - 完整功能（内嵌现有网页版）
struct WebFeatureView: View {
    @State private var reloadToken = 0

    var body: some View {
        WebView(token: reloadToken)
            .ignoresSafeArea(edges: .bottom)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("重载") { reloadToken += 1 }
                }
            }
            .navigationTitle("军师")
    }
}

struct WebView: UIViewRepresentable {
    let token: Int

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        // 把键盘/主 App 里的配置作为 JUNSHI_PRESET 注入网页版（未配置过时才生效）
        if Store.configured {
            let script = WKUserScript(source: "window.JUNSHI_PRESET = " + Store.webPresetJSON() + ";",
                                      injectionTime: .atDocumentStart, forMainFrameOnly: true)
            cfg.userContentController.addUserScript(script)
        }
        let wv = WKWebView(frame: .zero, configuration: cfg)
        if let dir = Bundle.main.resourceURL?.appendingPathComponent("www") {
            wv.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
        }
        return wv
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        if context.coordinator.lastToken != token {
            context.coordinator.lastToken = token
            uiView.reload()
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    final class Coordinator {
        var lastToken = 0
    }
}

// MARK: - 键盘引导与配置同步
struct KeyboardGuideView: View {
    @State private var base = Store.get(Store.kBase)
    @State private var apiKey = Store.get(Store.kApiKey)
    @State private var model = Store.get(Store.kModel)
    @State private var headers = Store.get(Store.kHeaders)
    @State private var profile = Store.get(Store.kProfile)
    @State private var style = Store.get(Store.kStyle)
    @State private var saved = false

    var body: some View {
        Form {
            Section("启用键盘（一次性）") {
                (Text("设置 → 通用 → 键盘 → 键盘 → 添加新键盘 → 选择「军师键盘」"))
                    .font(.footnote).foregroundColor(.secondary)
                (Text("设置 → 键盘 → 军师键盘 → 打开「允许完全访问」（生成回复需要联网）"))
                    .font(.footnote).foregroundColor(.secondary)
                (Text("聊天时切到军师键盘：粘贴对方的话 → 生成 → 点卡片直接上屏"))
                    .font(.footnote).foregroundColor(.secondary)
                if !Store.isGroupAvailable {
                    (Text("当前签名未包含共享存储，键盘与下面的配置各自独立：请直接在键盘的 ⚙ 里填写。"))
                        .font(.footnote).foregroundColor(.orange)
                }
            }
            Section("共享配置（自动同步给键盘）") {
                TextField("API 地址（以 /v1 或 /api/llm 结尾）", text: $base)
                    .keyboardType(.URL).autocorrectionDisabled().textInputAutocapitalization(.never)
                SecureField("API Token（走网关可留空）", text: $apiKey)
                TextField("对话模型", text: $model)
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
                TextField("自定义请求头 JSON（可留空）", text: $headers)
                    .autocorrectionDisabled().textInputAutocapitalization(.never)
            }
            Section("我的档案 / 表达偏好") {
                TextEditor(text: $profile).frame(minHeight: 60)
                TextEditor(text: $style).frame(minHeight: 40)
            }
            Section {
                Button("保存并同步到键盘") {
                    Store.set(Store.kBase, base.trimmingCharacters(in: .whitespacesAndNewlines))
                    Store.set(Store.kApiKey, apiKey.trimmingCharacters(in: .whitespacesAndNewlines))
                    Store.set(Store.kModel, model.trimmingCharacters(in: .whitespacesAndNewlines))
                    Store.set(Store.kHeaders, headers)
                    Store.set(Store.kProfile, profile)
                    Store.set(Store.kStyle, style)
                    saved = true
                }
                if saved { Label("已保存 ✓", systemImage: "checkmark.circle.fill").foregroundColor(.green).font(.footnote) }
            } footer: {
                Text("提示：这里保存的配置同时会作为「完整功能」页的默认连接配置。键盘扩展有内存限制，复杂任务请回到「完整功能」页使用。")
            }
        }
        .navigationTitle("键盘")
    }
}
