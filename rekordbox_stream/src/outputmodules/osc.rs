use std::net::UdpSocket;

use rosc::{encoder::encode, OscMessage, OscPacket};

use crate::{
    beatkeeper::{ColorWaveform, PhraseEntry, SongStructureInfo, TrackInfo},
    config::Config,
    log::ScopedLogger,
};

use super::{ModuleCreateOutput, OutputModule};

struct MessageToggles {
    beat: bool,
    beat_div_1: bool,
    beat_div_2: bool,
    beat_div_4: bool,
    beat_master: bool,
    beat_master_div_1: bool,
    beat_master_div_2: bool,
    beat_master_div_4: bool,
    time: bool,
    time_master: bool,
    phrase: bool,
    phrase_master: bool,
}

impl MessageToggles {
    fn new(conf: &Config, _logger: ScopedLogger) -> Self {
        MessageToggles {
            beat: conf.get_or_default("msg.beat", false),
            beat_div_1: conf.get_or_default("msg.beat.div_1", false),
            beat_div_2: conf.get_or_default("msg.beat.div_2", false),
            beat_div_4: conf.get_or_default("msg.beat.div_4", false),
            beat_master: conf.get_or_default("msg.beat_master", true),
            beat_master_div_1: conf.get_or_default("msg.beat_master.div_1", false),
            beat_master_div_2: conf.get_or_default("msg.beat_master.div_2", false),
            beat_master_div_4: conf.get_or_default("msg.beat_master.div_4", false),
            time: conf.get_or_default("msg.time", false),
            time_master: conf.get_or_default("msg.time_master", true),
            phrase: conf.get_or_default("msg.phrase", true),
            phrase_master: conf.get_or_default("msg.phrase_master", true),
        }
    }
}

/// Cached phrase state
#[derive(Clone, Default)]
struct CachedPhraseState {
    index: Option<i32>,
    label: Option<String>,
    next_label: Option<String>,
    next_beats: Option<i32>,
}

fn same_track_identity(a: &TrackInfo, b: &TrackInfo) -> bool {
    a.title == b.title && a.artist == b.artist
}

/// Cached state for periodic resends to late-connecting clients
#[derive(Default)]
struct CachedState {
    beat_index: [Option<i32>; 4],
    master_beat_index: Option<i32>,
    master_deck_index: Option<i32>,
    bpm: [Option<f32>; 4],
    original_bpm: [Option<f32>; 4],
    master_bpm: Option<f32>,
    master_original_bpm: Option<f32>,
    track_info: [Option<TrackInfo>; 4],
    master_track_info: Option<TrackInfo>,
    waveform_json: [Option<String>; 4],
    duration: [Option<f32>; 4],
    phrase: [CachedPhraseState; 4],
    master_phrase: CachedPhraseState,
    analysis_track_info: [Option<TrackInfo>; 4],
    master_analysis_track_info: Option<TrackInfo>,
    song_structure: [Option<SongStructureInfo>; 4],
    song_structure_json: [Option<String>; 4],
    song_structure_mood: [Option<String>; 4],
    master_song_structure: Option<SongStructureInfo>,
    master_song_structure_json: Option<String>,
    master_song_structure_mood: Option<String>,
    beatgrid_first_beat_number: [Option<i32>; 4],
    master_beatgrid_first_beat_number: Option<i32>,
}

pub struct Osc {
    socket: UdpSocket,
    info_sent: bool,
    logger: ScopedLogger,
    message_toggles: MessageToggles,
    send_period: i32,
    send_period_counter: i32,
    waveform_max_points: usize,
    cached_state: CachedState,
    resend_counter: i32,
    resend_every_nth_slow: i32,
    compat_legacy_paths: bool,
}

impl Osc {
    fn compute_next_phrase_state(
        structure: Option<&SongStructureInfo>,
        beat_index: Option<i32>,
    ) -> Option<(String, i32)> {
        let structure = structure?;
        let beat_index = beat_index?;
        let next_phrase = structure
            .phrases
            .iter()
            .find(|phrase| i32::from(phrase.start_beat) > beat_index)?;
        Some((
            next_phrase.label.as_str().to_string(),
            i32::from(next_phrase.start_beat) - beat_index,
        ))
    }

