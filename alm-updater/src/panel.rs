// Fixed logical coordinates, scaled together with the text on each monitor.
use super::*;
use windows_sys::Win32::UI::{
    Controls::{DRAWITEMSTRUCT, ODS_FOCUS, ODS_SELECTED},
    HiDpi::*,
};
pub(super) const WIDTH: i32 = 540;
pub(super) const HEIGHT: i32 = 304;
const BG: u32 = 0x101526;
const INK: u32 = 0xf5f4ff;
const SOFT: u32 = 0xb9c2de;
const LILAC: u32 = 0xc4b1ff;
const GREEN: u32 = 0x77e0c3;
const TRACK: u32 = 0x2d3653;
const ACTION: [i32; 4] = [404, 180, 110, 34];

// Last step, heading, installation note, verification note and success note.
const EXIT: [[&str; 5]; 7] = [
    ["Fin", "Vérification finale", "Bibliothèque sauvegardée. ALM restera fermé.", "Vérification des fichiers installés…", "Tu peux rouvrir ALM quand tu veux."],
    ["Finish", "Final check", "Library backed up. ALM will stay closed.", "Checking the installed files…", "Open ALM again whenever you're ready."],
    ["完了", "最終確認", "バックアップ完了。ALM は閉じたままです。", "インストール済みファイルの確認中…", "いつでも ALM を開くことができます。"],
    ["Fin", "Verificación final", "Copia guardada. ALM seguirá cerrado.", "Verificando los archivos instalados…", "Puedes volver a abrir ALM cuando quieras."],
    ["Abschluss", "Abschlussprüfung", "Bibliothek gesichert. ALM bleibt geschlossen.", "Installierte Dateien werden geprüft…", "Du kannst ALM jederzeit wieder öffnen."],
    ["Fim", "Verificação final", "Backup criado. O ALM permanecerá fechado.", "Verificando os arquivos instalados…", "Você pode reabrir o ALM quando quiser."],
    ["完成", "最终检查", "媒体库已备份。ALM 将保持关闭。", "正在检查已安装的文件…", "你可以随时重新打开 ALM。"],
];
const STEPS: [[&str; 5]; 7] = [
    [
        "Transfert",
        "Vérification",
        "Sauvegarde",
        "Installation",
        "Relance",
    ],
    ["Transfer", "Verify", "Backup", "Install", "Restart"],
    ["転送", "検証", "バックアップ", "インストール", "再起動"],
    [
        "Transferencia",
        "Verificación",
        "Copia",
        "Instalación",
        "Reinicio",
    ],
    [
        "Übertragung",
        "Prüfung",
        "Sicherung",
        "Installation",
        "Neustart",
    ],
    [
        "Transferência",
        "Verificação",
        "Backup",
        "Instalação",
        "Reinício",
    ],
    ["传输", "验证", "备份", "安装", "重启"],
];
const NOTES: [[&str; 6]; 7] = [
    [
        "Contrôle du fichier de mise à jour…",
        "Création d’une copie de ta bibliothèque…",
        "Bibliothèque sauvegardée. Fermeture en cours…",
        "Ta bibliothèque est sauvegardée. ALM redémarrera automatiquement.",
        "Dernier contrôle avant de retrouver ta bibliothèque…",
        "Ta bibliothèque est prête.",
    ],
    [
        "Checking the update file…",
        "Creating a copy of your library…",
        "Library backed up. Closing ALM…",
        "Your library is backed up. ALM will restart automatically.",
        "One last check before opening your library…",
        "Your library is ready.",
    ],
    [
        "更新ファイルを確認しています…",
        "ライブラリのコピーを作成しています…",
        "バックアップ完了。ALM を終了しています…",
        "バックアップ完了。ALM は自動的に再起動します。",
        "ライブラリを開く前の最終確認中…",
        "ライブラリの準備ができました。",
    ],
    [
        "Comprobando el archivo de actualización…",
        "Creando una copia de tu biblioteca…",
        "Copia guardada. Cerrando ALM…",
        "Copia guardada. ALM se reiniciará automáticamente.",
        "Última comprobación antes de abrir tu biblioteca…",
        "Tu biblioteca está lista.",
    ],
    [
        "Die Update-Datei wird geprüft…",
        "Deine Bibliothek wird gesichert…",
        "Sicherung erstellt. ALM wird geschlossen…",
        "Die Bibliothek ist gesichert. ALM startet automatisch neu.",
        "Letzte Prüfung vor dem Öffnen deiner Bibliothek…",
        "Deine Bibliothek ist bereit.",
    ],
    [
        "Verificando o arquivo de atualização…",
        "Criando uma cópia da sua biblioteca…",
        "Backup criado. Fechando o ALM…",
        "Backup criado. O ALM será reiniciado automaticamente.",
        "Última verificação antes de abrir sua biblioteca…",
        "Sua biblioteca está pronta.",
    ],
    [
        "正在检查更新文件…",
        "正在创建媒体库副本…",
        "媒体库已备份，正在关闭 ALM…",
        "媒体库已备份。ALM 将自动重启。",
        "正在进行最后的检查…",
        "媒体库已就绪。",
    ],
];
fn rgb(c: u32) -> u32 {
    c.swap_bytes() >> 8
}
pub(super) fn px(v: i32, dpi: u32) -> i32 {
    (v * dpi as i32 + 48) / 96
}
pub(super) unsafe fn layout(hwnd: HWND) {
    let dpi = GetDpiForWindow(hwnd);
    let [x, y, w, h] = ACTION.map(|n| px(n, dpi));
    MoveWindow(GetDlgItem(hwnd, 1), x, y, w, h, 1);
    let r = px(28, dpi);
    let shape = CreateRoundRectRgn(0, 0, px(WIDTH, dpi) + 1, px(HEIGHT, dpi) + 1, r, r);
    if SetWindowRgn(hwnd, shape, 1) == 0 {
        DeleteObject(shape);
    }
}
unsafe fn mapping(dc: HDC, w: i32, h: i32, actual: RECT) {
    SetMapMode(dc, MM_ANISOTROPIC);
    SetWindowExtEx(dc, w, h, null_mut());
    SetViewportExtEx(dc, actual.right, actual.bottom, null_mut());
    SetBkMode(dc, TRANSPARENT as i32);
    SelectObject(dc, GetStockObject(DC_PEN));
    SelectObject(dc, GetStockObject(DC_BRUSH));
}
unsafe fn pill(dc: HDC, b: [i32; 4], d: i32, fill: u32, stroke: u32) {
    let [x, y, w, h] = b;
    if w <= 0 {
        return;
    }
    SetDCBrushColor(dc, rgb(fill));
    SetDCPenColor(dc, rgb(stroke));
    RoundRect(dc, x, y, x + w, y + h, d, d);
}
unsafe fn write(dc: HDC, b: [i32; 4], s: &str, font_size: i32, ink: u32, align: u32) {
    let [x, y, w, h] = b;
    let mut r = RECT {
        left: x,
        top: y,
        right: x + w,
        bottom: y + h,
    };
    let font = CreateFontW(
        -font_size.abs(),
        0,
        0,
        0,
        if font_size > 0 { 600 } else { 400 },
        0,
        0,
        0,
        1,
        0,
        0,
        5,
        0,
        wide("Segoe UI").as_ptr(),
    );
    let old = SelectObject(dc, font);
    SetTextColor(dc, rgb(ink));
    DrawTextW(
        dc,
        wide(s).as_ptr(),
        -1,
        &mut r,
        align | DT_NOPREFIX | DT_SINGLELINE | DT_VCENTER | DT_END_ELLIPSIS,
    );
    SelectObject(dc, old);
    DeleteObject(font);
}
pub(super) unsafe fn button(item: &DRAWITEMSTRUCT) {
    let dc = item.hDC;
    let saved = SaveDC(dc);
    mapping(dc, 110, 34, item.rcItem);
    rect(dc, 0, 0, 110, 34, rgb(BG));
    let down = item.itemState & ODS_SELECTED != 0;
    pill(
        dc,
        [0, 0, 110, 34],
        16,
        if down { 0x473b73 } else { 0x242845 },
        if item.itemState & ODS_FOCUS != 0 {
            LILAC
        } else {
            0x605985
        },
    );
    let action = if STATE.lock().unwrap().0 == Phase::Download {
        9
    } else {
        10
    };
    write(dc, [1, 0, 108, 34], label(action), 14, INK, DT_CENTER);
    RestoreDC(dc, saved);
}
unsafe fn banner(dc: HDC) {
    if let Some(buf) = IMAGE.get().filter(|v| v.len() == 1080 * 208 * 4) {
        let mut info = BITMAPINFO::default();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = 1080;
        info.bmiHeader.biHeight = -208;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        SetStretchBltMode(dc, HALFTONE);
        SetBrushOrgEx(dc, 0, 0, null_mut());
        StretchDIBits(
            dc,
            0,
            0,
            WIDTH,
            104,
            0,
            0,
            1080,
            208,
            buf.as_ptr().cast(),
            &info,
            DIB_RGB_COLORS,
            SRCCOPY,
        );
    }
    write(dc, [26, 16, 185, 40], "ALM Updater", 27, INK, DT_LEFT);
    pill(dc, [213, 25, 72, 23], 22, 0x342f61, 0x7769ae);
    write(dc, [213, 25, 72, 23], "GitHub", 12, 0xe1d7ff, DT_CENTER);
    write(dc, [27, 58, 50, 24], env!("CARGO_PKG_VERSION"), -16, SOFT, DT_LEFT);
    write(dc, [77, 56, 25, 26], "→", 19, LILAC, DT_CENTER);
    write(dc, [115, 58, 88, 24], &std::env::args().nth(5).unwrap_or_default(), 16, INK, DT_LEFT);
    rect(dc, 0, 103, WIDTH, 1, rgb(0x413967));
}
fn index(phase: Phase) -> usize {
    match phase {
        Phase::Download | Phase::Cancelled => 0,
        Phase::Checking => 1,
        Phase::Backup => 2,
        Phase::Closing | Phase::Installing => 3,
        Phase::Restarting => 4,
        Phase::Success => 5,
        Phase::Failed => 0,
    }
}
unsafe fn steps(dc: HDC, lang: usize, active: usize, accent: u32, stopped: bool) {
    rect(dc, 26, 223, 488, 1, rgb(0x29304a));
    for (j, caption) in STEPS[lang].iter().enumerate() {
        let x = 62 + j as i32 * 104;
        if j != 4 {
            let line = if j < active { 0x499f9a } else { TRACK };
            rect(dc, x + 17, 249, 70, 2, rgb(line));
        }
        let (fill, stroke, ink) = if j < active {
            (GREEN, GREEN, GREEN)
        } else if j == active {
            (0x362f59, accent, accent)
        } else {
            (0x1c233b, 0x46506c, 0x949fbb)
        };
        pill(dc, [x - 11, 239, 22, 22], 22, fill, stroke);
        if j < active {
            let pen = CreatePen(PS_SOLID, 2, rgb(BG));
            let old = SelectObject(dc, pen);
            MoveToEx(dc, x - 5, 250, null_mut());
            LineTo(dc, x - 1, 254);
            LineTo(dc, x + 5, 246);
            SelectObject(dc, old);
            DeleteObject(pen);
        } else {
            let digit = if j == active && stopped {
                "×".to_string()
            } else {
                (j + 1).to_string()
            };
            write(dc, [x - 10, 238, 20, 23], &digit, 13, ink, DT_CENTER);
        }
        write(
            dc,
            [x - 51, 264, 102, 24],
            if on_exit() && j == 4 { EXIT[lang][0] } else { caption },
            if j == active { 13 } else { -13 },
            if j == active { INK } else { ink },
            DT_CENTER,
        );
    }
}
unsafe fn content(dc: HDC) {
    let lang = *LANGUAGE.get().unwrap_or(&0);
    rect(dc, 0, 0, WIDTH, HEIGHT, rgb(BG));
    banner(dc);
    let (phase, p, detail) = STATE.lock().unwrap().clone();
    let active = if phase == Phase::Failed {
        FAILED_STEP.load(Ordering::Acquire)
    } else {
        index(phase)
    };
    let accent = match phase {
        Phase::Success => GREEN,
        Phase::Failed => 0xffa4bc,
        Phase::Cancelled => SOFT,
        _ => LILAC,
    };
    let stopped = matches!(phase, Phase::Failed | Phase::Cancelled);
    let counter = match phase {
        Phase::Download => format!("{p} %"),
        Phase::Success => "5 / 5".into(),
        Phase::Cancelled | Phase::Failed => String::new(),
        _ => format!("{} / 5", active + 1),
    };
    write(
        dc,
        [26, 116, 398, 33],
        if on_exit() && phase == Phase::Restarting { EXIT[lang][1] } else { label(phase as usize) },
        20,
        if stopped || phase == Phase::Success {
            accent
        } else {
            INK
        },
        DT_LEFT,
    );
    write(dc, [426, 116, 88, 33], &counter, 18, accent, DT_RIGHT);
    pill(dc, [26, 159, 488, 9], 9, TRACK, TRACK);
    match phase {
        Phase::Download | Phase::Success => {
            let n = if phase == Phase::Success {
                488
            } else {
                (488 * p.min(100) / 100) as i32
            };
            let color = if phase == Phase::Success {
                GREEN
            } else {
                0xa58aff
            };
            pill(dc, [26, 159, n, 9], 9, color, color);
        }
        Phase::Failed | Phase::Cancelled => {}
        _ => {
            static START: std::sync::OnceLock<Instant> = std::sync::OnceLock::new();
            let t = START.get_or_init(Instant::now).elapsed().as_secs_f64();
            let offset = (188. * (1. - (t * 2.65).cos())) as i32;
            pill(dc, [26 + offset, 159, 112, 9], 9, 0xa58aff, 0xa58aff);
        }
    }
    let (note, width) = match phase {
        Phase::Download | Phase::Cancelled | Phase::Failed => (detail.as_str(), 368),
        Phase::Installing if on_exit() => (EXIT[lang][2], 488),
        Phase::Restarting if on_exit() => (EXIT[lang][3], 488),
        Phase::Success if on_exit() => (EXIT[lang][4], 368),
        Phase::Success => (NOTES[lang][5], 368),
        _ => (NOTES[lang][phase as usize - 1], 488),
    };
    write(dc, [26, 179, width, 34], note, -14, SOFT, DT_LEFT);
    steps(dc, lang, active, accent, stopped);
    SelectObject(dc, GetStockObject(NULL_BRUSH));
    SetDCPenColor(dc, rgb(0x56527c));
    RoundRect(dc, 0, 0, WIDTH, HEIGHT, 28, 28);
}
static FAILED_STEP: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
pub(super) fn failure(phase: Phase) {
    FAILED_STEP.store(index(phase), Ordering::Release);
}
pub(super) unsafe fn paint(hwnd: HWND) {
    let mut ps = PAINTSTRUCT::default();
    let screen = BeginPaint(hwnd, &mut ps);
    let mut r = RECT::default();
    GetClientRect(hwnd, &mut r);
    let dc = CreateCompatibleDC(screen);
    let image = CreateCompatibleBitmap(screen, r.right, r.bottom);
    let old = SelectObject(dc, image);
    let saved = SaveDC(dc);
    mapping(dc, WIDTH, HEIGHT, r);
    content(dc);
    RestoreDC(dc, saved);
    BitBlt(screen, 0, 0, r.right, r.bottom, dc, 0, 0, SRCCOPY);
    SelectObject(dc, old);
    DeleteObject(image);
    DeleteDC(dc);
    EndPaint(hwnd, &ps);
}
#[test]
fn progress_follows_real_events() {
    use Phase::*;
    assert_eq!(
        [Download, Checking, Backup, Closing, Installing, Restarting, Success].map(index),
        [0, 1, 2, 3, 3, 4, 5]
    );
    for lang in 0..7 {
        assert!(STEPS[lang]
            .iter()
            .chain(NOTES[lang].iter())
            .all(|s| !s.is_empty()));
    }
}

