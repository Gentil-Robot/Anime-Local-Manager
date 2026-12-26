#![cfg_attr(windows, windows_subsystem = "windows")]
#[cfg(all(windows, not(debug_assertions), not(target_feature = "crt-static")))]
compile_error!("Windows release needs the static MSVC runtime");
#[cfg(windows)]
mod desktop;
#[cfg(windows)]
mod install;
#[cfg(any(test, windows))]
mod transfer {
    use sha2::{Digest, Sha256};
    use std::io::{Error, Read, Result};
    #[cfg(test)]
    use std::io::{BufRead, Write};
    #[cfg(test)]
    pub fn body(mut input: impl BufRead, expected: u64) -> Result<impl Read> {
        let mut remaining = 8192_u64;
        let mut length = None;
        for i in 0..64 {
            let mut line = String::new();
            let n = input.by_ref().take(remaining).read_line(&mut line)? as u64;
            if n == 0 || !line.ends_with("\r\n") {
                return Err(Error::other("headers"));
            }
            remaining -= n;
            if i == 0 {
                if !line.starts_with("HTTP/1.1 200 ") {
                    return Err(Error::other("status"));
                }
            } else if line == "\r\n" {
                if length == Some(expected) {
                    return Ok(input);
                }
                return Err(Error::other("length"));
            } else {
                let (key, value) = line.split_once(':').ok_or(Error::other("header"))?;
                match key.trim().to_ascii_lowercase().as_str() {
                    "content-length" if length.is_none() => {
                        length = Some(
                            value
                                .trim()
                                .parse::<u64>()
                                .map_err(|_| Error::other("length"))?,
                        )
                    }
                    "content-length" | "transfer-encoding" | "content-encoding" => {
                        return Err(Error::other("encoding"))
                    }
                    _ => {}
                }
            }
        }
        Err(Error::other("headers"))
    }
    #[cfg(test)]
    pub fn save(
        mut source: impl Read,
        mut file: impl Write,
        size: u64,
        digest: &str,
        mut progress: impl FnMut(u64) -> bool,
    ) -> Result<()> {
        let mut buf = vec![0; 128 * 1024];
        let mut bytes = 0;
        let mut hash = Sha256::new();
        loop {
            if !progress(bytes) {
                return Err(Error::other("cancel"));
            }
            let n = source.read(&mut buf)?;
            if n == 0 {
                break;
            }
            bytes += n as u64;
            if bytes > size {
                return Err(Error::other("size"));
            }
            file.write_all(&buf[..n])?;
            hash.update(&buf[..n]);
        }
        if bytes != size || format!("{:x}", hash.finalize()) != digest {
            return Err(Error::other("digest"));
        }
        file.flush()
    }
    pub fn verify(mut input: impl Read, digest: &str) -> Result<()> {
        let mut hash = Sha256::new();
        std::io::copy(&mut input, &mut hash)?;
        if format!("{:x}", hash.finalize()) != digest {
            return Err(Error::other("digest"));
        }
        Ok(())
    }
    #[cfg(test)]
    mod tests {
        use super::*;
        const SHA: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        #[test]
        fn exact_download() {
            let b = body(&b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\n\r\nabc"[..], 3).unwrap();
            let mut file = vec![];
            save(b, &mut file, 3, SHA, |_| true).unwrap();
            verify(&file[..], SHA).unwrap();
            assert_eq!(file, b"abc")
        }
        #[test]
        fn reject_changed_or_incomplete() {
            for b in ["ab", "abcd", "abd"] {
                assert!(save(b.as_bytes(), std::io::sink(), 3, SHA, |_| true).is_err());
                assert!(verify(b.as_bytes(), SHA).is_err())
            }
        }
        #[test]
        fn interrupted() {
            assert!(save(&b"abc"[..], std::io::sink(), 3, SHA, |n| n == 0).is_err())
        }
        #[test]
        fn no_redirect_or_ambiguous_size() {
            for s in [
                "302 Found\r\nContent-Length: 3",
                "200 OK\r\nContent-Length: 4",
                "200 OK\r\nContent-Length: 3\r\nContent-Length: 3",
                "200 OK\r\nContent-Length: 3\r\nTransfer-Encoding: chunked",
                "200 OK",
            ] {
                assert!(body(format!("HTTP/1.1 {s}\r\n\r\nabc").as_bytes(), 3).is_err())
            }
        }
        #[test]
        fn failed_write_stops() {
            assert!(save(&b"abc"[..], &mut [0; 2][..], 3, SHA, |_| true).is_err())
        }
    }
}
#[cfg(windows)]
fn main() {
    desktop::run()
}
#[cfg(not(windows))]
fn main() {
    eprintln!("ALM Updater requires Windows x64");
}
