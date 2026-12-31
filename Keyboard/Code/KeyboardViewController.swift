import UIKit

/// 军师键盘：贴入对方的话 → 生成高情商回复 → 点一下直接上屏。
final class KeyboardViewController: UIInputViewController {

    // MARK: - UI
    private var modeButtons: [UIButton] = []
    private var mode: LLM.Mode {
        get {
            LLM.Mode(rawValue: Store.get(Store.kMode)) ?? .ten
        }
        set { Store.set(Store.kMode, newValue.rawValue) }
    }

    private let stack = UIStackView()
    private let toolbar = UIStackView()
    private let inputText = UITextView()
    private let statusLabel = UILabel()
    private let resultsScroll = UIScrollView()
    private let resultsStack = UIStackView()
    private var settingsOverlay: UIView?
    private var generating = false

    // MARK: - 生命周期
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(white: 0.94, alpha: 1.0)
        buildUI()
        refreshStatus()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        refreshStatus()
    }

    // MARK: - 构建界面
    private func btn(_ title: String, _ action: Selector, bold: Bool = false, tint: UIColor? = nil) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.titleLabel?.font = UIFont.systemFont(ofSize: 13, weight: bold ? .semibold : .regular)
        if let tint = tint { b.tintColor = tint } else { b.tintColor = UIColor.darkGray }
        b.backgroundColor = UIColor(white: 1, alpha: 0.85)
        b.layer.cornerRadius = 8
        b.heightAnchor.constraint(equalToConstant: 32).isActive = true
        b.addTarget(self, action: action, for: .touchUpInside)
        return b
    }

    private func buildUI() {
        stack.axis = .vertical
        stack.spacing = 6
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)

        let h = view.heightAnchor.constraint(equalToConstant: 300)
        h.priority = UILayoutPriority(999)
        h.isActive = true
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 6),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -6),
            stack.topAnchor.constraint(equalTo: view.topAnchor, constant: 6),
            stack.bottomAnchor.constraint(lessThanOrEqualTo: view.bottomAnchor, constant: -4),
        ])

        // 1) 顶部工具栏
        toolbar.axis = .horizontal
        toolbar.spacing = 6
        let ten = btn("10条", #selector(modeTap(_:)), bold: true)
        let dual = btn("双版本", #selector(modeTap(_:)), bold: true)
        let adv = btn("军师", #selector(modeTap(_:)), bold: true)
        ten.accessibilityIdentifier = "ten"; dual.accessibilityIdentifier = "dual"; adv.accessibilityIdentifier = "advisor"
        modeButtons = [ten, dual, adv]
        let globe = btn("🌐", #selector(nextKeyboardTap))
        let paste = btn("粘贴", #selector(pasteTap))
        let gear = btn("⚙", #selector(settingsTap))
        let hide = btn("⌄", #selector(hideTap))
        toolbar.addArrangedSubview(globe)
        toolbar.addArrangedSubview(modeButtons[0])
        toolbar.addArrangedSubview(modeButtons[1])
        toolbar.addArrangedSubview(modeButtons[2])
        let spring = UIView()
        toolbar.addArrangedSubview(spring)
        toolbar.addArrangedSubview(paste)
        toolbar.addArrangedSubview(gear)
        toolbar.addArrangedSubview(hide)

        // 2) 输入框
        inputText.font = UIFont.systemFont(ofSize: 14)
        inputText.backgroundColor = .white
        inputText.layer.cornerRadius = 10
        inputText.delegate = self
        inputText.heightAnchor.constraint(equalToConstant: 78).isActive = true

        // 3) 生成按钮 + 状态
        let genRow = UIStackView()
        genRow.axis = .horizontal
        genRow.spacing = 8
        let gen = btn("生成高情商回复", #selector(generateTap), bold: true, tint: .white)
        gen.backgroundColor = UIColor.systemBlue
        gen.heightAnchor.constraint(equalToConstant: 36).isActive = true
        gen.widthAnchor.constraint(greaterThanOrEqualToConstant: 160).isActive = true
        statusLabel.font = UIFont.systemFont(ofSize: 11)
        statusLabel.textColor = .secondaryLabel
        statusLabel.numberOfLines = 2
        statusLabel.lineBreakMode = .byTruncatingTail
        genRow.addArrangedSubview(gen)
        genRow.addArrangedSubview(statusLabel)
        genRow.alignment = .center

        // 4) 结果列表
        resultsScroll.alwaysBounceVertical = true
        resultsScroll.showsVerticalScrollIndicator = true
        resultsScroll.heightAnchor.constraint(equalToConstant: 110).isActive = true
        resultsStack.axis = .vertical
        resultsStack.spacing = 6
        resultsStack.translatesAutoresizingMaskIntoConstraints = false
        resultsScroll.addSubview(resultsStack)
        NSLayoutConstraint.activate([
            resultsStack.leadingAnchor.constraint(equalTo: resultsScroll.contentLayoutGuide.leadingAnchor, constant: 2),
            resultsStack.trailingAnchor.constraint(equalTo: resultsScroll.contentLayoutGuide.trailingAnchor, constant: -2),
            resultsStack.topAnchor.constraint(equalTo: resultsScroll.contentLayoutGuide.topAnchor, constant: 2),
            resultsStack.bottomAnchor.constraint(equalTo: resultsScroll.contentLayoutGuide.bottomAnchor, constant: -2),
            resultsStack.widthAnchor.constraint(equalTo: resultsScroll.frameLayoutGuide.widthAnchor, constant: -4),
        ])

        stack.addArrangedSubview(toolbar)
        stack.addArrangedSubview(inputText)
        stack.addArrangedSubview(genRow)
        stack.addArrangedSubview(resultsScroll)
        highlightMode()
    }

    private func refreshStatus() {
        if !Store.configured {
            statusLabel.text = "未配置：点 ⚙ 填 API 地址与模型"
        } else if hasFullAccess {
            statusLabel.text = "\(mode.rawValue) · \(Store.get(Store.kModel))"
        } else {
            statusLabel.text = "需开启完全访问：设置→键盘→军师键盘"
        }
        highlightMode()
    }

    private func highlightMode() {
        for (i, b) in modeButtons.enumerated() {
            let on = LLM.Mode.allCases[i] == mode
            b.backgroundColor = on ? UIColor.systemBlue.withAlphaComponent(0.9) : UIColor(white: 1, alpha: 0.85)
            b.setTitleColor(on ? .white : .darkGray, for: .normal)
        }
    }

    // MARK: - 动作
    @objc private func nextKeyboardTap() { advanceToNextInputMode() }
    @objc private func hideTap() { dismissKeyboard() }

    @objc private func modeTap(_ sender: UIButton) {
        guard let id = sender.accessibilityIdentifier, let m = LLM.Mode(rawValue: id == "ten" ? "10条" : id == "dual" ? "双版本" : "军师") else { return }
        mode = m
        highlightMode()
        refreshStatus()
    }

    @objc private func pasteTap() {
        if let s = UIPasteboard.general.string, !s.isEmpty {
            inputText.text = s
        } else {
            flash("剪贴板是空的")
        }
    }

    @objc private func settingsTap() {
        if settingsOverlay != nil { closeSettings(); return }
        showSettings()
    }

    @objc private func generateTap() {
        guard !generating else { return }
        guard hasFullAccess else {
            flash("请先到 设置→键盘→军师键盘 开启\"允许完全访问\"")
            return
        }
        let input = inputText.text.trimmingCharacters(in: .whitespacesAndNewlines)
        generating = true
        showLoading()
        LLM.generate(mode: mode, input: input) { [weak self] result in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.generating = false
                switch result {
                case .success(let items):
                    self.render(items)
                    self.statusLabel.text = "完成 · 共 \(items.count) 条，点击卡片上屏"
                case .failure(let e):
                    self.showItems([( "出错", e.localizedDescription )], errorStyle: true)
                    self.statusLabel.text = "生成失败"
                }
            }
        }
    }

    // MARK: - 结果渲染
    private func clearResults() {
        for v in resultsStack.arrangedSubviews { v.removeFromSuperview() }
    }

    private func showLoading() {
        clearResults()
        let l = UILabel()
        l.text = "正在生成，请稍候…"
        l.font = UIFont.systemFont(ofSize: 13)
        l.textColor = .secondaryLabel
        l.textAlignment = .center
        resultsStack.addArrangedSubview(l)
    }

    private func flash(_ s: String) {
        statusLabel.text = s
    }

    private func render(_ items: [(String, String)]) {
        showItems(items, errorStyle: false)
    }

    private func showItems(_ items: [(String, String)], errorStyle: Bool) {
        clearResults()
        for (tag, body) in items {
            let card = UIButton(type: .system)
            card.backgroundColor = errorStyle ? UIColor.systemRed.withAlphaComponent(0.08) : .white
            card.layer.cornerRadius = 10
            card.contentHorizontalAlignment = .left
            card.contentEdgeInsets = UIEdgeInsets(top: 8, left: 10, bottom: 8, right: 10)
            let title = tag + "  " + body
            let p = NSMutableParagraphStyle()
            p.lineBreakMode = .byWordWrapping
            card.setAttributedTitle(NSAttributedString(string: title, attributes: [
                .font: UIFont.systemFont(ofSize: 14),
                .foregroundColor: errorStyle ? UIColor.systemRed : UIColor.label,
            ]), for: .normal)
            card.addTarget(self, action: #selector(cardTap(_:)), for: .touchUpInside)
            card.accessibilityIdentifier = body
            // 长按复制
            let lp = UILongPressGestureRecognizer(target: self, action: #selector(cardLong(_:)))
            card.addGestureRecognizer(lp)
            resultsStack.addArrangedSubview(card)
        }
        // 附加动作行：全部复制 / 清空输入
        let row = UIStackView()
        row.axis = .horizontal
        row.spacing = 8
        let copyAll = btn("复制全部", #selector(copyAllTap))
        let clear = btn("清空", #selector(clearInputTap))
        row.addArrangedSubview(copyAll)
        row.addArrangedSubview(clear)
        resultsStack.addArrangedSubview(row)
        lastItems = items
    }

    private var lastItems: [(String, String)] = []

    @objc private func cardTap(_ sender: UIButton) {
        guard let text = sender.accessibilityIdentifier, !text.isEmpty else { return }
        textDocumentProxy.insertText(text)
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    @objc private func cardLong(_ g: UILongPressGestureRecognizer) {
        guard g.state == .began, let card = g.view as? UIButton, let t = card.attributedTitle(for: .normal)?.string else { return }
        UIPasteboard.general.string = t
        flash("已复制到剪贴板")
    }

    @objc private func copyAllTap() {
        let s = lastItems.map { $0.0 + " " + $0.1 }.joined(separator: "\n")
        UIPasteboard.general.string = s
        flash("已复制全部")
    }

    @objc private func clearInputTap() {
        inputText.text = ""
        clearResults()
        statusLabel.text = "\(mode.rawValue) · 已清空"
    }

    // MARK: - 键盘内设置
    private var fields: [UITextField] = []

    private func showSettings() {
        let overlay = UIView()
        overlay.backgroundColor = UIColor(white: 0.96, alpha: 1)
        overlay.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(overlay)
        NSLayoutConstraint.activate([
            overlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            overlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            overlay.topAnchor.constraint(equalTo: view.topAnchor),
            overlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        let scroll = UIScrollView()
        scroll.translatesAutoresizingMaskIntoConstraints = false
        overlay.addSubview(scroll)
        let form = UIStackView()
        form.axis = .vertical
        form.spacing = 8
        form.translatesAutoresizingMaskIntoConstraints = false
        scroll.addSubview(form)

        NSLayoutConstraint.activate([
            scroll.leadingAnchor.constraint(equalTo: overlay.leadingAnchor, constant: 10),
            scroll.trailingAnchor.constraint(equalTo: overlay.trailingAnchor, constant: -10),
            scroll.topAnchor.constraint(equalTo: overlay.topAnchor, constant: 8),
            scroll.bottomAnchor.constraint(equalTo: overlay.bottomAnchor, constant: -8),
            form.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor),
            form.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor),
            form.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 4),
            form.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -4),
            form.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
        ])

        func label(_ t: String) -> UILabel {
            let l = UILabel()
            l.text = t
            l.font = UIFont.systemFont(ofSize: 11, weight: .semibold)
            l.textColor = .secondaryLabel
            return l
        }
        func field(_ placeholder: String, _ key: String, secure: Bool = false) -> UITextField {
            let f = UITextField()
            f.placeholder = placeholder
            f.text = Store.get(key)
            f.isSecureTextEntry = secure
            f.font = UIFont.systemFont(ofSize: 13)
            f.backgroundColor = .white
            f.layer.cornerRadius = 8
            f.heightAnchor.constraint(equalToConstant: 34).isActive = true
            fields.append(f)
            f.accessibilityIdentifier = key
            return f
        }

        let title = UILabel()
        title.text = Store.isGroupAvailable ? "键盘设置（与主 App 同步）" : "键盘设置"
        title.font = UIFont.systemFont(ofSize: 14, weight: .semibold)
        form.addArrangedSubview(title)
        form.addArrangedSubview(label("API 地址（以 /v1 或 /api/llm 结尾）"))
        form.addArrangedSubview(field("https://api.deepseek.com/v1", Store.kBase))
        form.addArrangedSubview(label("API Token（走公司网关可留空）"))
        form.addArrangedSubview(field("sk-…", Store.kApiKey))
        form.addArrangedSubview(label("对话模型"))
        form.addArrangedSubview(field("deepseek-chat", Store.kModel))
        form.addArrangedSubview(label("自定义请求头 JSON（网关口令等，可留空）"))
        form.addArrangedSubview(field("{\"X-Junshi-Token\":\"…\"}", Store.kHeaders))
        form.addArrangedSubview(label("我的档案（可选，注入提示词）"))
        form.addArrangedSubview(field("MBTI、关系阶段、目标…", Store.kProfile))
        form.addArrangedSubview(label("表达偏好（可选）"))
        form.addArrangedSubview(field("句子短一点、别用emoji…", Store.kStyle))

        let save = btn("保存", #selector(saveSettingsTap), bold: true, tint: .white)
        save.backgroundColor = .systemBlue
        save.heightAnchor.constraint(equalToConstant: 38).isActive = true
        let close = btn("返回键盘", #selector(closeSettingsTap))
        form.addArrangedSubview(save)
        form.addArrangedSubview(close)

        // 档案注入开关
        let sw = UISwitch()
        sw.isOn = Store.get(Store.kProfileOn) != "0"
        sw.onTintColor = .systemBlue
        sw.addTarget(self, action: #selector(profileSwitchTap(_:)), for: .valueChanged)
        let swRow = UIStackView()
        swRow.axis = .horizontal
        let swLabel = UILabel()
        swLabel.text = "生成时带上我的档案"
        swLabel.font = UIFont.systemFont(ofSize: 12)
        swRow.addArrangedSubview(swLabel)
        let s = UIView()
        swRow.addArrangedSubview(s)
        swRow.addArrangedSubview(sw)
        form.addArrangedSubview(swRow)

        settingsOverlay = overlay
    }

    @objc private func profileSwitchTap(_ sw: UISwitch) {
        Store.set(Store.kProfileOn, sw.isOn ? "1" : "0")
    }

    @objc private func saveSettingsTap() {
        for f in fields {
            guard let key = f.accessibilityIdentifier else { continue }
            Store.set(key, f.text ?? "")
        }
        closeSettings()
        refreshStatus()
        statusLabel.text = "已保存 ✓"
    }

    @objc private func closeSettingsTap() { closeSettings() }

    private func closeSettings() {
        view.endEditing(true)
        settingsOverlay?.removeFromSuperview()
        settingsOverlay = nil
        fields = []
    }
}

extension KeyboardViewController: UITextViewDelegate {
    func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
        if text == "\n" { textView.resignFirstResponder(); return false }
        return true
    }
}