// Draw a synthetic frame into a private, off-screen buffer. No desktop capture.
#[test]
#[ignore = "requires the prepared banner"]
fn install_preview() {
    let staging = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.release-work");
    let art = fs::read(staging.join("updater/aster.bgra")).unwrap();
    assert_eq!(art.len(), 1080 * 208 * 4);
    IMAGE.set(art).ok();
    *STATE.lock().unwrap() = (Phase::Installing, 0, String::new());
    for dpi in [96, 120, 144, 192] {
        let w = px(WIDTH, dpi);
        let h = px(HEIGHT, dpi);
        let mut info = BITMAPINFO::default();
        info.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = w;
        info.bmiHeader.biHeight = -h;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        unsafe {
            let dc = CreateCompatibleDC(null_mut());
            let mut data = null_mut();
            let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut data, null_mut(), 0);
            assert!(!bitmap.is_null() && !data.is_null() && !dc.is_null());
            let old = SelectObject(dc, bitmap);
            mapping(
                dc,
                WIDTH,
                HEIGHT,
                RECT {
                    left: 0,
                    top: 0,
                    right: w,
                    bottom: h,
                },
            );
            content(dc);
            GdiFlush();
            let bytes = std::slice::from_raw_parts(data.cast::<u8>(), (w * h * 4) as usize);
            let count = |color: u32| {
                bytes
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .filter(|b| b[..3] == color.to_le_bytes()[..3])
                    .count()
            };
            assert!(count(GREEN) > 200 && count(0xa58aff) > 300 && count(BG) > 10000);
            if dpi == 192 {
                fs::write(staging.join("updater-preview.bgra"), bytes).unwrap();
            }
            SelectObject(dc, old);
            DeleteObject(bitmap);
            DeleteDC(dc);
        }
    }
}
