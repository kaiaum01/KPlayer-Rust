mod media;
mod platform;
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
    ui.draw(&[], 0, 0, None, "Lendo o cartão...", false);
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
    let mut swap = Path::new("swap-ab").exists();
    let mut selection = 0;
    let mut player: Option<Player> = None;
    let mut msg = String::new();
    let mut last = Instant::now() - Duration::from_secs(1);
    let mut dirty = true;
    loop {
        let key = button(console.input(), swap);
        let mut open = None;
        let mut stop = false;
        if key != 0 {
            dirty = true;
            msg.clear();
        }
        match key {
            11 => break,
            6 if player.is_none() => break,
            6 => stop = true,
            8 => {
                swap = !swap;
                let result = if swap {
                    fs::write("swap-ab", b"1")
                } else {
                    fs::remove_file("swap-ab")
                };
                if result.is_err() {
                    msg = "Inversão temporária".into();
                }
            }
            5 | 7 if !files.is_empty() => {
                if let Some(p) = &mut player {
                    p.toggle(&console)?;
                } else {
                    open = Some((0, false));
                }
            }
            3 | 4 if player.is_some() => {
                let p = player.as_ref().unwrap();
                let pos = p.offset + p.ms / 1000;
                open = Some((
                    if key == 3 {
                        pos.saturating_sub(10)
                    } else {
                        pos + 10
                    },
                    p.paused,
                ));
            }
            9 | 10 if player.is_some() => {
                selection = movement(selection, if key == 9 { -1 } else { 1 }, files.len());
                open = Some((0, false));
            }
            1 | 2 | 9 | 10 if player.is_none() && !files.is_empty() => {
                selection = match key {
                    9 => selection.saturating_sub(5),
                    10 => (selection + 5).min(files.len() - 1),
                    _ => movement(selection, if key == 1 { -1 } else { 1 }, files.len()),
                };
            }
            _ => {}
        }
        if !stop && open.is_none() {
            if let Some(p) = &mut player {
                match p.tick(&console) {
                    Ok(true) => {
                        stop = true;
                        msg = "Fim da reprodução".into();
                    }
                    Err(e) => {
                        stop = true;
                        msg = e;
                    }
                    _ => {}
                }
            }
        }
        if stop || open.is_some() {
            console.pause(true)?;
            console.clear()?;
            drop(player.take());
            dirty = true;
        }
        if let Some((offset, paused)) = open {
            match Player::play(&files[selection], offset, &console) {
                Ok(mut p) => {
                    if paused {
                        p.toggle(&console)?;
                    }
                    player = Some(p);
                }
                Err(e) => msg = e,
            }
        }
        if dirty
            || player.as_ref().is_some_and(|p| !p.paused)
                && last.elapsed() >= Duration::from_millis(40)
        {
            ui.draw(&files, selection, selection, player.as_ref(), &msg, swap);
            console.draw(&ui.pixels)?;
            dirty = false;
            last = Instant::now();
        }
        thread::sleep(Duration::from_millis(if player.is_some() { 7 } else { 16 }));
    }
    Ok(())
}
fn smoke(sdl: &Console, ui: &mut Screen, files: &[PathBuf]) -> Result<(), String> {
    assert!(files.len() >= 2);
    ui.draw(files, 0, 0, None, "", false);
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
                ui.draw(files, i, i, Some(&p), "", false);
                sdl.draw(&ui.pixels)?;
                fs::write(format!("player{i}.rgb"), &ui.pixels).unwrap();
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
