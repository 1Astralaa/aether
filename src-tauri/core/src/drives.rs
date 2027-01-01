//! How much room is left on this PC's own drives, for before a game is installed.

use crate::shared::Drive;

/// Every drive that stays in the PC, by letter. One that can't be read is left out.
#[cfg(windows)]
pub fn drives() -> Vec<Drive> {
    use windows_sys::Win32::Storage::FileSystem::{GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives};

    /// Windows' number for a drive that isn't a disc, a memory card or on a network.
    const FIXED: u32 = 3;
    // SAFETY: it takes nothing and gives a number, with one bit for each letter.
    let letters = unsafe { GetLogicalDrives() };
    (b'A'..=b'Z')
        .enumerate()
        .filter(|(at, _)| letters & (1 << at) != 0)
        .filter_map(|(_, letter)| {
            let name = format!("{}:", char::from(letter));
            let root: Vec<u16> = format!("{name}\\\0").encode_utf16().collect();
            let mut free_bytes = 0;
            // SAFETY: `root` ends with a zero and outlives both calls, and Windows allows the last two to be missing.
            let read = unsafe { GetDriveTypeW(root.as_ptr()) == FIXED && GetDiskFreeSpaceExW(root.as_ptr(), &raw mut free_bytes, std::ptr::null_mut(), std::ptr::null_mut()) != 0 };
            read.then_some(Drive { name, free_bytes })
        })
        .collect()
}

#[cfg(not(windows))]
pub fn drives() -> Vec<Drive> {
    Vec::new()
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn finds_the_drive_windows_is_on() {
        let windows = std::env::var("SystemDrive").unwrap();
        assert!(drives().iter().any(|drive| drive.name == windows && drive.free_bytes > 0));
    }
}
