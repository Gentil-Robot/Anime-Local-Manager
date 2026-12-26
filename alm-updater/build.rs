fn main() {
    // Avoid Windows' legacy installer-name elevation heuristic for ALM-Updater.exe.
    if std::env::var("TARGET").unwrap().ends_with("windows-msvc") {
        println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
        println!("cargo:rustc-link-arg=/MANIFESTUAC:level='asInvoker' uiAccess='false'");
    }
}
