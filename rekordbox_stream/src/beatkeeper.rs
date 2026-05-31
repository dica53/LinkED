use crate::config::Config;
use crate::log::ScopedLogger;
use crate::offsets::Pointer;
use crate::outputmodules::ModuleDefinition;
use crate::outputmodules::OutputModule;
use crate::phrase_classifier::{PhraseClassifier, RekordboxPhraseClassifier};
use crate::RekordboxOffsets;
use binrw::BinRead;
use fnv::FnvHasher;
use notify::Watcher;
use rekordcrate::anlz::{self, BeatGrid};
use serde::Serialize;
use std::hash::Hasher;
use std::io::Cursor;
use std::sync::mpsc;
use std::thread;
use std::{marker::PhantomData, time::Duration};
use toy_arms::external::error::TAExternalError;
use toy_arms::external::{read, Process};
use winapi::ctypes::c_void;

fn read_be_u32(bytes: &[u8], offset: usize) -> Option<u32> {
    if offset + 4 > bytes.len() {
        return None;
    }
    Some(u32::from_be_bytes([
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
    ]))
}

fn mask_song_structure_sections(bytes: &mut [u8]) -> usize {
    if bytes.len() < 12 {
        return 0;
    }

    let Some(file_header_size) = read_be_u32(bytes, 4).map(|x| x as usize) else {
        return 0;
    };
    let Some(file_total_size) = read_be_u32(bytes, 8).map(|x| x as usize) else {
        return 0;
    };

    if file_header_size < 12 || file_total_size < file_header_size || file_total_size > bytes.len()
    {
        return 0;
    }

    let mut replacements = 0;
    let mut offset = file_header_size;
    while offset + 12 <= file_total_size {
        let Some(section_header_size) = read_be_u32(bytes, offset + 4).map(|x| x as usize) else {
            break;
        };
        let Some(section_total_size) = read_be_u32(bytes, offset + 8).map(|x| x as usize) else {
            break;
        };

        if section_header_size < 12 || section_total_size < section_header_size {
            break;
        }

        let section_end = offset + section_total_size;
        if section_end > file_total_size {
            break;
        }

        if &bytes[offset..offset + 4] == b"PSSI" {
            bytes[offset..offset + 4].copy_from_slice(b"PSSX");
            replacements += 1;
        }

        offset = section_end;
    }

    replacements
}

#[derive(PartialEq, Clone)]
struct ReadError {
    pointer: Option<Pointer>,
    address: usize,
    error: TAExternalError,
}
struct Value<T> {
    address: usize,
    handle: *mut c_void,
    _marker: PhantomData<T>,
}

impl<T> Value<T> {
    fn new(h: *mut c_void, base: usize, offsets: &Pointer) -> Result<Value<T>, ReadError> {
        let mut address = base;

        for offset in &offsets.offsets {
            address = match read::<usize>(h, address + offset) {
                Ok(val) => val,
                Err(e) => {
                    return Err(ReadError {
                        pointer: Some(offsets.clone()),
                        address: address + offset,
                        error: e,
                    })
                }
            }
        }
        address += offsets.final_offset;

        Ok(Value::<T> {
            address,
            handle: h,
            _marker: PhantomData::<T>,
        })
    }
    fn pointers_to_vals(
        h: *mut c_void,
        base: usize,
        pointers: &[Pointer],
    ) -> Result<Vec<Value<T>>, ReadError> {
        pointers.iter().map(|x| Value::new(h, base, x)).collect()
    }

    fn read(&self) -> Result<T, ReadError> {
        match read::<T>(self.handle, self.address) {
            Ok(val) => Ok(val),
            Err(e) => Err(ReadError {
                pointer: None,
                address: self.address,
                error: e,
            }),
        }
    }
}

struct PointerChainValue<T> {
    handle: *mut c_void,
    base: usize,
    pointer: Pointer,
    _marker: PhantomData<T>,
}

impl<T> PointerChainValue<T> {
    fn new(h: *mut c_void, base: usize, pointer: Pointer) -> PointerChainValue<T> {
        Self {
            handle: h,
            base,
            pointer,
            _marker: PhantomData::<T>,
        }
    }

    fn pointers_to_vals(
        h: *mut c_void,
        base: usize,
        pointers: &[Pointer],
    ) -> Vec<PointerChainValue<T>> {
        pointers
            .iter()
            .map(|x| PointerChainValue::new(h, base, x.clone()))
            .collect()
    }

    fn read(&self) -> Result<T, ReadError> {
        Value::<T>::new(self.handle, self.base, &self.pointer)?.read()
    }
}

pub struct Rekordbox {
    masterdeck_index: Value<u8>,
    current_bpms: Vec<Value<f32>>,
    sample_positions: Vec<Value<i64>>,
    track_infos: Vec<PointerChainValue<[u8; 200]>>,
    anlz_paths: Vec<PointerChainValue<[u8; 500]>>,
    deckcount: usize,
}

impl Rekordbox {
    fn new(offsets: RekordboxOffsets, decks: usize) -> Result<Self, ReadError> {
        let rb = match Process::from_process_name("rekordbox.exe") {
            Ok(p) => p,
            Err(e) => {
                return Err(ReadError {
                    pointer: None,
                    address: 0,
                    error: e,
                })
            }
        };
        let h = rb.process_handle;

        let base = match rb.get_module_base("rekordbox.exe") {
            Ok(b) => b,
            Err(e) => {
                return Err(ReadError {
                    pointer: None,
                    address: 0,
                    error: e,
                })
            }
        };

        let current_bpms = Value::pointers_to_vals(h, base, &offsets.current_bpm[0..decks])?;
        let sample_positions =
            Value::pointers_to_vals(h, base, &offsets.sample_position[0..decks])?;
        let track_infos =
            PointerChainValue::pointers_to_vals(h, base, &offsets.track_info[0..decks]);
        let anlz_paths = PointerChainValue::pointers_to_vals(h, base, &offsets.anlz_path[0..decks]);

        let deckcount = current_bpms.len();

        let masterdeck_index_val: Value<u8> = Value::new(h, base, &offsets.masterdeck_index)?;

        Ok(Self {
            current_bpms,
            sample_positions,
            masterdeck_index: masterdeck_index_val,
            deckcount,
            track_infos,
            anlz_paths,
        })
    }

    fn read_timing_data(&self, deck: usize) -> Result<TimingDataRaw, ReadError> {
        let sample_position = self.sample_positions[deck].read()?;
        let current_bpm = self.current_bpms[deck].read()?;

        Ok(TimingDataRaw {
            current_bpm,
            sample_position,
        })
    }

    fn read_masterdeck_index(&self) -> Result<usize, ReadError> {
        Ok(self.masterdeck_index.read()? as usize)
    }

    fn get_track_infos(&self) -> Result<Vec<TrackInfo>, ReadError> {
        (0..self.deckcount)
            .map(|i| {
                let raw = self.track_infos[i]
                    .read()?
                    .into_iter()
                    .take_while(|x| *x != 0x00)
                    .collect::<Vec<u8>>();
                let text = String::from_utf8(raw).unwrap_or_else(|_| "ERR".to_string());
                let mut lines = text
                    .lines()
                    .map(|x| x.split_once(": ").unwrap_or(("", "")).1)
                    .map(|x| x.to_string());

                Ok(TrackInfo {
                    title: lines.next().unwrap_or("".to_string()),
                    artist: lines.next().unwrap_or("".to_string()),
                    album: lines.next().unwrap_or("".to_string()),
                })
            })
            .collect()
    }

