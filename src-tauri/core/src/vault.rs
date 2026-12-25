//! Windows' own encryption, tied to the person signed in to this PC.

use crate::Result;

pub trait Vault: Send + Sync {
    fn encrypt(&self, words: &str) -> Result<Vec<u8>>;
    fn decrypt(&self, bytes: &[u8]) -> Result<String>;
}

pub struct WindowsVault;

#[cfg(windows)]
mod windows {
    use std::ptr::{null, null_mut};

    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData};

    use crate::{Error, Result};

    const REFUSED: Error = Error::Other("Windows couldn’t do that.");

    fn blob(bytes: &[u8]) -> Result<CRYPT_INTEGER_BLOB> {
        Ok(CRYPT_INTEGER_BLOB { cbData: u32::try_from(bytes.len()).map_err(|_| REFUSED)?, pbData: bytes.as_ptr().cast_mut() })
    }

    /// Copies what Windows gave, then blanks and frees its copy.
    fn take(worked: i32, output: CRYPT_INTEGER_BLOB) -> Result<Vec<u8>> {
        if worked == 0 || output.pbData.is_null() {
            return Err(REFUSED);
        }
        // SAFETY: Windows says it worked, so this points to `cbData` bytes that now belong to Aether.
        unsafe {
            let bytes = std::slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
            let copy = bytes.to_vec();
            bytes.fill(0);
            LocalFree(output.pbData.cast());
            Ok(copy)
        }
    }

    pub fn protect(bytes: &[u8]) -> Result<Vec<u8>> {
        let (input, mut output) = (blob(bytes)?, CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() });
        // SAFETY: both blobs outlive the call, and Windows only reads the first.
        let worked = unsafe { CryptProtectData(&input, null(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output) };
        take(worked, output)
    }

    pub fn unprotect(bytes: &[u8]) -> Result<Vec<u8>> {
        let (input, mut output) = (blob(bytes)?, CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() });
        // SAFETY: both blobs outlive the call, and Windows only reads the first.
        let worked = unsafe { CryptUnprotectData(&input, null_mut(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut output) };
        take(worked, output)
    }
}

#[cfg(windows)]
impl Vault for WindowsVault {
    fn encrypt(&self, words: &str) -> Result<Vec<u8>> {
        windows::protect(words.as_bytes())
    }

    fn decrypt(&self, bytes: &[u8]) -> Result<String> {
        String::from_utf8(windows::unprotect(bytes)?).map_err(|_| crate::Error::Other("That isn’t text."))
    }
}

#[cfg(not(windows))]
impl Vault for WindowsVault {
    fn encrypt(&self, _words: &str) -> Result<Vec<u8>> {
        Err(crate::Error::Other("Only Windows can do that."))
    }

    fn decrypt(&self, _bytes: &[u8]) -> Result<String> {
        Err(crate::Error::Other("Only Windows can do that."))
    }
}

/// Keys the Electron version saved. It kept one main key, encrypted by Windows, in a file called "Local State",
/// and used that to encrypt the rest: "v10", 12 bytes that are different each time, then the words and a seal.
pub mod electron {
    use std::path::Path;

    use crate::Result;

    #[cfg(windows)]
    pub fn decrypt(folder: &Path, bytes: &[u8]) -> Result<String> {
        use aes_gcm::aead::Aead;
        use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
        use base64::Engine;

        use crate::Error;
        use crate::json::text;
        use crate::stores::files::read_text;

        const UNKNOWN: Error = Error::Other("That isn’t a key Aether knows.");
        let sealed = bytes.strip_prefix(b"v10").filter(|rest| rest.len() > 12).ok_or(UNKNOWN)?;
        let state: serde_json::Value = serde_json::from_str(&read_text(&folder.join("Local State"))?)?;
        let main = text(&state, "/os_crypt/encrypted_key").ok_or(UNKNOWN)?;
        let main = base64::engine::general_purpose::STANDARD.decode(main).map_err(|_| UNKNOWN)?;
        let main = super::windows::unprotect(main.strip_prefix(b"DPAPI").ok_or(UNKNOWN)?)?;
        let (once, words) = sealed.split_at(12);
        let words = Aes256Gcm::new_from_slice(&main).map_err(|_| UNKNOWN)?.decrypt(Nonce::from_slice(once), words).map_err(|_| UNKNOWN)?;
        String::from_utf8(words).map_err(|_| UNKNOWN)
    }

    #[cfg(not(windows))]
    pub fn decrypt(_folder: &Path, _bytes: &[u8]) -> Result<String> {
        Err(crate::Error::Other("Only Windows can do that."))
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn windows_gives_back_what_it_encrypted() {
        let sealed = WindowsVault.encrypt("made-up words").unwrap();
        assert!(!sealed.windows(7).any(|part| part == b"made-up"));
        assert_eq!(WindowsVault.decrypt(&sealed).unwrap(), "made-up words");
        assert!(WindowsVault.decrypt(b"nonsense").is_err());
    }

    #[test]
    fn reads_a_key_the_electron_version_saved() {
        use aes_gcm::aead::Aead;
        use aes_gcm::{Aes256Gcm, KeyInit, Nonce};
        use base64::Engine;

        let folder = tempfile::tempdir().unwrap();
        let main = [7u8; 32];
        let wrapped = [b"DPAPI".as_slice(), &windows::protect(&main).unwrap()].concat();
        let state = serde_json::json!({ "os_crypt": { "encrypted_key": base64::engine::general_purpose::STANDARD.encode(wrapped) } });
        std::fs::write(folder.path().join("Local State"), state.to_string()).unwrap();
        let once = [9u8; 12];
        let sealed = Aes256Gcm::new_from_slice(&main).unwrap().encrypt(Nonce::from_slice(&once), b"made-up words".as_slice()).unwrap();
        let saved = [b"v10".as_slice(), &once, &sealed].concat();
        assert_eq!(electron::decrypt(folder.path(), &saved).unwrap(), "made-up words");
        for bad in [b"v10".as_slice(), b"v20123456789012345", &saved[..saved.len() - 1], b""] {
            assert!(electron::decrypt(folder.path(), bad).is_err());
        }
    }
}
