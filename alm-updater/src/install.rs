use crate::{
    desktop::{self, Phase},
    transfer,
};
use serde::Deserialize;
use std::{
    fs::{self, File, OpenOptions},
    io::{Error, Result},
    os::windows::{ffi::OsStringExt, fs::OpenOptionsExt, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
    thread,
    time::{Duration, Instant},
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0, WAIT_TIMEOUT},
    System::Threading::*,
};

#[derive(Deserialize)]
struct Ack {
    nonce: String,
    version: String,
    rendered: bool,
}
struct Parent(HANDLE);
impl Drop for Parent {
    fn drop(&mut self) {
        unsafe {
            CloseHandle(self.0);
        }
    }
}
fn parent(pid: u32) -> Result<(Parent, PathBuf)> {
    let handle = unsafe {
        OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
            0,
            pid,
        )
    };
    if handle.is_null() {
        return Err(Error::last_os_error());
    }
    let proc = Parent(handle);
    let mut path = vec![0u16; 32768];
    let mut len = path.len() as u32;
    if unsafe { QueryFullProcessImageNameW(proc.0, 0, path.as_mut_ptr(), &mut len) } == 0 {
        return Err(Error::last_os_error());
    }
    let file = PathBuf::from(std::ffi::OsString::from_wide(&path[..len as usize]));
    if file.file_name() != Some(std::ffi::OsStr::new("Anime Local Manager.exe"))
        || !file.is_absolute()
    {
        return Err(Error::other("identity"));
    }
    Ok((proc, file))
}
fn locked(path: &Path) -> Result<File> {
    OpenOptions::new().read(true).share_mode(1).open(path)
}
// Electron checks the publisher and any configured certificate pin before
// authorizing the handoff. Require Windows trust here too for signed binaries.
fn check_signature(path: &Path) -> Result<bool> {
    use std::{mem::size_of, os::windows::ffi::OsStrExt};
    use windows_sys::Win32::{
        Foundation::{INVALID_HANDLE_VALUE, TRUST_E_NOSIGNATURE},
        Security::WinTrust::*,
    };
    let name: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut info = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: name.as_ptr(),
        ..Default::default()
    };
    let mut trust = WINTRUST_DATA {
        cbStruct: size_of::<WINTRUST_DATA>() as u32,
        dwUIChoice: WTD_UI_NONE,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 { pFile: &mut info },
        dwProvFlags: WTD_CACHE_ONLY_URL_RETRIEVAL,
        dwStateAction: WTD_STATEACTION_VERIFY,
        ..Default::default()
    };
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    // SAFETY: name, info, action and trust live through both synchronous calls.
    let status = unsafe {
        let result = WinVerifyTrust(INVALID_HANDLE_VALUE, &mut action, (&raw mut trust).cast());
        trust.dwStateAction = WTD_STATEACTION_CLOSE;
        WinVerifyTrust(INVALID_HANDLE_VALUE, &mut action, (&raw mut trust).cast());
        result
    };
    if status == 0 { return Ok(true); }
    if status == TRUST_E_NOSIGNATURE { return Ok(false); }
    Err(Error::from_raw_os_error(status))
}