    fn get_anlz_paths(&self) -> Result<Vec<String>, ReadError> {
        (0..self.deckcount)
            .map(|i| {
                let raw = self.anlz_paths[i]
                    .read()?
                    .into_iter()
                    .take_while(|x| *x != 0x00)
                    .collect::<Vec<u8>>();
                Ok(String::from_utf8(raw).unwrap_or_else(|_| "ERR".to_string()))
            })
            .collect()
    }
}

#[derive(Debug)]
struct TimingDataRaw {
    current_bpm: f32,
    sample_position: i64,
}

#[derive(Debug, PartialEq, Clone)]
pub struct TrackInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TrackIdentityContext {
    pub signature_schema_version: u16,
    pub track_uid: String,
    pub analysis_sig: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_sec: u32,
}
impl Default for TrackInfo {
    fn default() -> Self {
        Self {
            title: "".to_string(),
            artist: "".to_string(),
            album: "".to_string(),
        }
    }
}

impl TrackInfo {
    /// Returns true if the track info is empty (no track loaded)
    pub fn is_empty(&self) -> bool {
        self.title.is_empty() && self.artist.is_empty() && self.album.is_empty()
    }
}

const SIGNATURE_SCHEMA_VERSION: u16 = 2;

fn stable_hash_hex(input: &str) -> String {
    let mut hasher = FnvHasher::default();
    hasher.write(input.as_bytes());
    format!("{:016x}", hasher.finish())
}

