mod home;
use home::{Home, View};
mod media;
mod platform;
mod profile;
mod track;
mod ui;
use media::Player;
use platform::Console;
use std::{
    env, fs,
    path::{Path, PathBuf},
    thread,
    time::{Duration, Instant},
};
use ui::Screen;

fn scan(root: &Path, depth: u8, out: &mut Vec<PathBuf>) {
    if depth > 12 || out.len() >= 4096 {
        return;
    }
    let Ok(dir) = fs::read_dir(root) else { return };
    for item in dir.flatten() {
        if out.len() >= 4096 {
            break;
        }
        let Ok(kind) = item.file_type() else { continue };
        let path = item.path();
        if kind.is_dir() {
            scan(&path, depth + 1, out);
        } else if kind.is_file()
            && path
                .extension()
                .is_some_and(|x| x.eq_ignore_ascii_case("mp3") || x.eq_ignore_ascii_case("mp4"))
        {
            out.push(path);
        }
    }
}
fn library(roots: &[PathBuf]) -> Vec<PathBuf> {
    let mut files = vec![];
    for root in roots {
        scan(root, 0, &mut files);
    }
    files.sort_unstable();
    files.dedup();
    files
}
fn movement(index: usize, delta: isize, count: usize) -> usize {
    if count == 0 {
        0
    } else {
        (index as isize + delta).rem_euclid(count as isize) as usize
    }
}
fn button(raw: i32, swap: bool) -> i32 {
    match (swap, raw) {
        (true, 5) => 6,
        (true, 6) => 5,
        _ => raw,
    }
}
fn main() {
    if let Err(e) = run() {
        eprintln!("K Player Rust: {e}");
        std::process::exit(1);
    }
}
fn run() -> Result<(), String> {
    let test = env::args().nth(1).as_deref() == Some("--smoke");
    let console = Console::open(!test)?;
    let mut ui = Screen::new()?;
    let roots: Vec<_> = env::args_os()
        .skip(if test { 2 } else { 1 })
        .map(PathBuf::from)
        .collect();
    let roots = if roots.is_empty() {
        vec![PathBuf::from("midias")]
    } else {
        roots
    };
    let mut loading = App::new(vec![]);
    loading.say("Lendo o cartão...");
    ui.draw(&loading, None);
    console.draw(&ui.pixels)?;
    let worker = thread::spawn(move || library(&roots));
    while !worker.is_finished() {
        if matches!(console.input(), 6 | 11) {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(12));
    }
    let files = worker.join().map_err(|_| "Falha na biblioteca")?;
    eprintln!("Biblioteca: {} arquivos", files.len());
    if test {
        return smoke(&console, &mut ui, &files);
    }
    playback(&console, &mut ui, files)
}
use profile::{Order, Profile};
use track::Track;
const PROFILE: &str = "library-v2.json";
struct App {
    home: Home,
    scope: usize,
    files: Vec<PathBuf>,
    profile: Profile,
    locked: bool,
    tab: usize,
    visible: Vec<usize>,
    cursor: usize,
    swap: bool,
    order: Order,
    original: Vec<usize>,
    playing: Option<usize>,
    track: Track,
    msg: String,
    notice: Instant,
}
impl App {
    fn new(files: Vec<PathBuf>) -> Self {
        let (profile, locked) = match Profile::read(Path::new(PROFILE)) {
            Ok(p) => (p, false),
            Err(e) => {
                eprintln!("{e}");
                (Profile::default(), true)
            }
        };
        let cursor = profile
            .resume
            .as_ref()
            .and_then(|(file, _)| files.binary_search(file).ok())
            .unwrap_or(0);
        Self {
            home: Home::new(&files),
            scope: 0,
            visible: (0..files.len()).collect(),
            files,
            profile,
            locked,
            tab: 0,
            cursor,
            swap: Path::new("swap-ab").exists(),
            order: Order::default(),
            original: vec![],
            playing: None,
            track: Track::default(),
            msg: if locked {
                "Perfil inválido. Alterações temporárias.".into()
            } else {
                String::new()
            },
            notice: Instant::now(),
        }
    }
    fn say(&mut self, s: &str) {
        self.msg = s.into();
        self.notice = Instant::now();
    }
    fn save(&mut self) {
        if self.locked || self.profile.save(Path::new(PROFILE)).is_err() {
            self.say("Não foi possível salvar o perfil");
        }
    }
    fn selection(&self) -> Option<usize> {
        self.visible.get(self.cursor).copied()
    }
    fn refresh(&mut self) {
        let old = self.selection();
        self.visible = self.page();
        self.cursor = self
            .visible
            .iter()
            .position(|i| Some(*i) == old)
            .unwrap_or(self.cursor.min(self.visible.len().saturating_sub(1)));
    }
    fn mark(&mut self, queue: bool) {
        if let Some(id) = if self.home.view == View::Player {
            self.playing
        } else {
            self.selection()
        } {
            let added = self.profile.toggle(&self.files[id], queue);
            self.say(match (queue, added) {
                (true, true) => "Adicionada à fila",
                (true, false) => "Retirada da fila",
                (false, true) => "Favorita salva",
                _ => "Removida dos favoritos",
            });
            self.refresh();
            self.save();
        }
    }
    fn checkpoint(&mut self, p: &Player) {
        if p.ms == 0 {
            return;
        }
        if let Some(id) = self.playing {
            let point = Some((self.files[id].clone(), p.offset + p.ms / 1000));
            if self.profile.resume != point {
                self.profile.resume = point;
                self.save();
            }
        }
    }
    fn start(&mut self, resume: bool) -> Option<(usize, u64, bool)> {
        let id = self.selection()?;
        self.original = self.visible.clone();
        self.order.begin(&self.original, self.cursor);
        let seconds = if resume {
            self.profile
                .resume
                .as_ref()
                .filter(|(f, _)| *f == self.files[id])
                .map_or(0, |(_, t)| *t)
        } else {
            0
        };
        Some((id, seconds, false))
    }
}
impl App {
    fn page(&self) -> Vec<usize> {
        let mut v = self.profile.page(&self.files, self.tab);
        if self.tab == 0 && self.scope != 0 {
            let ext = if self.scope == 1 { "mp3" } else { "mp4" };
            v.retain(|&i| {
                self.files[i]
                    .extension()
                    .is_some_and(|s| s.eq_ignore_ascii_case(ext))
            });
        }
        v
    }
    fn browse(&mut self, tab: usize, scope: usize) {
        self.scope = scope;
        self.tab = tab;
        self.visible = self.page();
        self.cursor = self
            .profile
            .resume
            .as_ref()
            .and_then(|(file, _)| self.visible.iter().position(|&i| &self.files[i] == file))
            .unwrap_or(0);
        self.home.view = View::Library;
    }
    fn activate(&mut self) -> Option<(usize, u64, bool)> {
        match self.home.focus {
            0 => self.browse(0, 1),
            1 => self.browse(0, 2),
            2 => self.browse(1, 0),
            3 => self.browse(2, 0),
            4 => self.browse(0, 0),
            5 | 9 if self.playing.is_some() => self.home.view = View::Player,
            5 | 9 => {
                if let Some(i) = self
                    .profile
                    .resume
                    .as_ref()
                    .and_then(|(file, _)| self.files.binary_search(file).ok())
                {
                    self.browse(0, 0);
                    self.cursor = i;
                    return self.start(true);
                }
                self.browse(0, 0);
            }
            6 => self.home.view = View::Settings,
            7 => self.home.view = View::Help,
            8 => self.home.next(),
            _ => {}
        }
        None
    }
    fn invert(&mut self) {
        self.swap = !self.swap;
        let saved = if self.swap {
            fs::write("swap-ab", b"1")
        } else {
            fs::remove_file("swap-ab")
        };
        if saved.is_err() {
            self.say("Inversão temporária");
        }
    }
}
fn playback(console: &Console, ui: &mut Screen, files: Vec<PathBuf>) -> Result<(), String> {
    let mut app = App::new(files);
    let mut player: Option<Player> = None;
    let (request, task) = std::sync::mpsc::channel::<(usize, PathBuf)>();
    let (ready, updates) = std::sync::mpsc::sync_channel(1);
    thread::spawn(move || {
        while let Ok(mut next) = task.recv() {
            for newer in task.try_iter() {
                next = newer;
            }
            if ready.send((next.0, Track::load(&next.1))).is_err() {
                break;
            }
        }
    });
    let mut saved = Instant::now();
    let mut last = Instant::now();
    let mut dirty = true;
    loop {
        if let Ok((id, track)) = updates.try_recv() {
            if app.playing == Some(id) {
                app.track = track;
                dirty = true;
            }
        }
        if !app.msg.is_empty() && app.notice.elapsed() > Duration::from_secs(3) {
            app.msg.clear();
            dirty = true;
        }
        let key = button(console.input(), app.swap);
        let mut stop = false;
        let mut open = None;
        if key != 0 {
            dirty = true;
            app.msg.clear();
        }
        if app.home.update() {
            dirty = true;
        }
        let view = app.home.view;
        if key == 11 || (view == View::Exit && key == 5) {
            if let Some(p) = &player {
                app.checkpoint(p);
            }
            break;
        }
        match (view, key) {
            (_, 6) => {
                app.home.view = if view == View::Home {
                    View::Exit
                } else {
                    View::Home
                };
                if view == View::Player {
                    app.home.focus = 9;
                    if let Some(p) = &player {
                        app.checkpoint(p);
                    }
                }
            }
            (View::Home, 1..=4) => app.home.navigate(key),
            (View::Home, 5) => open = app.activate(),
            (View::Home, 8) => app.home.view = View::Settings,
            (View::Help | View::Exit, 8) | (View::Help, 5) => app.home.view = View::Home,
            (View::Settings, 8) => app.home.view = View::Home,
            (View::Settings, 5) | (View::Library | View::Player, 8) => app.invert(),
            (View::Settings, 3 | 4) => {
                app.home.rotate = !app.home.rotate;
                app.home.slide_at = Instant::now();
                let r = if app.home.rotate {
                    fs::remove_file("static-banner")
                } else {
                    fs::write("static-banner", b"1")
                };
                if r.is_err() {
                    app.say("Alteração temporária");
                }
            }
            (View::Player | View::Home, 13) if player.is_some() => {
                stop = true;
                app.home.view = View::Home;
                app.say("Reprodução encerrada");
            }
            (View::Library | View::Player, 12) => app.mark(false),
            (View::Library, 13) => app.mark(true),
            (View::Player, 5) | (_, 7) if player.is_some() => {
                if let Some(p) = &mut player {
                    p.toggle(console)?;
                    app.checkpoint(p);
                }
            }
            (View::Library, 5 | 7) => open = app.start(key == 7),
            (View::Library, 3 | 4) => {
                app.tab = movement(app.tab, if key == 3 { -1 } else { 1 }, 3);
                app.visible = app.page();
                app.cursor = 0;
            }
            (View::Player, 3 | 4) => {
                if let Some(p) = &player {
                    let pos = p.offset + p.ms / 1000;
                    open = Some((
                        app.playing.unwrap(),
                        if key == 3 {
                            pos.saturating_sub(10)
                        } else {
                            pos.saturating_add(10)
                        },
                        p.paused,
                    ));
                }
            }
            (View::Player, 1) => {
                app.order.mix(
                    &app.original,
                    std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_nanos() as u64,
                );
            }
            (View::Player, 2) => app.order.repeat = (app.order.repeat + 1) % 3,
            (View::Home | View::Player, 9 | 10) if player.is_some() => {
                open = app
                    .order
                    .step(if key == 9 { -1 } else { 1 }, false)
                    .map(|i| (i, 0, false))
            }
            (View::Library, 1 | 2 | 9 | 10) if !app.visible.is_empty() => {
                app.cursor = match key {
                    9 => app.cursor.saturating_sub(5),
                    10 => (app.cursor + 5).min(app.visible.len() - 1),
                    _ => movement(app.cursor, if key == 1 { -1 } else { 1 }, app.visible.len()),
                };
            }
            _ => {}
        }
        let show_player = open.is_some() && !(view == View::Home && (key == 9 || key == 10));
        let mut finished = false;
        if !stop && open.is_none() {
            if let Some(p) = &mut player {
                match p.tick(console) {
                    Ok(true) => {
                        finished = true;
                        app.profile.resume = None;
                        app.save();
                        open = app.order.step(1, true).map(|i| (i, 0, false));
                        if open.is_none() {
                            stop = true;
                            app.say("Fim da lista");
                        }
                    }
                    Err(e) => {
                        stop = true;
                        app.say(&e);
                    }
                    Ok(false) => {
                        if saved.elapsed() >= Duration::from_secs(15) {
                            app.checkpoint(p);
                            saved = Instant::now();
                        }
                    }
                }
            }
        }
        if stop || open.is_some() {
            if !finished {
                if let Some(p) = &player {
                    app.checkpoint(p);
                }
            }
            console.pause(true)?;
            console.clear()?;
            drop(player.take());
            dirty = true;
            if let Some(id) = app.playing.take() {
                if view == View::Player {
                    if let Some(i) = app.visible.iter().position(|v| *v == id) {
                        app.cursor = i;
                    }
                }
            }
        }
        if let Some((id, offset, paused)) = open {
            match Player::play(&app.files[id], offset, console) {
                Ok(mut p) => {
                    if paused {
                        p.toggle(console)?;
                    }
                    if show_player {
                        app.home.view = View::Player;
                    }
                    app.playing = Some(id);
                    app.track = Track::default();
                    let _ = request.send((id, app.files[id].clone()));
                    player = Some(p);
                    saved = Instant::now();
                }
                Err(e) => app.say(&e),
            }
        }
        if app.playing.is_none() && app.home.view == View::Player {
            app.home.view = View::Library;
        }
        if dirty
            || matches!(app.home.view, View::Player | View::Home)
                && player.as_ref().is_some_and(|p| !p.paused)
                && last.elapsed() >= Duration::from_millis(40)
        {
            ui.draw(&app, player.as_ref());
            console.draw(&ui.pixels)?;
            last = Instant::now();
            dirty = false;
        }
        thread::sleep(Duration::from_millis(if player.is_some() { 7 } else { 16 }));
    }
    Ok(())
}
fn smoke(sdl: &Console, ui: &mut Screen, files: &[PathBuf]) -> Result<(), String> {
    assert!(files.len() >= 2);
    let mut app = App::new(files.to_vec());
    app.home.focus = 0;
    app.activate();
    assert_eq!(app.visible, [0]);
    app.home.focus = 1;
    app.activate();
    assert_eq!(app.visible, [1]);
    app.browse(0, 0);
    app.home.view = View::Home;
    app.home.focus = 0;
    app.profile = Profile::default();
    app.cursor = 0;
    app.profile.toggle(&files[0], false);
    app.profile.toggle(&files[0], true);
    app.profile.toggle(&files[1], true);
    app.profile.resume = Some((files[0].clone(), 1));
    let scratch = std::env::temp_dir().join(format!("alpha-profile-{}.json", std::process::id()));
    app.profile.save(&scratch).map_err(|e| e.to_string())?;
    app.profile = Profile::read(&scratch).map_err(|e| e.to_string())?;
    fs::remove_file(scratch).map_err(|e| e.to_string())?;
    assert_eq!(app.start(true), Some((0, 1, false)));
    assert_eq!(app.start(false), Some((0, 0, false)));
    assert_eq!(app.profile.page(files, 1), [0]);
    assert_eq!(app.profile.page(files, 2), [0, 1]);
    app.profile.resume = None;
    ui.draw(&app, None);
    fs::write("home.rgb", &ui.pixels).unwrap();
    for (w, h) in [(720, 720), (1280, 720), (640, 480)] {
        sdl.check_size(w, h, &ui.pixels);
    }
    for view in [View::Settings, View::Help, View::Exit] {
        app.home.view = view;
        ui.draw(&app, None);
    }
    app.home.view = View::Library;
    ui.draw(&app, None);
    sdl.draw(&ui.pixels)?;
    fs::write("library.rgb", &ui.pixels).unwrap();
    for (i, file) in files.iter().enumerate() {
        let mut p = Player::play(file, 0, sdl)?;
        let start = Instant::now();
        let mut verified = false;
        while !p.tick(sdl)? {
            if start.elapsed() > Duration::from_secs(15) {
                return Err("timeout".into());
            }
            if p.ms >= 300 && !verified {
                assert!(p.peak > 0);
                if file.extension().unwrap() == "mp4" {
                    assert!(p.frame.is_some());
                }
                p.toggle(sdl)?;
                let pos = p.ms;
                thread::sleep(Duration::from_millis(100));
                p.tick(sdl)?;
                assert_eq!(pos, p.ms);
                p.toggle(sdl)?;
                app.playing = Some(i);
                app.order.pos = i;
                app.track = Track::load(file);
                if i == 0 {
                    assert!(app.track.art.is_some());
                    assert_eq!(app.track.title, "Horizonte");
                    assert_eq!(app.track.current(p.ms), Some(0));
                    assert_eq!(app.track.current(1500), Some(1));
                    let embedded = Track::load(Path::new("/tmp/embedded.mp3"));
                    assert!(embedded.art.is_some());
                }
                app.home.view = View::Player;
                ui.draw(&app, Some(&p));
                sdl.draw(&ui.pixels)?;
                fs::write(format!("player{i}.rgb"), &ui.pixels).unwrap();
                app.home.view = View::Home;
                app.home.focus = 9;
                ui.draw(&app, Some(&p));
                sdl.draw(&ui.pixels)?;
                fs::write(format!("mini{i}.rgb"), &ui.pixels).unwrap();
                app.activate();
                assert_eq!(app.home.view, View::Player);
                verified = true;
            }
            thread::sleep(Duration::from_millis(8));
        }
        assert!(verified && p.ms > 1000);
        eprintln!("OK {:?} {} ms", file, p.ms);
    }
    let mut seek = Player::play(&files[0], 1, sdl)?;
    let start = Instant::now();
    while seek.ms < 80 {
        assert!(!seek.tick(sdl)? && start.elapsed() < Duration::from_secs(5));
        thread::sleep(Duration::from_millis(10));
    }
    sdl.pause(true)?;
    sdl.clear()?;
    assert_eq!(sdl.pending()?, 0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn wrap() {
        assert_eq!(movement(0, -1, 3), 2);
        assert_eq!(movement(2, 1, 3), 0);
        assert_eq!(movement(0, 1, 0), 0);
    }
    #[test]
    fn buttons() {
        assert_eq!(button(5, true), 6);
        assert_eq!(button(6, true), 5);
        assert_eq!(button(7, true), 7);
        assert_eq!(button(5, false), 5);
    }
    #[test]
    fn scan_local() {
        let root = env::temp_dir().join(format!("kp-test-{}", std::process::id()));
        fs::create_dir(&root).unwrap();
        for name in ["é.MP3", "b.mp4", "a.txt"] {
            fs::write(root.join(name), b"").unwrap();
        }
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();
        assert_eq!(library(&[root.clone(), root.clone()]).len(), 2);
        fs::remove_dir_all(root).unwrap();
    }
}
