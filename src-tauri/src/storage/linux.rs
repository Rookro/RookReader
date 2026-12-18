//! Linux: read sysfs `queue/rotational` for the block device under a path.

use std::{os::unix::fs::MetadataExt, path::Path};

/// Whether the block device holding `path` is rotational.
pub(super) fn seek_penalty(path: &Path) -> Option<bool> {
    let (major, minor) = split_dev(std::fs::metadata(path).ok()?.dev());
    // Major 0 is a device number with no block device behind it: NFS, CIFS, FUSE, btrfs,
    // overlayfs.
    let result = (major != 0)
        .then(|| rotational_from_sysfs(Path::new("/sys"), major, minor))
        .flatten();
    log::debug!("Seek penalty of block device {major}:{minor}: {result:?}");
    result
}

/// glibc's `gnu_dev_major` / `gnu_dev_minor`, masked in 32 bits so high major bits cannot
/// leak into the minor.
fn split_dev(dev: u64) -> (u32, u32) {
    let major = (((dev >> 8) & 0xfff) | ((dev >> 32) & !0xfff)) as u32;
    let minor = ((dev & 0xff) as u32) | (((dev >> 12) as u32) & !0xff);
    (major, minor)
}

/// Reads `queue/rotational` for `major:minor` under the sysfs root `sys`.
fn rotational_from_sysfs(sys: &Path, major: u32, minor: u32) -> Option<bool> {
    let node = sys.join("dev/block").join(format!("{major}:{minor}"));
    let own = node.join("queue/rotational");
    if own.exists() {
        return read_rotational(&own);
    }
    // A partition has no queue of its own; its disk is the directory above it.
    let disk = std::fs::canonicalize(&node).ok()?.parent()?.to_path_buf();
    read_rotational(&disk.join("queue/rotational"))
}

fn read_rotational(file: &Path) -> Option<bool> {
    match std::fs::read_to_string(file).ok()?.trim() {
        "1" => Some(true),
        "0" => Some(false),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rstest::rstest;

    /// glibc `makedev`, for building `dev` values.
    fn make_dev(major: u32, minor: u32) -> u64 {
        let (major, minor) = (u64::from(major), u64::from(minor));
        ((major & 0xfff) << 8) | ((major & !0xfff) << 32) | (minor & 0xff) | ((minor & !0xff) << 12)
    }

    #[rstest]
    #[case(8, 1)]
    #[case(259, 0)]
    #[case(4096 + 5, 300)]
    fn dev_numbers_round_trip(#[case] major: u32, #[case] minor: u32) {
        assert_eq!(split_dev(make_dev(major, minor)), (major, minor));
    }

    /// A sysfs with a hard disk and its partition, an SSD and a disk whose answer is junk,
    /// linked from `dev/block/M:m` by real symlinks as the kernel does.
    fn fake_sysfs() -> tempfile::TempDir {
        let sys = tempfile::tempdir().unwrap();
        let block = sys.path().join("devices/pci/block");
        for (disk, rotational) in [("sda", "1\n"), ("nvme0n1", "0\n"), ("sdj", "x\n")] {
            std::fs::create_dir_all(block.join(disk).join("queue")).unwrap();
            std::fs::write(block.join(disk).join("queue/rotational"), rotational).unwrap();
        }
        std::fs::create_dir_all(block.join("sda/sda1")).unwrap();
        let links = sys.path().join("dev/block");
        std::fs::create_dir_all(&links).unwrap();
        for (dev, target) in [
            ("8:0", "sda"),
            ("8:1", "sda/sda1"),
            ("259:0", "nvme0n1"),
            ("8:144", "sdj"),
        ] {
            std::os::unix::fs::symlink(block.join(target), links.join(dev)).unwrap();
        }
        sys
    }

    #[test]
    fn a_hard_disk_is_rotational() {
        let sys = fake_sysfs();
        assert_eq!(rotational_from_sysfs(sys.path(), 8, 0), Some(true));
    }

    #[test]
    fn a_partition_takes_its_disk_answer() {
        let sys = fake_sysfs();
        assert_eq!(rotational_from_sysfs(sys.path(), 8, 1), Some(true));
    }

    #[test]
    fn an_ssd_is_not() {
        let sys = fake_sysfs();
        assert_eq!(rotational_from_sysfs(sys.path(), 259, 0), Some(false));
    }

    #[test]
    fn junk_or_a_missing_device_is_unknown() {
        let sys = fake_sysfs();
        assert_eq!(rotational_from_sysfs(sys.path(), 8, 144), None);
        assert_eq!(rotational_from_sysfs(sys.path(), 8, 16), None);
    }
}
