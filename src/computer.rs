//! Controle da área de trabalho: janelas, elementos de tela (UI Automation), mouse, teclado e captura.
//! Pensado para modelos só de texto: os elementos vêm numerados, e o clique usa o número.

use serde_json::Value;
use std::path::Path;

pub type Out = Result<(String, Vec<String>), String>;

pub async fn tool(ws_dir: &Path, name: &str, a: &Value) -> Out {
    let (name, a, ws) = (name.to_string(), a.clone(), ws_dir.to_path_buf());
    tokio::task::spawn_blocking(move || imp::run(&ws, &name, &a)).await.map_err(|e| e.to_string())?
}

#[cfg(not(windows))]
mod imp {
    pub fn run(_: &std::path::Path, _: &str, _: &serde_json::Value) -> super::Out {
        Err(L!("O controle do computador só funciona no Windows.", "Computer control only works on Windows.").into())
    }
}

#[cfg(windows)]
mod imp {
    use super::Out;
    use serde_json::Value;
    use std::path::Path;
    use std::sync::Mutex;
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::System::Com::*;
    use windows::Win32::UI::Accessibility::*;
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    use windows::Win32::UI::WindowsAndMessaging::*;

    /// Centros dos elementos da última listagem (id -> x, y em pixels da tela).
    static ELEMENTS: Mutex<Vec<(i32, i32)>> = Mutex::new(Vec::new());
    /// Última captura: origem e escala (pixels da tela por pixel da imagem).
    static SHOT: Mutex<(i32, i32, f64)> = Mutex::new((0, 0, 1.0));