fn installed_version(path: &Path) -> Result<String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::*;
    let name: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    unsafe {
        let n = GetFileVersionInfoSizeW(name.as_ptr(), std::ptr::null_mut());
        if n == 0 || n > 1024*1024 { return Err(Error::other("version")); }
        let mut data = vec![0u32; (n as usize).div_ceil(4)];
        let mut ptr = std::ptr::null_mut();
        let mut len = 0u32;
        if GetFileVersionInfoW(name.as_ptr(), 0, n, data.as_mut_ptr().cast()) == 0
            || VerQueryValueW(data.as_ptr().cast(), [92u16,0].as_ptr(), &mut ptr, &mut len) == 0
            || ptr.is_null() || (len as usize) < std::mem::size_of::<VS_FIXEDFILEINFO>() {
            return Err(Error::other("version"));
        }
        let info = ptr.cast::<VS_FIXEDFILEINFO>().read_unaligned();
        let ms = info.dwFileVersionMS;
        Ok(format!("{}.{}.{}",ms >> 16,ms & 65535,info.dwFileVersionLS >> 16))
    }
}
fn pause() {
    thread::sleep(Duration::from_millis(100))
}
fn event(name: &str) -> Result<()> {
    fs::write("event.tmp", name)?;
    fs::rename("event.tmp", "event")
}
fn cancelled() -> bool {
    desktop::cancelled() || Path::new("stop").exists()
}
pub fn run() -> Result<()> {
    let args: Vec<_> = std::env::args().collect();
    if args.len() != (if desktop::on_exit() { 9 } else { 8 }) {
        return Err(Error::other("args"));
    }
    let (proc, target) = parent(args[1].parse().map_err(|_| Error::other("pid"))?)?;
    let nonce = &args[3];
    if nonce.len() != 36
        || !nonce.bytes().all(|v| v.is_ascii_hexdigit() || v == b'-')
        || std::env::current_dir()?.file_name() != Some(std::ffi::OsStr::new(nonce))
    {
        return Err(Error::other("session"));
    }
    let expected = &args[2];
    let version = &args[5];
    let size = args[6].parse::<u64>().map_err(|_| Error::other("size"))?;
    let basename = &args[7];
    let prefix = basename.get(..36).ok_or(Error::other("filename"))?;
    let parse = |v:&str| v.split('.').map(str::parse::<u16>).collect::<std::result::Result<Vec<_>,_>>().map_err(|_| Error::other("version"));
    let next = parse(version)?;
    if next.len()!=3 || next <= parse(&installed_version(&target)?)?
        || expected.len()!=64 || !expected.bytes().all(|c|c.is_ascii_hexdigit())
        || !(1024..=1073741824).contains(&size)
        || !prefix.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-')
        || *basename != format!("{prefix}-Anime-Local-Manager-{version}-Setup-x64.exe") {
        return Err(Error::other("asset"));
    }
    // HTTPS, redirects, maximum size and digest are handled by ALM's downloader.
    // Read progress without starting a local HTTP server or copying the payload.
    let setup = std::env::current_dir()?.parent().ok_or(Error::other("path"))?.join(basename);
    let start = Instant::now();
    loop {
        if cancelled() || Path::new("rejected").exists() || start.elapsed()>Duration::from_secs(1500)
            || unsafe {WaitForSingleObject(proc.0,0)} != WAIT_TIMEOUT {return Err(Error::other("cancel"));}
        let n=fs::metadata(&setup).map(|s|s.len()).unwrap_or_default();
        if n>size {return Err(Error::other("size"));}
        desktop::progress(n,size,start.elapsed().as_secs_f64().max(0.001));
        if Path::new("verified").is_file() && fs::read_to_string("verified")?==*nonce {
            if n!=size {return Err(Error::other("size"));}
            break;
        }
        pause();
    }
    desktop::set(Phase::Checking);
    transfer::verify(locked(&setup)?, expected)?;
    let signed = check_signature(&setup)?;
    if !signed && (check_signature(&target)? || std::env::var("ALM_UPDATE_REQUIRE_SIGNATURE").as_deref()==Ok("1")
        || std::env::var_os("ALM_UPDATE_SIGNER_THUMBPRINT").is_some_and(|s| !s.is_empty())) {
        return Err(Error::other("signature"));
    }
    if cancelled() {
        return Err(Error::other("cancel"));
    }
    desktop::set(Phase::Backup);
    event("backup")?;
    let wait = Instant::now();
    while !Path::new("authorized").is_file() {
        if Path::new("rejected").exists() {
            return Err(Error::other("rejected"));
        }
        if wait.elapsed() > Duration::from_secs(180)
            || cancelled()
            || unsafe { WaitForSingleObject(proc.0, 0) } != WAIT_TIMEOUT
        {
            return Err(Error::other("backup"));
        }
        pause()
    }
    if fs::read_to_string("authorized")? != *nonce {
        return Err(Error::other("nonce"));
    }
    // Authenticode inspection must finish before the deny-write handle opens.
    // Re-hash under that handle and keep it through the NSIS process exit.
    let hold = locked(&setup)?;
    transfer::verify(&hold, expected)?;
    desktop::set(Phase::Closing);
    event("closing")?;
    if unsafe { WaitForSingleObject(proc.0, 90000) } != WAIT_OBJECT_0 {
        return Err(Error::other("close"));
    }
    drop(proc);
    let dir = target.parent().ok_or(Error::other("path"))?;
    desktop::set(Phase::Installing);
    // NSIS requires /D to be the last, unquoted argument, even for paths with spaces.
    let mut destination = std::ffi::OsString::from("/D=");
    destination.push(dir);
    let status = Command::new(&setup)
        .args(["/S", "--updated"])
        .raw_arg(destination)
        .status()?;
    drop(hold);

    if !status.success() {
        return Err(Error::other("nsis"));
    }
    desktop::set(Phase::Restarting);
    if installed_version(&target)? != *version || !dir.join("resources/app.asar").is_file() {
        return Err(Error::other("installed"));
    }
    let _ = fs::remove_file(&setup);
    // Both paths verify the installed executable and archive before reporting success.
    if desktop::on_exit() {
        return Ok(());
    }
    let mut app = Command::new(&target)
        .current_dir(dir)
        .arg("--updated")
        .env("ALM_RESTART_NONCE", nonce)
        .spawn()?;
    let ack = PathBuf::from("..").join(format!("rendered-{nonce}.json"));
    let wait = Instant::now();
    loop {
        if let Ok(data) = fs::read(&ack) {
            let a: Ack = serde_json::from_slice(&data)?;
            if a.rendered && a.version == *version && a.nonce == *nonce {
                let _ = fs::remove_file(ack);
                return Ok(());
            }
            return Err(Error::other("ack"));
        }
        if app.try_wait()?.is_some() || wait.elapsed() > Duration::from_secs(120) {
            return Err(Error::other("restart"));
        }
        pause()
    }
}
