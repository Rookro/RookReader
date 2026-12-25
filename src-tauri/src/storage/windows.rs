//! Windows: ask the volume under a path whether it incurs a seek penalty.

use std::{os::windows::ffi::OsStrExt, path::Path};

use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{CloseHandle, HANDLE},
        Storage::FileSystem::{
            CreateFileW, GetDriveTypeW, GetVolumeNameForVolumeMountPointW, GetVolumePathNameW,
            FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
            OPEN_EXISTING,
        },
        System::{
            Ioctl::{
                PropertyStandardQuery, StorageDeviceSeekPenaltyProperty,
                DEVICE_SEEK_PENALTY_DESCRIPTOR, IOCTL_STORAGE_QUERY_PROPERTY,
                STORAGE_PROPERTY_QUERY,
            },
            WindowsProgramming::DRIVE_REMOTE,
            IO::DeviceIoControl,
        },
    },
};

/// Whether the volume holding `path` incurs a seek penalty.
pub(super) fn seek_penalty(path: &Path) -> Option<bool> {
    let root = volume_root(path)?;
    let root_wide = wide(&root);
    // SAFETY: `root_wide` is NUL-terminated and outlives the call.
    let drive_type = unsafe { GetDriveTypeW(PCWSTR(root_wide.as_ptr())) };
    // A network drive is not asked: its disk is somebody else's, and parallel reads suit it.
    let result = if drive_type == DRIVE_REMOTE {
        Some(false)
    } else {
        device_for(&root).and_then(|device| query_seek_penalty(&device))
    };
    log::debug!("Seek penalty of volume {root}: {result:?}");
    result
}

/// The root of the volume `path` is on, such as `F:\` or a folder mount point.
fn volume_root(path: &Path) -> Option<String> {
    let input: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut buffer = vec![0u16; input.len().max(260) + 2];
    // SAFETY: `input` is NUL-terminated and outlives the call; the output is a slice.
    unsafe { GetVolumePathNameW(PCWSTR(input.as_ptr()), &mut buffer) }.ok()?;
    let len = buffer.iter().position(|&c| c == 0)?;
    Some(normalize_root(&String::from_utf16_lossy(&buffer[..len])))
}

/// Strips the extended-length prefix: `\\?\X:\` → `X:\`, `\\?\UNC\…` → `\\…`.
fn normalize_root(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw
        .strip_prefix(r"\\?\")
        .filter(|rest| rest.as_bytes().get(1) == Some(&b':'))
    {
        rest.to_string()
    } else {
        raw.to_string()
    }
}

/// `\\.\X:` for a drive-letter root `X:\`, `None` for any other root.
fn drive_device(root: &str) -> Option<String> {
    let bytes = root.as_bytes();
    (bytes.len() == 3 && bytes[1] == b':' && bytes[2] == b'\\')
        .then(|| format!(r"\\.\{}", &root[..2]))
}

/// The device to open for `root`: `\\.\X:` for a drive letter, else the volume GUID path
/// of a mount point.
fn device_for(root: &str) -> Option<String> {
    if let Some(device) = drive_device(root) {
        return Some(device);
    }
    let root_wide = wide(root);
    let mut name = [0u16; 64];
    // SAFETY: `root_wide` is NUL-terminated and outlives the call; the output is a slice.
    unsafe { GetVolumeNameForVolumeMountPointW(PCWSTR(root_wide.as_ptr()), &mut name) }.ok()?;
    let len = name.iter().position(|&c| c == 0)?;
    Some(
        String::from_utf16_lossy(&name[..len])
            .trim_end_matches('\\')
            .to_string(),
    )
}

/// Asks `device` for its `DEVICE_SEEK_PENALTY_DESCRIPTOR`.
fn query_seek_penalty(device: &str) -> Option<bool> {
    let device_wide = wide(device);
    // SAFETY: `device_wide` is NUL-terminated and outlives the call. Access 0 asks only for
    // the device's attributes, which needs no admin rights.
    let handle = unsafe {
        CreateFileW(
            PCWSTR(device_wide.as_ptr()),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            None,
            OPEN_EXISTING,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            None,
        )
    }
    .ok()?;
    let _close = Closer(handle);

    let query = STORAGE_PROPERTY_QUERY {
        PropertyId: StorageDeviceSeekPenaltyProperty,
        QueryType: PropertyStandardQuery,
        ..Default::default()
    };
    let mut answer = DEVICE_SEEK_PENALTY_DESCRIPTOR::default();
    let mut returned = 0u32;
    let size = std::mem::size_of::<DEVICE_SEEK_PENALTY_DESCRIPTOR>();
    // SAFETY: the in- and out-pointers point at locals of exactly the sizes passed.
    unsafe {
        DeviceIoControl(
            handle,
            IOCTL_STORAGE_QUERY_PROPERTY,
            Some(std::ptr::from_ref(&query).cast()),
            std::mem::size_of::<STORAGE_PROPERTY_QUERY>() as u32,
            Some(std::ptr::from_mut(&mut answer).cast()),
            size as u32,
            Some(&mut returned),
            None,
        )
    }
    .ok()?;
    (returned as usize >= size && answer.Size as usize >= size).then_some(answer.IncursSeekPenalty)
}

/// Closes the volume handle on every path out of [`query_seek_penalty`].
struct Closer(HANDLE);

impl Drop for Closer {
    fn drop(&mut self) {
        // SAFETY: the handle came from a successful `CreateFileW` and is closed once.
        let _ = unsafe { CloseHandle(self.0) };
    }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    #[rstest]
    #[case(r"F:\", r"F:\")]
    #[case(r"\\?\F:\", r"F:\")]
    #[case(r"\\?\UNC\server\share\", r"\\server\share\")]
    #[case(r"C:\mnt\hdd\", r"C:\mnt\hdd\")]
    fn volume_roots_are_normalized(#[case] raw: &str, #[case] expected: &str) {
        assert_eq!(normalize_root(raw), expected);
    }

    #[test]
    fn a_drive_letter_root_opens_as_its_device() {
        assert_eq!(drive_device(r"F:\"), Some(r"\\.\F:".to_string()));
        assert_eq!(drive_device(r"C:\mnt\hdd\"), None);
    }
}
