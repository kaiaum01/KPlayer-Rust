use super::App;
use crate::{media::Player, platform::FRAME};
use fontdue::{Font, FontSettings, Metrics};
use std::collections::HashMap;
type Color = [u8; 3];
const GREEN: Color = [40, 224, 139];
const TEXT: Color = [243, 247, 249];
const MUTED: Color = [158, 173, 181];
const PANEL: Color = [21, 27, 33];
const BG: Color = [7, 10, 14];
#[path = "blade.rs"]
mod blade;
use crate::home::View;
pub struct Screen {
    banners: Vec<Vec<u8>>,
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
            banners: blade::banners(),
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
    fn favorite(&mut self, x: usize, y: usize) {
        self.disc(x + 4, y + 4, 4, GREEN);
        self.disc(x + 12, y + 4, 4, GREEN);
        for row in 0..9 {
            self.bar(x + row, y + 5 + row, 17 - 2 * row, 1, GREEN);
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

    pub fn loading(&mut self) {
        self.bar(0, 0, 640, 480, BG);
        self.text(229, 183, 30, "K PLAYER", 240, GREEN);
        self.text(216, 237, 17, "Lendo o cartão...", 280, TEXT);
    }
    pub fn draw(&mut self, a: &App, player: Option<&Player>) {
        self.bar(0, 0, 640, 480, BG);
        self.disc(32, 25, 15, GREEN);
        self.text(25, 12, 18, "K", 19, BG);
        self.text(57, 10, 21, "K PLAYER", 140, TEXT);
        self.text(174, 15, 14, "RUST", 58, GREEN);
        self.text(227, 15, 14, "ALPHA 3", 97, MUTED);
        self.text(377, 15, 14, &a.home.status, 155, MUTED);
        self.text(556, 13, 16, &a.home.clock, 75, TEXT);
        self.bar(18, 49, 604, 1, [42, 50, 58]);
        if !matches!(a.home.view, View::Library | View::Player) {
            self.blade(a, player);
            return;
        }
        let player = player.filter(|_| a.home.view == View::Player);
        let name = |i: usize| a.files[i].file_stem().unwrap_or_default().to_string_lossy();
        let (ok, back) = if a.swap { ("A", "B") } else { ("B", "A") };
        if let (Some(p), Some(id)) = (player, a.playing) {
            let time = p.offset * 1000 + p.ms;
            let video = p.frame.is_some();
            if let Some(frame) = &p.frame {
                for (y, row) in frame.chunks_exact(480 * 3).enumerate() {
                    let i = ((56 + y) * 640 + 80) * 3;
                    self.pixels[i..i + row.len()].copy_from_slice(row);
                }
            } else {
                self.card(16, 65, 608, 207 + 16, PANEL);
                if let Some(art) = &a.track.art {
                    for (y, row) in art.chunks_exact(208 * 3).enumerate() {
                        let d = y.min(207 - y);
                        let edge = if d < 10 {
                            10 - ((100 - (10 - d) * (10 - d)) as f32).sqrt() as usize
                        } else {
                            0
                        };
                        let i = ((72 + y) * 640 + 24 + edge) * 3;
                        self.pixels[i..i + row.len() - 6 * edge]
                            .copy_from_slice(&row[3 * edge..row.len() - 3 * edge]);
                    }
                } else {
                    for r in (36..100).rev().step_by(5) {
                        self.disc(128, 175, r, [44, 53, 59]);
                        self.disc(128, 175, r - 1, BG);
                    }
                    self.disc(128, 175, 33, GREEN);
                    self.text(117, 153, 31, "K", 38, BG);
                }
                self.text(
                    249,
                    80,
                    13,
                    if p.paused {
                        "EM PAUSA"
                    } else {
                        "TOCANDO AGORA"
                    },
                    184,
                    GREEN,
                );
                if a.profile.favorites.contains(&a.files[id]) {
                    self.favorite(514, 81);
                    self.text(537, 79, 14, "Favorita", 78, GREEN);
                }
                let title = name(id);
                self.text(
                    249,
                    106,
                    23,
                    if a.track.title.is_empty() {
                        &title
                    } else {
                        &a.track.title
                    },
                    357,
                    TEXT,
                );
                self.text(
                    249,
                    139,
                    16,
                    if a.track.artist.is_empty() {
                        "Áudio local"
                    } else {
                        &a.track.artist
                    },
                    357,
                    MUTED,
                );
                self.bar(249, 171, 352, 1, [51, 61, 70]);
                let current = a.track.current(time);
                if a.track.lyrics.is_empty() {
                    self.text(249, 193, 16, "Letras sincronizadas", 349, TEXT);
                    self.text(249, 222, 14, "Use um .lrc com o nome da faixa.", 354, MUTED);
                } else {
                    if let Some(i) = current {
                        self.text(249, 191, 18, &a.track.lyrics[i].1, 359, GREEN);
                    }
                    if let Some((_, line)) = a.track.lyrics.get(current.map_or(0, |i| i + 1)) {
                        self.text(249, 226, 15, line, 359, MUTED);
                    }
                }
                let n = if p.paused {
                    0.0
                } else {
                    (p.peak as f32 / 32768.).sqrt() * 46.0
                };
                for i in 0..46 {
                    self.bar(
                        249 + i * 7,
                        263,
                        5,
                        5,
                        if (i as f32) < n { GREEN } else { [52, 64, 72] },
                    );
                }
                self.text(20, 296, 13, "A SEGUIR", 96, MUTED);
                let next = if a.order.repeat == 1 {
                    Some(id)
                } else {
                    a.order
                        .items
                        .get(a.order.pos + 1)
                        .copied()
                        .or_else(|| (a.order.repeat == 2).then(|| a.order.items[0]))
                };
                self.text(
                    117,
                    293,
                    16,
                    &next.map_or_else(|| "Fim da lista".into(), |i| name(i).into_owned()),
                    500,
                    TEXT,
                );
            }
            let sec = time / 1000;
            self.text(
                19,
                337,
                22,
                &format!("{:02}:{:02}", sec / 60, sec % 60),
                112,
                GREEN,
            );
            self.text(
                150,
                342,
                15,
                &format!("{} / {}", a.order.pos + 1, a.order.items.len()),
                117,
                TEXT,
            );
            self.text(
                275,
                342,
                14,
                if a.order.mixed {
                    "↑ Aleatório"
                } else {
                    "↑ Em ordem"
                },
                149,
                if a.order.mixed { GREEN } else { MUTED },
            );
            self.text(
                421,
                342,
                14,
                ["↓ Repetir: não", "↓ Repetir: faixa", "↓ Repetir: lista"][a.order.repeat as usize],
                196,
                if a.order.repeat > 0 { GREEN } else { MUTED },
            );
            self.text(
                20,
                389,
                16,
                if !a.msg.is_empty() {
                    &a.msg
                } else if video && p.paused {
                    "Pausado"
                } else {
                    "← →  10 s         L1 / R1  Trocar faixa          X  Favoritar"
                },
                604,
                TEXT,
            );
            self.text(
                20,
                443,
                16,
                &format!(
                    "{ok}  {}        {back}  Início        Y  Parar",
                    if p.paused { "Retomar" } else { "Pausar" }
                ),
                610,
                MUTED,
            );
        } else {
            for (i, label) in [
                ["Biblioteca", "Músicas", "Vídeos"][a.scope],
                "Favoritos",
                "Fila",
            ]
            .iter()
            .enumerate()
            {
                let x = 18 + i * 138;
                let sel = i == a.tab;
                self.card(x, 65, 127, 38, if sel { GREEN } else { PANEL });
                self.text(x + 14, 73, 16, label, 109, if sel { BG } else { TEXT });
            }
            self.text(
                460,
                74,
                14,
                &format!(
                    "←  →    {} {}",
                    a.visible.len(),
                    if a.visible.len() == 1 {
                        "item"
                    } else {
                        "itens"
                    }
                ),
                158,
                MUTED,
            );
            for (row, &id) in a.visible.iter().skip(a.cursor / 5 * 5).take(5).enumerate() {
                let y = 117 + row * 51;
                let active = row == a.cursor % 5;
                let path = &a.files[id];
                self.card(18, y, 604, 45, if active { [27, 68, 54] } else { PANEL });
                if active {
                    self.bar(22, y + 9, 4, 27, GREEN);
                }
                self.text(
                    36,
                    y + 12,
                    14,
                    &format!("{:02}", a.cursor / 5 * 5 + row + 1),
                    49,
                    MUTED,
                );
                self.text(
                    86,
                    y + 9,
                    18,
                    &name(id),
                    371,
                    if active { GREEN } else { TEXT },
                );
                if a.profile.favorites.contains(path) {
                    self.favorite(468, y + 16);
                }
                if a.profile.queue.contains(path) {
                    self.text(500, y + 12, 14, "Fila", 42, MUTED);
                }
                self.text(
                    560,
                    y + 12,
                    14,
                    &path
                        .extension()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .to_uppercase(),
                    55,
                    GREEN,
                );
            }
            if a.visible.is_empty() {
                self.text(
                    26,
                    186,
                    21,
                    ["Sem arquivos", "Sem favoritos", "Fila vazia"][a.tab],
                    560,
                    TEXT,
                );
                self.text(
                    26,
                    227,
                    16,
                    [
                        "Copie MP3 ou MP4 para kplayer-rust/midias e reabra.",
                        "Na biblioteca, pressione X para favoritar.",
                        "Na biblioteca, pressione Y para adicionar uma faixa.",
                    ][a.tab],
                    585,
                    MUTED,
                );
            }
            let resume =
                a.profile.resume.as_ref().filter(|(file, t)| {
                    *t > 0 && a.selection().is_some_and(|i| *file == a.files[i])
                });
            let detail = if !a.msg.is_empty() {
                a.msg.clone()
            } else if let Some((_, t)) = resume {
                format!("START   Retomar em {:02}:{:02}", t / 60, t % 60)
            } else {
                "L1 / R1   Mudar página        SELECT   Inverter A/B".into()
            };
            self.text(
                21,
                389,
                15,
                &detail,
                602,
                if resume.is_some() { GREEN } else { MUTED },
            );
            self.text(
                20,
                441,
                16,
                &format!(
                    "{ok}  Tocar      {back}  Início      X  Favoritar      Y  {} fila",
                    if a.tab == 2 { "Tirar da" } else { "Editar" }
                ),
                610,
                TEXT,
            );
        }
        self.bar(18, 427, 604, 1, [42, 50, 58]);
    }
}