    fn refresh_next_phrase_for_deck(&mut self, deck: usize) {
        if deck >= 4 {
            return;
        }

        let next_state = Self::compute_next_phrase_state(
            self.cached_state.song_structure[deck].as_ref(),
            self.cached_state.beat_index[deck],
        );
        self.cached_state.phrase[deck].next_label =
            next_state.as_ref().map(|(label, _)| label.clone());
        self.cached_state.phrase[deck].next_beats = next_state.as_ref().map(|(_, beats)| *beats);
        let next_label = self.cached_state.phrase[deck]
            .next_label
            .clone()
            .unwrap_or_default();
        let next_beats = self.cached_state.phrase[deck].next_beats.unwrap_or(-1) as f32;
        self.send_string(&format!("/phrase/{deck}/next"), &next_label);
        self.send_float(&format!("/phrase/{deck}/countin"), next_beats);
    }

    fn refresh_next_phrase_for_master(&mut self) {
        let next_state = Self::compute_next_phrase_state(
            self.cached_state.master_song_structure.as_ref(),
            self.cached_state.master_beat_index,
        );
        self.cached_state.master_phrase.next_label =
            next_state.as_ref().map(|(label, _)| label.clone());
        self.cached_state.master_phrase.next_beats = next_state.as_ref().map(|(_, beats)| *beats);
        let next_label = self
            .cached_state
            .master_phrase
            .next_label
            .clone()
            .unwrap_or_default();
        let next_beats = self.cached_state.master_phrase.next_beats.unwrap_or(-1) as f32;
        self.send_string("/phrase/master/next", &next_label);
        self.send_float("/phrase/master/countin", next_beats);
    }

    fn send_float(&mut self, addr: &str, value: f32) {
        let msg = OscPacket::Message(OscMessage {
            addr: addr.to_string(),
            args: vec![rosc::OscType::Float(value)],
        });
        self.send(msg);
    }

    fn send_string(&mut self, addr: &str, value: &str) {
        let msg = OscPacket::Message(OscMessage {
            addr: addr.to_string(),
            args: vec![rosc::OscType::String(value.to_string())],
        });
        self.send(msg);
    }

    fn send_int(&mut self, addr: &str, value: i32) {
        let msg = OscPacket::Message(OscMessage {
            addr: addr.to_string(),
            args: vec![rosc::OscType::Int(value)],
        });
        self.send(msg);
    }

    fn send(&mut self, msg: OscPacket) {
        let packet = match encode(&msg) {
            Ok(packet) => packet,
            Err(e) => {
                self.logger
                    .err(&format!("Failed to encode OSC message: {e}"));
                return;
            }
        };
        if let Err(e) = self.socket.send(&packet) {
            self.logger.err(&format!("Failed to send OSC message: {e}"));
        };
    }
}

impl Osc {
    pub fn create(conf: Config, logger: ScopedLogger) -> ModuleCreateOutput {
        let socket =
            match UdpSocket::bind(conf.get_or_default("source", "127.0.0.1:8888".to_string())) {
                Ok(socket) => socket,
                Err(e) => {
                    logger.err(&format!("Failed to open source socket: {e}"));
                    return Err(());
                }
            };

        if let Err(e) =
            socket.connect(conf.get_or_default("destination", "127.0.0.1:9999".to_string()))
        {
            logger.err(&format!("Failed to open connection to receiver: {e}"));
            return Err(());
        }

        Ok(Box::new(Osc {
            socket,
            info_sent: false,
            logger: logger.clone(),
            message_toggles: MessageToggles::new(&conf, logger),
            send_period: conf.get_or_default("send_every_nth", 2),
            send_period_counter: 0,
            waveform_max_points: conf.get_or_default("waveform_max_points", 1000),
            cached_state: CachedState::default(),
            resend_counter: 0,
            // Resend cached state every N slow_update cycles (default 60 = ~5 seconds at 120Hz/10)
            resend_every_nth_slow: conf.get_or_default("resend_every_nth_slow", 60),
            compat_legacy_paths: conf.get_or_default("compat_legacy_paths", true),
        }))
    }
}

