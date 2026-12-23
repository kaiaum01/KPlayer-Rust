use crate::{media::Player, platform::FRAME};
use fontdue::{Font, FontSettings, Metrics};
use std::{collections::HashMap, path::PathBuf};
type Color = [u8; 3];
const GREEN: Color = [40, 224, 139];
const TEXT: Color = [243, 247, 249];
const MUTED: Color = [158, 173, 181];
const PANEL: Color = [21, 27, 33];
const BG: Color = [7, 10, 14];
pub struct Screen {
    pub pixels: Vec<u8>,
    font: Font,
    cache: HashMap<(char, u8), (Metrics, Vec<u8>)>,
}
impl Screen {
    pub fn new() -> Result<Self, String> {
        let font = Font::from_bytes(
            std::fs::read("Interface.ttf").map_err(|e| e.to_string())?,
            FontSettings::default(),
        )
        .map_err(str::to_owned)?;
        Ok(Self {
            pixels: vec![0; FRAME],
            font,
            cache: HashMap::new(),
        })
    }
    fn bar(&mut self, x: usize, y: usize, w: usize, h: usize, c: Color) {
        for row in y..(y + h).min(480) {
            for px in self.pixels[(row * 640 + x) * 3..(row * 640 + (x + w).min(640)) * 3]
                .chunks_exact_mut(3)
            {
                px.copy_from_slice(&c);
            }
        }
    }
    fn card(&mut self, x: usize, y: usize, w: usize, h: usize, c: Color) {
        self.bar(x, y + 8, w, h - 16, c);
        for (i, d) in [6, 4, 3, 2, 1, 1, 0, 0].into_iter().enumerate() {
            self.bar(x + d, y + i, w - 2 * d, 1, c);
            self.bar(x + d, y + h - i - 1, w - 2 * d, 1, c);
        }
    }
    fn disc(&mut self, x: usize, y: usize, r: usize, c: Color) {
        for d in 0..=r {
            let w = ((r * r - d * d) as f32).sqrt() as usize;
            self.bar(x - w, y + d, w * 2 + 1, 1, c);
            self.bar(x - w, y - d, w * 2 + 1, 1, c);
        }
    }
    fn text(&mut self, mut x: usize, y: usize, size: u8, s: &str, limit: usize, c: Color) {
        let end = (x + limit).min(640);
        if self.cache.len() > 1600 {
            self.cache.clear();
        }
        for ch in s.chars().take(100).filter(|c| !c.is_control()) {
            let (m, a) = self
                .cache
                .entry((ch, size))
                .or_insert_with(|| self.font.rasterize(ch, size as f32));
            if x + m.width > end {
                break;
            }
            for row in 0..m.height {
                let by = y as i32 + size as i32 - m.height as i32 - m.ymin + row as i32;
                if !(0..480).contains(&by) {
                    continue;
                }
                for col in 0..m.width {
                    let bx = x as i32 + m.xmin + col as i32;
                    if bx < 0 || bx >= end as i32 {
                        continue;
                    }
                    let alpha = a[row * m.width + col] as u16;
                    let i = (by as usize * 640 + bx as usize) * 3;
                    for (dst, src) in self.pixels[i..i + 3].iter_mut().zip(c) {
                        *dst = (((*dst as u16) * (255 - alpha) + src as u16 * alpha) / 255) as u8;
                    }
                }
            }
            x += m.advance_width.round() as usize;
        }
    }
    pub fn draw(
        &mut self,
        files: &[PathBuf],
        sel: usize,
        playing: usize,
        player: Option<&Player>,
        msg: &str,
        swap: bool,
    ) {
        self.bar(0, 0, 640, 480, BG);
        self.disc(32, 28, 15, GREEN);
        self.text(25, 15, 18, "K", 19, BG);
        self.text(58, 13, 21, "K PLAYER", 160, TEXT);
        self.text(173, 18, 14, "RUST", 60, GREEN);
        self.text(461, 17, 14, "4.0.0   /   ALPHA 1", 167, MUTED);
        self.bar(18, 54, 604, 1, [42, 50, 58]);
        let name = |i: usize| files[i].file_stem().unwrap_or_default().to_string_lossy();
        if let Some(p) = player {
            self.card(16, 68, 608, 274, PANEL);
            if let Some(frame) = &p.frame {
                for (y, row) in frame.chunks_exact(480 * 3).enumerate() {
                    let i = ((70 + y) * 640 + 80) * 3;
                    self.pixels[i..i + row.len()].copy_from_slice(row);
                }
            } else {
                self.disc(156, 204, 110, [7, 10, 14]);
                for i in (45..107).rev().step_by(6) {
                    self.disc(156, 204, i, [42, 49, 58]);
                    self.disc(156, 204, i - 1, [9, 13, 18]);
                }
                self.disc(156, 204, 37, GREEN);
                self.text(143, 177, 37, "K", 40, BG);
                self.text(
                    296,
                    108,
                    14,
                    if p.paused {
                        "EM PAUSA"
                    } else {
                        "TOCANDO AGORA"
                    },
                    282,
                    GREEN,
                );
                self.text(296, 142, 24, &name(playing), 309, TEXT);
                self.text(
                    296,
                    186,
                    16,
                    &format!("Faixa {} de {}", playing + 1, files.len()),
                    290,
                    MUTED,
                );
                let level = if p.paused { 0 } else { p.peak as usize };
                for i in 0..28 {
                    let h = 4 + level * 48 / 32768;
                    self.bar(
                        296 + i * 10,
                        280,
                        7,
                        if i * 32768 / 28 < level { h / 3 + 3 } else { 3 },
                        if i * 32768 / 28 < level { GREEN } else { MUTED },
                    );
                }
                self.text(296, 245, 13, "NÍVEL DE ÁUDIO", 270, MUTED);
            }
            let t = p.offset + p.ms / 1000;
            self.text(
                20,
                355,
                21,
                &format!("{:02}:{:02}", t / 60, t % 60),
                104,
                GREEN,
            );
            self.text(
                125,
                356,
                19,
                if p.paused {
                    "Pausado"
                } else {
                    "Em reprodução"
                },
                260,
                TEXT,
            );
            self.text(400, 360, 14, "L1 / R1   Trocar faixa", 215, MUTED);
            self.text(
                21,
                395,
                15,
                "←  →   10 segundos       START   Pausa / retoma",
                600,
                MUTED,
            );
        } else {
            self.text(20, 69, 24, "Biblioteca", 320, TEXT);
            self.text(
                468,
                77,
                15,
                &format!("{} arquivos", files.len()),
                150,
                GREEN,
            );
            if files.is_empty() {
                self.card(18, 126, 604, 184, PANEL);
                self.text(40, 153, 20, "Adicione uma música ou vídeo", 540, TEXT);
                self.text(
                    40,
                    200,
                    16,
                    "Copie MP3 ou MP4 para a pasta kplayer-rust/midias",
                    555,
                    MUTED,
                );
                self.text(40, 239, 16, "e abra o K Player Rust novamente.", 550, MUTED);
            }
            for (row, i) in (sel / 5 * 5..files.len()).take(5).enumerate() {
                let y = 114 + row * 55;
                let active = i == sel;
                self.card(18, y, 604, 49, if active { GREEN } else { PANEL });
                self.text(
                    32,
                    y + 13,
                    15,
                    &format!("{:02}", i + 1),
                    47,
                    if active { BG } else { MUTED },
                );
                self.text(
                    87,
                    y + 11,
                    18,
                    &name(i),
                    453,
                    if active { BG } else { TEXT },
                );
                self.text(
                    560,
                    y + 14,
                    14,
                    &files[i]
                        .extension()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_uppercase(),
                    56,
                    if active { BG } else { GREEN },
                );
            }
            self.text(
                21,
                397,
                15,
                if msg.is_empty() {
                    "↑ ↓   Selecionar       L1 / R1   Mudar página"
                } else {
                    msg
                },
                600,
                if msg.is_empty() {
                    MUTED
                } else {
                    [255, 191, 99]
                },
            );
        }
        self.bar(18, 429, 604, 1, [42, 50, 58]);
        let (yes, no) = if swap { ("A", "B") } else { ("B", "A") };
        self.text(
            21,
            445,
            16,
            &format!(
                "{}   {}       {}   {}       SELECT   Inverter A/B",
                yes,
                if player.is_some() { "Pausa" } else { "Tocar" },
                no,
                if player.is_some() { "Voltar" } else { "Sair" }
            ),
            608,
            TEXT,
        );
    }
}