fn normalize_identity_text(value: &str) -> String {
    let mut out = String::new();
    let mut prev_space = false;
    for ch in value.trim().chars().flat_map(|c| c.to_lowercase()) {
        let is_word = ch.is_ascii_alphanumeric() || ch.is_alphanumeric();
        if is_word {
            out.push(ch);
            prev_space = false;
        } else if !prev_space {
            out.push(' ');
            prev_space = true;
        }
    }
    out.split_whitespace()
        .map(|token| match token {
            "feat" | "ft" | "featuring" => "feat",
            other => other,
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn build_track_uid(track: &TrackInfo, duration_sec: f32) -> String {
    let normalized_title = normalize_identity_text(&track.title);
    let normalized_artist = normalize_identity_text(&track.artist);
    let normalized_album = normalize_identity_text(&track.album);
    let duration_bucket = ((duration_sec.max(0.0).round() as u32) / 5) * 5;
    stable_hash_hex(&format!(
        "v{SIGNATURE_SCHEMA_VERSION}|{}|{}|{}|{}",
        normalized_title, normalized_artist, normalized_album, duration_bucket
    ))
}

fn build_analysis_sig(
    beatgrid: Option<&BeatGrid>,
    structure: Option<&SongStructureInfo>,
) -> String {
    let mut parts = Vec::new();
    parts.push(format!("v={SIGNATURE_SCHEMA_VERSION}"));

    if let Some(grid) = beatgrid {
        parts.push(format!("beats={}", grid.beats.len()));
        for beat in &grid.beats {
            let rounded_ms = beat.time;
            parts.push(format!(
                "b:{}:{}:{}",
                rounded_ms, beat.beat_number, beat.tempo
            ));
        }
    }

    if let Some(ss) = structure {
        parts.push(format!("mood={}", ss.mood));
        parts.push(format!("bank={}", ss.bank));
        parts.push(format!("end={}", ss.end_beat));
        for phrase in &ss.phrases {
            parts.push(format!(
                "p:{}:{}:{}:{}:{}:{}",
                phrase.index,
                phrase.start_beat,
                phrase.label.as_str(),
                phrase.has_fill,
                phrase.fill_start,
                phrase.raw_kind
            ));
        }
    }

    stable_hash_hex(&parts.join("|"))
}

#[derive(Clone)]
struct ChangeTrackedValue<T> {
    value: T,
}
impl<T: std::cmp::PartialEq> ChangeTrackedValue<T> {
    fn new(value: T) -> Self {
        Self { value }
    }
    fn set(&mut self, value: T) -> bool {
        if self.value != value {
            self.value = value;
            true
        } else {
            false
        }
    }
}

pub struct BeatKeeper {
    masterdeck_index: ChangeTrackedValue<usize>,
    masterdeck_announced: bool,
    pending_masterdeck_index: Option<usize>,
    pending_masterdeck_stable_updates: usize,
    pending_masterdeck_moving_updates: usize,
    pending_masterdeck_last_sample_position: Option<i64>,
    pending_masterdeck_rejection_logged: bool,
    masterdeck_stable_updates: usize,
    masterdeck_moving_updates: usize,
    /// Deferred masterdeck index change - only processed during slow_update
    /// to avoid race condition with track info reading
    pending_masterdeck_change: bool,
    pending_master_track_announced: bool,
    /// If immediate master context dispatch is unavailable, sync song structure/phrase on slow_update.
    pending_master_context_sync: bool,
    offset_samples: i64,
    running_modules: Vec<Box<dyn OutputModule>>,

    track_infos: Vec<ChangeTrackedValue<TrackInfo>>,
    track_trackers: Vec<TrackTracker>,
    pending_anlz_reload: Vec<bool>,

    anlz_paths: Vec<ChangeTrackedValue<String>>,
    watcher: notify::RecommendedWatcher,
    watcher_rx: mpsc::Receiver<notify::Result<notify::Event>>,

    logger: ScopedLogger,
    last_error: Option<ReadError>,
    keep_warm: bool,
    decks: usize,

    td_trackers: Vec<TrackingDataTracker>,
    master_td_tracker: TrackingDataTracker,
    phrase_classifier: Box<dyn PhraseClassifier>,
    track_identities: Vec<Option<TrackIdentityContext>>,
}

struct TrackingDataTracker {
    bpm_changed: ChangeTrackedValue<f32>,
    original_bpm_changed: ChangeTrackedValue<f32>,
    beat_changed: ChangeTrackedValue<f32>,
    pos_changed: ChangeTrackedValue<i64>,
}

impl TrackingDataTracker {
    fn new() -> Self {
        Self {
            bpm_changed: ChangeTrackedValue::new(0.),
            original_bpm_changed: ChangeTrackedValue::new(0.),
            beat_changed: ChangeTrackedValue::new(0.),
            pos_changed: ChangeTrackedValue::new(0),
        }
    }
}

impl BeatKeeper {
    fn reset_pending_masterdeck_candidate(&mut self) {
        self.pending_masterdeck_index = None;
        self.pending_masterdeck_stable_updates = 0;
        self.pending_masterdeck_moving_updates = 0;
        self.pending_masterdeck_last_sample_position = None;
        self.pending_masterdeck_rejection_logged = false;
    }

    fn update_stable_masterdeck_index(
        &mut self,
        rb: &Rekordbox,
        observed_masterdeck_index: usize,
    ) -> bool {
        if !self.masterdeck_announced {
            self.reset_pending_masterdeck_candidate();
            return self.masterdeck_index.set(observed_masterdeck_index);
        }

        if observed_masterdeck_index == self.masterdeck_index.value {
            self.reset_pending_masterdeck_candidate();
            return false;
        }

        let sample_position = rb
            .read_timing_data(observed_masterdeck_index)
            .ok()
            .map(|td| td.sample_position);

        if self.pending_masterdeck_index == Some(observed_masterdeck_index) {
            self.pending_masterdeck_stable_updates =
                self.pending_masterdeck_stable_updates.saturating_add(1);
            if let (Some(previous), Some(current)) = (
                self.pending_masterdeck_last_sample_position,
                sample_position,
            ) {
                if current != previous {
                    self.pending_masterdeck_moving_updates =
                        self.pending_masterdeck_moving_updates.saturating_add(1);
                }
            }
        } else {
            self.pending_masterdeck_index = Some(observed_masterdeck_index);
            self.pending_masterdeck_stable_updates = 1;
            self.pending_masterdeck_moving_updates = 0;
            self.pending_masterdeck_rejection_logged = false;
        }
        self.pending_masterdeck_last_sample_position = sample_position;

        if self.pending_masterdeck_stable_updates < self.masterdeck_stable_updates.max(1) {
            return false;
        }

        let required_moving_updates = self.masterdeck_moving_updates;
        let movement_required = required_moving_updates > 0;
        let movement_satisfied =
            !movement_required || self.pending_masterdeck_moving_updates >= required_moving_updates;
        let candidate_track_empty = self
            .track_infos
            .get(observed_masterdeck_index)
            .map(|t| t.value.is_empty())
            .unwrap_or(true);

        if !movement_satisfied || candidate_track_empty {
            if !self.pending_masterdeck_rejection_logged {
                self.pending_masterdeck_rejection_logged = true;
                let previous = self.masterdeck_index.value;
                let stable_updates = self.pending_masterdeck_stable_updates;
                let moving_updates = self.pending_masterdeck_moving_updates;
                let reason = if candidate_track_empty {
                    "candidate_track_empty"
                } else {
                    "insufficient_movement"
                };
                self.logger.info(&format!(
                    "Master deck change rejected: {previous} -> {observed_masterdeck_index} (reason={reason}, stable_updates={stable_updates}, moving_updates={moving_updates}, configured_moving_updates={required_moving_updates}, track_empty={candidate_track_empty})"
                ));
            }
            return false;
        }

        let previous = self.masterdeck_index.value;
        let stable_updates = self.pending_masterdeck_stable_updates;
        let moving_updates = self.pending_masterdeck_moving_updates;
        self.reset_pending_masterdeck_candidate();
        let changed = self.masterdeck_index.set(observed_masterdeck_index);
        if changed {
            self.logger.info(&format!(
                "Master deck change accepted after stable reads: {previous} -> {observed_masterdeck_index} (stable_updates={stable_updates}, moving_updates={moving_updates}, configured_moving_updates={required_moving_updates}, movement_required_for_acceptance={movement_required}, track_empty=false)"
            ));
        }
        changed
    }

    pub fn start(
        offsets: RekordboxOffsets,
        modules: Vec<ModuleDefinition>,
        config: Config,
        logger: ScopedLogger,
    ) {
        let keeper_config = config.reduce_to_namespace("keeper");
        let update_rate = keeper_config.get_or_default("update_rate", 50);
        let slow_update_denominator = keeper_config.get_or_default("slow_update_every_nth", 50);

        let mut running_modules = vec![];

        logger.info("Active modules:");
        for module in modules {
            if !config.get_or_default(&format!("{}.enabled", module.config_name), false) {
                continue;
            }
            logger.info(&format!(" - {}", module.pretty_name));

            let conf = config.reduce_to_namespace(&module.config_name);
            match (module.create)(conf, ScopedLogger::new(&logger.logger, &module.pretty_name)) {
                Ok(module) => {
                    running_modules.push(module);
                }
                Err(()) => {
                    logger.err(&format!("Failed to start module {}", module.pretty_name));
                }
            }
        }

        let (watcher_tx, watcher_rx) = mpsc::channel();
        let watcher = match notify::recommended_watcher(watcher_tx) {
            Ok(w) => w,
            Err(e) => {
                logger.err(&format!("Failed to create watcher: {e}"));
                return;
            }
        };

        let mut keeper = BeatKeeper {
            masterdeck_index: ChangeTrackedValue::new(0),
            masterdeck_announced: false,
            pending_masterdeck_index: None,
            pending_masterdeck_stable_updates: 0,
            pending_masterdeck_moving_updates: 0,
            pending_masterdeck_last_sample_position: None,
            pending_masterdeck_rejection_logged: false,
            masterdeck_stable_updates: keeper_config
                .get_or_default("masterdeck_stable_updates", 25),
            masterdeck_moving_updates: keeper_config.get_or_default("masterdeck_moving_updates", 3),
            pending_masterdeck_change: false,
            pending_master_track_announced: false,
            pending_master_context_sync: false,
            offset_samples: (keeper_config.get_or_default("delay_compensation", 0.) * 44100.
                / 1000.) as i64,
            track_infos: vec![ChangeTrackedValue::new(Default::default()); 4],
            pending_anlz_reload: vec![false; 4],
            running_modules,
            logger: logger.clone(),
            last_error: None,
            track_trackers: (0..4).map(|_| TrackTracker::new()).collect(),
            keep_warm: keeper_config.get_or_default("keep_warm", true),
            decks: keeper_config.get_or_default("decks", 4),
            td_trackers: (0..4).map(|_| TrackingDataTracker::new()).collect(),
            master_td_tracker: TrackingDataTracker::new(),
            anlz_paths: vec![ChangeTrackedValue::new("".to_string()); 4],
            watcher,
            watcher_rx,
            phrase_classifier: Box::new(RekordboxPhraseClassifier),
            track_identities: vec![None; 4],
        };

        let mut rekordbox = None;

        let period = Duration::from_micros(1000000 / update_rate); // 50Hz
        let mut n = 0;

        logger.info("Looking for Rekordbox...");

        loop {
            if let Some(rb) = &rekordbox {
                let update_start_time = std::time::Instant::now();
                if let Err(e) = keeper.update(rb, n == 0) {
                    keeper.report_error(e);

                    rekordbox = None;
                    logger.err("Connection to Rekordbox lost");
                    logger.info("Reconnecting in 3s...");
                    thread::sleep(Duration::from_secs(3));
                } else {
                    n = (n + 1) % slow_update_denominator;
                    let elapsed = update_start_time.elapsed();
                    if period > elapsed {
                        thread::sleep(period - elapsed);
                    }
                }
            } else {
                match Rekordbox::new(offsets.clone(), config.get_or_default("keeper.decks", 2)) {
                    Ok(rb) => {
                        rekordbox = Some(rb);
                        logger.good("Connected to Rekordbox!");
                        keeper.last_error = None;
                    }
                    Err(e) => {
                        keeper.report_error(e);
                        logger.info("...");
                        thread::sleep(Duration::from_secs(3));
                    }
                }
            }
        }
    }

    fn report_error(&mut self, e: ReadError) {
        if let Some(last) = &self.last_error {
            if e == *last {
                return;
            }
        }
        match &e.error {
            TAExternalError::ProcessNotFound | TAExternalError::ModuleNotFound => {
                self.logger.err("Rekordbox process not found!");
            }
            TAExternalError::SnapshotFailed(e) => {
                self.logger.err(&format!("Snapshot failed: {e}"));
                self.logger.info("    Ensure Rekordbox is running!");
            }
            TAExternalError::ReadMemoryFailed(e) => {
                self.logger.err(&format!("Read memory failed: {e}"));
                self.logger.info("    Try the following:");
                self.logger
                    .info("    - Wait for Rekordbox to start and load a track");
                self.logger.info(
                    "    - Ensure you have selected the correct Rekordbox version in the config",
                );
                self.logger
                    .info("    - Check the number of decks in the config");
                self.logger.info("    - Update the offsets and program");
                self.logger.info("    If nothing works, wait for an update, or enable Debug in config and submit this entire error message on an Issue on GitHub.");
            }
            TAExternalError::WriteMemoryFailed(e) => {
                self.logger.err(&format!("Write memory failed: {e}"));
            }
        };
        if let Some(p) = &e.pointer {
            self.logger.debug(&format!("Pointer: {p}"));
        }
        if e.address != 0 {
            self.logger.debug(&format!("Address: {:X}", e.address));
        }
        self.last_error = Some(e);
    }

    fn refresh_track_identity(&mut self, deck: usize, is_master: bool) {
        if deck >= self.decks {
            return;
        }

        let track = self.track_infos[deck].value.clone();
        if track.is_empty() {
            self.track_identities[deck] = None;
            return;
        }

        let tracker = &self.track_trackers[deck];
        let track_uid = build_track_uid(&track, tracker.duration);
        let analysis_sig = tracker.analysis_sig.clone().unwrap_or_else(|| {
            build_analysis_sig(tracker.beatgrid.as_ref(), tracker.song_structure.as_ref())
        });

        let identity = TrackIdentityContext {
            signature_schema_version: SIGNATURE_SCHEMA_VERSION,
            track_uid,
            analysis_sig,
            title: track.title,
            artist: track.artist,
            album: track.album,
            duration_sec: tracker.duration.max(0.0).round() as u32,
        };

        if self.track_identities[deck].as_ref() == Some(&identity) {
            return;
        }

        self.track_identities[deck] = Some(identity.clone());
        for module in &mut self.running_modules {
            module.track_identity_changed(&identity, deck);
            if is_master {
                module.track_identity_changed_master(&identity);
            }
        }
    }

    fn refresh_master_identity(&mut self) {
        let master = self.masterdeck_index.value;
        self.refresh_track_identity(master, true);
    }

    fn update(&mut self, rb: &Rekordbox, slow_update: bool) -> Result<(), ReadError> {
        let observed_masterdeck_index = rb.read_masterdeck_index()?;
        if observed_masterdeck_index >= rb.deckcount {
            return Ok(()); // No master deck selected - rekordbox is not initialised
        }
        let masterdeck_index_changed =
            self.update_stable_masterdeck_index(rb, observed_masterdeck_index);

        if masterdeck_index_changed || !self.masterdeck_announced {
            self.masterdeck_announced = true;
            for module in &mut self.running_modules {
                module.master_deck_changed(self.masterdeck_index.value);
            }
        }

        // Track masterdeck changes to process track info during slow_update (avoids race
        // condition where masterdeck changes but track info is stale from previous slow_update).
        // Also do an immediate best-effort dispatch so UIs can reflect master handover without
        // waiting for the next slow_update tick.
        if masterdeck_index_changed {
            self.pending_masterdeck_change = true;
            self.pending_master_track_announced = false;
            self.pending_master_context_sync = true;

            let mi = self.masterdeck_index.value;
            if let Ok(track_infos) = rb.get_track_infos() {
                if let Some(master_track) = track_infos.get(mi).cloned() {
                    if self.track_infos[mi].set(master_track.clone()) {
                        for module in &mut self.running_modules {
                            module.track_changed(&master_track, mi);
                        }

                        if !master_track.is_empty() {
                            self.track_trackers[mi].beatgrid = None;
                            self.track_trackers[mi].waveform = None;
                            self.track_trackers[mi].duration = 0.0;
                            self.track_trackers[mi].song_structure = None;
                            self.track_trackers[mi].current_phrase_index = None;
                            self.track_trackers[mi].analysis_sig = None;
                            self.track_trackers[mi].needs_initial_timing_update = true;
                        }
                    }

                    for module in &mut self.running_modules {
                        module.track_changed_master(&master_track);
                    }
                    self.pending_master_track_announced = true;
                }
            }

            self.refresh_master_identity();

            if let Some(grid) = self.track_trackers[mi].beatgrid.as_ref() {
                let fbn = grid
                    .beats
                    .first()
                    .map(|b| b.beat_number as i32)
                    .unwrap_or(-1);
                for module in &mut self.running_modules {
                    module.beatgrid_first_beat_changed_master(fbn);
                }
            }

            // Immediately re-dispatch the new master's song structure and current phrase
            // so WLED pattern updates without waiting for the next slow_update cycle
            if let Some(ss) = self.track_trackers[mi].song_structure.clone() {
                for module in &mut self.running_modules {
                    module.song_structure_changed_master(&ss);
                }
                let phrase_idx = self.track_trackers[mi]
                    .update(rb, self.offset_samples, mi)
                    .ok()
                    .and_then(|res| {
                        ss.phrases
                            .iter()
                            .rposition(|p| (p.start_beat as usize) <= res.beat_idx + 1)
                    })
                    .or(self.track_trackers[mi].current_phrase_index);
                self.track_trackers[mi].current_phrase_index = phrase_idx;
                if let Some(phrase_idx) = phrase_idx {
                    if let Some(phrase) = ss.phrases.get(phrase_idx).cloned() {
                        for module in &mut self.running_modules {
                            module.phrase_changed_master(&phrase, phrase_idx);
                        }
                    }
                }
                self.pending_master_context_sync = false;
            }
        }

        for module in &mut self.running_modules {
            module.pre_update();
        }

        for (i, (tracker, td_tracker)) in (self.track_trackers[0..self.decks])
            .iter_mut()
            .zip(self.td_trackers[0..self.decks].iter_mut())
            .enumerate()
        {
            let is_master = i == self.masterdeck_index.value;
            // Master timing must continue even while track metadata is temporarily empty
            // (common during deck/master handovers), otherwise master outputs can freeze.
            let track_loaded = !self.track_infos[i].value.is_empty();
            if (is_master || self.keep_warm) && (is_master || track_loaded) {
                let res = tracker.update(rb, self.offset_samples, i);
                let Ok(res) = res else {
                    if is_master {
                        // Log timing read failures for the master deck so we can diagnose
                        // phrase tracking stalls (beat_idx stuck → phrase never advances).
                        self.logger.debug(&format!(
                            "Deck {i} (master): timing read failed, has_beatgrid={}, last_beat_idx={}, has_song_structure={}, current_phrase_index={:?}",
                            tracker.beatgrid.is_some(),
                            tracker.last_beat_idx,
                            tracker.song_structure.is_some(),
                            tracker.current_phrase_index,
                        ));
                    }
                    continue;
                };

                let prev_beat_idx = tracker.last_beat_idx;
                tracker.last_beat_idx = res.beat_idx;
                let force_initial_timing_update = tracker.needs_initial_timing_update;
                tracker.needs_initial_timing_update = false;
                let force_master_timing_update = is_master && masterdeck_index_changed;
                let force_timing_update = force_initial_timing_update || force_master_timing_update;
                let beat_idx_changed = prev_beat_idx != res.beat_idx || force_timing_update;

                let bpm_changed = td_tracker.bpm_changed.set(res.timing_data_raw.current_bpm);
                let original_bpm_changed = td_tracker.original_bpm_changed.set(res.original_bpm);
                let beat_changed = td_tracker.beat_changed.set(res.beat);
                let pos_changed = td_tracker
                    .pos_changed
                    .set(res.timing_data_raw.sample_position);

                for module in &mut self.running_modules {
                    if beat_changed || force_timing_update {
                        module.beat_update(res.beat, i);
                    }
                    if beat_idx_changed {
                        module.beat_index_update(res.beat_idx, i);
                    }
                    if pos_changed || force_timing_update {
                        module.time_update(res.timing_data_raw.sample_position as f32 / 44100., i);
                    }
                    if bpm_changed || force_timing_update {
                        module.bpm_changed(res.timing_data_raw.current_bpm, i);
                    }
                    if original_bpm_changed || force_timing_update {
                        module.original_bpm_changed(res.original_bpm, i);
                    }
                }

                // Periodic master beat diagnostics — log every 16 beats (4 bars) to
                // help diagnose phrase tracking stalls without flooding output.
                if is_master && beat_idx_changed && res.beat_idx % 16 == 0 {
                    self.logger.debug(&format!(
                        "Master beat diagnostic: beat_idx={}, has_beatgrid={}, phrase_idx={:?}, phrase_count={}",
                        res.beat_idx,
                        tracker.beatgrid.is_some(),
                        tracker.current_phrase_index,
                        tracker.song_structure.as_ref().map(|ss| ss.phrases.len()).unwrap_or(0),
                    ));
                }

                // Check for phrase changes based on current beat position
                let phrase_change = if let Some(ss) = &tracker.song_structure {
                    let new_phrase_idx = ss
                        .phrases
                        .iter()
                        .rposition(|p| (p.start_beat as usize) <= res.beat_idx + 1);
                    if new_phrase_idx != tracker.current_phrase_index {
                        tracker.current_phrase_index = new_phrase_idx;
                        new_phrase_idx.map(|idx| (ss.phrases[idx].clone(), idx))
                    } else {
                        None
                    }
                } else {
                    None
                };

                if let Some((phrase, idx)) = &phrase_change {
                    if is_master {
                        self.logger.debug(&format!(
                            "Master phrase change: beat_idx={}, phrase_idx={}, label={}, has_beatgrid={}",
                            res.beat_idx,
                            idx,
                            phrase.label.as_str(),
                            tracker.beatgrid.is_some(),
                        ));
                    }
                    for module in &mut self.running_modules {
                        module.phrase_changed(phrase, *idx, i);
                    }
                    if is_master {
                        for module in &mut self.running_modules {
                            module.phrase_changed_master(phrase, *idx);
                        }
                    }
                }

                if is_master {
                    let bpm_changed = self
                        .master_td_tracker
                        .bpm_changed
                        .set(res.timing_data_raw.current_bpm);
                    let original_bpm_changed = self
                        .master_td_tracker
                        .original_bpm_changed
                        .set(res.original_bpm);
                    let beat_changed = self.master_td_tracker.beat_changed.set(res.beat);
                    let pos_changed = self
                        .master_td_tracker
                        .pos_changed
                        .set(res.timing_data_raw.sample_position);

                    for module in &mut self.running_modules {
                        if beat_changed || force_timing_update {
                            module.beat_update_master(res.beat);
                        }
                        if beat_idx_changed {
                            module.beat_index_update_master(res.beat_idx);
                        }
                        if pos_changed || force_timing_update {
                            module.time_update_master(
                                res.timing_data_raw.sample_position as f32 / 44100.,
                            );
                        }
                        if bpm_changed || force_timing_update {
                            module.bpm_changed_master(res.timing_data_raw.current_bpm);
                        }
                        if original_bpm_changed || force_timing_update {
                            module.original_bpm_changed_master(res.original_bpm);
                        }
                    }
                }
            }
        }

        let mut masterdeck_track_changed = false;
        let mut master_track_change_announced = false;

        if slow_update {
            for (i, track) in rb.get_track_infos()?.into_iter().enumerate() {
                if self.track_infos[i].set(track) {
                    let is_master_deck = self.masterdeck_index.value == i;
                    let track_ref = &self.track_infos[i].value;
                    if track_ref.is_empty() {
                        self.logger.info(&format!(
                            "Deck {i} track cleared (was_master={is_master_deck})"
                        ));
                    } else {
                        self.logger.info(&format!(
                            "Deck {i} track loaded: '{}' — '{}' (is_master={is_master_deck})",
                            track_ref.title, track_ref.artist
                        ));
                    }
                    // Always notify modules of track changes (including to empty)
                    // so they can update/clear their cache. Modules handle empty tracks appropriately.
                    for module in &mut self.running_modules {
                        module.track_changed(&self.track_infos[i].value, i);
                    }
                    // Only reset deck phrase/structure state if track has content
                    if !self.track_infos[i].value.is_empty() {
                        self.track_trackers[i].beatgrid = None;
                        self.track_trackers[i].waveform = None;
                        self.track_trackers[i].duration = 0.0;
                        self.track_trackers[i].song_structure = None;
                        self.track_trackers[i].current_phrase_index = None;
                        self.track_trackers[i].analysis_sig = None;
                        self.track_trackers[i].needs_initial_timing_update = true;
                        // Force ANLZ re-read: Rekordbox may report the new track_info
                        // before the anlz_path field updates, so the path-equality check
                        // alone can skip ANLZ loading for the new track.
                        self.pending_anlz_reload[i] = true;
                        masterdeck_track_changed |= self.masterdeck_index.value == i;
                    }
                    self.refresh_track_identity(i, self.masterdeck_index.value == i);
                }
            }

            if masterdeck_track_changed {
                let mi = self.masterdeck_index.value;
                let track = &self.track_infos[mi].value;
                if !track.is_empty() {
                    self.logger
                        .debug(&format!("Master track changed: {track:?}"));
                    for module in &mut self.running_modules {
                        module.track_changed_master(track);
                    }
                    master_track_change_announced = true;
                }
                self.refresh_master_identity();
            }

            let mut anlz_file_updates = [false; 4];
            while let Ok(u) = self.watcher_rx.try_recv() {
                match u {
                    Ok(event) => {
                        if let Some(path) = event.paths.first() {
                            let path = path.to_string_lossy().replace("\\", "/");
                            if let Some(i) = self.anlz_paths.iter().position(|x| {
                                x.value == path || x.value.replace(".DAT", ".EXT") == path
                            }) {
                                anlz_file_updates[i] = true;
                            }
                        }
                    }
                    Err(e) => {
                        self.logger.err(&format!("Watcher error: {e}"));
                    }
                }
            }

            for (i, path) in rb.get_anlz_paths()?.into_iter().enumerate() {
                let track_changed_pending = self.pending_anlz_reload[i];
                let path_changed = self.anlz_paths[i].value != path;
                let force_track_change_reread =
                    track_changed_pending && !path_changed && !path.is_empty();
                if track_changed_pending && !path_changed {
                    // Diagnostic: Rekordbox sometimes preloads the new track's anlz_path BEFORE
                    // updating track_info, then doesn't update the path again when track_info
                    // flips. So when track_info changes but anlz_path is stable, we still want
                    // to re-read the on-disk file: it's likely the new track's analysis already.
                    self.logger.info(&format!(
                        "Deck {i} ANLZ path post-track-change: track='{}' artist='{}' rb_path='{}' stored_path='{}' path_changed={} watcher_fired={} forcing_reread={}",
                        self.track_infos[i].value.title,
                        self.track_infos[i].value.artist,
                        path,
                        self.anlz_paths[i].value,
                        path_changed,
                        anlz_file_updates[i],
                        force_track_change_reread
                    ));
                }
                if path_changed || anlz_file_updates[i] || force_track_change_reread {
                    self.pending_anlz_reload[i] = false;
                    if self.anlz_paths[i].value != path {
                        self.logger
                            .debug(&format!("Deck {i} ANLZ file path changed: {path}"));

                        self.watcher
                            .unwatch(std::path::Path::new(&self.anlz_paths[i].value))
                            .unwrap_or_else(|e| {
                                self.logger.err(&format!(
                                    "Deck {i}: Failed to watch path Failed to unwatch path {}: {}",
                                    &self.anlz_paths[i].value, e
                                ));
                            });
                        self.watcher
                            .unwatch(std::path::Path::new(
                                &self.anlz_paths[i].value.replace(".DAT", ".EXT"),
                            ))
                            .unwrap_or_else(|e| {
                                self.logger.err(&format!(
                                    "Deck {i}: Failed to watch path Failed to unwatch path {}: {}",
                                    &self.anlz_paths[i].value.replace(".DAT", ".EXT"),
                                    e
                                ));
                            });
                        self.anlz_paths[i].set(path);
                        self.watcher
                            .watch(
                                std::path::Path::new(&self.anlz_paths[i].value),
                                notify::RecursiveMode::NonRecursive,
                            )
                            .unwrap_or_else(|e| {
                                self.logger.err(&format!(
                                    "Deck {i}: Failed to watch path for{}: {}",
                                    &self.anlz_paths[i].value, e
                                ));
                            });
                        self.watcher
                            .watch(
                                std::path::Path::new(
                                    &self.anlz_paths[i].value.replace(".DAT", ".EXT"),
                                ),
                                notify::RecursiveMode::NonRecursive,
                            )
                            .unwrap_or_else(|e| {
                                self.logger.err(&format!(
                                    "Deck {i}: Failed to watch path Failed to watch path {}: {}",
                                    &self.anlz_paths[i].value.replace(".DAT", ".EXT"),
                                    e
                                ));
                            });
                    }

                    // TODO watch out here, there's probably loads of things that can go wrong
                    let Ok(bytes) = std::fs::read(&self.anlz_paths[i].value) else {
                        self.logger.err(&format!(
                            "Failed to read anlz file for deck {i}: {}",
                            &self.anlz_paths[i].value
                        ));
                        self.logger.err("If you are loading a new Tidal track for the first time, eject and load it again.");
                        continue;
                    };
                    let mut reader = Cursor::new(bytes);
                    let anlz = match rekordcrate::anlz::ANLZ::read(&mut reader) {
                        Ok(a) => a,
                        Err(e) => {
                            self.logger.err(&format!(
                                "Failed to parse DAT file for song {}, path {}: {e}",
                                &self.track_infos[i].value.title, &self.anlz_paths[i].value
                            ));
                            continue;
                        }
                    };
                    for section in anlz.sections {
                        match section.content {
                            anlz::Content::BeatGrid(grid) => {
                                // Calculate duration from last beat
                                if let Some(last_beat) = grid.beats.last() {
                                    self.track_trackers[i].duration =
                                        last_beat.time as f32 / 1000.0;
                                }
                                self.track_trackers[i].beatgrid = Some(grid);
                            }
                            anlz::Content::WaveformPreview(waveform) => {
                                // Fallback waveform from DAT preview for tracks missing EXT detail.
                                // Color detail from EXT (if present) will overwrite this.
                                let data = &waveform.data;
                                if !data.is_empty() {
                                    let mut red = Vec::with_capacity(data.len());
                                    let mut green = Vec::with_capacity(data.len());
                                    let mut blue = Vec::with_capacity(data.len());
                                    let mut height = Vec::with_capacity(data.len());

                                    for col in data {
                                        // Whiteness is 3-bit (0-7). Scale to 0-255 grayscale.
                                        let shade = (col.whiteness() as u8).saturating_mul(36);
                                        red.push(shade);
                                        green.push(shade);
                                        blue.push(shade);
                                        height.push(col.height());
                                    }

                                    self.track_trackers[i].waveform = Some(ColorWaveform {
                                        red,
                                        green,
                                        blue,
                                        height,
                                    });
                                }
                            }
                            _ => (),
                        }
                    }

                    let ext_path = self.anlz_paths[i].value.replace(".DAT", ".EXT");
                    let bytes = match std::fs::read(&ext_path) {
                        Ok(b) => b,
                        Err(e) => {
                            self.logger.err(&format!(
                                    "Failed to read EXT file for '{}' ({}): {e} — phrase analysis unavailable. If Stems mode is active in Rekordbox, try disabling it.",
                                    &self.track_infos[i].value.title, &ext_path
                                ));
                            continue;
                        }
                    };

                    let mut reader = Cursor::new(&bytes);
                    let anlz = match rekordcrate::anlz::ANLZ::read(&mut reader) {
                        Ok(a) => a,
                        Err(primary_error) => {
                            let mut masked_bytes = bytes.clone();
                            let masked_sections = mask_song_structure_sections(&mut masked_bytes);

                            if masked_sections == 0 {
                                self.logger.err(&format!(
                                    "Failed to parse EXT file for '{}' ({}): {primary_error} — phrase analysis unavailable. If Stems mode is active in Rekordbox, try disabling it.",
                                    &self.track_infos[i].value.title,
                                    &ext_path
                                ));
                                continue;
                            }

                            let mut fallback_reader = Cursor::new(masked_bytes);
                            match rekordcrate::anlz::ANLZ::read(&mut fallback_reader) {
                                Ok(a) => {
                                    self.logger.warn(&format!(
                                        "EXT song structure section unreadable for '{}' — phrase analysis unavailable, waveform/other data loaded. Masked {masked_sections} PSSI section(s) to recover. If Stems mode is active in Rekordbox, try disabling it.",
                                        &self.track_infos[i].value.title
                                    ));
                                    a
                                }
                                Err(fallback_error) => {
                                    self.logger.err(&format!(
                                        "Failed to parse EXT file for '{}' ({}): {primary_error}; fallback also failed: {fallback_error} — phrase analysis unavailable. If Stems mode is active in Rekordbox, try disabling it.",
                                        &self.track_infos[i].value.title,
                                        &ext_path
                                    ));
                                    continue;
                                }
                            }
                        }
                    };
                    let mut saw_song_structure_section = false;
                    let mut classified_song_structure = false;
                    for section in anlz.sections {
                        match section.content {
                            anlz::Content::SongStructure(ss) => {
                                saw_song_structure_section = true;
                                if let Some(info) = self.phrase_classifier.classify(&ss) {
                                    classified_song_structure = true;
                                    self.logger.info(&format!(
                                        "Loaded song structure for deck {i} '{}': mood={}, phrase_count={}, ext='{}'",
                                        &self.track_infos[i].value.title,
                                        &info.mood,
                                        info.phrases.len(),
                                        &ext_path
                                    ));
                                    // Detect current phrase from a fresh timing snapshot when possible.
                                    // Fallback to last known beat index if reading timing fails.
                                    let beat_idx = self.track_trackers[i]
                                        .update(rb, self.offset_samples, i)
                                        .map(|res| res.beat_idx)
                                        .unwrap_or(self.track_trackers[i].last_beat_idx);
                                    let initial_phrase = info
                                        .phrases
                                        .iter()
                                        .rposition(|p| (p.start_beat as usize) <= beat_idx + 1);
                                    self.track_trackers[i].song_structure = Some(info);
                                    self.track_trackers[i].current_phrase_index = initial_phrase;
                                } else {
                                    self.track_trackers[i].song_structure = None;
                                    self.track_trackers[i].current_phrase_index = None;
                                    self.logger.warn(&format!(
                                        "Phrase analysis present in EXT for '{}' but no phrases could be classified — phrase analysis unavailable ({})",
                                        &self.track_infos[i].value.title,
                                        &ext_path
                                    ));
                                }
                            }
                            anlz::Content::WaveformColorDetail(waveform) => {
                                let data = &waveform.data;
                                // Downsample based on time resolution to mimic Rekordbox detail
                                // Rekordbox detail waveforms are ~300 points/second
                                let points_per_second = 300.0;
                                let estimated =
                                    (self.track_trackers[i].duration * points_per_second).round()
                                        as usize;
                                let target_size = if self.track_trackers[i].duration > 0.0 {
                                    estimated
                                } else {
                                    data.len()
                                };
                                let target_size = target_size.min(data.len()).max(1);
                                let step = (data.len() as f32 / target_size as f32).max(1.0);

                                let mut red = Vec::with_capacity(target_size);
                                let mut green = Vec::with_capacity(target_size);
                                let mut blue = Vec::with_capacity(target_size);
                                let mut height = Vec::with_capacity(target_size);

                                let mut pos = 0.0;
                                while (pos as usize) < data.len() && red.len() < target_size {
                                    let col = &data[pos as usize];
                                    // Scale 3-bit values (0-7) to 0-255
                                    red.push((col.red() as u8) * 36);
                                    green.push((col.green() as u8) * 36);
                                    blue.push((col.blue() as u8) * 36);
                                    height.push(col.height());
                                    pos += step;
                                }

                                self.track_trackers[i].waveform = Some(ColorWaveform {
                                    red,
                                    green,
                                    blue,
                                    height,
                                });
                            }
                            anlz::Content::WaveformDetail(waveform) => {
                                // Monochrome detail fallback when color detail is unavailable.
                                // Keep this lower priority than color detail by only applying it
                                // when no waveform has been loaded yet.
                                if self.track_trackers[i].waveform.is_none() {
                                    let data = &waveform.data;
                                    if !data.is_empty() {
                                        let points_per_second = 300.0;
                                        let estimated = (self.track_trackers[i].duration
                                            * points_per_second)
                                            .round()
                                            as usize;
                                        let target_size = if self.track_trackers[i].duration > 0.0 {
                                            estimated
                                        } else {
                                            data.len()
                                        };
                                        let target_size = target_size.min(data.len()).max(1);
                                        let step =
                                            (data.len() as f32 / target_size as f32).max(1.0);

                                        let mut red = Vec::with_capacity(target_size);
                                        let mut green = Vec::with_capacity(target_size);
                                        let mut blue = Vec::with_capacity(target_size);
                                        let mut height = Vec::with_capacity(target_size);

                                        let mut pos = 0.0;
                                        while (pos as usize) < data.len() && red.len() < target_size
                                        {
                                            let col = &data[pos as usize];
                                            let shade = (col.whiteness() as u8).saturating_mul(36);
                                            red.push(shade);
                                            green.push(shade);
                                            blue.push(shade);
                                            height.push(col.height());
                                            pos += step;
                                        }

                                        self.track_trackers[i].waveform = Some(ColorWaveform {
                                            red,
                                            green,
                                            blue,
                                            height,
                                        });
                                    }
                                }
                            }
                            _ => (),
                        }
                    }

                    if !saw_song_structure_section {
                        self.track_trackers[i].song_structure = None;
                        self.track_trackers[i].current_phrase_index = None;
                        self.logger.warn(&format!(
                            "No phrase analysis found in EXT for '{}' ({}) — phrase analysis unavailable. Track may not have been analyzed yet, or Stems mode in Rekordbox may be interfering. Try ejecting and reloading the track.",
                            &self.track_infos[i].value.title,
                            &ext_path
                        ));
                    } else if !classified_song_structure {
                        self.logger.warn(&format!(
                            "Phrase analysis present in EXT for '{}' but classification produced no output — phrase analysis unavailable",
                            &self.track_infos[i].value.title
                        ));
                    }

                    self.track_trackers[i].analysis_sig = Some(build_analysis_sig(
                        self.track_trackers[i].beatgrid.as_ref(),
                        self.track_trackers[i].song_structure.as_ref(),
                    ));
                    self.refresh_track_identity(i, i == self.masterdeck_index.value);

                    // Send waveform and duration to output modules
                    if let Some(waveform) = &self.track_trackers[i].waveform {
                        for module in &mut self.running_modules {
                            module.waveform_changed(waveform, i);
                        }
                    }
                    if self.track_trackers[i].duration > 0.0 {
                        for module in &mut self.running_modules {
                            module.duration_changed(self.track_trackers[i].duration, i);
                        }
                    }
                    if let Some(grid) = self.track_trackers[i].beatgrid.as_ref() {
                        let fbn = grid
                            .beats
                            .first()
                            .map(|b| b.beat_number as i32)
                            .unwrap_or(-1);
                        for module in &mut self.running_modules {
                            module.beatgrid_first_beat_changed(fbn, i);
                        }
                        if i == self.masterdeck_index.value {
                            for module in &mut self.running_modules {
                                module.beatgrid_first_beat_changed_master(fbn);
                            }
                        }
                    }
                    if let Some(ss) = self.track_trackers[i].song_structure.clone() {
                        for module in &mut self.running_modules {
                            module.song_structure_changed(&ss, i);
                        }
                        if let Some(phrase_idx) = self.track_trackers[i].current_phrase_index {
                            if let Some(phrase) = ss.phrases.get(phrase_idx).cloned() {
                                for module in &mut self.running_modules {
                                    module.phrase_changed(&phrase, phrase_idx, i);
                                }
                            }
                        }
                        if i == self.masterdeck_index.value {
                            for module in &mut self.running_modules {
                                module.song_structure_changed_master(&ss);
                            }
                            // Immediately dispatch current phrase so the correct pattern
                            // is applied without waiting for the next fast update cycle
                            if let Some(phrase_idx) = self.track_trackers[i].current_phrase_index {
                                if let Some(phrase) = ss.phrases.get(phrase_idx).cloned() {
                                    for module in &mut self.running_modules {
                                        module.phrase_changed_master(&phrase, phrase_idx);
                                    }
                                }
                            }
                        }
                    }
                }
            }
            for module in &mut self.running_modules {
                module.slow_update();
            }

            // Process master track changes only during slow_update when track data is fresh
            // This avoids race condition where masterdeck_index changes at 120Hz but track info is stale
            if self.pending_masterdeck_change || masterdeck_track_changed {
                self.pending_masterdeck_change = false;
                let mi = self.masterdeck_index.value;
                let track = &self.track_infos[mi].value;
                // Only notify if track has actual content (not empty/unloaded)
                if !track.is_empty()
                    && !master_track_change_announced
                    && !self.pending_master_track_announced
                {
                    self.logger
                        .debug(&format!("Master track changed: {track:?}"));
                    for module in &mut self.running_modules {
                        module.track_changed_master(track);
                    }
                }
                // Re-dispatch song structure/phrase only when master track content changed,
                // or when immediate master context dispatch was unavailable.
                if masterdeck_track_changed || self.pending_master_context_sync {
                    if let Some(ss_clone) = self.track_trackers[mi].song_structure.clone() {
                        for module in &mut self.running_modules {
                            module.song_structure_changed_master(&ss_clone);
                        }
                        let phrase_idx = self.track_trackers[mi]
                            .update(rb, self.offset_samples, mi)
                            .ok()
                            .and_then(|res| {
                                ss_clone
                                    .phrases
                                    .iter()
                                    .rposition(|p| (p.start_beat as usize) <= res.beat_idx + 1)
                            })
                            .or(self.track_trackers[mi].current_phrase_index);
                        self.track_trackers[mi].current_phrase_index = phrase_idx;
                        if let Some(phrase_idx) = phrase_idx {
                            if let Some(phrase) = ss_clone.phrases.get(phrase_idx).cloned() {
                                for module in &mut self.running_modules {
                                    module.phrase_changed_master(&phrase, phrase_idx);
                                }
                            }
                        }
                    }
                }
                self.refresh_master_identity();
                self.pending_master_context_sync = false;
                self.pending_master_track_announced = false;
            }
        }

        Ok(())
    }
}

struct TrackTrackerResult {
    beat: f32,
    original_bpm: f32,
    timing_data_raw: TimingDataRaw,
    beat_idx: usize,
}

/// Color waveform data with RGB values for frequency bands
#[derive(Clone)]
pub struct ColorWaveform {
    pub red: Vec<u8>,    // High frequencies (0-7 scaled to 0-255)
    pub green: Vec<u8>,  // Mid frequencies
    pub blue: Vec<u8>,   // Low frequencies (bass)
    pub height: Vec<u8>, // Waveform height (0-31)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PhraseLabel {
    Intro,
    Verse,
    Up,
    Down,
    Chorus,
    Bridge,
    Outro,
    Unknown(u16),
}

impl PhraseLabel {
    pub fn as_str(&self) -> &str {
        match self {
            PhraseLabel::Intro => "Intro",
            PhraseLabel::Verse => "Verse",
            PhraseLabel::Up => "Up",
            PhraseLabel::Down => "Down",
            PhraseLabel::Chorus => "Chorus",
            PhraseLabel::Bridge => "Bridge",
            PhraseLabel::Outro => "Outro",
            PhraseLabel::Unknown(_) => "Unknown",
        }
    }
}

#[derive(Debug, Clone)]
pub struct PhraseEntry {
    pub index: u16,
    pub start_beat: u16,
    pub label: PhraseLabel,
    pub has_fill: bool,
    pub fill_start: u16,
    #[allow(dead_code)] // Preserved for debugging/future classifiers
    pub raw_kind: u16,
}

#[derive(Debug, Clone)]
pub struct SongStructureInfo {
    pub mood: String,
    pub bank: String,
    pub end_beat: u16,
    pub phrases: Vec<PhraseEntry>,
}

struct TrackTracker {
    beatgrid: Option<BeatGrid>,
    waveform: Option<ColorWaveform>,
    duration: f32, // Track duration in seconds
    song_structure: Option<SongStructureInfo>,
    current_phrase_index: Option<usize>,
    last_beat_idx: usize, // Last known beat index, used to detect phrase on song structure load
    analysis_sig: Option<String>,
    needs_initial_timing_update: bool,
}

impl TrackTracker {
    fn new() -> Self {
        Self {
            beatgrid: None,
            waveform: None,
            duration: 0.0,
            song_structure: None,
            current_phrase_index: None,
            last_beat_idx: 0,
            analysis_sig: None,
            needs_initial_timing_update: false,
        }
    }

    fn update(
        &mut self,
        rb: &Rekordbox,
        offset_samples: i64,
        deck: usize,
    ) -> Result<TrackTrackerResult, ReadError> {
        let mut td = rb.read_timing_data(deck)?;
        // Guard against BPM values that would cause division by zero or nonsensical output.
        // Rekordbox never legitimately reports BPM outside 60–200; values outside that range
        // indicate the process memory read returned garbage (e.g. during startup or track load).
        if td.current_bpm == 0.0 || td.current_bpm < 20.0 || td.current_bpm > 300.0 {
            td.current_bpm = 120.0;
        }

        let mut beat = 0.0;
        let mut original_bpm = td.current_bpm;

        let time_now = (td.sample_position + offset_samples) as f32 / 44100.;
        let mut beat_idx: usize = 0;
        if let Some(grid) = self.beatgrid.as_ref().filter(|grid| !grid.beats.is_empty()) {
            for gridbeat in grid.beats.iter() {
                if gridbeat.time as f32 / 1000. >= time_now {
                    break;
                }
                beat_idx += 1;
            }
            beat_idx = beat_idx.saturating_sub(1);
            let gridbeat = &grid.beats[beat_idx];
            // println!("{} - {}", time, time_now);
            let remainder = time_now - gridbeat.time as f32 / 1000.;
            original_bpm = gridbeat.tempo as f32 / 100.0;
            let spb = 1. / (gridbeat.tempo as f32 / 100. / 60.0);

            let b = (gridbeat.beat_number + 3) % 4;
            // println!("{b} {idx}");
            beat = b as f32 + remainder / spb;
        } else if td.current_bpm > 0.0 {
            // Fallback when beatgrid is unavailable (e.g. immediately after load/master switch):
            // synthesize beat phase from timing + BPM so master beat updates keep flowing.
            let spb = 60.0 / td.current_bpm;
            let beats_elapsed = (time_now / spb).max(0.0);
            beat_idx = beats_elapsed.floor() as usize;
            beat = beats_elapsed % 4.0;
        }

        let tout = TrackTrackerResult {
            beat,
            original_bpm,
            timing_data_raw: td,
            beat_idx,
        };

        Ok(tout)
    }
}
