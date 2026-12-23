use super::*;
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum View {
    Home,
    Library,
    Player,
    Settings,
    Help,
    Exit,
}
pub struct Home {
    pub view: View,
    pub focus: usize,
    pub slide: usize,
    pub slide_at: Instant,
    pub rotate: bool,
    pub clock: String,
    pub status: String,
    pub morning: &'static str,
    pub hour: usize,
    pub last: Instant,
    pub music: usize,
    pub movies: usize,
}
impl Home {
    pub fn new(files: &[PathBuf]) -> Self {
        let music = files
            .iter()
            .filter(|p| {
                p.extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("mp3"))
            })
            .count();
        let mut h = Self {
            view: View::Home,
            focus: 0,
            slide: 0,
            slide_at: Instant::now(),
            rotate: !Path::new("static-banner").exists(),
            clock: String::new(),
            status: String::new(),
            morning: "Olá",
            hour: 12,
            last: Instant::now() - Duration::from_secs(15),
            music,
            movies: files.len() - music,
        };
        h.update();
        h
    }
    pub fn next(&mut self) {
        self.slide = (self.slide + 1) % 3;
        self.slide_at = Instant::now();
    }
    pub fn update(&mut self) -> bool {
        let mut dirty = false;
        if self.rotate && self.slide_at.elapsed() >= Duration::from_secs(300) {
            self.next();
            dirty = true;
        }
        if self.last.elapsed() < Duration::from_secs(10) {
            return dirty;
        }
        self.last = Instant::now();
        let mins = platform::clock_minutes();
        self.hour = mins / 60;
        self.clock = format!("{:02}:{:02}", self.hour, mins % 60);
        self.morning = match self.hour {
            5..=11 => "Bom dia",
            12..=17 => "Boa tarde",
            _ => "Boa noite",
        };
        let battery = fs::read_dir("/sys/class/power_supply")
            .into_iter()
            .flatten()
            .flatten()
            .find_map(|d| {
                let n = fs::read_to_string(d.path().join("capacity"))
                    .ok()?
                    .trim()
                    .parse::<u8>()
                    .ok()?;
                (n <= 100).then(|| format!("   •   {n}%"))
            })
            .unwrap_or_default();
        let wifi = fs::read_dir("/sys/class/net")
            .into_iter()
            .flatten()
            .flatten()
            .any(|d| {
                d.file_name().to_string_lossy().starts_with("wl")
                    && fs::read_to_string(d.path().join("operstate"))
                        .is_ok_and(|s| s.trim() == "up")
            });
        self.status = format!("{}{}", if wifi { "Wi-Fi" } else { "Local" }, battery);
        true
    }
    pub fn navigate(&mut self, key: i32) {
        let i = self.focus;
        self.focus = match key {
            1 if i < 4 => {
                if i < 2 {
                    8
                } else {
                    9
                }
            }
            1 if i < 8 => i - 4,
            2 if i >= 8 => {
                if i == 8 {
                    0
                } else {
                    3
                }
            }
            2 if i < 4 => i + 4,
            3 | 4 if i >= 8 => {
                if i == 8 {
                    9
                } else {
                    8
                }
            }
            3 | 4 => i / 4 * 4 + movement(i % 4, if key == 3 { -1 } else { 1 }, 4),
            _ => i,
        };
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn grid_focus() {
        let mut h = Home::new(&[]);
        for (key, expected) in [(1, 8), (4, 9), (2, 3), (2, 7), (4, 4), (1, 0), (3, 3)] {
            h.navigate(key);
            assert_eq!(h.focus, expected);
        }
        h.slide_at = Instant::now() - Duration::from_secs(301);
        h.rotate = true;
        assert!(h.update());
        assert_eq!(h.slide, 1);
    }
}