impl OutputModule for Osc {
    fn master_deck_changed(&mut self, deck: usize) {
        let deck_index = deck as i32;
        self.cached_state.master_deck_index = Some(deck_index);
        self.send_int("/master/deck_index", deck_index);
    }

    fn pre_update(&mut self) {
        self.send_period_counter = (self.send_period_counter + 1) % self.send_period;
    }

    fn bpm_changed(&mut self, bpm: f32, deck: usize) {
        if deck < 4 {
            self.cached_state.bpm[deck] = Some(bpm);
        }
        self.send_float(&format!("/bpm/{deck}"), bpm);
        if self.compat_legacy_paths {
            self.send_float(&format!("/bpm/{deck}/current"), bpm);
        }
    }

    fn bpm_changed_master(&mut self, bpm: f32) {
        self.cached_state.master_bpm = Some(bpm);
        self.send_float("/bpm/master/current", bpm);
    }

    fn original_bpm_changed(&mut self, bpm: f32, deck: usize) {
        if deck < 4 {
            self.cached_state.original_bpm[deck] = Some(bpm);
        }
        self.send_float(&format!("/bpm/{deck}/original"), bpm);
    }

    fn original_bpm_changed_master(&mut self, bpm: f32) {
        self.cached_state.master_original_bpm = Some(bpm);
        self.send_float("/bpm/master/original", bpm);
    }

    fn beat_update_master(&mut self, beat: f32) {
        if self.send_period_counter != 0 {
            return;
        }
        if self.message_toggles.beat_master {
            self.send_float("/beat/master", beat);
        }
        if self.message_toggles.beat_master_div_1 {
            self.send_float("/beat/master/div1", beat % 1.);
        }
        if self.message_toggles.beat_master_div_2 {
            self.send_float("/beat/master/div2", (beat % 2.) / 2.);
        }
        if self.message_toggles.beat_master_div_4 {
            self.send_float("/beat/master/div4", (beat % 4.) / 4.);
        }
    }

    fn beat_index_update(&mut self, beat_idx: usize, deck: usize) {
        if deck < 4 {
            let beat_index = beat_idx.saturating_add(1) as i32;
            self.cached_state.beat_index[deck] = Some(beat_index);
            self.send_int(&format!("/beat/{deck}/index"), beat_index);
            self.refresh_next_phrase_for_deck(deck);
        }
    }

    fn beat_index_update_master(&mut self, beat_idx: usize) {
        let beat_index = beat_idx.saturating_add(1) as i32;
        self.cached_state.master_beat_index = Some(beat_index);
        self.send_int("/beat/master/index", beat_index);
        self.refresh_next_phrase_for_master();
    }

    fn time_update_master(&mut self, time: f32) {
        if self.send_period_counter != 0 {
            return;
        }
        if self.message_toggles.time_master {
            self.send_float("/time/master", time);
        }
    }

    fn beat_update(&mut self, beat: f32, deck: usize) {
        if self.send_period_counter != 0 {
            return;
        }
        if self.message_toggles.beat {
            self.send_float(&format!("/beat/{deck}"), beat);
        }
        if self.message_toggles.beat_div_1 {
            self.send_float(&format!("/beat/{deck}/div1"), beat % 1.);
        }
        if self.message_toggles.beat_div_2 {
            self.send_float(&format!("/beat/{deck}/div2"), (beat % 2.) / 2.);
        }
        if self.message_toggles.beat_div_4 {
            self.send_float(&format!("/beat/{deck}/div4"), (beat % 4.) / 4.);
        }
    }

    fn time_update(&mut self, time: f32, deck: usize) {
        if self.send_period_counter != 0 {
            return;
        }
        if self.message_toggles.time {
            self.send_float(&format!("/time/{deck}"), time);
        }
    }

