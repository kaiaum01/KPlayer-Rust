use crate::platform::Console;
use std::{
    io::Read,
    path::Path,
    process::{Child, Command, Stdio},
    sync::mpsc::{sync_channel, Receiver, TryRecvError},
    thread,
    time::{Duration, Instant},
};
const RATE: usize = 44100 * 4;
const FRAME: usize = 480 * 270 * 3;
struct Pipe {
    proc: Child,
    rx: Receiver<Vec<u8>>,
    reader: Option<thread::JoinHandle<()>>,
}
impl Pipe {
    fn open(file: &Path, video: bool, offset: u64) -> Result<Self, String> {
        let mut cmd = Command::new("./kp-ffmpeg");
        cmd.args([
            "-nostdin",
            "-loglevel",
            "error",
            "-threads",
            "2",
            "-ss",
            &offset.to_string(),
            "-protocol_whitelist",
            "file,pipe",
            "-i",
        ])
        .arg(file);
        if video {
            cmd.args(["-an","-vf","fps=20,scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2","-pix_fmt","rgb24","-f","rawvideo"]);
        } else {
            cmd.args(["-vn", "-ac", "2", "-ar", "44100", "-f", "s16le"]);
        }
        let mut proc = cmd
            .arg("pipe:1")
            .stdout(Stdio::piped())
            .stdin(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        let mut stdout = proc.stdout.take().unwrap();
        let (tx, rx) = sync_channel(3);
        let reader = thread::spawn(move || loop {
            let mut b = vec![0; if video { FRAME } else { 8192 }];
            let mut used = 0;
            while used < b.len() {
                match stdout.read(&mut b[used..]) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => used += n,
                }
            }
            if used == 0 || (video && used < FRAME) {
                break;
            }
            b.truncate(used);
            if tx.send(b).is_err() {
                break;
            }
        });
        Ok(Self {
            proc,
            rx,
            reader: Some(reader),
        })
    }
}
impl Drop for Pipe {
    fn drop(&mut self) {
        let _ = self.proc.kill();
        let _ = self.proc.wait();
        // Release a producer blocked on a full bounded queue before joining.
        self.rx = sync_channel(1).1;
        if let Some(t) = self.reader.take() {
            let _ = t.join();
        }
    }
}
pub struct Player {
    audio: Pipe,
    video: Option<Pipe>,
    written: usize,
    eof: bool,
    pub paused: bool,
    pub ms: u64,
    pub offset: u64,
    pub frame: Option<Vec<u8>>,
    count: u64,
    start: Instant,
    pub peak: u16,
}
impl Player {
    pub fn play(file: &Path, offset: u64, sdl: &Console) -> Result<Self, String> {
        sdl.pause(true)?;
        sdl.clear()?;
        let audio = Pipe::open(file, false, offset)?;
        let video = if file
            .extension()
            .is_some_and(|v| v.eq_ignore_ascii_case("mp4"))
        {
            Some(Pipe::open(file, true, offset)?)
        } else {
            None
        };
        sdl.pause(false)?;
        Ok(Self {
            audio,
            video,
            written: 0,
            eof: false,
            paused: false,
            ms: 0,
            offset,
            frame: None,
            count: 0,
            start: Instant::now(),
            peak: 0,
        })
    }
    pub fn toggle(&mut self, sdl: &Console) -> Result<(), String> {
        self.paused = !self.paused;
        if !self.paused {
            self.start = Instant::now();
        }
        sdl.pause(self.paused)
    }
    pub fn tick(&mut self, sdl: &Console) -> Result<bool, String> {
        if self.paused {
            return Ok(false);
        }
        while !self.eof && sdl.pending()? < RATE / 4 {
            match self.audio.rx.try_recv() {
                Ok(b) => {
                    self.peak = b
                        .chunks_exact(2)
                        .map(|p| i16::from_le_bytes([p[0], p[1]]).unsigned_abs())
                        .max()
                        .unwrap_or(0);
                    sdl.push(&b)?;
                    self.written += b.len();
                }
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => {
                    self.eof = true;
                    sdl.flush()?;
                }
            }
        }
        let pending = sdl.pending()?;
        self.ms = (self.written.saturating_sub(pending) as u64) * 1000 / RATE as u64;
        if let Some(v) = &self.video {
            for _ in 0..4 {
                if self.count * 50 > self.ms {
                    break;
                }
                match v.rx.try_recv() {
                    Ok(b) => {
                        self.frame = Some(b);
                        self.count += 1;
                    }
                    Err(TryRecvError::Empty) => break,
                    Err(TryRecvError::Disconnected) if self.frame.is_none() => {
                        return Err("Vídeo incompatível".into())
                    }
                    Err(_) => break,
                }
            }
        }
        if self.written == 0 && (self.eof || self.start.elapsed() > Duration::from_secs(12)) {
            return Err("Sem áudio. Confira o arquivo e o log.".into());
        }
        if self.eof && pending == 0 {
            if let Some(status) = self.audio.proc.try_wait().map_err(|e| e.to_string())? {
                if !status.success() {
                    return Err("Falha ao decodificar áudio".into());
                }
                return Ok(true);
            }
        }
        Ok(false)
    }
}
