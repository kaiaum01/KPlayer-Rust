use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub favorites: HashSet<PathBuf>,
    pub queue: Vec<PathBuf>,
    pub resume: Option<(PathBuf, u64)>,
}
impl Profile {
    pub fn read(path: &Path) -> io::Result<Self> {
        let data = match fs::metadata(path) {
            Ok(m) if m.len() <= 8 << 20 => fs::read(path)?,
            Ok(_) => return Err(io::Error::other("Perfil muito grande")),
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Self::default()),
            Err(e) => return Err(e),
        };
        serde_json::from_slice(&data).map_err(io::Error::other)
    }
    pub fn save(&self, path: &Path) -> io::Result<()> {
        let tmp = path.with_extension("json.tmp");
        let bytes = serde_json::to_vec(self).map_err(io::Error::other)?;
        if bytes.len() > 8 << 20 {
            return Err(io::Error::other("Perfil muito grande"));
        }
        let mut file = fs::File::create(&tmp)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(tmp, path)
    }
    pub fn toggle(&mut self, file: &Path, queue: bool) -> bool {
        if queue {
            if let Some(i) = self.queue.iter().position(|p| p == file) {
                self.queue.remove(i);
                return false;
            }
            self.queue.push(file.into());
            true
        } else if self.favorites.remove(file) {
            false
        } else {
            self.favorites.insert(file.into())
        }
    }
    pub fn page(&self, files: &[PathBuf], tab: usize) -> Vec<usize> {
        match tab {
            1 => files
                .iter()
                .enumerate()
                .filter_map(|(i, p)| self.favorites.contains(p).then_some(i))
                .collect(),
            2 => self
                .queue
                .iter()
                .filter_map(|p| files.binary_search(p).ok())
                .collect(),
            _ => (0..files.len()).collect(),
        }
    }
}
#[derive(Default)]
pub struct Order {
    pub items: Vec<usize>,
    pub pos: usize,
    pub repeat: u8,
    pub mixed: bool,
}
impl Order {
    pub fn begin(&mut self, visible: &[usize], index: usize) {
        self.items = visible.to_vec();
        self.pos = index;
        self.mixed = false;
    }
    pub fn mix(&mut self, visible: &[usize], mut seed: u64) {
        if self.items.is_empty() {
            return;
        }
        let id = self.items[self.pos];
        if self.mixed {
            self.items = visible.to_vec();
            self.pos = self.items.iter().position(|i| *i == id).unwrap_or(0);
        } else {
            self.items.swap(0, self.pos);
            self.pos = 0;
            for i in (2..self.items.len()).rev() {
                seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
                self.items.swap(i, 1 + ((seed >> 32) as usize % i));
            }
        }
        self.mixed = !self.mixed;
    }
    pub fn step(&mut self, delta: isize, natural: bool) -> Option<usize> {
        if self.items.is_empty() {
            return None;
        }
        if natural && self.repeat == 1 {
            return Some(self.items[self.pos]);
        }
        if natural && self.pos + 1 >= self.items.len() && self.repeat != 2 {
            return None;
        }
        self.pos = super::movement(self.pos, delta, self.items.len());
        Some(self.items[self.pos])
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn saved_order() {
        let mut p = Profile::default();
        let files: Vec<PathBuf> = vec!["a".into(), "b".into(), "ç".into()];
        p.toggle(&files[2], true);
        p.toggle(&files[0], true);
        p.toggle(&files[2], false);
        p.resume = Some((files[2].clone(), 31));
        let path = std::env::temp_dir().join(format!("kp-state-{}.json", std::process::id()));
        p.save(&path).unwrap();
        let mut loaded = Profile::read(&path).unwrap();
        fs::remove_file(path).unwrap();
        assert_eq!(loaded.page(&files, 2), [2, 0]);
        assert_eq!(loaded.page(&files, 1), [2]);
        assert_eq!(loaded.resume.unwrap().1, 31);
        assert_eq!(loaded.queue.remove(0), files[2]);
    }
    #[test]
    fn playback_order() {
        let mut o = Order::default();
        o.begin(&[2, 0, 1], 2);
        assert_eq!(o.step(1, true), None);
        o.repeat = 1;
        assert_eq!(o.step(1, true), Some(1));
        o.repeat = 2;
        assert_eq!(o.step(1, true), Some(2));
        o.mix(&[2, 0, 1], 54);
        assert_eq!(o.items[o.pos], 2);
        o.mix(&[2, 0, 1], 54);
        assert_eq!(o.items, [2, 0, 1]);
        assert_eq!(o.step(-1, false), Some(1));
    }
}