    fn track_changed(&mut self, track: &TrackInfo, deck: usize) {
        let mut should_clear_phrase_context = track.is_empty();
        if deck < 4 {
            // Only clear phrase/song-structure when the track identity actually changes.
            // Metadata fields can update incrementally during load, and should not wipe analysis.
            let previous_track = self.cached_state.track_info[deck].clone();
            let identity_changed = match previous_track {
                Some(prev) => prev.title != track.title || prev.artist != track.artist,
                None => !track.is_empty(),
            };
            let cached_analysis_matches_track = self.cached_state.analysis_track_info[deck]
                .as_ref()
                .map(|analysis_track| same_track_identity(analysis_track, track))
                .unwrap_or(false);
            should_clear_phrase_context |= identity_changed && !cached_analysis_matches_track;

            if should_clear_phrase_context {
                self.cached_state.phrase[deck] = CachedPhraseState::default();
                self.cached_state.analysis_track_info[deck] = None;
                self.cached_state.song_structure[deck] = None;
                self.cached_state.song_structure_json[deck] = None;
                self.cached_state.song_structure_mood[deck] = None;
            }

            if track.is_empty() {
                // Clear all cache when track is ejected
                self.cached_state.track_info[deck] = None;
                self.cached_state.waveform_json[deck] = None;
                self.cached_state.duration[deck] = None;
                self.cached_state.bpm[deck] = None;
                self.cached_state.original_bpm[deck] = None;
            } else {
                self.cached_state.track_info[deck] = Some(track.clone());
            }
        }

        if should_clear_phrase_context {
            // Proactively clear phrase/song-structure outputs for this deck.
            self.send_string(&format!("/song_structure/{deck}/json"), "{}");
            self.send_string(&format!("/song_structure/{deck}/mood"), "");
            self.send_string(&format!("/phrase/{deck}/label"), "");
            self.send_int(&format!("/phrase/{deck}/index"), -1);
            self.send_string(&format!("/phrase/{deck}/next"), "");
            self.send_float(&format!("/phrase/{deck}/countin"), -1.0);
            if self.compat_legacy_paths {
                self.send_string(&format!("/phrase/{deck}/current"), "");
            }
        }

        // Always send the update (even empty) so frontend can clear its state
        self.send_string(&format!("/track/{deck}/title"), &track.title);
        self.send_string(&format!("/track/{deck}/artist"), &track.artist);
        self.send_string(&format!("/track/{deck}/album"), &track.album);
    }

    fn track_changed_master(&mut self, track: &TrackInfo) {
        let mut should_clear_phrase_context = track.is_empty();
        let identity_changed = match self.cached_state.master_track_info.clone() {
            Some(prev) => prev.title != track.title || prev.artist != track.artist,
            None => !track.is_empty(),
        };
        let cached_analysis_matches_track = self
            .cached_state
            .master_analysis_track_info
            .as_ref()
            .map(|analysis_track| same_track_identity(analysis_track, track))
            .unwrap_or(false);
        should_clear_phrase_context |= identity_changed && !cached_analysis_matches_track;

        if should_clear_phrase_context {
            // Any master track swap invalidates cached master phrase/song-structure state.
            self.cached_state.master_phrase = CachedPhraseState::default();
            self.cached_state.master_analysis_track_info = None;
            self.cached_state.master_song_structure = None;
            self.cached_state.master_song_structure_json = None;
            self.cached_state.master_song_structure_mood = None;
        }

        if track.is_empty() {
            // Clear all cache when track is ejected
            self.cached_state.master_track_info = None;
            self.cached_state.master_bpm = None;
            self.cached_state.master_original_bpm = None;
        } else {
            self.cached_state.master_track_info = Some(track.clone());
        }

        if should_clear_phrase_context {
            // Proactively clear master phrase/song-structure outputs.
            self.logger.info(&format!(
                "OSC: clearing master song structure (title='{}', artist='{}', identity_changed={}, cached_analysis_matches_track={})",
                track.title, track.artist, identity_changed, cached_analysis_matches_track
            ));
            self.send_string("/song_structure/master/json", "{}");
            self.send_string("/song_structure/master/mood", "");
            self.send_string("/phrase/master/label", "");
            self.send_int("/phrase/master/index", -1);
            self.send_string("/phrase/master/next", "");
            self.send_float("/phrase/master/countin", -1.0);
            if self.compat_legacy_paths {
                self.send_string("/phrase/master/current", "");
            }
        }

        // Always send the update (even empty) so frontend can clear its state
        self.send_string("/track/master/title", &track.title);
        self.send_string("/track/master/artist", &track.artist);
        self.send_string("/track/master/album", &track.album);
    }

