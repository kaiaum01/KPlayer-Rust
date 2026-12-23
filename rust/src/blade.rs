use super::*;
use crate::home::View;
const TILES: [&str; 8] = [
    "Músicas",
    "Vídeos",
    "Favoritos",
    "Fila",
    "Biblioteca",
    "Retomar",
    "Opções",
    "Controles",
];
pub(super) fn banners() -> Vec<Vec<u8>> {
    ["day", "night", "music", "video"]
        .into_iter()
        .map(|name| {
            let mut pixels = image::open(format!("art/{name}.jpg"))
                .map(|im| {
                    im.resize_to_fill(366, 164, image::imageops::FilterType::Triangle)
                        .to_rgb8()
                        .into_raw()
                })
                .unwrap_or_else(|_| vec![36; 366 * 164 * 3]);
            for (i, px) in pixels.chunks_exact_mut(3).enumerate() {
                let x = i % 366;
                let y = i / 366;
                let light = (55 + x * 160 / 366 + ((164 - y) * 60 / 164)).min(230);
                for v in px {
                    *v = (*v as usize * light / 255) as u8;
                }
            }
            pixels
        })
        .collect()
}
impl Screen {
    fn icon(&mut self, i: usize, x: usize, y: usize, c: Color, bg: Color) {
        match i {
            0 => {
                self.disc(x + 5, y + 23, 5, c);
                self.disc(x + 21, y + 20, 5, c);
                self.bar(x + 8, y + 3, 3, 20, c);
                self.bar(x + 24, y, 3, 21, c);
                for n in 0..18 {
                    self.bar(x + 9 + n, y + 3 - n / 5, 1, 5, c);
                }
            }
            1 => {
                self.card(x, y + 2, 31, 24, c);
                self.card(x + 2, y + 4, 27, 20, bg);
                for n in 0..9 {
                    self.bar(x + 12 + n, y + 8 + n * 2 / 3, 1, 13 - 2 * (n * 2 / 3), c);
                }
            }
            2 => {
                self.disc(x + 8, y + 10, 8, c);
                self.disc(x + 21, y + 10, 8, c);
                for r in 0..15 {
                    self.bar(x + r, y + 12 + r, 30 - r * 2, 1, c);
                }
            }
            3 => {
                for n in 0..3 {
                    self.disc(x + 3, y + 5 + 9 * n, 2, c);
                    self.bar(x + 10, y + 4 + n * 9, 19, 3, c);
                }
            }
            4 => {
                self.bar(x + 1, y + 3, 13, 4, c);
                self.bar(x, y + 6, 30, 21, c);
                self.bar(x + 2, y + 9, 26, 16, bg);
            }
            5 => {
                self.disc(x + 14, y + 14, 14, c);
                self.disc(x + 14, y + 14, 11, bg);
                self.bar(x + 13, y + 6, 3, 10, c);
                self.bar(x + 14, y + 13, 8, 3, c);
            }
            6 => {
                for (n, k) in [7, 21, 12].into_iter().enumerate() {
                    self.bar(x, y + 4 + 9 * n, 30, 2, c);
                    self.disc(x + k, y + 5 + 9 * n, 4, c);
                    self.disc(x + k, y + 5 + 9 * n, 2, bg);
                }
            }
            _ => {
                self.card(x, y + 4, 32, 22, c);
                self.card(x + 2, y + 6, 28, 18, bg);
                self.bar(x + 5, y + 14, 10, 2, c);
                self.bar(x + 9, y + 10, 2, 10, c);
                self.disc(x + 21, y + 17, 2, c);
                self.disc(x + 25, y + 12, 2, c);
            }
        }
    }
    pub(super) fn blade(&mut self, a: &App, p: Option<&Player>) {
        let h = &a.home;
        let (ok, back) = if a.swap { ("A", "B") } else { ("B", "A") };
        let art = match h.slide {
            0 => usize::from(!(6..18).contains(&h.hour)),
            s => s + 1,
        };
        if h.focus == 8 {
            self.card(14, 58, 372, 170, GREEN);
        }
        let banner = &self.banners[art];
        for y in 0..164usize {
            let top = y.min(163 - y);
            let edge = if top < 10 {
                10 - ((100 - (10 - top) * (10 - top)) as f32).sqrt() as usize
            } else {
                0
            };
            let to = ((61 + y) * 640 + 17 + edge) * 3;
            let start = (366 * y + edge) * 3;
            let len = (366 - 2 * edge) * 3;
            self.pixels[to..to + len].copy_from_slice(&banner[start..start + len]);
        }
        let (title, sub) = match h.slide {
            0 => (h.morning, "Seu som. Sua tela."),
            1 => ("Sua música", "Organize a fila com Y"),
            _ => ("Sessão de vídeo", "Escolha um MP4 do cartão"),
        };
        self.text(34, 81, 13, "K PLAYER    /    RUST", 315, GREEN);
        self.text(32, 107, 29, title, 335, TEXT);
        self.text(33, 151, 17, sub, 338, TEXT);
        for i in 0..3 {
            self.bar(
                34 + 24 * i,
                201,
                18,
                4,
                if h.slide == i { GREEN } else { MUTED },
            );
        }
        if h.focus == 9 {
            self.card(392, 58, 234, 170, GREEN);
        }
        self.card(395, 61, 228, 164, PANEL);
        let resume = a
            .profile
            .resume
            .as_ref()
            .filter(|(path, _)| a.files.binary_search(path).is_ok());
        let path = a
            .playing
            .map(|i| &a.files[i])
            .or_else(|| resume.map(|x| &x.0));
        let label = if let Some(m) = p {
            if m.paused {
                "EM PAUSA"
            } else {
                "TOCANDO"
            }
        } else if resume.is_some() {
            "RETOMAR"
        } else {
            "MINIPLAYER"
        };
        let name = if p.is_some() && !a.track.title.is_empty() {
            a.track.title.clone()
        } else {
            path.and_then(|p| p.file_stem())
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_else(|| "Nada tocando".into())
        };
        let seconds = p
            .map(|m| m.ms / 1000 + m.offset)
            .unwrap_or_else(|| resume.map_or(0, |r| r.1));
        if let Some(frame) = p.and_then(|v| v.frame.as_ref()) {
            for y in 0..115 {
                for x in 0..204 {
                    let from = ((y * 270 / 115) * 480 + x * 480 / 204) * 3;
                    let to = ((70 + y) * 640 + x + 407) * 3;
                    self.pixels[to..to + 3].copy_from_slice(&frame[from..from + 3]);
                }
            }
            self.text(405, 190, 14, &name, 134, TEXT);
            self.text(
                544,
                190,
                14,
                &format!("{:02}:{:02}", seconds / 60, seconds % 60),
                71,
                GREEN,
            );
        } else {
            if let Some(art) = p.and(a.track.art.as_ref()) {
                for y in 0..65 {
                    for x in 0..65 {
                        let from = ((y * 208 / 65) * 208 + x * 208 / 65) * 3;
                        let to = ((79 + y) * 640 + 408 + x) * 3;
                        self.pixels[to..to + 3].copy_from_slice(&art[from..from + 3]);
                    }
                }
            } else {
                self.disc(441, 111, 33, BG);
                self.disc(441, 111, 25, [38, 46, 53]);
                self.disc(441, 111, 23, BG);
                self.disc(441, 111, 11, GREEN);
                self.disc(441, 111, 3, BG);
            }
            self.text(484, 83, 13, label, 130, GREEN);
            self.text(
                484,
                110,
                15,
                &format!("{:02}:{:02}", seconds / 60, seconds % 60),
                127,
                MUTED,
            );
            self.text(408, 152, 18, &name, 204, TEXT);
            self.text(
                408,
                187,
                14,
                if p.is_some() {
                    "START   Pausar / tocar"
                } else {
                    "Abrir com o direcional"
                },
                204,
                MUTED,
            );
        }
        let details = [
            if h.music == 1 {
                "1 faixa".into()
            } else {
                format!("{} faixas", h.music)
            },
            if h.movies == 1 {
                "1 vídeo".into()
            } else {
                format!("{} vídeos", h.movies)
            },
            if a.profile.favorites.len() == 1 {
                "1 salvo".into()
            } else {
                format!("{} salvos", a.profile.favorites.len())
            },
            format!("{} na fila", a.profile.queue.len()),
            "Todos os itens".into(),
            if p.is_some() {
                "Abrir player"
            } else {
                "Última faixa"
            }
            .into(),
            "Painel e botões".into(),
            "Ver atalhos".into(),
        ];
        for i in 0..8 {
            let x = 16 + (i % 4) * 154;
            let y = 238 + (i / 4) * 99;
            let sel = h.focus == i;
            let base = if sel { GREEN } else { PANEL };
            self.card(x, y, 146, 91, base);
            self.icon(i, x + 13, y + 10, if sel { BG } else { GREEN }, base);
            self.text(
                x + 12,
                y + 42,
                18,
                TILES[i],
                126,
                if sel { BG } else { TEXT },
            );
            self.text(
                x + 12,
                y + 66,
                13,
                &details[i],
                126,
                if sel { BG } else { MUTED },
            );
        }
        self.text(
            18,
            443,
            15,
            if !a.msg.is_empty() {
                &a.msg
            } else if p.is_some() {
                "START   Pausa       Y   Parar       L1 / R1   Trocar faixa"
            } else {
                "Direcional   Navegar       SELECT   Opções"
            },
            602,
            MUTED,
        );
        if h.view == View::Home {
            return;
        }
        self.card(53, 93, 534, 278, GREEN);
        self.card(55, 95, 530, 274, BG);
        let (title, lines) = match h.view {
            View::Exit => (
                "Sair do K Player?",
                vec![
                    "A reprodução será encerrada.".into(),
                    "A posição atual será salva no cartão.".into(),
                    format!("{ok}   Sair          {back}   Cancelar"),
                ],
            ),
            View::Settings => (
                "Opções",
                vec![
                    format!("{ok}   Inverter A/B       Confirmar com {ok}"),
                    format!(
                        "← →   Banner: {}",
                        if h.rotate {
                            "troca a cada 5 minutos"
                        } else {
                            "fixo"
                        }
                    ),
                    "Imagem e som   SDL3 • ARM64".into(),
                    format!("{back}   Voltar"),
                ],
            ),
            _ => (
                "Controles",
                vec![
                    format!("{ok}   Abrir        {back}   Voltar        START   Pausar"),
                    "X   Favoritar        Y   Editar fila na biblioteca".into(),
                    "↑   Aleatório        ↓   Repetir no player".into(),
                    "Y   Parar no início ou no player".into(),
                    format!("{back}   Voltar"),
                ],
            ),
        };
        self.text(83, 117, 24, title, 440, GREEN);
        for (i, s) in lines.iter().enumerate() {
            self.text(83, 169 + i * 36, 16, s, 474, TEXT);
        }
    }
}