    fn s<'a>(a: &'a Value, k: &str) -> &'a str {
        a.get(k).and_then(Value::as_str).unwrap_or("")
    }
    fn n(a: &Value, k: &str) -> Option<i64> {
        a.get(k).and_then(|v| v.as_i64().or_else(|| v.as_f64().map(|f| f as i64)).or_else(|| v.as_str().and_then(|s| s.parse().ok())))
    }

    // ------------------------------------------------------------------ cursor do agente
    // Uma janela transparente, sempre por cima e que não recebe cliques, segue o cursor com um anel verde e o que o
    // studio está fazendo ("digitando", "clicando"). Some 2,5 s depois da última ação. Esc durante o controle interrompe.
    use std::sync::atomic::{AtomicI64, Ordering};
    static LAST_ACT: AtomicI64 = AtomicI64::new(0);
    static STOP_AT: AtomicI64 = AtomicI64::new(0);
    static LABEL: Mutex<String> = Mutex::new(String::new());
    static OVERLAY: std::sync::Once = std::sync::Once::new();
    const OW: i32 = 260;
    const OH: i32 = 76;
    const KEY: windows::Win32::Foundation::COLORREF = windows::Win32::Foundation::COLORREF(0x00FF00FF);

    fn now_ms() -> i64 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
    }

    fn show(label: &str) {
        *LABEL.lock().unwrap() = label.to_string();
        LAST_ACT.store(now_ms(), Ordering::Relaxed);
        OVERLAY.call_once(|| {
            std::thread::spawn(|| unsafe { overlay_thread() });
        });
    }

    unsafe extern "system" fn overlay_proc(h: HWND, msg: u32, wp: windows::Win32::Foundation::WPARAM, lp: windows::Win32::Foundation::LPARAM) -> windows::Win32::Foundation::LRESULT {
        unsafe {
            match msg {
                WM_PAINT => {
                    let mut ps = PAINTSTRUCT::default();
                    let dc = BeginPaint(h, &mut ps);
                    let bg = CreateSolidBrush(KEY);
                    FillRect(dc, &RECT { left: 0, top: 0, right: OW, bottom: OH }, bg);
                    let _ = DeleteObject(bg.into());
                    let agent = AGENT.lock().map(|g| g.3).unwrap_or(false);
                    if agent {
                        // cursor próprio: uma seta verde com borda branca (a ponta fica em 22, 22)
                        let pts = |d: i32| [(22, 22), (22, 46 + d), (28, 40 + d), (33, 51 + d), (37, 49 + d), (32, 38 + d), (40, 38 + d)].map(|(x, y)| windows::Win32::Foundation::POINT { x, y });
                        let pen = CreatePen(PS_SOLID, 2, windows::Win32::Foundation::COLORREF(0x00FFFFFF));
                        let fill = CreateSolidBrush(windows::Win32::Foundation::COLORREF(0x007A9D0F));
                        let old_pen = SelectObject(dc, pen.into());
                        let old_brush = SelectObject(dc, fill.into());
                        let _ = Polygon(dc, &pts(0));
                        SelectObject(dc, old_brush);
                        SelectObject(dc, old_pen);
                        let _ = DeleteObject(pen.into());
                        let _ = DeleteObject(fill.into());
                    } else {
                        // anel em volta da ponta do cursor (a janela fica com a ponta em 22, 22)
                        let pen = CreatePen(PS_SOLID, 3, windows::Win32::Foundation::COLORREF(0x007A9D0F));
                        let old_pen = SelectObject(dc, pen.into());
                        let old_brush = SelectObject(dc, GetStockObject(NULL_BRUSH));
                        let _ = Ellipse(dc, 6, 6, 38, 38);
                        SelectObject(dc, old_brush);
                        SelectObject(dc, old_pen);
                        let _ = DeleteObject(pen.into());
                    }
                    // etiqueta
                    let label = LABEL.lock().map(|l| l.clone()).unwrap_or_default();
                    let text: Vec<u16> = format!(" {label} ").encode_utf16().collect();
                    let old_font = SelectObject(dc, GetStockObject(DEFAULT_GUI_FONT));
                    SetBkMode(dc, OPAQUE);
                    SetBkColor(dc, windows::Win32::Foundation::COLORREF(0x00563D0B));
                    SetTextColor(dc, windows::Win32::Foundation::COLORREF(0x00FFFFFF));
                    let _ = TextOutW(dc, if agent { 44 } else { 30 }, 40, &text);
                    SelectObject(dc, old_font);
                    let _ = EndPaint(h, &ps);
                    windows::Win32::Foundation::LRESULT(0)
                }
                WM_TIMER => {
                    let last = LAST_ACT.load(Ordering::Relaxed);
                    let active = now_ms() - last < 2500;
                    if active {
                        // Esc enquanto o studio controla: interrompe
                        if GetAsyncKeyState(VK_ESCAPE.0 as i32) as u16 & 0x8000 != 0 {
                            STOP_AT.store(now_ms(), Ordering::Relaxed);
                            *LABEL.lock().unwrap() = L!("interrompido (Esc)", "stopped (Esc)").to_string();
                        }
                        let mut p = windows::Win32::Foundation::POINT::default();
                        let g = *AGENT.lock().unwrap();
                        if g.3 { p.x = g.1; p.y = g.2; } else { let _ = GetCursorPos(&mut p); }
                        let _ = SetWindowPos(h, Some(HWND_TOPMOST), p.x - 22, p.y - 22, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
                        let _ = InvalidateRect(Some(h), None, false);
                    } else if IsWindowVisible(h).as_bool() {
                        let _ = ShowWindow(h, SW_HIDE);
                    }
                    windows::Win32::Foundation::LRESULT(0)
                }
                _ => DefWindowProcW(h, msg, wp, lp),
            }
        }
    }

    unsafe fn overlay_thread() {
        unsafe {
            let cls = windows::core::w!("LlamaStudioAgentCursor");
            let wc = WNDCLASSW { lpfnWndProc: Some(overlay_proc), lpszClassName: cls, ..Default::default() };
            RegisterClassW(&wc);
            let Ok(h) = CreateWindowExW(WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, cls, windows::core::w!(""), WS_POPUP, 0, 0, OW, OH, None, None, None, None) else { return };
            let _ = SetLayeredWindowAttributes(h, KEY, 0, LWA_COLORKEY);
            SetTimer(Some(h), 1, 30, None);
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }
    }

    // ------------------------------------------------------------------ cursor próprio
    // No modo "cursor próprio" o studio não usa o seu mouse: clica pela acessibilidade do Windows (botões, menus,
    // caixas) ou mandando a mensagem de clique direto para a janela, e digita mandando os caracteres para o campo.
    // Um segundo cursor (a seta verde) mostra onde ele está agindo. Jogos e o que não aceita isso usam o mouse de
    // verdade (real: true), e o seu cursor volta para onde estava.
    static AGENT: Mutex<(isize, i32, i32, bool)> = Mutex::new((0, 0, 0, false));

    fn agent_on(a: &Value) -> bool {
        a.get("_agent").and_then(Value::as_bool).unwrap_or(false) && !a.get("real").and_then(Value::as_bool).unwrap_or(false)
    }

    fn agent_hwnd() -> Option<HWND> {
        let h = AGENT.lock().unwrap().0;
        (h != 0 && unsafe { IsWindow(Some(HWND(h as *mut _))).as_bool() }).then(|| HWND(h as *mut _))
    }

    fn set_agent_hwnd(h: HWND) {
        AGENT.lock().unwrap().0 = h.0 as isize;
    }

    /// A seta verde desliza até o ponto (o seu cursor fica onde está).
    fn agent_glide(x: i32, y: i32) {
        let (sx, sy, was) = { let g = AGENT.lock().unwrap(); (g.1, g.2, g.3) };
        let (sx, sy) = if was { (sx, sy) } else { let mut p = windows::Win32::Foundation::POINT::default(); unsafe { let _ = GetCursorPos(&mut p); } (p.x, p.y) };
        let dist = (((x - sx).pow(2) + (y - sy).pow(2)) as f64).sqrt();
        let steps = ((dist / 40.0) as i32).clamp(1, 25);
        for i in 1..=steps {
            let t = i as f64 / steps as f64;
            let e = t * t * (3.0 - 2.0 * t);
            { let mut g = AGENT.lock().unwrap(); g.1 = sx + ((x - sx) as f64 * e) as i32; g.2 = sy + ((y - sy) as f64 * e) as i32; g.3 = true; }
            LAST_ACT.store(now_ms(), Ordering::Relaxed);
            std::thread::sleep(std::time::Duration::from_millis(14));
        }
    }

    fn root_of(h: HWND) -> HWND {
        unsafe { GetAncestor(h, GA_ROOT) }
    }

    /// A janela-alvo de um ponto da tela: a do cursor próprio, se o ponto cai nela (mesmo coberta por outra), ou a
    /// que está visível ali.
    fn target_at(x: i32, y: i32) -> HWND {
        unsafe {
            if let Some(h) = agent_hwnd() {
                let mut r = RECT::default();
                if GetWindowRect(h, &mut r).is_ok() && x >= r.left && x < r.right && y >= r.top && y < r.bottom {
                    return h;
                }
            }
            let h = root_of(WindowFromPoint(windows::Win32::Foundation::POINT { x, y }));
            set_agent_hwnd(h);
            h
        }
    }

    /// Clique pela acessibilidade: o menor elemento da janela que contém o ponto e sabe ser "apertado".
    fn uia_click(h: HWND, x: i32, y: i32) -> Option<String> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let uia: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()?;
            let root = uia.ElementFromHandle(h).ok()?;
            let cond = uia.CreateTrueCondition().ok()?;
            let arr = root.FindAll(TreeScope_Descendants, &cond).ok()?;
            let mut best: Option<(i64, IUIAutomationElement)> = None;
            for i in 0..arr.Length().unwrap_or(0).min(4000) {
                let Ok(el) = arr.GetElement(i) else { continue };
                let r: RECT = el.CurrentBoundingRectangle().unwrap_or_default();
                if !(x >= r.left && x < r.right && y >= r.top && y < r.bottom) {
                    continue;
                }
                let area = (r.right - r.left) as i64 * (r.bottom - r.top) as i64;
                if best.as_ref().map(|b| area < b.0).unwrap_or(true) {
                    best = Some((area, el));
                }
            }
            let (_, el) = best?;
            let name = el.CurrentName().map(|b| b.to_string()).unwrap_or_default();
            if let Ok(p) = el.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId) {
                if p.Invoke().is_ok() { return Some(name); }
            }
            if let Ok(p) = el.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId) {
                if p.Toggle().is_ok() { return Some(name); }
            }
            if let Ok(p) = el.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId) {
                if p.Select().is_ok() { return Some(name); }
            }
            if let Ok(p) = el.GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(UIA_ExpandCollapsePatternId) {
                let st = p.CurrentExpandCollapseState().unwrap_or(ExpandCollapseState_Collapsed);
                let ok = if st == ExpandCollapseState_Expanded { p.Collapse().is_ok() } else { p.Expand().is_ok() };
                if ok { return Some(name); }
            }
            None
        }
    }

    /// A janela filha mais funda sob o ponto (coordenadas de tela), dentro de h.
    fn deep_child(h: HWND, x: i32, y: i32) -> HWND {
        unsafe {
            let mut cur = h;
            for _ in 0..12 {
                let mut p = windows::Win32::Foundation::POINT { x, y };
                let _ = ScreenToClient(cur, &mut p);
                let c = ChildWindowFromPointEx(cur, p, CWP_SKIPINVISIBLE | CWP_SKIPTRANSPARENT);
                if c.is_invalid() || c == cur {
                    break;
                }
                cur = c;
            }
            cur
        }
    }

    fn post_click(h: HWND, x: i32, y: i32, button: &str, times: i64) {
        unsafe {
            let w = deep_child(h, x, y);
            let mut p = windows::Win32::Foundation::POINT { x, y };
            let _ = ScreenToClient(w, &mut p);
            let lp = LPARAM((((p.y as u32 & 0xFFFF) << 16) | (p.x as u32 & 0xFFFF)) as isize);
            let (down, up, dbl, mk) = match button {
                "right" => (WM_RBUTTONDOWN, WM_RBUTTONUP, WM_RBUTTONDBLCLK, 0x0002usize),
                "middle" => (WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MBUTTONDBLCLK, 0x0010usize),
                _ => (WM_LBUTTONDOWN, WM_LBUTTONUP, WM_LBUTTONDBLCLK, 0x0001usize),
            };
            let _ = PostMessageW(Some(w), WM_MOUSEMOVE, WPARAM(0), lp);
            for i in 0..times {
                let _ = PostMessageW(Some(w), if i == 1 { dbl } else { down }, WPARAM(mk), lp);
                let _ = PostMessageW(Some(w), up, WPARAM(0), lp);
                std::thread::sleep(std::time::Duration::from_millis(40));
            }
        }
    }

    unsafe extern "system" fn child_cb(h: HWND, l: LPARAM) -> BOOL {
        unsafe { (*(l.0 as *mut Vec<isize>)).push(h.0 as isize); }
        BOOL(1)
    }

    fn class_of(h: HWND) -> String {
        let mut buf = [0u16; 128];
        let n = unsafe { GetClassNameW(h, &mut buf) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    /// Onde digitar sem tomar o foco: o campo com foco na janela-alvo, ou o primeiro campo de texto dela.
    fn type_target(h: HWND) -> Option<HWND> {
        unsafe {
            let tid = GetWindowThreadProcessId(h, None);
            let mut gi = GUITHREADINFO { cbSize: std::mem::size_of::<GUITHREADINFO>() as u32, ..Default::default() };
            if GetGUIThreadInfo(tid, &mut gi).is_ok() && !gi.hwndFocus.is_invalid() && (gi.hwndFocus == h || IsChild(h, gi.hwndFocus).as_bool()) {
                return Some(gi.hwndFocus);
            }
            let mut kids: Vec<isize> = vec![];
            let _ = EnumChildWindows(Some(h), Some(child_cb), LPARAM(&mut kids as *mut _ as isize));
            let edits = ["RichEditD2DPT", "RICHEDIT50W", "RichEdit20W", "Edit", "Scintilla", "_WwG"];
            for want in edits {
                if let Some(k) = kids.iter().find(|k| class_of(HWND(**k as *mut _)) == want) {
                    return Some(HWND(*k as *mut _));
                }
            }
            None
        }
    }

    fn post_text(w: HWND, t: &str) {
        for ch in t.chars() {
            let mut buf = [0u16; 2];
            let units: Vec<u16> = if ch == '\n' { vec![0x0D] } else { ch.encode_utf16(&mut buf).to_vec() };
            for u in units {
                unsafe { let _ = PostMessageW(Some(w), WM_CHAR, WPARAM(u as usize), LPARAM(1)); }
            }
            std::thread::sleep(std::time::Duration::from_millis(4));
        }
    }

    fn post_key(w: HWND, vk: VIRTUAL_KEY) {
        unsafe {
            let scan = MapVirtualKeyW(vk.0 as u32, MAPVK_VK_TO_VSC) as isize;
            let _ = PostMessageW(Some(w), WM_KEYDOWN, WPARAM(vk.0 as usize), LPARAM(1 | (scan << 16)));
            let _ = PostMessageW(Some(w), WM_KEYUP, WPARAM(vk.0 as usize), LPARAM(1 | (scan << 16) | (0xC000_0000u32 as isize)));
        }
    }

    /// Ação que precisa do mouse/teclado de verdade: faz na janela-alvo e devolve o seu cursor e a sua janela.
    fn with_real<T>(h: Option<HWND>, f: impl FnOnce() -> T) -> T {
        unsafe {
            let mut keep = windows::Win32::Foundation::POINT::default();
            let _ = GetCursorPos(&mut keep);
            let prev = GetForegroundWindow();
            if let Some(h) = h {
                if prev != h {
                    bring(h);
                    std::thread::sleep(std::time::Duration::from_millis(150));
                }
            }
            let r = f();
            let _ = SetCursorPos(keep.x, keep.y);
            if let Some(h) = h {
                if prev != h && !prev.is_invalid() {
                    std::thread::sleep(std::time::Duration::from_millis(100));
                    bring(prev);
                }
            }
            r
        }
    }

    /// Move o cursor deslizando (dá para acompanhar com o olho) em vez de pular.
    fn glide(x: i32, y: i32) {
        let mut p = windows::Win32::Foundation::POINT::default();
        unsafe { let _ = GetCursorPos(&mut p); }
        let dist = (((x - p.x).pow(2) + (y - p.y).pow(2)) as f64).sqrt();
        let steps = ((dist / 40.0) as i32).clamp(1, 25);
        for i in 1..=steps {
            // começa e termina devagar
            let t = i as f64 / steps as f64;
            let e = t * t * (3.0 - 2.0 * t);
            unsafe { let _ = SetCursorPos(p.x + ((x - p.x) as f64 * e) as i32, p.y + ((y - p.y) as f64 * e) as i32); }
            std::thread::sleep(std::time::Duration::from_millis(12));
        }
        unsafe { let _ = SetCursorPos(x, y); }
    }

    pub fn run(ws: &Path, name: &str, a: &Value) -> Out {
        // Esc apertado há pouco: não continua mexendo no computador
        if !matches!(name, "computer_windows" | "computer_screenshot" | "computer_zoom") && now_ms() - STOP_AT.load(Ordering::Relaxed) < 20_000 {
            return Err(L!("O usuário apertou Esc para interromper o controle do computador. Pare e pergunte como ele quer seguir.", "The user pressed Esc to stop the computer control. Stop and ask how they want to go on.").into());
        }
        let label = match name {
            "computer_open" => format!("{} {}", L!("abrindo", "opening"), s(a, "app")),
            "computer_click" => L!("clicando", "clicking").to_string(),
            "computer_type" => L!("digitando…", "typing…").to_string(),
            "computer_key" => format!("{} {}", L!("tecla", "key"), s(a, "keys")),
            "computer_mouse" => L!("mouse", "mouse").to_string(),
            "computer_scroll" => L!("rolando", "scrolling").to_string(),
            "computer_focus" => L!("trocando de janela", "switching window").to_string(),
            "computer_screenshot" | "computer_wait" | "computer_zoom" => L!("olhando a tela", "looking at the screen").to_string(),
            _ => String::new(),
        };
        // a seta própria aparece só no modo cursor próprio; no modo normal, o anel segue o seu cursor
        let own = agent_on(a);
        AGENT.lock().unwrap().3 = own;
        if !label.is_empty() && name != "computer_windows" && name != "computer_elements" {
            show(&format!("{label} · {}", L!("Esc para parar", "Esc to stop")));
        }
        let r = act(ws, name, a);
        // última ação do passo: devolve como a tela ficou (o modelo confere antes de seguir)
        if a.get("_shot").and_then(Value::as_bool).unwrap_or(false) {
            if let Ok((text, mut imgs)) = r {
                std::thread::sleep(std::time::Duration::from_millis(350));
                return Ok(match screenshot(ws, &serde_json::json!({})) {
                    Ok((t2, im)) => {
                        imgs.extend(im);
                        (format!("{text}\n{}", t2), imgs)
                    }
                    Err(_) => (text, imgs),
                });
            }
        }
        r
    }

    fn act(ws: &Path, name: &str, a: &Value) -> Out {
        match name {
            "computer_open" => {
                let r = open(s(a, "app"));
                // a janela que veio para a frente passa a ser o alvo do cursor próprio
                set_agent_hwnd(unsafe { GetForegroundWindow() });
                r
            }
            "computer_windows" => Ok((list_windows(), vec![])),
            "computer_focus" if agent_on(a) => {
                // cursor próprio: só escolhe a janela-alvo, sem tirar a sua da frente
                let h = find_window(a).ok_or(L!("Janela não encontrada. Use computer_windows para ver os títulos.", "Window not found. Use computer_windows to see the titles."))?;
                set_agent_hwnd(h);
                Ok((LF!("Janela-alvo do cursor próprio: {} (a sua janela continua na frente).", "Own-cursor target window: {} (your window stays in front).", window_title(h)), vec![]))
            }
            "computer_focus" => focus(a),
            "computer_elements" => elements(a),
            "computer_screenshot" => screenshot(ws, a),
            "computer_mouse" => mouse_tool(a),
            "computer_wait" => {
                let ms = n(a, "ms").unwrap_or(1000).clamp(50, 15000) as u64;
                std::thread::sleep(std::time::Duration::from_millis(ms));
                if a.get("screenshot").and_then(Value::as_bool).unwrap_or(false) {
                    return screenshot(ws, a);
                }
                Ok((LF!("Esperei {ms} ms.", "Waited {ms} ms."), vec![]))
            }
            "computer_click" if agent_on(a) && s(a, "modifiers").trim().is_empty() => agent_click(a),
            "computer_click" => {
                let h = agent_on(a).then(agent_hwnd).flatten();
                if a.get("_agent").and_then(Value::as_bool).unwrap_or(false) { with_real(h, || click(a)) } else { click(a) }
            }
            "computer_zoom" => zoom(a),
            "computer_type" => {
                if agent_on(a) {
                    if let Some(h) = agent_hwnd() {
                        if let Some(w) = type_target(h) {
                            post_text(w, s(a, "text"));
                            return Ok((LF!("Texto digitado em \"{}\" pelo cursor próprio (sem tirar o foco da sua janela).", "Text typed into \"{}\" by the own cursor (without taking focus from your window).", window_title(h)), vec![]));
                        }
                        with_real(Some(h), || type_text(s(a, "text")));
                        return Ok((LF!("Texto digitado em \"{}\" (a janela veio para a frente por um instante).", "Text typed into \"{}\" (the window came to the front for a moment).", window_title(h)), vec![]));
                    }
                }
                type_text(s(a, "text"));
                Ok((L!("Texto digitado.", "Text typed.").into(), vec![]))
            }
            "computer_key" if agent_on(a) && n(a, "hold_ms").unwrap_or(0) == 0 && !s(a, "keys").contains('+') && agent_hwnd().is_some() => {
                // tecla simples (enter, tab, setas...) direto no campo, sem tirar o foco
                let h = agent_hwnd().unwrap();
                let vk = vk_of(s(a, "keys")).ok_or(LF!("Tecla desconhecida: {}", "Unknown key: {}", s(a, "keys")))?;
                let w = type_target(h).unwrap_or(h);
                for _ in 0..n(a, "repeat").unwrap_or(1).clamp(1, 50) {
                    post_key(w, vk);
                }
                Ok((LF!("Tecla {} enviada pelo cursor próprio.", "Key {} sent by the own cursor.", s(a, "keys")), vec![]))
            }
            "computer_key" if agent_on(a) && agent_hwnd().is_some() && n(a, "hold_ms").unwrap_or(0) == 0 => {
                // atalho (ctrl+s...): precisa do teclado de verdade; a janela vem para a frente e a sua volta depois
                let h = agent_hwnd();
                with_real(h, || key_combo_hold(s(a, "keys"), 0))?;
                Ok((LF!("Atalho {} enviado (a janela veio para a frente por um instante).", "Shortcut {} sent (the window came to the front for a moment).", s(a, "keys")), vec![]))
            }
            "computer_key" => {
                // jogos: segurar a tecla (andar, correr) e repetir
                let hold = n(a, "hold_ms").unwrap_or(0).clamp(0, 10000) as u64;
                let times = n(a, "repeat").unwrap_or(1).clamp(1, 50);
                for i in 0..times {
                    key_combo_hold(s(a, "keys"), hold)?;
                    if i + 1 < times {
                        std::thread::sleep(std::time::Duration::from_millis(80));
                    }
                }
                Ok((LF!("Teclas enviadas: {}{}{}", "Keys sent: {}{}{}", s(a, "keys"), if hold > 0 { format!(" ({hold} ms)") } else { String::new() }, if times > 1 { format!(" x{times}") } else { String::new() }), vec![]))
            }
            "computer_scroll" => {
                let amount = n(a, "amount").unwrap_or(-3) as i32;
                if let (Some(x), Some(y)) = (n(a, "x"), n(a, "y")) {
                    let (px, py) = from_shot(x as i32, y as i32);
                    unsafe { let _ = SetCursorPos(px, py); }
                }
                mouse(MOUSEEVENTF_WHEEL, amount * 120);
                Ok((LF!("Rolagem de {amount}.", "Scrolled by {amount}."), vec![]))
            }
            _ => Err(format!("Ferramenta desconhecida: {name}")),
        }
    }

    fn window_title(h: HWND) -> String {
        unsafe {
            let len = GetWindowTextLengthW(h);
            if len <= 0 {
                return String::new();
            }
            let mut buf = vec![0u16; len as usize + 1];
            let n = GetWindowTextW(h, &mut buf);
            String::from_utf16_lossy(&buf[..n.max(0) as usize])
        }
    }

    unsafe extern "system" fn enum_cb(h: HWND, l: LPARAM) -> BOOL {
        let v = unsafe { &mut *(l.0 as *mut Vec<(isize, String)>) };
        unsafe {
            if IsWindowVisible(h).as_bool() && GetWindow(h, GW_OWNER).map(|o| o.0.is_null()).unwrap_or(true) {
                let t = window_title(h);
                if !t.trim().is_empty() && t != "Program Manager" {
                    v.push((h.0 as isize, t));
                }
            }
        }
        true.into()
    }

    fn windows_list() -> Vec<(isize, String)> {
        let mut v: Vec<(isize, String)> = vec![];
        unsafe {
            let _ = EnumWindows(Some(enum_cb), LPARAM(&mut v as *mut _ as isize));
        }
        v
    }

    fn list_windows() -> String {
        let fg = unsafe { GetForegroundWindow().0 as isize };
        let lines: Vec<String> = windows_list().iter().map(|(h, t)| format!("{}{h}  {t}", if *h == fg { "* " } else { "  " })).collect();
        LF!("Janelas abertas (id e título; * = em primeiro plano):\n{}", "Open windows (id and title; * = foreground):\n{}", lines.join("\n"))
    }

    fn find_window(a: &Value) -> Option<HWND> {
        if let Some(id) = n(a, "window") {
            return Some(HWND(id as isize as *mut _));
        }
        let q = s(a, "window").to_lowercase();
        if q.is_empty() {
            return None;
        }
        windows_list().into_iter().find(|(_, t)| t.to_lowercase().contains(&q)).map(|(h, _)| HWND(h as *mut _))
    }

    /// Nome falado -> o que o Windows abre com "start".
    fn alias(app: &str) -> String {
        let l = app.trim().to_lowercase();
        let m = [
            (&["bloco de notas", "bloco de nota", "notepad", "notas"][..], "notepad"),
            (&["calculadora", "calculator", "calc"][..], "calc"),
            (&["paint", "mspaint"][..], "mspaint"),
            (&["explorador de arquivos", "explorador", "file explorer", "explorer", "meus arquivos"][..], "explorer"),
            (&["gerenciador de tarefas", "task manager", "taskmgr"][..], "taskmgr"),
            (&["prompt de comando", "cmd", "command prompt"][..], "cmd"),
            (&["terminal", "windows terminal"][..], "wt"),
            (&["powershell"][..], "powershell"),
            (&["configurações", "configuracoes", "settings", "configurações do windows"][..], "ms-settings:"),
            (&["word", "microsoft word"][..], "winword"),
            (&["excel", "microsoft excel"][..], "excel"),
            (&["powerpoint", "microsoft powerpoint"][..], "powerpnt"),
            (&["chrome", "google chrome"][..], "chrome"),
            (&["edge", "microsoft edge"][..], "msedge"),
            (&["firefox"][..], "firefox"),
            (&["vscode", "vs code", "visual studio code"][..], "code"),
            (&["wordpad"][..], "wordpad"),
            (&["ferramenta de captura", "snipping tool"][..], "snippingtool"),
        ];
        for (names, cmd) in m {
            if names.contains(&l.as_str()) {
                return cmd.to_string();
            }
        }
        app.trim().to_string()
    }

    fn bring(h: HWND) {
        unsafe {
            if IsIconic(h).as_bool() {
                let _ = ShowWindow(h, SW_RESTORE);
            }
            key_event(VK_MENU, false);
            key_event(VK_MENU, true);
            let _ = SetForegroundWindow(h);
        }
    }

    /// Abre com o "start" do Windows (nomes, caminhos, URLs, ms-settings:) e espera a janela nova aparecer.
    fn open(app: &str) -> Out {
        use std::os::windows::process::CommandExt;
        if app.trim().is_empty() {
            return Err(L!("Diga o que abrir (app).", "Say what to open (app).").into());
        }
        let target = alias(app);
        let before: std::collections::HashSet<isize> = windows_list().into_iter().map(|(h, _)| h).collect();
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &target])
            .creation_flags(0x0800_0000)
            .spawn()
            .map_err(|e| LF!("Não consegui abrir {}: {}", "Could not open {}: {}", app, e))?;
        // janela nova em até ~10 s (apps da loja demoram mais na primeira vez)
        for _ in 0..40 {
            std::thread::sleep(std::time::Duration::from_millis(250));
            if let Some((h, t)) = windows_list().into_iter().find(|(h, _)| !before.contains(h)) {
                std::thread::sleep(std::time::Duration::from_millis(400));
                bring(HWND(h as *mut _));
                std::thread::sleep(std::time::Duration::from_millis(300));
                return Ok((LF!("Aberto: {} (janela {}, em primeiro plano). Pode digitar com computer_type.", "Opened: {} (window {}, in the foreground). You can type with computer_type.", t, h), vec![]));
            }
        }
        // programa que reaproveita a janela que já estava aberta: procura pelo nome
        let hint = app.trim().to_lowercase();
        if let Some((h, t)) = windows_list().into_iter().find(|(_, t)| { let t = t.to_lowercase(); t.contains(&hint) || t.contains(&target.to_lowercase()) }) {
            bring(HWND(h as *mut _));
            return Ok((LF!("Já estava aberto: {} (janela {}, em primeiro plano).", "It was already open: {} (window {}, in the foreground).", t, h), vec![]));
        }
        Ok((LF!("Mandei abrir {}, mas nenhuma janela nova apareceu em 10 s. Veja com computer_windows.", "I asked to open {}, but no new window appeared in 10 s. Check with computer_windows.", app), vec![]))
    }

    fn focus(a: &Value) -> Out {
        let h = find_window(a).ok_or(L!("Janela não encontrada. Use computer_windows para ver os títulos.", "Window not found. Use computer_windows to see the titles."))?;
        unsafe {
            if IsIconic(h).as_bool() {
                let _ = ShowWindow(h, SW_RESTORE);
            }
            // um Alt "solto" libera a troca de janela em primeiro plano
            key_event(VK_MENU, false);
            key_event(VK_MENU, true);
            let _ = SetForegroundWindow(h);
        }
        std::thread::sleep(std::time::Duration::from_millis(250));
        Ok((LF!("Janela em primeiro plano: {}", "Window in the foreground: {}", window_title(h)), vec![]))
    }

    fn elements(a: &Value) -> Out {
        let h = find_window(a).unwrap_or_else(|| unsafe { GetForegroundWindow() });
        let filter = s(a, "filter").to_lowercase();
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let uia: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).map_err(|e| LF!("UI Automation indisponível: {e}", "UI Automation unavailable: {e}"))?;
            let root = uia.ElementFromHandle(h).map_err(|e| e.to_string())?;
            let cond = uia.CreateTrueCondition().map_err(|e| e.to_string())?;
            let arr = root.FindAll(TreeScope_Descendants, &cond).map_err(|e| e.to_string())?;
            let len = arr.Length().unwrap_or(0);
            let mut out = vec![];
            let mut centers = vec![];
            for i in 0..len {
                if out.len() >= 300 {
                    break;
                }
                let Ok(el) = arr.GetElement(i) else { continue };
                if el.CurrentIsOffscreen().map(|b| b.as_bool()).unwrap_or(false) {
                    continue;
                }
                let r: RECT = el.CurrentBoundingRectangle().unwrap_or_default();
                if r.right - r.left < 2 || r.bottom - r.top < 2 {
                    continue;
                }
                let name = el.CurrentName().map(|b| b.to_string()).unwrap_or_default();
                let kind = el.CurrentLocalizedControlType().map(|b| b.to_string()).unwrap_or_default();
                let ct = el.CurrentControlType().map(|c| c.0).unwrap_or(0);
                // ignora contêineres sem nome
                let interactive = matches!(ct, 50000 | 50002 | 50003 | 50004 | 50005 | 50007 | 50011 | 50013 | 50015 | 50016 | 50019 | 50020 | 50024 | 50031 | 50034);
                if name.trim().is_empty() && !interactive {
                    continue;
                }
                let line = format!("{} \"{}\"", kind, name.trim().chars().take(80).collect::<String>().replace('\n', " "));
                if !filter.is_empty() && !line.to_lowercase().contains(&filter) {
                    continue;
                }
                let enabled = el.CurrentIsEnabled().map(|b| b.as_bool()).unwrap_or(true);
                centers.push(((r.left + r.right) / 2, (r.top + r.bottom) / 2));
                out.push(format!("[{}] {}{}", centers.len(), line, if enabled { "" } else { " (desativado)" }));
            }
            *ELEMENTS.lock().unwrap() = centers;
            Ok((LF!("Elementos de \"{}\" (use o número em computer_click):\n{}", "Elements of \"{}\" (use the number in computer_click):\n{}", window_title(h), if out.is_empty() { L!("(nenhum)", "(none)").into() } else { out.join("\n") }), vec![]))
        }
    }

    fn from_shot(x: i32, y: i32) -> (i32, i32) {
        let (ox, oy, sc) = *SHOT.lock().unwrap();
        (ox + (x as f64 * sc).round() as i32, oy + (y as f64 * sc).round() as i32)
    }

    /// Clique do cursor próprio: a seta verde vai até o ponto; clica pela acessibilidade ou com a mensagem de clique
    /// direto na janela. O seu mouse não sai do lugar.
    fn agent_click(a: &Value) -> Out {
        let (x, y) = if let Some(id) = n(a, "id") {
            let list = ELEMENTS.lock().unwrap();
            list.get((id - 1).max(0) as usize).copied().ok_or(L!("Elemento não encontrado. Chame computer_elements de novo.", "Element not found. Call computer_elements again."))?
        } else if let (Some(x), Some(y)) = (n(a, "x"), n(a, "y")) {
            from_shot(x as i32, y as i32)
        } else {
            return Err(L!("Informe id (de computer_elements) ou x e y (da última captura).", "Pass id (from computer_elements) or x and y (from the last screenshot).").into());
        };
        let h = target_at(x, y);
        agent_glide(x, y);
        let button = s(a, "button");
        let times = n(a, "clicks").unwrap_or(if a.get("double").and_then(Value::as_bool).unwrap_or(false) { 2 } else { 1 }).clamp(1, 3);
        if (button.is_empty() || button == "left") && times == 1 {
            if let Some(name) = uia_click(h, x, y) {
                std::thread::sleep(std::time::Duration::from_millis(250));
                return Ok((LF!("Clique do cursor próprio em \"{}\" ({}).", "Own-cursor click on \"{}\" ({}).", name, window_title(h)), vec![]));
            }
        }
        post_click(h, x, y, button, times);
        std::thread::sleep(std::time::Duration::from_millis(250));
        Ok((LF!("Clique do cursor próprio em ({x}, {y}) de \"{}\". Se nada mudou na captura, este programa não aceita clique sem o mouse: repita com real: true.", "Own-cursor click at ({x}, {y}) on \"{}\". If nothing changed in the screenshot, this program does not accept clicks without the mouse: repeat with real: true.", window_title(h)), vec![]))
    }

    fn click(a: &Value) -> Out {
        let (x, y, how) = if let Some(id) = n(a, "id") {
            let list = ELEMENTS.lock().unwrap();
            let p = list.get((id - 1).max(0) as usize).copied().ok_or(L!("Elemento não encontrado. Chame computer_elements de novo.", "Element not found. Call computer_elements again."))?;
            (p.0, p.1, LF!("elemento [{id}]", "element [{id}]"))
        } else if let (Some(x), Some(y)) = (n(a, "x"), n(a, "y")) {
            let (px, py) = from_shot(x as i32, y as i32);
            (px, py, LF!("ponto ({x}, {y}) da captura", "point ({x}, {y}) of the screenshot"))
        } else {
            return Err(L!("Informe id (de computer_elements) ou x e y (da última captura).", "Pass id (from computer_elements) or x and y (from the last screenshot).").into());
        };
        let button = s(a, "button");
        let right = button == "right";
        let (down, up) = match button { "right" => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP), "middle" => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP), _ => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP) };
        let times = n(a, "clicks").unwrap_or(if a.get("double").and_then(Value::as_bool).unwrap_or(false) { 2 } else { 1 }).clamp(1, 3);
        // ctrl+clique, shift+clique...
        let mods: Vec<VIRTUAL_KEY> = s(a, "modifiers").split('+').filter(|m| !m.trim().is_empty()).filter_map(|m| vk_of(m.trim())).collect();
        glide(x, y);
        std::thread::sleep(std::time::Duration::from_millis(40));
        for m in &mods {
            key_event(*m, false);
        }
        for _ in 0..times {
            mouse(down, 0);
            mouse(up, 0);
        }
        for m in mods.iter().rev() {
            key_event(*m, true);
        }
        std::thread::sleep(std::time::Duration::from_millis(300));
        Ok((LF!("Clique {}no {how}.", "{}lick on {how}.", if right { L!("direito ", "Right-c") } else { L!("", "C") }), vec![]))
    }

    fn mouse(flags: MOUSE_EVENT_FLAGS, data: i32) {
        let inp = INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: data as _, dwFlags: flags, time: 0, dwExtraInfo: 0 } } };
        unsafe {
            SendInput(&[inp], std::mem::size_of::<INPUT>() as i32);
        }
    }

    fn key_event(vk: VIRTUAL_KEY, up: bool) {
        // com o código de varredura (scan code): jogos que leem o teclado "cru" (DirectInput, raw input) também recebem
        let scan = unsafe { MapVirtualKeyW(vk.0 as u32, MAPVK_VK_TO_VSC) } as u16;
        let ext = matches!(vk, VK_LEFT | VK_RIGHT | VK_UP | VK_DOWN | VK_INSERT | VK_DELETE | VK_HOME | VK_END | VK_PRIOR | VK_NEXT | VK_RCONTROL | VK_RMENU | VK_LWIN | VK_RWIN | VK_APPS | VK_DIVIDE | VK_NUMLOCK);
        let mut flags = if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) };
        if scan != 0 {
            flags |= KEYEVENTF_SCANCODE;
            if ext {
                flags |= KEYEVENTF_EXTENDEDKEY;
            }
        }
        let inp = INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 } } };
        unsafe {
            SendInput(&[inp], std::mem::size_of::<INPUT>() as i32);
        }
    }

    fn type_text(t: &str) {
        for ch in t.chars() {
            if ch == '\n' {
                key_event(VK_RETURN, false);
                key_event(VK_RETURN, true);
                continue;
            }
            let mut buf = [0u16; 2];
            for unit in ch.encode_utf16(&mut buf) {
                let mk = |up: bool| INPUT {
                    r#type: INPUT_KEYBOARD,
                    Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(0), wScan: *unit, dwFlags: if up { KEYEVENTF_UNICODE | KEYEVENTF_KEYUP } else { KEYEVENTF_UNICODE }, time: 0, dwExtraInfo: 0 } },
                };
                unsafe {
                    SendInput(&[mk(false), mk(true)], std::mem::size_of::<INPUT>() as i32);
                }
            }
        }
    }

    fn vk_of(name: &str) -> Option<VIRTUAL_KEY> {
        let n = name.trim().to_lowercase();
        Some(match n.as_str() {
            "ctrl" | "control" => VK_CONTROL,
            "shift" => VK_SHIFT,
            "alt" => VK_MENU,
            "win" | "windows" | "meta" => VK_LWIN,
            "enter" | "return" => VK_RETURN,
            "tab" => VK_TAB,
            "esc" | "escape" => VK_ESCAPE,
            "backspace" => VK_BACK,
            "delete" | "del" => VK_DELETE,
            "space" | "espaço" => VK_SPACE,
            "up" | "cima" => VK_UP,
            "down" | "baixo" => VK_DOWN,
            "left" | "esquerda" => VK_LEFT,
            "right" | "direita" => VK_RIGHT,
            "home" => VK_HOME,
            "end" => VK_END,
            "pageup" => VK_PRIOR,
            "pagedown" => VK_NEXT,
            f if f.len() >= 2 && f.starts_with('f') && f[1..].parse::<u16>().is_ok_and(|x| (1..=24).contains(&x)) => VIRTUAL_KEY(VK_F1.0 + f[1..].parse::<u16>().unwrap() - 1),
            c if c.chars().count() == 1 => {
                let ch = c.chars().next().unwrap().to_ascii_uppercase();
                if ch.is_ascii_alphanumeric() {
                    VIRTUAL_KEY(ch as u16)
                } else {
                    return None;
                }
            }
            _ => return None,
        })
    }

    fn key_combo_hold(keys: &str, hold: u64) -> Result<(), String> {
        let parts: Vec<VIRTUAL_KEY> = keys.split('+').map(|k| vk_of(k.trim()).ok_or(format!("Tecla desconhecida: {k}"))).collect::<Result<_, _>>()?;
        if parts.is_empty() {
            return Err("Informe as teclas, ex.: ctrl+s".into());
        }
        for k in &parts {
            key_event(*k, false);
        }
        std::thread::sleep(std::time::Duration::from_millis(hold.max(30)));
        for k in parts.iter().rev() {
            key_event(*k, true);
        }
        std::thread::sleep(std::time::Duration::from_millis(120));
        Ok(())
    }

    /// Mouse para jogos e arrastar: mover (ponto da captura), mover relativo (câmera em 1ª pessoa), arrastar, apertar e soltar.
    fn mouse_tool(a: &Value) -> Out {
        let right = s(a, "button") == "right";
        let (down, up) = if right { (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP) } else { (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP) };
        let pause = |ms: u64| std::thread::sleep(std::time::Duration::from_millis(ms));
        match s(a, "action") {
            "move" => {
                let (x, y) = (n(a, "x").ok_or("x?")? as i32, n(a, "y").ok_or("y?")? as i32);
                let (px, py) = from_shot(x, y);
                glide(px, py);
                Ok((LF!("Mouse em ({x}, {y}).", "Mouse at ({x}, {y})."), vec![]))
            }
            "move_by" => {
                let (dx, dy) = (n(a, "dx").unwrap_or(0) as i32, n(a, "dy").unwrap_or(0) as i32);
                // em passos pequenos: a câmera do jogo acompanha em vez de pular
                let steps = ((dx.abs().max(dy.abs()) / 20).max(1)).min(60);
                for i in 0..steps {
                    let sx = dx * (i + 1) / steps - dx * i / steps;
                    let sy = dy * (i + 1) / steps - dy * i / steps;
                    let inp = INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: sx, dy: sy, mouseData: 0, dwFlags: MOUSEEVENTF_MOVE, time: 0, dwExtraInfo: 0 } } };
                    unsafe { SendInput(&[inp], std::mem::size_of::<INPUT>() as i32); }
                    pause(8);
                }
                Ok((LF!("Mouse movido ({dx}, {dy}).", "Mouse moved ({dx}, {dy})."), vec![]))
            }
            "drag" => {
                let (x, y) = from_shot(n(a, "x").ok_or("x?")? as i32, n(a, "y").ok_or("y?")? as i32);
                let (x2, y2) = from_shot(n(a, "x2").ok_or("x2?")? as i32, n(a, "y2").ok_or("y2?")? as i32);
                glide(x, y);
                pause(60);
                mouse(down, 0);
                for i in 1..=20 {
                    unsafe { let _ = SetCursorPos(x + (x2 - x) * i / 20, y + (y2 - y) * i / 20); }
                    pause(15);
                }
                mouse(up, 0);
                Ok((L!("Arrastado.", "Dragged.").into(), vec![]))
            }
            "down" => { mouse(down, 0); Ok((L!("Botão apertado.", "Button pressed.").into(), vec![])) }
            "up" => { mouse(up, 0); Ok((L!("Botão solto.", "Button released.").into(), vec![])) }
            "hold" => {
                let ms = n(a, "ms").unwrap_or(500).clamp(30, 10000) as u64;
                mouse(down, 0);
                pause(ms);
                mouse(up, 0);
                Ok((LF!("Botão segurado {ms} ms.", "Button held {ms} ms."), vec![]))
            }
            _ => Err(L!("action: move, move_by, drag, down, up ou hold.", "action: move, move_by, drag, down, up or hold.").into()),
        }
    }

    /// Lê um retângulo da tela (pixels reais) e devolve JPEG reduzido para caber em max_edge, e a escala usada.
    fn capture(x: i32, y: i32, w: i32, h: i32, max_edge: f64) -> Result<(Vec<u8>, usize, usize, f64), String> {
        unsafe {
            let screen = GetDC(None);
            let mem = CreateCompatibleDC(Some(screen));
            let bmp = CreateCompatibleBitmap(screen, w, h);
            let old = SelectObject(mem, bmp.into());
            let _ = BitBlt(mem, 0, 0, w, h, Some(screen), x, y, SRCCOPY | CAPTUREBLT);
            let mut info = BITMAPINFO::default();
            info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            info.bmiHeader.biWidth = w;
            info.bmiHeader.biHeight = -h;
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 32;
            info.bmiHeader.biCompression = BI_RGB.0;
            let mut px = vec![0u8; (w * h * 4) as usize];
            GetDIBits(mem, bmp, 0, h as u32, Some(px.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS);
            SelectObject(mem, old);
            let _ = DeleteObject(bmp.into());
            let _ = DeleteDC(mem);
            ReleaseDC(None, screen);
            let scale = (w.max(h) as f64 / max_edge).max(1.0);
            let (ow, oh) = ((w as f64 / scale) as usize, (h as f64 / scale) as usize);
            let mut rgb = Vec::with_capacity(ow * oh * 3);
            for oy in 0..oh {
                let sy = ((oy as f64 * scale) as usize).min(h as usize - 1);
                for ox in 0..ow {
                    let sx = ((ox as f64 * scale) as usize).min(w as usize - 1);
                    let i = (sy * w as usize + sx) * 4;
                    rgb.extend_from_slice(&[px[i + 2], px[i + 1], px[i]]);
                }
            }
            let mut jpg = Vec::new();
            jpeg_encoder::Encoder::new(&mut jpg, 75).encode(&rgb, ow as u16, oh as u16, jpeg_encoder::ColorType::Rgb).map_err(|e| e.to_string())?;
            Ok((jpg, ow, oh, scale))
        }
    }

    /// Como capture, mas da janela (mesmo atrás de outras).
    fn capture_window(hw: HWND, w: i32, h: i32, max_edge: f64) -> Result<(Vec<u8>, usize, usize, f64), String> {
        unsafe {
            let screen = GetDC(None);
            let mem = CreateCompatibleDC(Some(screen));
            let bmp = CreateCompatibleBitmap(screen, w, h);
            let old = SelectObject(mem, bmp.into());
            // PrintWindow desenha a janela mesmo coberta por outras (2 = PW_RENDERFULLCONTENT, para apps modernos)
            let _ = windows::Win32::Storage::Xps::PrintWindow(hw, mem, windows::Win32::Storage::Xps::PRINT_WINDOW_FLAGS(2));
            let mut info = BITMAPINFO::default();
            info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            info.bmiHeader.biWidth = w;
            info.bmiHeader.biHeight = -h;
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 32;
            info.bmiHeader.biCompression = BI_RGB.0;
            let mut px = vec![0u8; (w * h * 4) as usize];
            GetDIBits(mem, bmp, 0, h as u32, Some(px.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS);
            SelectObject(mem, old);
            let _ = DeleteObject(bmp.into());
            let _ = DeleteDC(mem);
            ReleaseDC(None, screen);
            let scale = (w.max(h) as f64 / max_edge).max(1.0);
            let (ow, oh) = ((w as f64 / scale) as usize, (h as f64 / scale) as usize);
            let mut rgb = Vec::with_capacity(ow * oh * 3);
            for oy in 0..oh {
                let sy = ((oy as f64 * scale) as usize).min(h as usize - 1);
                for ox in 0..ow {
                    let sx = ((ox as f64 * scale) as usize).min(w as usize - 1);
                    let i = (sy * w as usize + sx) * 4;
                    rgb.extend_from_slice(&[px[i + 2], px[i + 1], px[i]]);
                }
            }
            let mut jpg = Vec::new();
            jpeg_encoder::Encoder::new(&mut jpg, 75).encode(&rgb, ow as u16, oh as u16, jpeg_encoder::ColorType::Rgb).map_err(|e| e.to_string())?;
            Ok((jpg, ow, oh, scale))
        }
    }

    /// Lupa: um pedaço da última captura (x0, y0, x1, y1 nas coordenadas dela) em resolução cheia, para ler texto
    /// pequeno. As coordenadas para clicar continuam sendo as da captura inteira.
    fn zoom(a: &Value) -> Out {
        let (x0, y0) = from_shot(n(a, "x0").ok_or("x0?")? as i32, n(a, "y0").ok_or("y0?")? as i32);
        let (x1, y1) = from_shot(n(a, "x1").ok_or("x1?")? as i32, n(a, "y1").ok_or("y1?")? as i32);
        let (x, y, w, h) = (x0.min(x1), y0.min(y1), (x1 - x0).abs().max(8), (y1 - y0).abs().max(8));
        let (jpg, ow, oh, _) = capture(x, y, w, h, 1280.0)?;
        use base64::Engine;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&jpg);
        Ok((LF!("Zoom ({ow}x{oh}) da região pedida. Para clicar, use as coordenadas da captura inteira, não as desta imagem.", "Zoom ({ow}x{oh}) of the requested region. To click, use the coordinates of the full screenshot, not this image's."), vec![format!("data:image/jpeg;base64,{b64}")]))
    }

    fn screenshot(ws: &Path, a: &Value) -> Out {
        unsafe {
            let (mut x, mut y, mut w, mut h) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN));
            // cursor próprio sem janela pedida: a janela-alvo, mesmo que esteja atrás das suas
            if agent_on(a) && find_window(a).is_none() {
                if let Some(hw) = agent_hwnd() {
                    let mut r = RECT::default();
                    if GetWindowRect(hw, &mut r).is_ok() && r.right - r.left > 20 && r.bottom - r.top > 20 {
                        let (jpg, ow, oh, scale) = capture_window(hw, r.right - r.left, r.bottom - r.top, 1280.0)?;
                        *SHOT.lock().unwrap() = (r.left, r.top, scale);
                        let path = crate::browser::save_capture(ws, "tela", &jpg)?;
                        use base64::Engine;
                        let b64 = base64::engine::general_purpose::STANDARD.encode(&jpg);
                        return Ok((LF!("Captura da janela-alvo \"{}\" ({ow}x{oh}) salva em {}. Use x e y desta imagem.", "Screenshot of the target window \"{}\" ({ow}x{oh}) saved to {}. Use x and y from this image.", window_title(hw), path.display()), vec![format!("data:image/jpeg;base64,{b64}")]));
                    }
                }
            }
            // só a janela pedida (o jogo): imagem menor e mais nítida
            if let Some(hw) = find_window(a) {
                let mut r = RECT::default();
                if GetWindowRect(hw, &mut r).is_ok() && r.right - r.left > 20 && r.bottom - r.top > 20 {
                    (x, y, w, h) = (r.left, r.top, r.right - r.left, r.bottom - r.top);
                }
            }
            if w <= 0 || h <= 0 {
                return Err(L!("Não consegui medir a tela.", "Could not measure the screen.").into());
            }
            // 1280 no lado maior: o tamanho que os modelos leem melhor sem gastar demais
            let (jpg, ow, oh, scale) = capture(x, y, w, h, 1280.0)?;
            *SHOT.lock().unwrap() = (x, y, scale);
            let path = crate::browser::save_capture(ws, "tela", &jpg)?;
            use base64::Engine;
            let b64 = base64::engine::general_purpose::STANDARD.encode(&jpg);
            Ok((LF!("Captura da tela ({ow}x{oh}) salva em {}. Para clicar num ponto da imagem use computer_click com x e y da imagem.", "Screenshot ({ow}x{oh}) saved to {}. To click a point in the image use computer_click with the image's x and y.", path.display()), vec![format!("data:image/jpeg;base64,{b64}")]))
        }
    }
}