    fn waveform_changed(&mut self, waveform: &ColorWaveform, deck: usize) {
        let max_points = self.waveform_max_points.max(1);
        let len = waveform.red.len();
        let (red, green, blue, height) = if len > max_points {
            let mut red = Vec::with_capacity(max_points);
            let mut green = Vec::with_capacity(max_points);
            let mut blue = Vec::with_capacity(max_points);
            let mut height = Vec::with_capacity(max_points);
            let step = (len as f32 / max_points as f32).max(1.0);
            let mut pos = 0.0;
            while (pos as usize) < len && red.len() < max_points {
                let idx = pos as usize;
                red.push(waveform.red[idx]);
                green.push(waveform.green[idx]);
                blue.push(waveform.blue[idx]);
                height.push(waveform.height[idx]);
                pos += step;
            }
            (red, green, blue, height)
        } else {
            (
                waveform.red.clone(),
                waveform.green.clone(),
                waveform.blue.clone(),
                waveform.height.clone(),
            )
        };
        // Send waveform as JSON object with r,g,b,h arrays
        let r = red
            .iter()
            .map(|v| v.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let g = green
            .iter()
            .map(|v| v.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let b = blue
            .iter()
            .map(|v| v.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let h = height
            .iter()
            .map(|v| v.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let json = format!(r#"{{"r":[{r}],"g":[{g}],"b":[{b}],"h":[{h}]}}"#);
        if deck < 4 {
            self.cached_state.waveform_json[deck] = Some(json.clone());
        }
        self.send_string(&format!("/waveform/{deck}"), &json);
    }

    fn duration_changed(&mut self, duration: f32, deck: usize) {
        if deck < 4 {
            self.cached_state.duration[deck] = Some(duration);
        }
        self.send_float(&format!("/duration/{deck}"), duration);
    }

    fn song_structure_changed(&mut self, structure: &SongStructureInfo, deck: usize) {
        if deck < 4 {
            self.cached_state.song_structure[deck] = Some(structure.clone());
            if let Ok(json) = serde_json::to_string(&serde_json::json!({
                "mood": structure.mood,
                "bank": structure.bank,
                "end_beat": structure.end_beat,
                "phrases": structure.phrases.iter().map(|p| serde_json::json!({
                    "index": p.index,
                    "start_beat": p.start_beat,
                    "label": p.label.as_str(),
                    "has_fill": p.has_fill,
                    "fill_start": p.fill_start,
                })).collect::<Vec<_>>(),
            })) {
                self.cached_state.song_structure_json[deck] = Some(json.clone());
                self.cached_state.analysis_track_info[deck] =
                    self.cached_state.track_info[deck].clone();
                self.send_string(&format!("/song_structure/{deck}/json"), &json);
            }
            self.cached_state.song_structure_mood[deck] = Some(structure.mood.clone());
            self.send_string(&format!("/song_structure/{deck}/mood"), &structure.mood);
            self.refresh_next_phrase_for_deck(deck);
        }
    }

    fn song_structure_changed_master(&mut self, structure: &SongStructureInfo) {
        self.cached_state.master_song_structure = Some(structure.clone());
        if let Ok(json) = serde_json::to_string(&serde_json::json!({
            "mood": structure.mood,
            "bank": structure.bank,
            "end_beat": structure.end_beat,
            "phrases": structure.phrases.iter().map(|p| serde_json::json!({
                "index": p.index,
                "start_beat": p.start_beat,
                "label": p.label.as_str(),
                "has_fill": p.has_fill,
                "fill_start": p.fill_start,
            })).collect::<Vec<_>>(),
        })) {
            if self.cached_state.master_song_structure_json.as_deref() != Some(json.as_str()) {
                self.logger.info(&format!(
                    "OSC: sending master song structure (mood={}, bank={}, end_beat={}, phrase_count={})",
                    structure.mood,
                    structure.bank,
                    structure.end_beat,
                    structure.phrases.len()
                ));
            }
            self.cached_state.master_song_structure_json = Some(json.clone());
            self.cached_state.master_analysis_track_info =
                self.cached_state.master_track_info.clone();
            self.send_string("/song_structure/master/json", &json);
        }
        self.cached_state.master_song_structure_mood = Some(structure.mood.clone());
        self.send_string("/song_structure/master/mood", &structure.mood);
        self.refresh_next_phrase_for_master();
    }

    fn phrase_changed(&mut self, phrase: &PhraseEntry, phrase_idx: usize, deck: usize) {
        if !self.message_toggles.phrase {
            return;
        }
        if deck < 4 {
            let index = phrase_idx.saturating_add(1) as i32;
            let label = phrase.label.as_str().to_string();
            self.cached_state.phrase[deck].index = Some(index);
            self.cached_state.phrase[deck].label = Some(label.clone());
            self.cached_state.analysis_track_info[deck] =
                self.cached_state.track_info[deck].clone();
            self.send_int(&format!("/phrase/{deck}/index"), index);
            self.send_string(&format!("/phrase/{deck}/label"), &label);
            if self.compat_legacy_paths {
                self.send_string(&format!("/phrase/{deck}/current"), &label);
            }
        }
    }

    fn beatgrid_first_beat_changed(&mut self, first_beat_number: i32, deck: usize) {
        if deck < 4 {
            self.cached_state.beatgrid_first_beat_number[deck] = Some(first_beat_number);
            self.send_int(
                &format!("/beatgrid/{deck}/first_beat_number"),
                first_beat_number,
            );
        }
    }

    fn beatgrid_first_beat_changed_master(&mut self, first_beat_number: i32) {
        self.cached_state.master_beatgrid_first_beat_number = Some(first_beat_number);
        self.send_int("/beatgrid/master/first_beat_number", first_beat_number);
    }

    fn phrase_changed_master(&mut self, phrase: &PhraseEntry, phrase_idx: usize) {
        if !self.message_toggles.phrase_master {
            return;
        }
        let index = phrase_idx.saturating_add(1) as i32;
        let label = phrase.label.as_str().to_string();
        if self.cached_state.master_phrase.index != Some(index)
            || self.cached_state.master_phrase.label.as_deref() != Some(label.as_str())
        {
            self.logger.info(&format!(
                "OSC: sending master phrase (index={}, label='{}', phrase_idx={}, rekordbox_phrase_index={})",
                index, label, phrase_idx, phrase.index
            ));
        }
        self.cached_state.master_phrase.index = Some(index);
        self.cached_state.master_phrase.label = Some(label.clone());
        self.cached_state.master_analysis_track_info = self.cached_state.master_track_info.clone();
        self.send_int("/phrase/master/index", index);
        self.send_string("/phrase/master/label", &label);
        if self.compat_legacy_paths {
            self.send_string("/phrase/master/current", &label);
        }
    }

    fn slow_update(&mut self) {
        if !self.info_sent {
            self.info_sent = true;

            let target_addr = if let Ok(addr) = self.socket.peer_addr() {
                addr.to_string()
            } else {
                "No target!!".to_string()
            };

            let source_addr = if let Ok(addr) = self.socket.local_addr() {
                addr.to_string()
            } else {
                "No source!!".to_string()
            };
            self.logger
                .info(&format!("Sending {source_addr} -> {target_addr}"));
        }

        // Periodically resend all cached state for late-connecting clients
        self.resend_counter += 1;
        if self.resend_counter >= self.resend_every_nth_slow {
            self.resend_counter = 0;
            self.resend_cached_state();
        }
    }
}

impl Osc {
    /// Resend all cached state for late-connecting clients
    fn resend_cached_state(&mut self) {
        if let Some(deck_index) = self.cached_state.master_deck_index {
            self.send_int("/master/deck_index", deck_index);
        }
        if let Some(master_beat_index) = self.cached_state.master_beat_index {
            self.send_int("/beat/master/index", master_beat_index);
        }
        if let Some(fbn) = self.cached_state.master_beatgrid_first_beat_number {
            self.send_int("/beatgrid/master/first_beat_number", fbn);
        }

        // Resend master state
        if let Some(bpm) = self.cached_state.master_bpm {
            self.send_float("/bpm/master/current", bpm);
        }
        if let Some(bpm) = self.cached_state.master_original_bpm {
            self.send_float("/bpm/master/original", bpm);
        }
        if let Some(track) = self.cached_state.master_track_info.clone() {
            // Only resend if track has actual content
            if !track.is_empty() {
                self.send_string("/track/master/title", &track.title);
                self.send_string("/track/master/artist", &track.artist);
                self.send_string("/track/master/album", &track.album);
            }
        }

        // Resend master phrase state
        if let Some(index) = self.cached_state.master_phrase.index {
            self.send_int("/phrase/master/index", index);
        }
        if let Some(label) = self.cached_state.master_phrase.label.clone() {
            self.send_string("/phrase/master/label", &label);
        }
        let master_next_label = self
            .cached_state
            .master_phrase
            .next_label
            .clone()
            .unwrap_or_default();
        let master_next_beats = self.cached_state.master_phrase.next_beats.unwrap_or(-1) as f32;
        self.send_string("/phrase/master/next", &master_next_label);
        self.send_float("/phrase/master/countin", master_next_beats);
        if let Some(json) = self.cached_state.master_song_structure_json.clone() {
            self.send_string("/song_structure/master/json", &json);
        }
        if let Some(mood) = self.cached_state.master_song_structure_mood.clone() {
            self.send_string("/song_structure/master/mood", &mood);
        }

        // Resend per-deck state
        for deck in 0..4 {
            if let Some(beat_index) = self.cached_state.beat_index[deck] {
                self.send_int(&format!("/beat/{deck}/index"), beat_index);
            }
            if let Some(fbn) = self.cached_state.beatgrid_first_beat_number[deck] {
                self.send_int(&format!("/beatgrid/{deck}/first_beat_number"), fbn);
            }
            if let Some(bpm) = self.cached_state.bpm[deck] {
                self.send_float(&format!("/bpm/{deck}"), bpm);
            }
            if let Some(bpm) = self.cached_state.original_bpm[deck] {
                self.send_float(&format!("/bpm/{deck}/original"), bpm);
            }
            if let Some(track) = self.cached_state.track_info[deck].clone() {
                // Only resend if track has actual content
                if !track.is_empty() {
                    self.send_string(&format!("/track/{deck}/title"), &track.title);
                    self.send_string(&format!("/track/{deck}/artist"), &track.artist);
                    self.send_string(&format!("/track/{deck}/album"), &track.album);
                }
            }
            if let Some(json) = self.cached_state.waveform_json[deck].clone() {
                self.send_string(&format!("/waveform/{deck}"), &json);
            }
            if let Some(duration) = self.cached_state.duration[deck] {
                self.send_float(&format!("/duration/{deck}"), duration);
            }
            if let Some(index) = self.cached_state.phrase[deck].index {
                self.send_int(&format!("/phrase/{deck}/index"), index);
            }
            if let Some(label) = self.cached_state.phrase[deck].label.clone() {
                self.send_string(&format!("/phrase/{deck}/label"), &label);
            }
            let next_label = self.cached_state.phrase[deck]
                .next_label
                .clone()
                .unwrap_or_default();
            let next_beats = self.cached_state.phrase[deck].next_beats.unwrap_or(-1) as f32;
            self.send_string(&format!("/phrase/{deck}/next"), &next_label);
            self.send_float(&format!("/phrase/{deck}/countin"), next_beats);
            if let Some(json) = self.cached_state.song_structure_json[deck].clone() {
                self.send_string(&format!("/song_structure/{deck}/json"), &json);
            }
            if let Some(mood) = self.cached_state.song_structure_mood[deck].clone() {
                self.send_string(&format!("/song_structure/{deck}/mood"), &mood);
            }
        }
    }
}
