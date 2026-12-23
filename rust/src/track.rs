use id3::TagLike;
use std::{
    fs,
    io::{Cursor, Read},
    path::Path,
};

#[derive(Default)]
pub struct Track {
    pub title: String,
    pub artist: String,
    pub lyrics: Vec<(u64, String)>,
    pub art: Option<Vec<u8>>,
}
impl Track {
    pub fn load(path: &Path) -> Self {
        let mut track = Self {
            title: path
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            ..Self::default()
        };
        if !path
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("mp3"))
        {
            return track;
        }
        for ext in ["lrc", "LRC"] {
            if let Some(raw) = small(&path.with_extension(ext), 256 * 1024) {
                track.lyrics = parse_lrc(&String::from_utf8_lossy(&raw));
                break;
            }
        }
        let dir = path.parent().unwrap_or(Path::new("."));
        let covers = ["jpg", "jpeg", "png", "JPG", "PNG"].map(|s| path.with_extension(s));
        track.art = covers
            .into_iter()
            .chain(["cover.jpg", "cover.png", "folder.jpg", "front.jpg"].map(|s| dir.join(s)))
            .find_map(|p| small(&p, 6 << 20).and_then(|b| cover(&b)));
        if let Some(tag) = read_tag(path) {
            if let Some(title) = tag.title().filter(|s| !s.trim().is_empty()) {
                track.title = title.into();
            }
            track.artist = tag.artist().unwrap_or_default().to_owned();
            if track.art.is_none() {
                track.art = tag.pictures().find_map(|pic| cover(&pic.data));
            }
        }
        track
    }
    pub fn current(&self, ms: u64) -> Option<usize> {
        self.lyrics
            .partition_point(|(t, _)| *t <= ms)
            .checked_sub(1)
    }
}
fn small(path: &Path, limit: u64) -> Option<Vec<u8>> {
    let info = fs::symlink_metadata(path).ok()?;
    if !info.is_file() || info.len() > limit {
        return None;
    }
    let mut buf = vec![];
    fs::File::open(path)
        .ok()?
        .take(limit + 1)
        .read_to_end(&mut buf)
        .ok()?;
    (buf.len() <= limit as usize).then_some(buf)
}
fn read_tag(path: &Path) -> Option<id3::Tag> {
    let mut f = fs::File::open(path).ok()?;
    let mut head = [0u8; 10];
    f.read_exact(&mut head).ok()?;
    if &head[..3] != b"ID3" || head[6..].iter().any(|b| *b > 127) {
        return None;
    }
    let len = head[6..].iter().fold(0usize, |n, b| (n << 7) | *b as usize);
    if len > 6 << 20 {
        return None;
    }
    let mut buf = head.to_vec();
    f.take(len as u64).read_to_end(&mut buf).ok()?;
    id3::Tag::read_from2(Cursor::new(buf)).ok()
}
fn cover(bytes: &[u8]) -> Option<Vec<u8>> {
    let mut reader = image::io::Reader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let mut limits = image::io::Limits::default();
    limits.max_image_width = Some(2048);
    limits.max_image_height = Some(2048);
    limits.max_alloc = Some(24 << 20);
    reader.limits(limits);
    let img = reader.decode().ok()?;
    Some(
        img.resize_to_fill(208, 208, image::imageops::FilterType::Triangle)
            .to_rgb8()
            .into_raw(),
    )
}
fn timestamp(tag: &str) -> Option<u64> {
    let (m, rest) = tag.split_once(':')?;
    let m = m.parse::<u32>().ok()?;
    let (s, frac) = rest.split_once('.').unwrap_or((rest, ""));
    let s = s.parse::<u32>().ok()?;
    if s >= 60 || frac.len() > 3 || !frac.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let ms = frac.parse::<u32>().unwrap_or(0) * 10u32.pow(3 - frac.len() as u32);
    Some(m as u64 * 60000 + s as u64 * 1000 + ms as u64)
}
fn parse_lrc(input: &str) -> Vec<(u64, String)> {
    let mut rows = Vec::new();
    let mut offset = 0i32;
    for line in input.trim_start_matches('\u{feff}').lines() {
        let mut line = line.trim();
        let mut times = vec![];
        while let Some((tag, rest)) = line.strip_prefix('[').and_then(|l| l.split_once(']')) {
            if let Some(n) = tag.strip_prefix("offset:") {
                offset = n.parse().unwrap_or(0);
            }
            if let Some(t) = timestamp(tag) {
                times.push(t);
            }
            line = rest;
            if times.len() >= 16 {
                break;
            }
        }
        let text: String = line.trim().chars().take(256).collect();
        for t in times {
            if rows.len() < 4096 {
                rows.push((t, text.clone()));
            }
        }
    }
    for (t, _) in &mut rows {
        *t = t.saturating_add_signed(-(offset as i64));
    }
    rows.sort_by_key(|v| v.0);
    rows
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lrc_timing() {
        let l = parse_lrc(
            "\u{feff}[00:01.2][00:03.003]Olá\n[00:00.55]Antes\n[00:62]bad\n[offset:+100]",
        );
        assert_eq!(
            l,
            vec![
                (450, "Antes".into()),
                (1100, "Olá".into()),
                (2903, "Olá".into())
            ]
        );
        let t = Track {
            lyrics: l,
            ..Track::default()
        };
        assert_eq!(t.current(449), None);
        assert_eq!(t.current(1100), Some(1));
        assert_eq!(t.current(470), Some(0));
    }
    #[test]
    fn invalid_cover() {
        assert!(cover(b"bad").is_none());
    }
}
