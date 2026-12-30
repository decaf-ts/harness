//! Free space of a folder, asked through `statvfs` (Linux only).

use std::path::Path;

/// Bytes available to the user in `path`.
pub fn free_bytes(path: &Path) -> u64 {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;
    let Ok(c_path) = CString::new(path.as_os_str().as_bytes()) else {
        return 0;
    };
    // SAFETY: `statvfs` writes only the provided struct and the path is valid.
    unsafe {
        let mut stat: libc::statvfs = std::mem::zeroed();
        if libc::statvfs(c_path.as_ptr(), &mut stat) == 0 {
            (stat.f_frsize as u64).saturating_mul(stat.f_bavail as u64)
        } else {
            0
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_free_space_of_a_real_folder() {
        let dir = std::env::temp_dir();
        assert!(free_bytes(&dir) > 0, "the temporary folder has free space");
        assert_eq!(free_bytes(std::path::Path::new("/nonexistent/decaf-harness")), 0);
    }
}
