use windows_sys::Win32::UI::Input::KeyboardAndMouse::SetFocus;
#[path = "panel.rs"]
mod panel;
use panel::{paint, px, HEIGHT, WIDTH};
use std::{
    fs,
    ptr::null_mut,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, Instant},
};
use windows_sys::Win32::UI::{Controls::DRAWITEMSTRUCT, HiDpi::*};
use windows_sys::Win32::{
    Foundation::*, Graphics::Gdi::*, System::LibraryLoader::GetModuleHandleW,
    UI::WindowsAndMessaging::*,
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Phase {
    Download,
    Checking,
    Backup,
    Closing,
    Installing,
    Restarting,
    Success,
    Failed,
    Cancelled,
}
const COPY: [[&str; 11]; 7] = [
    [
        "Téléchargement",
        "Vérification de l’installateur",
        "Sauvegarde de ta bibliothèque",
        "Fermeture d’ALM",
        "Installation en cours",
        "Redémarrage et vérification",
        "ALM est à jour !",
        "Mise à jour interrompue",
        "Transfert annulé",
        "Annuler",
        "Fermer",
    ],
    [
        "Downloading",
        "Checking installer",
        "Backing up your library",
        "Closing ALM",
        "Installing",
        "Restarting and checking",
        "ALM is up to date!",
        "Update interrupted",
        "Transfer cancelled",
        "Cancel",
        "Close",
    ],
    [
        "ダウンロード中",
        "インストーラーの確認中",
        "ライブラリのバックアップ中",
        "ALM を終了中",
        "インストール中",
        "再起動と確認中",
        "更新が完了しました",
        "更新が中断されました",
        "転送をキャンセルしました",
        "キャンセル",
        "閉じる",
    ],
    [
        "Descargando",
        "Verificando el instalador",
        "Guardando tu biblioteca",
        "Cerrando ALM",
        "Instalando",
        "Reiniciando y verificando",
        "¡ALM está al día!",
        "Actualización interrumpida",
        "Transferencia cancelada",
        "Cancelar",
        "Cerrar",
    ],
    [
        "Download",
        "Installationsdatei prüfen",
        "Bibliothek sichern",
        "ALM schließen",
        "Installation läuft",
        "Neustart und Prüfung",
        "ALM ist aktuell!",
        "Update unterbrochen",
        "Übertragung abgebrochen",
        "Abbrechen",
        "Schließen",
    ],
    [
        "Baixando",
        "Verificando o instalador",
        "Salvando a biblioteca",
        "Fechando o ALM",
        "Instalando",
        "Reiniciando e verificando",
        "ALM está atualizado!",
        "Atualização interrompida",
        "Transferência cancelada",
        "Cancelar",
        "Fechar",
    ],
    [
        "正在下载",
        "正在验证安装包",
        "正在备份媒体库",
        "正在关闭 ALM",
        "正在安装",
        "正在重启并验证",
        "ALM 已更新！",
        "更新中断",
        "传输已取消",
        "取消",
        "关闭",
    ],
];
static ON_EXIT: AtomicBool = AtomicBool::new(false);
pub fn on_exit() -> bool {
    ON_EXIT.load(Ordering::Acquire)
}
static CANCEL: AtomicBool = AtomicBool::new(false);
static STATE: Mutex<(Phase, u64, String)> = Mutex::new((Phase::Download, 0, String::new()));
pub fn cancelled() -> bool {
    CANCEL.load(Ordering::Acquire)
}
pub fn set(phase: Phase) {
    *STATE.lock().unwrap() = (phase, 0, String::new());
    let _ = fs::OpenOptions::new()
        .append(true)
        .create(true)
        .open("updater.log")
        .and_then(|mut f| {
            use std::io::Write;
            if on_exit() && phase == Phase::Restarting {
                writeln!(f, "Finalizing")
            } else {
                writeln!(f, "{phase:?}")
            }
        });
}
pub fn progress(n: u64, size: u64, seconds: f64) {
    let speed = n as f64 / seconds.max(0.01);
    let detail = format!(
        "{} / {} MiB    ·    {:.1} MiB/s    ·    ~{} s",
        n >> 20,
        size >> 20,
        speed / 1048576.,
        ((size - n) as f64 / speed.max(1.)).ceil() as u64
    );
    *STATE.lock().unwrap() = (Phase::Download, 100 * n / size, detail)
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
unsafe fn rect(dc: HDC, x: i32, y: i32, w: i32, h: i32, color: u32) {
    let b = CreateSolidBrush(color);
    FillRect(
        dc,
        &RECT {
            left: x,
            top: y,
            right: x + w,
            bottom: y + h,
        },
        b,
    );
    DeleteObject(b);
}
static LANGUAGE: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
static IMAGE: std::sync::OnceLock<Vec<u8>> = std::sync::OnceLock::new();
fn label(i: usize) -> &'static str {
    COPY[*LANGUAGE.get().unwrap_or(&0)][i]
}
unsafe extern "system" fn window(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match msg {
        WM_PAINT => {
            paint(hwnd);
            0
        }
        WM_ERASEBKGND => 1,
        WM_DRAWITEM if w == 1 && l != 0 => {
            panel::button(&*(l as *const DRAWITEMSTRUCT));
            1
        }
        WM_NCHITTEST => {
            let mut r = RECT::default();
            GetWindowRect(hwnd, &mut r);
            let y = (l >> 16) as i16 as i32 - r.top;
            if y >= 0 && y < px(104, GetDpiForWindow(hwnd)) {
                HTCAPTION as isize
            } else {
                HTCLIENT as isize
            }
        }
        WM_DPICHANGED if l != 0 => {
            let r = *(l as *const RECT);
            let dpi = (w & 65535) as u32;
            SetWindowPos(
                hwnd,
                null_mut(),
                r.left,
                r.top,
                px(WIDTH, dpi),
                px(HEIGHT, dpi),
                SWP_NOZORDER | SWP_NOACTIVATE,
            );
            panel::layout(hwnd);
            0
        }
        WM_CLOSE | WM_COMMAND | WM_KEYDOWN
            if msg == WM_CLOSE
                || (msg == WM_COMMAND && w == 1)
                || (msg == WM_KEYDOWN && w == 27) =>
        {
            match STATE.lock().unwrap().0 {
                Phase::Download => CANCEL.store(true, Ordering::Release),
                Phase::Success | Phase::Failed | Phase::Cancelled => {
                    PostQuitMessage(0);
                }
                _ => {}
            }
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, w, l),
    }
}
pub fn run() {
    let args: Vec<_> = std::env::args_os().collect();
    match args.len() {
        8 => {}
        9 if args[8] == "--on-exit" => ON_EXIT.store(true, Ordering::Release),
        _ => return,
    }
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        LANGUAGE
            .set(match std::env::args().nth(4).as_deref() {
                Some("en") => 1,
                Some("ja") => 2,
                Some("es") => 3,
                Some("de") => 4,
                Some("pt-BR") => 5,
                Some("zh-CN") => 6,
                _ => 0,
            })
            .ok();
        IMAGE.set(fs::read("aster.bgra").unwrap_or_default()).ok();
        let instance = GetModuleHandleW(null_mut());
        let class = wide("AlmUpdater");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(window),
            hInstance: instance,
            lpszClassName: class.as_ptr(),
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            ..Default::default()
        };
        if RegisterClassW(&wc) == 0 {
            return;
        }
        let style = WS_POPUP | WS_SYSMENU | WS_CLIPCHILDREN;
        let ex = WS_EX_TOPMOST | WS_EX_APPWINDOW;
        let dpi = GetDpiForSystem();
        let (width, height) = (px(WIDTH, dpi), px(HEIGHT, dpi));
        let hwnd = CreateWindowExW(
            ex,
            class.as_ptr(),
            wide("ALM Updater").as_ptr(),
            style,
            (GetSystemMetrics(SM_CXSCREEN) - width) / 2,
            (GetSystemMetrics(SM_CYSCREEN) - height) / 2,
            width,
            height,
            null_mut(),
            null_mut(),
            instance,
            null_mut(),
        );
        if hwnd.is_null() {
            return;
        }
        let button = CreateWindowExW(
            0,
            wide("BUTTON").as_ptr(),
            wide(label(9)).as_ptr(),
            WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_OWNERDRAW as u32,
            0,
            0,
            0,
            0,
            hwnd,
            1usize as HMENU,
            instance,
            null_mut(),
        );
        if button.is_null() {
            return;
        }
        panel::layout(hwnd);
        ShowWindow(hwnd, SW_SHOWNORMAL);
        SetForegroundWindow(hwnd);
        UpdateWindow(hwnd);
        if IsWindowVisible(hwnd) == 0
            || IsIconic(hwnd) != 0
            || MonitorFromWindow(hwnd, MONITOR_DEFAULTTONULL).is_null()
        {
            return;
        }
        set(Phase::Download);
        std::thread::spawn(|| {
            let result = crate::install::run();
            match result {
                Ok(()) => set(Phase::Success),
                Err(error) => {
                    let stage = STATE.lock().unwrap().0;
                    let msg = error.to_string();
                    let code = if msg.len() <= 15 && msg.chars().all(|c| c.is_ascii_alphabetic()) {
                        msg
                    } else {
                        format!("OS {}", error.raw_os_error().unwrap_or_default())
                    };
                    let _ = fs::write("failure", format!("{stage:?} {code}"));
                    if cancelled() || std::path::Path::new("stop").exists() {
                        set(Phase::Cancelled)
                    } else {
                        panel::failure(stage);
                        set(Phase::Failed);
                        STATE.lock().unwrap().2 = format!("{stage:?} · {code}")
                    }
                }
            }
        });
        let mut terminal = None;
        let mut last = Phase::Download;
        loop {
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
                if msg.message == WM_QUIT {
                    return;
                }
                if msg.message == WM_KEYDOWN && msg.wParam == 27 {
                    SendMessageW(hwnd, WM_CLOSE, 0, 0);
                    continue;
                }
                if msg.message == WM_KEYDOWN && msg.wParam == 9 && IsWindowVisible(button) != 0 {
                    SetFocus(button);
                    continue;
                }
                if msg.message == WM_KEYDOWN
                    && msg.wParam == 13
                    && msg.hwnd == button
                    && IsWindowVisible(button) != 0
                {
                    SendMessageW(button, BM_CLICK, 0, 0);
                    continue;
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            let phase = STATE.lock().unwrap().0;
            if phase != last {
                last = phase;
                if matches!(phase, Phase::Cancelled | Phase::Success | Phase::Failed) {
                    terminal = Some(Instant::now());
                    SetWindowTextW(button, wide(label(10)).as_ptr());
                    ShowWindow(button, SW_SHOW);
                } else {
                    ShowWindow(button, SW_HIDE);
                }
            }
            if terminal.is_some_and(|t| t.elapsed() > Duration::from_secs(3))
                && phase != Phase::Failed
            {
                return;
            }
            InvalidateRect(hwnd, null_mut(), 0);
            std::thread::sleep(Duration::from_millis(55));
        }
    }
}
