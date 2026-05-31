use std::{
    collections::HashMap,
    net::UdpSocket,
    path::PathBuf,
    sync::{mpsc, OnceLock},
    thread,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Deserializer, Serialize};

use crate::beatkeeper::{PhraseEntry, PhraseLabel, SongStructureInfo, TrackIdentityContext};
use crate::config::Config;
use crate::log::ScopedLogger;
use crate::song_follow::{
    active_segment_payload, inactive_payload, RuntimeSegment, SongRuntimeProfile,
};

use super::{ModuleCreateOutput, OutputModule};

// WLED UDP real-time protocols
// DRGB packet:  [0x02, timeout_secs, R, G, B, R, G, B, ...] for LEDs 0..N
// DNRGB packet: [0x04, timeout_secs, start_hi, start_lo, R, G, B, ...]
// WLED's receiver accepts UDP payloads up to 1472 bytes (`udp.cpp:UDP_IN_MAXSIZE`).
const DRGB_PROTOCOL: u8 = 0x02;
const DNRGB_PROTOCOL: u8 = 0x04;
const WLED_UDP_IN_MAXSIZE: usize = 1472;
const MAX_DRGB_LEDS_PER_PACKET: usize = (WLED_UDP_IN_MAXSIZE - 2) / 3;
const MAX_DNRGB_LEDS_PER_PACKET: usize = (WLED_UDP_IN_MAXSIZE - 4) / 3;
const WLED_DDP_DEFAULT_PORT: u16 = 4048;
const DDP_HEADER_LEN: usize = 10;
const DDP_FLAGS_VER1: u8 = 0x40;
const DDP_FLAGS_PUSH: u8 = 0x01;
const DDP_TYPE_RGB24: u8 = 0x0B;
const DDP_ID_DISPLAY: u8 = 0x01;
const DDP_CHANNELS_PER_PACKET: usize = 1440;
const MAX_DDP_LEDS_PER_PACKET: usize = DDP_CHANNELS_PER_PACKET / 3;
const DEFAULT_SEGMENT_SIZE: u32 = 6;
const DEFAULT_SPACER_SIZE: u32 = 6;
const DEFAULT_MIN_BRIGHTNESS: f32 = 0.0;
const DEFAULT_MAX_BRIGHTNESS: f32 = 1.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RealtimeProtocol {
    Udp,
    Ddp,
}

impl RealtimeProtocol {
    fn from_str(value: &str) -> Option<Self> {
        match value.to_lowercase().as_str() {
            "udp" | "drgb" | "dnrgb" => Some(Self::Udp),
            "ddp" => Some(Self::Ddp),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum PatternId {
    Solid,
    Alternating,
    ColorWave,
    StrobePulse,
    ColorBlocks,
    DotChase,
    Sparkle,
    PingPong,
    Wipe,
    Breathe,
    Comet,
    FillDrain,
    Marquee,
    SplitExpand,
    GradientShift,
    SegmentStrobe,
    Heartbeat,
    PixelBlocks,
    PixelBlocksPulse,
    PixelBlocksPingPong,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum ColorOrder {
    Rgb,
    Rbg,
    Grb,
    Gbr,
    Brg,
    Bgr,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum FadeType {
    Smooth,
    Sharp,
}

impl FadeType {
    fn from_str(value: &str) -> Option<Self> {
        match value.to_lowercase().as_str() {
            "smooth" => Some(FadeType::Smooth),
            "sharp" => Some(FadeType::Sharp),
            _ => None,
        }
    }

    fn as_str(&self) -> &'static str {
        match self {
            FadeType::Smooth => "smooth",
            FadeType::Sharp => "sharp",
        }
    }
}

impl ColorOrder {
    fn from_str(value: &str) -> Option<Self> {
        match value.to_lowercase().as_str() {
            "rgb" => Some(ColorOrder::Rgb),
            "rbg" => Some(ColorOrder::Rbg),
            "grb" => Some(ColorOrder::Grb),
            "gbr" => Some(ColorOrder::Gbr),
            "brg" => Some(ColorOrder::Brg),
            "bgr" => Some(ColorOrder::Bgr),
            _ => None,
        }
    }

    fn as_str(&self) -> &'static str {
        match self {
            ColorOrder::Rgb => "rgb",
            ColorOrder::Rbg => "rbg",
            ColorOrder::Grb => "grb",
            ColorOrder::Gbr => "gbr",
            ColorOrder::Brg => "brg",
            ColorOrder::Bgr => "bgr",
        }
    }

    fn map(&self, r: u8, g: u8, b: u8) -> (u8, u8, u8) {
        match self {
            ColorOrder::Rgb => (r, g, b),
            ColorOrder::Rbg => (r, b, g),
            ColorOrder::Grb => (g, r, b),
            ColorOrder::Gbr => (g, b, r),
            ColorOrder::Brg => (b, r, g),
            ColorOrder::Bgr => (b, g, r),
        }
    }
}

impl PatternId {
    fn from_str(value: &str) -> Option<Self> {
        match value.to_lowercase().as_str() {
            "solid" => Some(PatternId::Solid),
            "alternating" => Some(PatternId::Alternating),
            "colorwave" | "color_wave" | "color-wave" => Some(PatternId::ColorWave),
            "strobepulse" | "strobe_pulse" | "strobe-pulse" => Some(PatternId::StrobePulse),
            "colorblocks" | "color_blocks" | "color-blocks" => Some(PatternId::ColorBlocks),
            "dotchase" | "dot_chase" | "dot-chase" => Some(PatternId::DotChase),
            "sparkle" => Some(PatternId::Sparkle),
            "pingpong" | "ping_pong" | "ping-pong" => Some(PatternId::PingPong),
            "wipe" => Some(PatternId::Wipe),
            "breathe" => Some(PatternId::Breathe),
            "comet" => Some(PatternId::Comet),
            "filldrain" | "fill_drain" | "fill-drain" => Some(PatternId::FillDrain),
            "marquee" => Some(PatternId::Marquee),
            "splitexpand" | "split_expand" | "split-expand" => Some(PatternId::SplitExpand),
            "gradientshift" | "gradient_shift" | "gradient-shift" => Some(PatternId::GradientShift),
            "segmentstrobe" | "segment_strobe" | "segment-strobe" => Some(PatternId::SegmentStrobe),
            "heartbeat" => Some(PatternId::Heartbeat),
            "pixelblocks" | "pixel_blocks" | "pixel-blocks" | "pixelblockschase"
            | "pixel_blocks_chase" | "pixel-blocks-chase" => Some(PatternId::PixelBlocks),
            "pixelblockspulse" | "pixel_blocks_pulse" | "pixel-blocks-pulse" => {
                Some(PatternId::PixelBlocksPulse)
            }
            "pixelblockspingpong" | "pixel_blocks_ping_pong" | "pixel-blocks-ping-pong" => {
                Some(PatternId::PixelBlocksPingPong)
            }
            _ => None,
        }
    }

    fn as_str(&self) -> &'static str {
        match self {
            PatternId::Solid => "solid",
            PatternId::Alternating => "alternating",
            PatternId::ColorWave => "colorWave",
            PatternId::StrobePulse => "strobePulse",
            PatternId::ColorBlocks => "colorBlocks",
            PatternId::DotChase => "dotChase",
            PatternId::Sparkle => "sparkle",
            PatternId::PingPong => "pingPong",
            PatternId::Wipe => "wipe",
            PatternId::Breathe => "breathe",
            PatternId::Comet => "comet",
            PatternId::FillDrain => "fillDrain",
            PatternId::Marquee => "marquee",
            PatternId::SplitExpand => "splitExpand",
            PatternId::GradientShift => "gradientShift",
            PatternId::SegmentStrobe => "segmentStrobe",
            PatternId::Heartbeat => "heartbeat",
            PatternId::PixelBlocks => "pixelBlocksChase",
            PatternId::PixelBlocksPulse => "pixelBlocksPulse",
            PatternId::PixelBlocksPingPong => "pixelBlocksPingPong",
        }
    }
}

const AUTO_RANDOM_PATTERN_IDS_JSON: &str = include_str!("../../../shared/wledRandomPatternIds.json");
static AUTO_RANDOM_PATTERNS: OnceLock<Vec<PatternId>> = OnceLock::new();

fn auto_random_patterns() -> &'static [PatternId] {
    AUTO_RANDOM_PATTERNS
        .get_or_init(|| {
            let ids: Vec<String> = serde_json::from_str(AUTO_RANDOM_PATTERN_IDS_JSON)
                .expect("shared random WLED pattern bank must be valid JSON");
            let patterns: Vec<PatternId> = ids
                .iter()
                .map(|id| {
                    PatternId::from_str(id)
                        .unwrap_or_else(|| panic!("unknown shared random WLED pattern id: {id}"))
                })
                .collect();
            assert!(
                !patterns.is_empty(),
                "shared random WLED pattern bank cannot be empty"
            );
            patterns
        })
        .as_slice()
}

#[derive(Debug, Clone, Deserialize)]
struct PhraseOverrideCommand {
    phrase_index: Option<u16>,
    pattern: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PhraseOverride {
    id: Option<String>,
    enabled: Option<bool>,
    phrase_index: Option<u16>,
    pattern: PatternId,
    speed: f32,
    intensity: f32,
    priority: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BeatOverride {
    id: String,
    enabled: Option<bool>,
    start_beat: usize,
    end_beat: usize,
    pattern: PatternId,
    speed: f32,
    intensity: f32,
    priority: Option<i32>,
    updated_at: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
struct TrackAutomationRef {
    track_uid: Option<String>,
    analysis_sig: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct SetTrackAutomationCommand {
    track_uid: Option<String>,
    analysis_sig: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct PatchTrackAutomationCommand {
    track_uid: Option<String>,
    analysis_sig: Option<String>,
}

#[derive(Debug, Deserialize)]
struct WledCommand {
    #[serde(alias = "controlRevision", alias = "control_revision")]
    control_revision: Option<u64>,
    pattern: Option<String>,
    color: Option<[u8; 3]>,
    #[serde(alias = "colorOrder")]
    color_order: Option<String>,
    speed: Option<f32>,
    intensity: Option<f32>,
    reverse: Option<bool>,
    mode: Option<String>,
    #[serde(alias = "segmentSize")]
    segment_size: Option<u32>,
    #[serde(alias = "spacerSize")]
    spacer_size: Option<u32>,
    #[serde(
        default,
        alias = "travelSize",
        deserialize_with = "deserialize_nullable_u32"
    )]
    travel_size: Option<Option<u32>>,
    #[serde(alias = "fadeType")]
    fade_type: Option<FadeType>,
    #[serde(alias = "minBrightness")]
    min_brightness: Option<f32>,
    #[serde(alias = "maxBrightness")]
    max_brightness: Option<f32>,
    set_phrase_override: Option<PhraseOverrideCommand>,
    clear_overrides: Option<bool>,
    clear_phrase_override: Option<u16>,
    set_track_automation: Option<SetTrackAutomationCommand>,
    patch_track_automation: Option<PatchTrackAutomationCommand>,
    get_track_automation: Option<TrackAutomationRef>,
    delete_track_automation: Option<TrackAutomationRef>,
    list_track_automations: Option<bool>,
    song_runtime_profile: Option<SongRuntimeProfile>,
    song_follow: Option<String>,
}

#[derive(Debug, Clone, Copy)]
struct FrameParams {
    pattern: PatternId,
    beat: f32,
    beat_count: u32,
    color: (u8, u8, u8),
    led_count: usize,
    speed: f32,
    intensity: f32,
    reverse: bool,
    bar_in_phrase: u32,
    segment_size: u32,
    spacer_size: u32,
    travel_size: Option<u32>,
    fade_type: FadeType,
    min_brightness: f32,
    max_brightness: f32,
}

fn deserialize_nullable_u32<'de, D>(deserializer: D) -> Result<Option<Option<u32>>, D::Error>
where
    D: Deserializer<'de>,
{
    Option::<u32>::deserialize(deserializer).map(Some)
}

struct AutomationRepository;

impl AutomationRepository {
    fn load(_path: PathBuf, logger: &ScopedLogger) -> Self {
        // TODO(reconnect-automation-override): Replace this stub with file-backed load/persist
        // and restore set/patch/get/delete/list handlers to use the repository.
        let _ = logger;
        Self
    }
}

pub struct WledOutput {
    socket: UdpSocket,
    snapshot_socket: Option<UdpSocket>,
    logger: ScopedLogger,
    protocol: RealtimeProtocol,
    led_count: usize,
    mirror_output_count: usize,
    timeout: u8,
    beat: f32,
    color: (u8, u8, u8),
    beat_count: u32,
    active_pattern: PatternId,
    command_rx: mpsc::Receiver<WledCommand>,
    snapshot_every_nth: u32,
    snapshot_counter: u32,
    color_order: ColorOrder,
    speed: f32,
    intensity: f32,
    reverse: bool,
    last_manual_pattern: PatternId,
    last_manual_speed: f32,
    last_manual_intensity: f32,
    last_manual_reverse: bool,
    last_manual_fade_type: FadeType,
    auto_mode: bool,
    current_song_structure: Option<SongStructureInfo>,
    current_song_structure_track_key: Option<String>,
    current_phrase_idx: Option<usize>,
    current_abs_beat: usize,
    bar_in_phrase: u16,
    phrase_overrides: Vec<PhraseOverride>,
    beat_overrides: Vec<BeatOverride>,
    phrase_switch_count: u32,
    last_auto_color_idx: Option<usize>,
    active_track_identity: Option<TrackIdentityContext>,
    loaded_profile_revision: Option<u64>,
    profile_source: &'static str,
    resolved_source: &'static str,
    resolved_rule_id: Option<String>,
    random_phrase_patterns: HashMap<u16, PatternId>,
    random_assignment_seed: u32,
    random_assignment_track_key: Option<String>,
    last_auto_fallback_diagnostic: Option<String>,
    last_source_decision_log: Option<String>,
    ddp_sequence: u8,
    song_follow_mode: bool,
    song_runtime_profile: Option<SongRuntimeProfile>,
    awaiting_runtime_profile: bool,
    runtime_profile_request_id: u64,
    /// Normalized (title_key, artist_key) of the currently-loaded master track,
    /// using the same normalization the Electron bridge applies. The runtime
    /// profile is only honored when its keys match this. Avoids applying a
    /// previous track's saved config to a new track during the brief window
    /// before Electron pushes the replacement profile.
    current_master_track_keys: Option<(String, String)>,
    last_active_segment_id: Option<String>,
    segment_size: u32,
    spacer_size: u32,
    travel_size: Option<u32>,
    fade_type: FadeType,
    min_brightness: f32,
    max_brightness: f32,
    applied_control_revision: u64,
}

impl WledOutput {
    fn build_output_frame(&self) -> Vec<(u8, u8, u8)> {
        let frame = generate_frame(FrameParams {
            pattern: self.active_pattern,
            beat: self.beat,
            beat_count: self.beat_count,
            color: self.color,
            led_count: self.led_count,
            speed: self.speed,
            intensity: self.intensity,
            reverse: self.reverse,
            bar_in_phrase: self.bar_in_phrase as u32,
            segment_size: self.segment_size,
            spacer_size: self.spacer_size,
            travel_size: self.travel_size,
            fade_type: self.fade_type,
            min_brightness: self.min_brightness,
            max_brightness: self.max_brightness,
        });

        if self.mirror_output_count <= 1 || frame.is_empty() {
            return frame;
        }

        let mut mirrored = Vec::with_capacity(frame.len().saturating_mul(self.mirror_output_count));
        for _ in 0..self.mirror_output_count {
            mirrored.extend(frame.iter().copied());
        }
        mirrored
    }

    fn active_track_key(&self) -> Option<String> {
        self.active_track_identity.as_ref().map(track_identity_key)
    }

    fn reset_master_timing_context(&mut self) {
        self.current_phrase_idx = None;
        self.current_abs_beat = 0;
        self.bar_in_phrase = 0;
        self.beat = 0.0;
        self.beat_count = 0;
    }

    fn apply_last_manual_output(&mut self, resolved_source: &'static str) {
        self.active_pattern = self.last_manual_pattern;
        self.speed = self.last_manual_speed;
        self.intensity = self.last_manual_intensity;
        self.reverse = self.last_manual_reverse;
        self.fade_type = self.last_manual_fade_type;
        self.resolved_source = resolved_source;
        self.resolved_rule_id = None;
    }

    fn clear_auto_fallback_diagnostic(&mut self) {
        self.last_auto_fallback_diagnostic = None;
    }

    fn send_snapshot_now(&self, frame: &[(u8, u8, u8)]) {
        let snapshot: Vec<[u8; 3]> = frame.iter().map(|(r, g, b)| [*r, *g, *b]).collect();
        self.send_snapshot_json(&snapshot);
    }

    fn send_snapshot_json<T: Serialize + ?Sized>(&self, payload: &T) {
        if let Some(socket) = &self.snapshot_socket {
            if let Ok(s) = serde_json::to_string(payload) {
                let _ = socket.send(s.as_bytes());
            }
        }
    }

    fn push_output_update(&mut self) {
        let frame = self.build_output_frame();
        self.send_frame(&frame);
        self.send_snapshot_now(&frame);
        self.send_state_update();
    }

    fn send_current_frame(&mut self, include_snapshot: bool) {
        let frame = self.build_output_frame();
        self.send_frame(&frame);
        if include_snapshot {
            self.send_snapshot_if_needed(&frame);
        }
    }

    fn log_auto_fallback_if_changed(&mut self, trigger: &str) {
        let structure = self.current_song_structure.as_ref();
        let phrase_count = structure.map(|ss| ss.phrases.len()).unwrap_or(0);
        let current_phrase_idx = self.current_phrase_idx;
        let current_phrase_index = current_phrase_idx.and_then(|idx| {
            structure
                .and_then(|ss| ss.phrases.get(idx))
                .map(|phrase| phrase.index)
        });
        let deck_phrase_available = current_phrase_idx
            .and_then(|idx| structure.and_then(|ss| ss.phrases.get(idx)))
            .is_some();
        let track_key = self
            .active_track_key()
            .unwrap_or_else(|| "none".to_string());

        let diagnostic = format!(
            "trigger={trigger}, auto_mode={}, has_song_structure={}, phrase_count={}, current_phrase_idx={:?}, current_phrase_index={:?}, deck_phrase_available={}, current_abs_beat={}, track_identity={}",
            self.auto_mode,
            structure.is_some(),
            phrase_count,
            current_phrase_idx,
            current_phrase_index,
            deck_phrase_available,
            self.current_abs_beat,
            track_key
        );

        if self.last_auto_fallback_diagnostic.as_deref() != Some(diagnostic.as_str()) {
            self.last_auto_fallback_diagnostic = Some(diagnostic);
        }
    }

    fn log_master_source_decision(&mut self, trigger: &str) {
        let (title_key, artist_key) = self
            .current_master_track_keys
            .clone()
            .unwrap_or_else(|| ("".to_string(), "".to_string()));
        if title_key.is_empty() && artist_key.is_empty() {
            return;
        }

        let song_structure_phrase_count = self
            .current_song_structure
            .as_ref()
            .map(|structure| structure.phrases.len())
            .unwrap_or(0);
        let runtime_segment_count = self
            .song_runtime_profile
            .as_ref()
            .map(|profile| profile.segments.len())
            .unwrap_or(0);

        let source = if !self.auto_mode {
            "manual"
        } else if self.awaiting_runtime_profile {
            "pending config lookup"
        } else if self.has_saved_profile() {
            "saved config"
        } else if song_structure_phrase_count == 0 && runtime_segment_count == 0 {
            "auto random unavailable"
        } else {
            "auto random"
        };
        let signature = format!(
            "{title_key}|{artist_key}|{}|{}|{}|{}|{}|{}|{}",
            self.auto_mode,
            self.song_follow_mode,
            self.profile_source,
            self.resolved_source,
            self.awaiting_runtime_profile,
            song_structure_phrase_count,
            runtime_segment_count,
        );

        if self.last_source_decision_log.as_deref() == Some(signature.as_str()) {
            return;
        }
        self.last_source_decision_log = Some(signature);

        self.logger.info(&format!(
            "WLED: Master song source decision (trigger={trigger}, title_key={title_key}, artist_key={artist_key}, source={source}, mode={}, profile_source={}, resolved_source={}, awaiting_runtime_profile={}, song_structure_phrase_count={}, runtime_segment_count={})",
            if self.auto_mode { "auto" } else { "manual" },
            self.profile_source,
            self.resolved_source,
            self.awaiting_runtime_profile,
            song_structure_phrase_count,
            runtime_segment_count,
        ));
    }

    fn has_empty_auto_override_profile(&self) -> bool {
        self.loaded_profile_revision.is_some()
            && self.phrase_overrides.is_empty()
            && self.beat_overrides.is_empty()
    }

    fn apply_empty_override_output(&mut self) {
        self.intensity = 0.0;
        self.resolved_source = "auto_override_empty";
        self.resolved_rule_id = None;
    }

    fn apply_current_phrase_if_available(&mut self) {
        if !self.auto_mode {
            self.clear_auto_fallback_diagnostic();
            self.apply_last_manual_output("manual");
            self.push_output_update();
            return;
        }

        if self.has_empty_auto_override_profile() {
            self.clear_auto_fallback_diagnostic();
            self.apply_empty_override_output();
            self.push_output_update();
            return;
        }

        let active_phrase = self.current_song_structure.as_ref().and_then(|structure| {
            self.current_phrase_idx
                .and_then(|idx| structure.phrases.get(idx).cloned().map(|p| (p, idx)))
                .or_else(|| {
                    structure
                        .phrases
                        .iter()
                        .rposition(|phrase| (phrase.start_beat as usize) <= self.current_abs_beat)
                        .and_then(|idx| structure.phrases.get(idx).cloned().map(|p| (p, idx)))
                })
        });

        if self.awaiting_runtime_profile {
            self.apply_last_manual_output("pending_runtime_profile");
            self.push_output_update();
            return;
        }

        if let Some((phrase, idx)) = active_phrase {
            self.clear_auto_fallback_diagnostic();
            self.apply_phrase_pattern(&phrase, idx);
        } else {
            self.apply_last_manual_output("auto_fallback_manual");
            self.log_auto_fallback_if_changed("apply_current_phrase_if_available");
            self.push_output_update();
        }
    }

    fn sync_phrase_from_current_beat(&mut self) {
        if self.awaiting_runtime_profile {
            self.apply_current_phrase_if_available();
            return;
        }

        let resolved_phrase = self.current_song_structure.as_ref().and_then(|structure| {
            structure
                .phrases
                .iter()
                .rposition(|phrase| (phrase.start_beat as usize) <= self.current_abs_beat)
                .and_then(|idx| {
                    structure
                        .phrases
                        .get(idx)
                        .cloned()
                        .map(|phrase| (phrase, idx))
                })
        });

        if let Some((phrase, idx)) = resolved_phrase {
            let already_active = self.current_phrase_idx == Some(idx)
                && self
                    .current_song_structure
                    .as_ref()
                    .and_then(|structure| structure.phrases.get(idx))
                    .map(|current| current.index)
                    == Some(phrase.index);

            if !already_active {
                self.apply_phrase_pattern(&phrase, idx);
                return;
            }
        }

        if self.auto_mode && !self.beat_overrides.is_empty() {
            self.apply_current_phrase_if_available();
        }
    }

    fn reset_random_phrase_assignments(&mut self, identity: Option<&TrackIdentityContext>) {
        self.random_phrase_patterns.clear();
        self.random_assignment_seed = runtime_random_seed();
        self.random_assignment_track_key = identity.map(track_identity_key);
    }

    fn random_pattern_for_phrase(&mut self, phrase: &PhraseEntry, phrase_idx: usize) -> PatternId {
        if let Some(pattern) = self.random_phrase_patterns.get(&phrase.index) {
            return *pattern;
        }

        let pattern =
            seeded_random_pattern_for_phrase(self.random_assignment_seed, phrase, phrase_idx);
        self.random_phrase_patterns.insert(phrase.index, pattern);
        pattern
    }

    fn load_automation_for_active_identity(&mut self) {
        self.phrase_overrides.clear();
        self.beat_overrides.clear();
        self.loaded_profile_revision = None;
        if !self.has_saved_profile() {
            self.profile_source = "none";
        }
        self.resolved_source = mode_resolved_source(self.auto_mode);
        self.resolved_rule_id = None;
        // TODO(reconnect-automation-override): Load overrides for active track identity
        // from the repository here, set loaded_profile_revision/profile_source, then
        // call apply_current_phrase_if_available() so override resolution is restored.
        self.logger
            .info("WLED: Automation overrides disconnected; using non-persistent auto behavior");
        self.apply_current_phrase_if_available();
    }

    fn resolve_beat_override(&self, beat_idx: usize) -> Option<&BeatOverride> {
        self.beat_overrides
            .iter()
            .filter(|rule| {
                rule.enabled.unwrap_or(true)
                    && beat_idx >= rule.start_beat
                    && beat_idx <= rule.end_beat
            })
            .max_by(|a, b| {
                let pa = a.priority.unwrap_or(0);
                let pb = b.priority.unwrap_or(0);
                pa.cmp(&pb)
                    .then_with(|| a.updated_at.unwrap_or(0).cmp(&b.updated_at.unwrap_or(0)))
            })
    }

    fn resolve_phrase_override(&self, phrase_index: u16) -> Option<&PhraseOverride> {
        let specific = self
            .phrase_overrides
            .iter()
            .find(|o| o.enabled.unwrap_or(true) && o.phrase_index == Some(phrase_index));
        let wildcard = self
            .phrase_overrides
            .iter()
            .find(|o| o.enabled.unwrap_or(true) && o.phrase_index.is_none());
        specific.or(wildcard)
    }

    fn random_pattern_for_phrase_preview(
        &self,
        phrase: &PhraseEntry,
        phrase_idx: usize,
    ) -> PatternId {
        if let Some(pattern) = self.random_phrase_patterns.get(&phrase.index) {
            return *pattern;
        }

        seeded_random_pattern_for_phrase(self.random_assignment_seed, phrase, phrase_idx)
    }

    fn build_resolved_phrase_map(&self) -> serde_json::Map<String, serde_json::Value> {
        let mut resolved = serde_json::Map::new();

        if let Some(profile) = self
            .active_runtime_profile()
            .filter(|p| self.should_apply_song_follow_profile() && p.source == "saved")
        {
            for (segment_idx, segment) in profile.segments.iter().enumerate() {
                resolved.insert(
                    segment_idx.to_string(),
                    serde_json::json!({
                        "pattern": segment.pattern_id,
                        "color": segment.color,
                        "speed": segment.speed,
                        "intensity": segment.intensity,
                        "reverse": segment.reverse,
                        "source": "song_follow",
                        "rule_id": segment.id,
                        "enabled": true,
                        "priority": 0,
                        "start_beat": segment.start_beat,
                        "end_beat": segment.end_beat,
                        "off": false,
                        "segment_size": segment.segment_size,
                        "spacer_size": segment.spacer_size,
                        "travel_size": segment.travel_size,
                        "fade_type": segment.fade_type.as_deref(),
                        "decay_ms": segment.decay_ms,
                        "min_brightness": segment.min_brightness,
                        "max_brightness": segment.max_brightness,
                    }),
                );
            }

            return resolved;
        }

        if self.awaiting_runtime_profile {
            return resolved;
        }

        let Some(structure) = self.current_song_structure.as_ref() else {
            return resolved;
        };

        for (phrase_idx, phrase) in structure.phrases.iter().enumerate() {
            let mut source = if self.auto_mode {
                "auto_randomized"
            } else {
                "manual"
            };
            let mut rule_id: Option<String> = None;
            let mut start_beat: Option<usize> = None;
            let mut end_beat: Option<usize> = None;
            let mut priority = 0;
            let mut enabled = true;
            let mut off = false;

            let (pattern, speed, intensity, reverse) = if !self.auto_mode {
                (
                    self.last_manual_pattern,
                    self.last_manual_speed,
                    self.last_manual_intensity,
                    self.last_manual_reverse,
                )
            } else if self.has_empty_auto_override_profile() {
                source = "auto_override_empty";
                off = true;
                (
                    self.last_manual_pattern,
                    self.last_manual_speed,
                    0.0,
                    self.last_manual_reverse,
                )
            } else if let Some(rule) = self.resolve_beat_override(phrase.start_beat as usize) {
                source = "auto_override";
                rule_id = Some(rule.id.clone());
                start_beat = Some(rule.start_beat);
                end_beat = Some(rule.end_beat);
                priority = rule.priority.unwrap_or(0);
                enabled = rule.enabled.unwrap_or(true);
                (
                    rule.pattern,
                    rule.speed,
                    rule.intensity,
                    self.last_manual_reverse,
                )
            } else if let Some(rule) = self.resolve_phrase_override(phrase.index) {
                source = "auto_override";
                rule_id = rule.id.clone();
                priority = rule.priority.unwrap_or(0);
                enabled = rule.enabled.unwrap_or(true);
                (
                    rule.pattern,
                    rule.speed,
                    rule.intensity,
                    self.last_manual_reverse,
                )
            } else {
                (
                    self.random_pattern_for_phrase_preview(phrase, phrase_idx),
                    self.last_manual_speed,
                    self.last_manual_intensity,
                    self.last_manual_reverse,
                )
            };

            let (color_idx, _color_name_seeded, _color_rgb_seeded) = auto_color_for_phrase(
                phrase,
                phrase_idx,
                self.active_track_identity
                    .as_ref()
                    .map(|x| hash_str_to_u32(&x.analysis_sig))
                    .unwrap_or(self.phrase_switch_count),
            );
            let (_color_name, color_rgb) = AUTO_COLOR_PALETTE[color_idx];

            resolved.insert(
                phrase.index.to_string(),
                serde_json::json!({
                    "pattern": pattern.as_str(),
                    "color": [color_rgb.0, color_rgb.1, color_rgb.2],
                    "speed": speed,
                    "intensity": intensity,
                    "reverse": reverse,
                    "source": source,
                    "rule_id": rule_id,
                    "enabled": enabled,
                    "priority": priority,
                    "start_beat": start_beat,
                    "end_beat": end_beat,
                    "off": off,
                }),
            );
        }

        resolved
    }

    pub fn create(conf: Config, logger: ScopedLogger) -> ModuleCreateOutput {
        let source = conf.get_or_default("source", "0.0.0.0:0".to_string());
        let socket = match UdpSocket::bind(&source) {
            Ok(s) => s,
            Err(e) => {
                logger.err(&format!(
                    "WLED: Failed to bind source socket '{source}': {e}"
                ));
                return Err(());
            }
        };

        let protocol_value = conf.get_or_default("protocol", "udp".to_string());
        let protocol = match RealtimeProtocol::from_str(&protocol_value) {
            Some(protocol) => protocol,
            None => {
                logger.err(&format!(
                    "WLED: Unknown realtime protocol '{protocol_value}', using udp"
                ));
                RealtimeProtocol::Udp
            }
        };
        let destination = conf.get_or_default(
            "destination",
            match protocol {
                RealtimeProtocol::Udp => "192.168.1.100:21324".to_string(),
                RealtimeProtocol::Ddp => format!("192.168.1.100:{WLED_DDP_DEFAULT_PORT}"),
            },
        );
        if let Err(e) = socket.connect(&destination) {
            logger.err(&format!(
                "WLED: Failed to connect to destination '{destination}': {e}"
            ));
            return Err(());
        }

        let led_count = conf.get_or_default("led_count", 30usize);
        let configured_mirror_output_count = conf.get_or_default("mirror_output_count", 1usize);
        let mirror_output_count = configured_mirror_output_count.max(1);
        let _ = configured_mirror_output_count;
        let timeout = conf.get_or_default("timeout", 2u8);
        let command_port = conf.get_or_default("command_port", "127.0.0.1:21325".to_string());
        let snapshot_destination =
            conf.get_or_default("snapshot_destination", "127.0.0.1:4461".to_string());
        let snapshot_every_nth = conf.get_or_default("snapshot_every_nth", 3u32);
        let color_order_value = conf.get_or_default("color_order", "rgb".to_string());
        let color_order = match ColorOrder::from_str(&color_order_value) {
            Some(order) => order,
            None => {
                logger.err(&format!(
                    "WLED: Unknown color_order '{color_order_value}', using rgb"
                ));
                ColorOrder::Rgb
            }
        };

        let (command_tx, command_rx) = mpsc::channel();
        match UdpSocket::bind(&command_port) {
            Ok(command_socket) => {
                thread::spawn(move || {
                    let mut buf = [0u8; 65535];
                    loop {
                        let (len, _) = match command_socket.recv_from(&mut buf) {
                            Ok(result) => result,
                            Err(_) => {
                                continue;
                            }
                        };

                        match serde_json::from_slice::<WledCommand>(&buf[..len]) {
                            Ok(cmd) => {
                                let _ = command_tx.send(cmd);
                            }
                            Err(err) => {
                                eprintln!(
                                    "WLED: Failed to parse command UDP datagram (bytes={len}): {err}"
                                );
                            }
                        }
                    }
                });
            }
            Err(e) => {
                logger.err(&format!(
                    "WLED: Failed to bind command port '{command_port}': {e}"
                ));
            }
        }

        let snapshot_socket = match UdpSocket::bind("0.0.0.0:0") {
            Ok(s) => {
                if let Err(e) = s.connect(&snapshot_destination) {
                    logger.err(&format!(
                        "WLED: Failed to connect snapshot destination '{snapshot_destination}': {e}"
                    ));
                    None
                } else {
                    Some(s)
                }
            }
            Err(e) => {
                logger.err(&format!("WLED: Failed to bind snapshot socket: {e}"));
                None
            }
        };

        let effective_led_count = led_count.saturating_mul(mirror_output_count);
        let _ = effective_led_count;

        let auto_mode = conf.get_or_default("auto_mode", true);
        let automations_path =
            conf.get_or_default("automations_path", "./data/automations.json".to_string());
        AutomationRepository::load(PathBuf::from(&automations_path), &logger);

        Ok(Box::new(WledOutput {
            socket,
            snapshot_socket,
            logger,
            protocol,
            led_count,
            mirror_output_count,
            timeout,
            beat: 0.0,
            color: (200, 200, 200),
            beat_count: 0,
            active_pattern: PatternId::Alternating,
            command_rx,
            snapshot_every_nth,
            snapshot_counter: 0,
            color_order,
            speed: 1.0,
            intensity: 1.0,
            reverse: false,
            last_manual_pattern: PatternId::Alternating,
            last_manual_speed: 1.0,
            last_manual_intensity: 1.0,
            last_manual_reverse: false,
            last_manual_fade_type: FadeType::Smooth,
            auto_mode,
            current_song_structure: None,
            current_song_structure_track_key: None,
            current_phrase_idx: None,
            current_abs_beat: 0,
            bar_in_phrase: 0,
            phrase_overrides: Vec::new(),
            beat_overrides: Vec::new(),
            phrase_switch_count: 0,
            last_auto_color_idx: None,
            active_track_identity: None,
            loaded_profile_revision: None,
            profile_source: "none",
            resolved_source: mode_resolved_source(auto_mode),
            resolved_rule_id: None,
            random_phrase_patterns: HashMap::new(),
            random_assignment_seed: runtime_random_seed(),
            random_assignment_track_key: None,
            last_auto_fallback_diagnostic: None,
            last_source_decision_log: None,
            ddp_sequence: 0,
            song_follow_mode: false,
            song_runtime_profile: None,
            awaiting_runtime_profile: false,
            runtime_profile_request_id: 0,
            current_master_track_keys: None,
            last_active_segment_id: None,
            segment_size: DEFAULT_SEGMENT_SIZE,
            spacer_size: DEFAULT_SPACER_SIZE,
            travel_size: None,
            fade_type: FadeType::Smooth,
            min_brightness: DEFAULT_MIN_BRIGHTNESS,
            max_brightness: DEFAULT_MAX_BRIGHTNESS,
            applied_control_revision: 0,
        }))
    }

    fn handle_mode_command(&mut self, mode: &str) {
        match mode {
            "auto" => {
                if self.song_follow_mode {
                    self.handle_song_follow_command("off");
                }
                let was_auto = self.auto_mode;
                self.auto_mode = true;
                if !was_auto {
                    self.apply_current_phrase_if_available();
                }
            }
            "manual" => {
                if self.song_follow_mode {
                    self.handle_song_follow_command("off");
                }
                self.auto_mode = false;
                self.apply_last_manual_output("manual");
            }
            "songFollow" | "songfollow" | "song_follow" => {
                self.handle_song_follow_command("on");
            }
            other => {
                self.logger.err(&format!("WLED: Unknown mode '{other}'"));
            }
        }
    }

    fn handle_pattern_command(&mut self, pattern: &str, explicit_mode: bool) {
        match PatternId::from_str(pattern) {
            Some(id) => {
                self.active_pattern = id;
                self.last_manual_pattern = id;
                if self.auto_mode && !explicit_mode {
                    self.auto_mode = false;
                }
                if !self.auto_mode {
                    self.resolved_source = "manual";
                    self.resolved_rule_id = None;
                }
            }
            None => {
                self.logger
                    .err(&format!("WLED: Unknown pattern id '{pattern}' in command"));
            }
        }
    }

    fn handle_color_command(&mut self, color: [u8; 3]) {
        if self.auto_mode {
            return;
        }

        self.color = (color[0], color[1], color[2]);
    }

    fn handle_color_order_command(&mut self, color_order: &str) {
        match ColorOrder::from_str(color_order) {
            Some(order) => {
                self.color_order = order;
            }
            None => {
                self.logger.err(&format!(
                    "WLED: Unknown color order '{color_order}' in command"
                ));
            }
        }
    }

    fn handle_speed_command(&mut self, speed: f32) {
        if !self.auto_mode {
            self.speed = clamp_to_allowed_speed(speed);
            self.last_manual_speed = self.speed;
        }
    }

    fn handle_intensity_command(&mut self, intensity: f32) {
        let clamped = intensity.clamp(0.0, 1.0);
        self.last_manual_intensity = clamped;
        self.intensity = clamped;
    }

    fn handle_reverse_command(&mut self, reverse: bool) {
        self.last_manual_reverse = reverse;
        if !self.auto_mode {
            self.reverse = reverse;
        }
    }

    fn handle_fade_type_command(&mut self, fade_type: FadeType) {
        self.last_manual_fade_type = fade_type;
        if !self.auto_mode {
            self.fade_type = fade_type;
        }
    }

    fn handle_set_phrase_override_command(&mut self, override_cmd: PhraseOverrideCommand) {
        let _ = (&override_cmd.phrase_index, &override_cmd.pattern);
    }

    fn handle_clear_overrides_command(&mut self) {}

    fn handle_clear_phrase_override_command(&mut self, idx: u16) {
        let _ = idx;
    }

    fn handle_set_track_automation_command(&mut self, command: SetTrackAutomationCommand) {
        // TODO(reconnect-automation-override): Re-enable command handlers by
        // validating payloads, persisting with repository, and applying to active track.
        let _ = (&command.track_uid, &command.analysis_sig);
    }

    fn handle_patch_track_automation_command(&mut self, command: PatchTrackAutomationCommand) {
        let _ = (&command.track_uid, &command.analysis_sig);
    }

    fn handle_get_track_automation_command(&mut self, command: TrackAutomationRef) {
        let _ = (&command.track_uid, &command.analysis_sig);
    }

    fn handle_delete_track_automation_command(&mut self, command: TrackAutomationRef) {
        let _ = (&command.track_uid, &command.analysis_sig);
    }

    fn handle_list_track_automations_command(&self) {}

    fn broadcast_snapshot_json(&self, payload: &serde_json::Value) {
        self.send_snapshot_json(payload);
    }

    fn handle_song_runtime_profile_command(&mut self, profile: SongRuntimeProfile) {
        let incoming_epoch = profile.track_epoch;
        if let Some(request_id) = profile.request_id {
            if request_id != self.runtime_profile_request_id {
                self.logger.info(&format!(
                    "WLED: Ignoring stale runtime profile response (request_id={}, current_request_id={}, source={}, segment_count={})",
                    request_id,
                    self.runtime_profile_request_id,
                    profile.source,
                    profile.segments.len(),
                ));
                return;
            }
        }

        if let Some(existing) = &self.song_runtime_profile {
            if existing.track_epoch > incoming_epoch {
                return;
            }
        }

        let matches_current_track = match &self.current_master_track_keys {
            Some((title_key, artist_key)) => {
                profile.title_key == *title_key && profile.artist_key == *artist_key
            }
            None => true,
        };
        if !matches_current_track {
            let (current_title_key, current_artist_key) = self
                .current_master_track_keys
                .clone()
                .unwrap_or_else(|| (String::new(), String::new()));
            self.logger.info(&format!(
                "WLED: Ignoring runtime profile for non-current track (profile_title_key={}, profile_artist_key={}, current_title_key={}, current_artist_key={}, source={}, segment_count={})",
                profile.title_key,
                profile.artist_key,
                current_title_key,
                current_artist_key,
                profile.source,
                profile.segments.len(),
            ));
            return;
        }

        let source = profile
            .resolution
            .as_ref()
            .map(|resolution| resolution.profile_source.clone())
            .unwrap_or_else(|| profile.source.clone());
        let ephemeral_structure = structure_from_ephemeral_profile(&profile);
        self.song_runtime_profile = Some(profile);
        self.awaiting_runtime_profile = false;
        self.profile_source = match source.as_str() {
            "saved" => "saved",
            "ephemeral" => "ephemeral",
            _ => "none",
        };
        if self.profile_source == "none" {
            self.current_song_structure = None;
            self.current_song_structure_track_key = None;
        }
        if self
            .current_song_structure
            .as_ref()
            .is_none_or(|structure| structure.phrases.is_empty())
        {
            if let Some(structure) = ephemeral_structure {
                self.current_song_structure = Some(structure);
                self.current_song_structure_track_key = self.active_track_key();
            }
        }
        self.last_active_segment_id = None;
        if self.auto_mode
            && !self.song_follow_mode
            && self.has_saved_profile()
            && self.current_abs_beat == 0
            && self.current_phrase_idx.is_some()
        {
            self.apply_current_phrase_if_available();
        } else if self.should_apply_song_follow_profile() {
            self.apply_song_follow_for_beat();
            self.push_output_update();
        } else if self.auto_mode {
            // Use sync_phrase_from_current_beat rather than apply_current_phrase_if_available
            // so we derive the active phrase from current_abs_beat even when current_phrase_idx
            // is None (phrase events during awaiting_runtime_profile don't set it).
            if self.profile_source == "none" {
                self.apply_current_phrase_if_available();
            } else {
                self.sync_phrase_from_current_beat();
            }
        }
        self.log_master_source_decision("runtime_profile");
    }

    fn apply_song_follow_idle(&mut self) {
        self.intensity = 0.0;
        self.resolved_source = "song_follow_gap";
        self.resolved_rule_id = None;

        if self.last_active_segment_id.is_some() {
            if let Some(profile) = &self.song_runtime_profile {
                let payload = inactive_payload(profile.track_epoch);
                self.broadcast_snapshot_json(&payload);
            }
            self.last_active_segment_id = None;
        }
    }

    fn handle_song_follow_command(&mut self, mode: &str) {
        match mode {
            "enabled" | "on" | "true" => {
                let was_enabled = self.song_follow_mode;
                self.song_follow_mode = true;
                if !was_enabled {
                    self.last_active_segment_id = None;
                    if self.song_runtime_profile.is_some() {
                        self.apply_song_follow_for_beat();
                    } else {
                        self.apply_song_follow_idle();
                    }
                }
            }
            "disabled" | "off" | "false" => {
                let was_enabled = self.song_follow_mode;
                self.song_follow_mode = false;
                if was_enabled {
                    if let Some(profile) = &self.song_runtime_profile {
                        let payload = inactive_payload(profile.track_epoch);
                        self.broadcast_snapshot_json(&payload);
                    }
                    self.last_active_segment_id = None;
                    if self.auto_mode {
                        self.apply_current_phrase_if_available();
                    } else {
                        self.apply_last_manual_output("manual");
                    }
                }
            }
            other => {
                self.logger
                    .err(&format!("WLED: Unknown song_follow mode '{other}'"));
            }
        }
    }

    fn apply_runtime_segment_settings(
        &mut self,
        segment: &RuntimeSegment,
        log_unknown_pattern: bool,
    ) {
        if let Some(pattern) = PatternId::from_str(&segment.pattern_id) {
            self.active_pattern = pattern;
        } else if log_unknown_pattern {
            let _ = log_unknown_pattern;
        }
        self.color = (segment.color[0], segment.color[1], segment.color[2]);
        self.speed = clamp_to_allowed_speed(segment.speed);
        self.intensity = segment.intensity.clamp(0.0, 1.0);
        self.reverse = segment.reverse;
        self.segment_size = segment.segment_size.unwrap_or(DEFAULT_SEGMENT_SIZE).max(1);
        self.spacer_size = segment.spacer_size.unwrap_or(DEFAULT_SPACER_SIZE);
        self.travel_size = segment.travel_size.map(|value| value.max(1));
        self.fade_type = segment
            .fade_type
            .as_deref()
            .and_then(FadeType::from_str)
            .unwrap_or(FadeType::Smooth);
        let (min_brightness, max_brightness) = normalize_brightness_range(
            segment.min_brightness.unwrap_or(DEFAULT_MIN_BRIGHTNESS),
            segment.max_brightness.unwrap_or(DEFAULT_MAX_BRIGHTNESS),
        );
        self.min_brightness = min_brightness;
        self.max_brightness = max_brightness;
    }

    fn apply_song_follow_segment(&mut self, segment: &RuntimeSegment, track_epoch: u64) {
        self.apply_runtime_segment_settings(segment, true);
        self.resolved_source = "song_follow";
        self.resolved_rule_id = Some(segment.id.clone());
        self.bar_in_phrase = 8;

        if self.last_active_segment_id.as_deref() != Some(segment.id.as_str()) {
            let payload = active_segment_payload(track_epoch, segment);
            self.broadcast_snapshot_json(&payload);
            self.last_active_segment_id = Some(segment.id.clone());
        }
    }

    fn apply_song_follow_gap(&mut self, track_epoch: u64) {
        self.intensity = 0.0;
        self.resolved_source = "song_follow_gap";
        self.resolved_rule_id = None;

        if self.last_active_segment_id.is_some() {
            let payload = inactive_payload(track_epoch);
            self.broadcast_snapshot_json(&payload);
            self.last_active_segment_id = None;
        }
    }

    fn apply_song_follow_for_beat(&mut self) {
        if !self.should_apply_song_follow_profile() {
            return;
        }
        let (selected_segment, track_epoch) = match self.active_runtime_profile() {
            Some(profile) => {
                let selected = profile
                    .segment_for_beat(self.current_abs_beat)
                    .or_else(|| {
                        if self.current_abs_beat == 0 {
                            profile.segments.first()
                        } else {
                            None
                        }
                    })
                    .cloned();
                (selected, profile.track_epoch)
            }
            None => {
                if self.song_follow_mode {
                    self.apply_song_follow_idle();
                }
                return;
            }
        };

        match selected_segment {
            Some(segment) => self.apply_song_follow_segment(&segment, track_epoch),
            None => {
                if self.song_follow_mode {
                    self.apply_song_follow_gap(track_epoch);
                }
                // In auto mode with a saved profile: beat falls in a gap between
                // segments, so leave the current pattern unchanged.
            }
        }
    }

    fn apply_commands(&mut self) {
        while let Ok(cmd) = self.command_rx.try_recv() {
            if let Some(revision) = cmd.control_revision {
                if revision < self.applied_control_revision {
                    continue;
                }
                self.applied_control_revision = revision;
            }

            let explicit_mode = cmd.mode.is_some();

            if let Some(mode) = cmd.mode.as_deref() {
                self.handle_mode_command(mode);
            }

            if let Some(pattern) = cmd.pattern.as_deref() {
                self.handle_pattern_command(pattern, explicit_mode);
            }

            if let Some(color) = cmd.color {
                self.handle_color_command(color);
            }

            if let Some(color_order) = cmd.color_order.as_deref() {
                self.handle_color_order_command(color_order);
            }

            if let Some(speed) = cmd.speed {
                self.handle_speed_command(speed);
            }

            if let Some(intensity) = cmd.intensity {
                self.handle_intensity_command(intensity);
            }

            if let Some(reverse) = cmd.reverse {
                self.handle_reverse_command(reverse);
            }

            if let Some(seg) = cmd.segment_size {
                self.segment_size = seg.max(1);
            }

            if let Some(spc) = cmd.spacer_size {
                self.spacer_size = spc;
            }

            if let Some(travel) = cmd.travel_size {
                self.travel_size = travel.map(|value| value.max(1));
            }

            if let Some(fade_type) = cmd.fade_type {
                self.handle_fade_type_command(fade_type);
            }

            if cmd.min_brightness.is_some() || cmd.max_brightness.is_some() {
                let min_brightness = cmd.min_brightness.unwrap_or(self.min_brightness);
                let max_brightness = cmd.max_brightness.unwrap_or(self.max_brightness);
                let (min_brightness, max_brightness) =
                    normalize_brightness_range(min_brightness, max_brightness);
                self.min_brightness = min_brightness;
                self.max_brightness = max_brightness;
            }

            if let Some(override_cmd) = cmd.set_phrase_override {
                self.handle_set_phrase_override_command(override_cmd);
            }

            if cmd.clear_overrides == Some(true) {
                self.handle_clear_overrides_command();
            }

            if let Some(idx) = cmd.clear_phrase_override {
                self.handle_clear_phrase_override_command(idx);
            }

            if let Some(set_cmd) = cmd.set_track_automation {
                self.handle_set_track_automation_command(set_cmd);
            }

            if let Some(patch_cmd) = cmd.patch_track_automation {
                self.handle_patch_track_automation_command(patch_cmd);
            }

            if let Some(get_cmd) = cmd.get_track_automation {
                self.handle_get_track_automation_command(get_cmd);
            }

            if let Some(delete_cmd) = cmd.delete_track_automation {
                self.handle_delete_track_automation_command(delete_cmd);
            }

            if cmd.list_track_automations == Some(true) {
                self.handle_list_track_automations_command();
            }

            if let Some(profile) = cmd.song_runtime_profile {
                self.handle_song_runtime_profile_command(profile);
            }

            if let Some(mode) = cmd.song_follow.as_deref() {
                self.handle_song_follow_command(mode);
            }

            self.send_state_update();
        }
    }

    fn send_frame(&mut self, frame: &[(u8, u8, u8)]) {
        match self.protocol {
            RealtimeProtocol::Udp => self.send_udp_frame(frame),
            RealtimeProtocol::Ddp => self.send_ddp_frame(frame),
        }
    }

    fn send_udp_frame(&mut self, frame: &[(u8, u8, u8)]) {
        // WLED accepts up to 1472 bytes per realtime UDP packet. That fits 490 LEDs with the
        // plain DRGB protocol (2-byte header) before we need to fall back to DNRGB chunking.
        if frame.len() <= MAX_DRGB_LEDS_PER_PACKET {
            let mut buf = Vec::with_capacity(2 + frame.len() * 3);
            buf.push(DRGB_PROTOCOL);
            buf.push(self.timeout);
            append_color_ordered(&mut buf, frame, self.color_order);
            if let Err(e) = self.socket.send(&buf) {
                self.logger.err(&format!("WLED: Send failed: {e}"));
            }
            return;
        }

        // Multi-packet path using DNRGB (0x04) with a 16-bit start offset.
        // DNRGB payload format: [0x04, timeout, start_hi, start_lo, R, G, B, R, G, B, ...]
        let chunks = frame.chunks(MAX_DNRGB_LEDS_PER_PACKET);
        for (chunk_idx, chunk) in chunks.enumerate() {
            let start_led = chunk_idx * MAX_DNRGB_LEDS_PER_PACKET;
            if start_led > u16::MAX as usize {
                self.logger.err(&format!(
                    "WLED: Frame chunk {chunk_idx} starts beyond DNRGB address range"
                ));
                break;
            }
            let mut buf = Vec::with_capacity(4 + chunk.len() * 3);
            buf.push(DNRGB_PROTOCOL);
            buf.push(self.timeout);
            buf.push(((start_led >> 8) & 0xff) as u8);
            buf.push((start_led & 0xff) as u8);
            append_color_ordered(&mut buf, chunk, self.color_order);
            if let Err(e) = self.socket.send(&buf) {
                self.logger
                    .err(&format!("WLED: Send failed (chunk {chunk_idx}): {e}"));
            }
        }
    }

    fn send_ddp_frame(&mut self, frame: &[(u8, u8, u8)]) {
        for (chunk_idx, chunk) in frame.chunks(MAX_DDP_LEDS_PER_PACKET).enumerate() {
            let channel_offset = chunk_idx * DDP_CHANNELS_PER_PACKET;
            if channel_offset > u32::MAX as usize {
                self.logger.err(&format!(
                    "WLED: Frame chunk {chunk_idx} starts beyond DDP address range"
                ));
                break;
            }

            let packet_channels = chunk.len() * 3;
            let is_last_chunk = channel_offset + packet_channels >= frame.len() * 3;
            let mut buf = Vec::with_capacity(DDP_HEADER_LEN + packet_channels);
            let flags = if is_last_chunk {
                DDP_FLAGS_VER1 | DDP_FLAGS_PUSH
            } else {
                DDP_FLAGS_VER1
            };

            buf.push(flags);
            buf.push(self.ddp_sequence & 0x0F);
            buf.push(DDP_TYPE_RGB24);
            buf.push(DDP_ID_DISPLAY);
            buf.push(((channel_offset >> 24) & 0xff) as u8);
            buf.push(((channel_offset >> 16) & 0xff) as u8);
            buf.push(((channel_offset >> 8) & 0xff) as u8);
            buf.push((channel_offset & 0xff) as u8);
            buf.push(((packet_channels >> 8) & 0xff) as u8);
            buf.push((packet_channels & 0xff) as u8);

            append_color_ordered(&mut buf, chunk, self.color_order);

            if let Err(e) = self.socket.send(&buf) {
                self.logger
                    .err(&format!("WLED: DDP send failed (chunk {chunk_idx}): {e}"));
            }

            self.ddp_sequence = (self.ddp_sequence + 1) & 0x0F;
        }
    }

    fn send_snapshot_if_needed(&mut self, frame: &[(u8, u8, u8)]) {
        if self.snapshot_every_nth == 0 {
            return;
        }

        if self
            .snapshot_counter
            .is_multiple_of(self.snapshot_every_nth)
        {
            self.send_snapshot_now(frame);
        }

        self.snapshot_counter = self.snapshot_counter.wrapping_add(1);
    }

    fn send_state_update(&self) {
        if let Some(socket) = &self.snapshot_socket {
            let resolved_phrase_map = self.build_resolved_phrase_map();
            let (current_master_title_key, current_master_artist_key) = self
                .current_master_track_keys
                .clone()
                .unwrap_or_else(|| (String::new(), String::new()));
            let saved_profile = self
                .active_runtime_profile()
                .filter(|p| self.should_apply_song_follow_profile() && p.source == "saved");
            let song_structure = if let Some(profile) = saved_profile {
                Some(serde_json::json!({
                    "mood": "Saved Config",
                    "bank": "Song Config",
                    "end_beat": profile.end_beat,
                    "phrases": profile.segments.iter().enumerate().map(|(idx, segment)| serde_json::json!({
                        "index": idx,
                        "start_beat": segment.start_beat,
                        "label": segment.label.as_str(),
                        "has_fill": false,
                        "fill_start": 0,
                    })).collect::<Vec<_>>(),
                }))
            } else {
                self.current_song_structure.as_ref().map(|structure| {
                    serde_json::json!({
                        "mood": structure.mood,
                        "bank": structure.bank,
                        "end_beat": structure.end_beat,
                        "phrases": structure.phrases.iter().map(|phrase| serde_json::json!({
                            "index": phrase.index,
                            "start_beat": phrase.start_beat,
                            "label": phrase.label.as_str(),
                            "has_fill": phrase.has_fill,
                            "fill_start": phrase.fill_start,
                        })).collect::<Vec<_>>(),
                    })
                })
            };
            let song_structure_phrase_count = saved_profile
                .map(|profile| profile.segments.len())
                .or_else(|| {
                    self.current_song_structure
                        .as_ref()
                        .map(|ss| ss.phrases.len())
                })
                .unwrap_or(0);
            let runtime_resolution = self
                .song_runtime_profile
                .as_ref()
                .and_then(|profile| profile.resolution.as_ref());
            let runtime_has_saved_config = runtime_resolution
                .map(|resolution| resolution.has_saved_config)
                .unwrap_or_else(|| self.has_saved_profile());
            let runtime_has_rekordbox_phrase_profile = runtime_resolution
                .map(|resolution| resolution.has_rekordbox_phrase_profile)
                .unwrap_or_else(|| {
                    self.profile_source == "ephemeral" && song_structure_phrase_count > 0
                });
            let runtime_phrase_profile_source = runtime_resolution
                .map(|resolution| resolution.phrase_profile_source.as_str())
                .unwrap_or(if runtime_has_rekordbox_phrase_profile {
                    "rekordbox"
                } else {
                    "none"
                });
            let current_phrase_index = if let Some(profile) = saved_profile {
                if self.current_abs_beat == 0 && !profile.segments.is_empty() {
                    Some(0)
                } else {
                    profile.segments.iter().position(|segment| {
                        self.current_abs_beat >= segment.start_beat
                            && self.current_abs_beat <= segment.end_beat
                    })
                }
            } else {
                self.current_phrase_idx.and_then(|idx| {
                    self.current_song_structure
                        .as_ref()
                        .and_then(|ss| ss.phrases.get(idx))
                        .map(|p| p.index as usize)
                })
            };

            let phrase_overrides = self
                .phrase_overrides
                .iter()
                .map(|o| {
                    serde_json::json!({
                        "id": o.id,
                        "enabled": o.enabled.unwrap_or(true),
                        "phrase_index": o.phrase_index,
                        "pattern": o.pattern.as_str(),
                        "speed": o.speed,
                        "intensity": o.intensity,
                        "priority": o.priority.unwrap_or(0),
                    })
                })
                .collect::<Vec<_>>();

            let beat_overrides = self
                .beat_overrides
                .iter()
                .map(|o| {
                    serde_json::json!({
                        "id": o.id,
                        "enabled": o.enabled.unwrap_or(true),
                        "start_beat": o.start_beat,
                        "end_beat": o.end_beat,
                        "pattern": o.pattern.as_str(),
                        "speed": o.speed,
                        "intensity": o.intensity,
                        "priority": o.priority.unwrap_or(0),
                    })
                })
                .collect::<Vec<_>>();

            let (track_uid, analysis_sig) = self
                .active_track_identity
                .as_ref()
                .map(|id| (Some(id.track_uid.as_str()), Some(id.analysis_sig.as_str())))
                .unwrap_or((None, None));

            let state = serde_json::json!({
                "type": "state",
                "applied_revision": self.applied_control_revision,
                "mode": if self.song_follow_mode {
                    "songFollow"
                } else if self.auto_mode {
                    "auto"
                } else {
                    "manual"
                },
                "pattern": self.active_pattern.as_str(),
                "last_manual_pattern": self.last_manual_pattern.as_str(),
                "speed": self.speed,
                "intensity": self.intensity,
                "reverse": self.reverse,
                "segment_size": self.segment_size,
                "spacer_size": self.spacer_size,
                "travel_size": self.travel_size,
                "fade_type": self.fade_type.as_str(),
                "min_brightness": self.min_brightness,
                "max_brightness": self.max_brightness,
                "color": [self.color.0, self.color.1, self.color.2],
                "colorOrder": self.color_order.as_str(),
                "current_phrase_idx": self.current_phrase_idx,
                "current_phrase_index": current_phrase_index,
                "song_structure": song_structure,
                "song_structure_phrase_count": song_structure_phrase_count,
                "has_song_structure": song_structure_phrase_count > 0,
                "resolved_phrase_count": resolved_phrase_map.len(),
                "resolved_phrase_map": resolved_phrase_map,
                "phrase_overrides": phrase_overrides,
                "beat_overrides": beat_overrides,
                "track_uid": track_uid,
                "analysis_sig": analysis_sig,
                "auto_override_present": self.loaded_profile_revision.is_some()
                    && self.profile_source != "none",
                "profile_source": self.profile_source,
                "runtime_profile_request_id": self.runtime_profile_request_id,
                "runtime_has_saved_config": runtime_has_saved_config,
                "runtime_has_rekordbox_phrase_profile": runtime_has_rekordbox_phrase_profile,
                "runtime_phrase_profile_source": runtime_phrase_profile_source,
                "resolved_source": self.resolved_source,
                "resolved_rule_id": self.resolved_rule_id,
                "profile_revision": self.loaded_profile_revision,
                "awaiting_runtime_profile": self.awaiting_runtime_profile,
                "current_master_title_key": current_master_title_key,
                "current_master_artist_key": current_master_artist_key,
            });
            if let Ok(payload) = serde_json::to_string(&state) {
                let _ = socket.send(payload.as_bytes());
            }
        }
    }
}

fn hsv_to_rgb(h: f32, s: f32, v: f32) -> (u8, u8, u8) {
    let h = (h % 1.0 + 1.0) % 1.0;
    let c = v * s;
    let x = c * (1.0 - ((h * 6.0) % 2.0 - 1.0).abs());
    let m = v - c;

    let (r1, g1, b1) = match (h * 6.0) as i32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };

    (
        ((r1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((g1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
        ((b1 + m) * 255.0).round().clamp(0.0, 255.0) as u8,
    )
}

fn rgb_to_hsv(r: u8, g: u8, b: u8) -> (f32, f32, f32) {
    let r = r as f32 / 255.0;
    let g = g as f32 / 255.0;
    let b = b as f32 / 255.0;

    let max = r.max(g.max(b));
    let min = r.min(g.min(b));
    let delta = max - min;

    let h = if delta == 0.0 {
        0.0
    } else if max == r {
        ((g - b) / delta) % 6.0
    } else if max == g {
        (b - r) / delta + 2.0
    } else {
        (r - g) / delta + 4.0
    };

    let h = (h / 6.0 + 1.0) % 1.0;
    let s = if max == 0.0 { 0.0 } else { delta / max };

    (h, s, max)
}

fn scale_rgb((r, g, b): (u8, u8, u8), scale: f32) -> (u8, u8, u8) {
    let s = scale.clamp(0.0, 1.0);
    (
        ((r as f32) * s).round().clamp(0.0, 255.0) as u8,
        ((g as f32) * s).round().clamp(0.0, 255.0) as u8,
        ((b as f32) * s).round().clamp(0.0, 255.0) as u8,
    )
}

fn normalize_brightness_range(min_brightness: f32, max_brightness: f32) -> (f32, f32) {
    let min_brightness = min_brightness.clamp(0.0, 1.0);
    let max_brightness = max_brightness.clamp(0.0, 1.0);
    if min_brightness <= max_brightness {
        (min_brightness, max_brightness)
    } else {
        (max_brightness, min_brightness)
    }
}

fn clamp_to_allowed_speed(raw_speed: f32) -> f32 {
    const ALLOWED_SPEEDS: [f32; 5] = [0.25, 0.5, 1.0, 2.0, 4.0];
    let mut closest = ALLOWED_SPEEDS[0];
    let mut min_distance = (raw_speed - closest).abs();

    for candidate in ALLOWED_SPEEDS.iter().skip(1) {
        let distance = (raw_speed - *candidate).abs();
        if distance < min_distance {
            min_distance = distance;
            closest = *candidate;
        }
    }

    closest
}

fn hash_to_unit(seed: u32) -> f32 {
    let mut x = seed;
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    (x as f32) / (u32::MAX as f32)
}

fn hash_str_to_u32(value: &str) -> u32 {
    let mut x: u32 = 0x811c_9dc5;
    for byte in value.bytes() {
        x ^= byte as u32;
        x = x.wrapping_mul(0x0100_0193);
    }
    x
}

fn runtime_random_seed() -> u32 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| {
            let secs = d.as_secs() as u32;
            let nanos = d.subsec_nanos();
            secs.wrapping_mul(0x9e37_79b9)
                .wrapping_add(nanos.wrapping_mul(0x85eb_ca6b))
                .wrapping_add(0xa5a5_5a5a)
        })
        .unwrap_or(0xa5a5_5a5a)
}

fn mode_resolved_source(auto_mode: bool) -> &'static str {
    if auto_mode {
        "auto_fallback_manual"
    } else {
        "manual"
    }
}

fn track_identity_key(identity: &TrackIdentityContext) -> String {
    format!("{}::{}", identity.track_uid, identity.analysis_sig)
}

fn phrase_label_from_runtime_label(label: &str) -> PhraseLabel {
    match label.trim().to_lowercase().as_str() {
        "intro" => PhraseLabel::Intro,
        "verse" => PhraseLabel::Verse,
        "up" => PhraseLabel::Up,
        "down" => PhraseLabel::Down,
        "chorus" => PhraseLabel::Chorus,
        "bridge" => PhraseLabel::Bridge,
        "outro" => PhraseLabel::Outro,
        _ => PhraseLabel::Unknown(0),
    }
}

fn structure_from_ephemeral_profile(profile: &SongRuntimeProfile) -> Option<SongStructureInfo> {
    if profile.source != "ephemeral" || profile.segments.is_empty() {
        return None;
    }

    let phrases = profile
        .segments
        .iter()
        .enumerate()
        .map(|(idx, segment)| PhraseEntry {
            index: idx.min(u16::MAX as usize) as u16,
            start_beat: segment.start_beat.clamp(1, u16::MAX as usize) as u16,
            label: phrase_label_from_runtime_label(&segment.label),
            has_fill: false,
            fill_start: 0,
            raw_kind: 0,
        })
        .collect::<Vec<_>>();

    Some(SongStructureInfo {
        mood: "Runtime".to_string(),
        bank: "Ephemeral Profile".to_string(),
        end_beat: profile.end_beat.min(u16::MAX as usize) as u16,
        phrases,
    })
}

/// Mirror of the Electron bridge's `normalizeKeyPart` (db/songConfigStore.ts):
/// `value.toLowerCase().trim().replace(/\s+/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, '')`
///
/// The order matters: whitespace runs are collapsed BEFORE punctuation is
/// stripped, so removing punctuation adjacent to a single space leaves
/// exactly one space (matching JS). Used to compare a runtime profile's
/// `title_key` / `artist_key` against the live master track title/artist so
/// we never apply a stale profile to the wrong song.
fn normalize_track_key_part(value: &str) -> String {
    let lowered: String = value.chars().flat_map(|c| c.to_lowercase()).collect();
    let trimmed = lowered.trim();
    let mut collapsed = String::with_capacity(trimmed.len());
    let mut prev_space = false;
    for ch in trimmed.chars() {
        if ch.is_whitespace() {
            if !prev_space {
                collapsed.push(' ');
                prev_space = true;
            }
        } else {
            collapsed.push(ch);
            prev_space = false;
        }
    }
    collapsed
        .chars()
        .filter(|c| c.is_alphanumeric() || c.is_whitespace())
        .collect()
}

fn seeded_random_pattern_for_phrase(
    seed: u32,
    phrase: &PhraseEntry,
    phrase_idx: usize,
) -> PatternId {
    let seed = seed
        .wrapping_add((phrase.index as u32).wrapping_mul(0x9e37_79b9))
        .wrapping_add((phrase_idx as u32).wrapping_mul(0x85eb_ca6b))
        .wrapping_add((phrase.raw_kind as u32).wrapping_mul(0xc2b2_ae35));
    let patterns = auto_random_patterns();
    let mut idx = (hash_to_unit(seed) * patterns.len() as f32).floor() as usize;
    if idx >= patterns.len() {
        idx = patterns.len() - 1;
    }
    patterns[idx]
}

fn append_color_ordered(buf: &mut Vec<u8>, pixels: &[(u8, u8, u8)], color_order: ColorOrder) {
    for (r, g, b) in pixels {
        let (c1, c2, c3) = color_order.map(*r, *g, *b);
        buf.push(c1);
        buf.push(c2);
        buf.push(c3);
    }
}

fn generate_frame(params: FrameParams) -> Vec<(u8, u8, u8)> {
    let FrameParams {
        pattern,
        beat,
        beat_count,
        color,
        led_count,
        speed,
        intensity,
        reverse,
        bar_in_phrase,
        segment_size,
        spacer_size,
        travel_size,
        fade_type,
        min_brightness,
        max_brightness,
    } = params;
    let mut frame = vec![(0, 0, 0); led_count];
    let beat_floor = beat.floor() as u32 % 4;
    let beat_pos = beat.fract();

    let requested_intensity = intensity;
    // Gentle intensity build: starts at 0.85x and reaches 1.0x by bar 8, then plateaus
    let bar_evolution = 0.85 + 0.15 * (bar_in_phrase as f32 / 8.0).min(1.0);
    let intensity = intensity * bar_evolution;

    match pattern {
        PatternId::Solid => {
            let scaled = scale_rgb(color, requested_intensity.clamp(0.0, 1.0));
            for pixel in frame.iter_mut() {
                *pixel = scaled;
            }
        }
        PatternId::Alternating => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let block = (segment_size as usize).max(1);
            // At speed=1, flip every beat. At speed=2, flip every half-beat. At speed=0.5, every 2 beats.
            let effective_beat = (beat * clamped_speed).floor() as u32;
            let lit_offset = (effective_beat % 2) as usize;
            for (i, pixel) in frame.iter_mut().enumerate() {
                if ((i / block) + lit_offset).is_multiple_of(2) {
                    *pixel = scale_rgb(color, clamped_intensity);
                }
            }
        }
        PatternId::ColorWave => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let (base_h, base_s, base_v) = rgb_to_hsv(color.0, color.1, color.2);
            let phase = (beat * clamped_speed / 4.0).rem_euclid(1.0);
            let count = led_count.max(1) as f32;
            for (i, pixel) in frame.iter_mut().enumerate() {
                let t = if reverse {
                    1.0 - (i as f32 / count)
                } else {
                    i as f32 / count
                };
                let hue = (base_h + phase + t) % 1.0;
                let (r, g, b) = hsv_to_rgb(hue, base_s, base_v * clamped_intensity);
                *pixel = (r, g, b);
            }
        }
        PatternId::StrobePulse => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let brightness = match fade_type {
                FadeType::Sharp => {
                    let duty = clamped_intensity.clamp(0.0, 0.5);
                    let phase = (beat * clamped_speed).rem_euclid(1.0);
                    if phase < duty {
                        max_brightness.clamp(0.0, 1.0)
                    } else {
                        0.0
                    }
                }
                FadeType::Smooth => {
                    let effective_pos = (beat_pos * clamped_speed).rem_euclid(1.0);
                    let decay = (-effective_pos * 8.0).exp();
                    let beat_scale = match beat_floor {
                        0 => 1.0,
                        1 => 0.8,
                        2 => 0.65,
                        _ => 0.5,
                    };
                    decay * beat_scale * clamped_intensity
                }
            };
            let scaled = scale_rgb(color, brightness);
            for led in frame.iter_mut() {
                *led = scaled;
            }
        }
        PatternId::ColorBlocks => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let (base_h, base_s, base_v) = rgb_to_hsv(color.0, color.1, color.2);
            let effective_beat = (beat_count as f32 * clamped_speed).floor() as u32;
            let rotation = (effective_beat % 4) as usize;
            let pulse = 0.6 + 0.4 * (-beat_pos * 3.0).exp();
            let count = led_count.max(1);
            for (i, pixel) in frame.iter_mut().enumerate() {
                let idx = if reverse {
                    led_count.saturating_sub(1).saturating_sub(i)
                } else {
                    i
                };
                let segment = (idx * 4) / count;
                let rotated = (segment + rotation) % 4;
                let hue = (base_h + (rotated as f32) * 0.08) % 1.0;
                let rgb = hsv_to_rgb(hue, base_s, base_v);
                *pixel = scale_rgb(rgb, pulse * clamped_intensity);
            }
        }
        PatternId::DotChase => {
            let sigma = 0.08_f32;
            let denom = 2.0 * sigma * sigma;
            let clamped_speed = clamp_to_allowed_speed(speed);
            let position = (beat * clamped_speed).rem_euclid(1.0);
            let max_index = led_count.saturating_sub(1) as f32;
            let clamped_intensity = intensity.clamp(0.0, 1.0);

            for (i, pixel) in frame.iter_mut().enumerate() {
                let t = if led_count > 1 {
                    i as f32 / max_index
                } else {
                    0.5
                };
                let t = if reverse { 1.0 - t } else { t };
                let raw_distance = (t - position).abs();
                let distance = raw_distance.min(1.0 - raw_distance);
                let gaussian = (-(distance * distance) / denom).exp();
                *pixel = scale_rgb(color, gaussian * clamped_intensity);
            }
        }
        PatternId::PingPong => {
            let sigma = 0.06_f32;
            let denom = 2.0 * sigma * sigma;
            let clamped_speed = clamp_to_allowed_speed(speed);
            let phase = (beat * clamped_speed).rem_euclid(1.0);
            let triangle = if phase < 0.5 {
                phase * 2.0
            } else {
                2.0 - phase * 2.0
            };
            let position_a = triangle;
            let position_b = 1.0 - triangle;
            let max_index = led_count.saturating_sub(1) as f32;
            let clamped_intensity = intensity.clamp(0.0, 1.0);

            for (i, pixel) in frame.iter_mut().enumerate() {
                let t = if led_count > 1 {
                    i as f32 / max_index
                } else {
                    0.5
                };
                let dist_a_raw = (t - position_a).abs();
                let dist_a = dist_a_raw.min(1.0 - dist_a_raw);
                let dist_b_raw = (t - position_b).abs();
                let dist_b = dist_b_raw.min(1.0 - dist_b_raw);
                let gaussian_a = (-(dist_a * dist_a) / denom).exp();
                let gaussian_b = (-(dist_b * dist_b) / denom).exp();
                let alpha = gaussian_a.max(gaussian_b) * clamped_intensity;
                *pixel = scale_rgb(color, alpha);
            }
        }
        PatternId::Sparkle => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let phase = (beat * clamped_speed).rem_euclid(1.0);

            // Dense near beat onset, sparse between beats.
            let beat_burst = (-phase * 9.0).exp();
            let speed_density = clamped_speed.sqrt();
            let density =
                (0.01 + 0.22 * clamped_intensity * speed_density * beat_burst).clamp(0.0, 0.95);

            // Quantize phase to keep sparkles stable for short windows.
            let cycle_index = (beat * clamped_speed).floor() as u32;
            let phase_bucket = (phase * 64.0).floor() as u32;
            let base_seed = beat_count
                .wrapping_mul(0x9e37_79b9)
                .wrapping_add(cycle_index.wrapping_mul(0xc2b2_ae35))
                .wrapping_add(phase_bucket.wrapping_mul(0x85eb_ca6b));

            for (i, pixel) in frame.iter_mut().enumerate() {
                let idx = i as u32;
                let roll = hash_to_unit(base_seed ^ idx.wrapping_mul(0x27d4_eb2d));
                if roll < density {
                    let twinkle =
                        0.65 + 0.35 * hash_to_unit(base_seed ^ idx.wrapping_mul(0x1656_67b1));
                    *pixel = scale_rgb(color, clamped_intensity * twinkle);
                }
            }
        }
        PatternId::Wipe => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let boundary = (beat * clamped_speed).rem_euclid(1.0);

            for (i, pixel) in frame.iter_mut().enumerate() {
                let t = if led_count > 1 {
                    i as f32 / (led_count - 1) as f32
                } else {
                    0.5
                };
                let t = if reverse { 1.0 - t } else { t };
                if t <= boundary {
                    *pixel = scale_rgb(color, clamped_intensity);
                }
            }
        }
        PatternId::Breathe => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let phase = (beat * clamped_speed).rem_euclid(1.0);
            let sine = ((phase - 0.25) * std::f32::consts::TAU).sin() * 0.5 + 0.5;
            let (min_brightness, max_brightness) =
                normalize_brightness_range(min_brightness, max_brightness);
            let alpha = min_brightness + sine * (max_brightness - min_brightness);
            let scaled = scale_rgb(color, alpha);
            for pixel in frame.iter_mut() {
                *pixel = scaled;
            }
        }
        PatternId::Comet => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let position = (beat * clamped_speed).rem_euclid(1.0);
            let tail_length = 0.4_f32;
            let decay_rate = 6.0_f32;
            let max_index = led_count.saturating_sub(1) as f32;

            for (i, pixel) in frame.iter_mut().enumerate() {
                let t = if led_count > 1 {
                    i as f32 / max_index
                } else {
                    0.5
                };
                let t = if reverse { 1.0 - t } else { t };
                let behind = (position - t).rem_euclid(1.0);
                if behind < tail_length {
                    let normalized = behind / tail_length;
                    let alpha = (-normalized * decay_rate).exp() * clamped_intensity;
                    *pixel = scale_rgb(color, alpha);
                }
            }
        }
        PatternId::FillDrain => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let phase = (beat * clamped_speed).rem_euclid(1.0);
            let triangle = if phase < 0.5 {
                phase * 2.0
            } else {
                2.0 - phase * 2.0
            };
            let lit_count = (triangle * led_count as f32).round() as usize;

            let scaled = scale_rgb(color, clamped_intensity);
            for (i, pixel) in frame.iter_mut().enumerate() {
                let idx = if reverse {
                    led_count.saturating_sub(1).saturating_sub(i)
                } else {
                    i
                };
                if idx < lit_count {
                    *pixel = scaled;
                }
            }
        }
        PatternId::Marquee => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let group_size = 3.0_f32;
            let direction = if reverse { -1.0 } else { 1.0 };
            let offset = (beat * clamped_speed * direction).rem_euclid(group_size);

            for (i, pixel) in frame.iter_mut().enumerate() {
                let shifted = (i as f32 + offset).rem_euclid(group_size);
                let distance = shifted.min(group_size - shifted);
                let alpha = (1.0 - distance).clamp(0.0, 1.0) * clamped_intensity;
                if alpha > 0.0 {
                    *pixel = scale_rgb(color, alpha);
                }
            }
        }
        PatternId::SplitExpand => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let phase = (beat * clamped_speed).rem_euclid(1.0);
            let triangle = if phase < 0.5 {
                phase * 2.0
            } else {
                2.0 - phase * 2.0
            };
            let radius = triangle * 0.5;
            let center = 0.5_f32;
            let edge_falloff = 0.03_f32;

            for (i, pixel) in frame.iter_mut().enumerate() {
                let t = if led_count > 1 {
                    i as f32 / (led_count - 1) as f32
                } else {
                    0.5
                };
                let dist_from_origin = if reverse {
                    t.min(1.0 - t)
                } else {
                    (t - center).abs()
                };
                if dist_from_origin <= radius {
                    let edge_dist = radius - dist_from_origin;
                    let edge_fade = (edge_dist / edge_falloff).clamp(0.0, 1.0);
                    *pixel = scale_rgb(color, edge_fade * clamped_intensity);
                }
            }
        }
        PatternId::GradientShift => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let phase = (beat * clamped_speed).rem_euclid(1.0);
            let shift = (phase * std::f32::consts::TAU).sin() * 0.3;
            let midpoint = 0.5 + shift;

            let (base_h, base_s, base_v) = rgb_to_hsv(color.0, color.1, color.2);
            let comp_h = (base_h + 0.5).rem_euclid(1.0);
            let color_b = hsv_to_rgb(comp_h, base_s, base_v);

            for (i, pixel) in frame.iter_mut().enumerate() {
                let t = if led_count > 1 {
                    i as f32 / (led_count - 1) as f32
                } else {
                    0.5
                };
                let t = if reverse { 1.0 - t } else { t };
                let blend = (t - midpoint + 0.5).clamp(0.0, 1.0);
                let inv = 1.0 - blend;
                let mixed = (
                    ((color.0 as f32) * inv + (color_b.0 as f32) * blend)
                        .round()
                        .clamp(0.0, 255.0) as u8,
                    ((color.1 as f32) * inv + (color_b.1 as f32) * blend)
                        .round()
                        .clamp(0.0, 255.0) as u8,
                    ((color.2 as f32) * inv + (color_b.2 as f32) * blend)
                        .round()
                        .clamp(0.0, 255.0) as u8,
                );
                *pixel = scale_rgb(mixed, clamped_intensity);
            }
        }
        PatternId::Heartbeat => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let (min_brightness, max_brightness) =
                normalize_brightness_range(min_brightness, max_brightness);
            let phase = (beat * clamped_speed).rem_euclid(1.0);

            let lub_center = 0.0_f32;
            let dub_center = 0.18_f32;
            let lub_sigma = 0.06_f32;
            let dub_sigma = 0.05_f32;
            let dub_amplitude = 0.55_f32;

            let dist_lub_raw = (phase - lub_center).abs();
            let dist_lub = dist_lub_raw.min(1.0 - dist_lub_raw);
            let dist_dub_raw = (phase - dub_center).abs();
            let dist_dub = dist_dub_raw.min(1.0 - dist_dub_raw);

            let lub = (-(dist_lub * dist_lub) / (2.0 * lub_sigma * lub_sigma)).exp();
            let dub =
                (-(dist_dub * dist_dub) / (2.0 * dub_sigma * dub_sigma)).exp() * dub_amplitude;
            let envelope = lub.max(dub) * clamped_intensity;
            let alpha =
                min_brightness + envelope.clamp(0.0, 1.0) * (max_brightness - min_brightness);
            let scaled = scale_rgb(color, alpha);
            for pixel in frame.iter_mut() {
                *pixel = scaled;
            }
        }
        PatternId::SegmentStrobe => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let k = 4_usize;
            let scaled_beat = beat * clamped_speed;
            let forward_segment = scaled_beat.floor().rem_euclid(k as f32) as usize;
            let active_segment = if reverse {
                k - 1 - forward_segment
            } else {
                forward_segment
            };
            let beat_frac = scaled_beat.rem_euclid(1.0);
            let decay = (-beat_frac * 6.0).exp();
            let alpha = decay * clamped_intensity;
            let scaled = scale_rgb(color, alpha);

            let count = led_count.max(1);
            for (i, pixel) in frame.iter_mut().enumerate() {
                let segment = (i * k) / count;
                if segment == active_segment {
                    *pixel = scaled;
                }
            }
        }
        PatternId::PixelBlocks => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let seg = (segment_size as usize).max(1);
            let spc = spacer_size as usize;
            let period = seg + spc;
            let offset = (beat * clamped_speed * 2.0).rem_euclid(1.0) * period as f32;
            let offset = if reverse { -offset } else { offset };
            let scaled = scale_rgb(color, clamped_intensity);
            for (i, pixel) in frame.iter_mut().enumerate() {
                let shifted = (i as f32 - offset).rem_euclid(led_count.max(1) as f32);
                if shifted.rem_euclid(period as f32) < seg as f32 {
                    *pixel = scaled;
                }
            }
        }
        PatternId::PixelBlocksPulse => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let seg = (segment_size as usize).max(1);
            let spc = spacer_size as usize;
            let period = seg + spc;
            let phase = (beat * clamped_speed).rem_euclid(1.0);
            let brightness = match fade_type {
                FadeType::Sharp => {
                    if phase < 0.5 {
                        clamped_intensity
                    } else {
                        0.0
                    }
                }
                FadeType::Smooth => clamped_intensity * (phase * std::f32::consts::PI).sin(),
            };
            let scaled = scale_rgb(color, brightness);

            for (i, pixel) in frame.iter_mut().enumerate() {
                if i % period < seg {
                    *pixel = scaled;
                }
            }
        }
        PatternId::PixelBlocksPingPong => {
            let clamped_speed = clamp_to_allowed_speed(speed);
            let clamped_intensity = intensity.clamp(0.0, 1.0);
            let seg = (segment_size as usize).max(1);
            let spc = spacer_size as usize;
            let period = seg + spc;
            let travel = travel_size.unwrap_or(segment_size).max(1) as f32;
            let phase = (beat * clamped_speed).rem_euclid(1.0);
            let triangle = if phase < 0.5 {
                phase * 2.0
            } else {
                2.0 - phase * 2.0
            };
            let offset = triangle * travel;
            let scaled = scale_rgb(color, clamped_intensity);

            for (i, pixel) in frame.iter_mut().enumerate() {
                let shifted = (i as f32 - offset).rem_euclid(led_count.max(1) as f32);
                if shifted.rem_euclid(period as f32) < seg as f32 {
                    *pixel = scaled;
                }
            }
        }
    }

    frame
}

const AUTO_COLOR_PALETTE: [(&str, (u8, u8, u8)); 5] = [
    ("red", (255, 40, 40)),
    ("green", (60, 255, 110)),
    ("blue", (60, 120, 255)),
    ("white", (255, 255, 255)),
    ("purple", (180, 80, 255)),
];

fn auto_color_for_phrase(
    phrase: &PhraseEntry,
    phrase_idx: usize,
    phrase_switch_count: u32,
) -> (usize, &'static str, (u8, u8, u8)) {
    let seed = phrase_switch_count
        .wrapping_mul(0x9e37_79b9)
        .wrapping_add((phrase.index as u32).wrapping_mul(0x85eb_ca6b))
        .wrapping_add((phrase_idx as u32).wrapping_mul(0xc2b2_ae35))
        .wrapping_add((phrase.raw_kind as u32).wrapping_mul(0x27d4_eb2d));

    let unit = hash_to_unit(seed);
    let mut idx = (unit * AUTO_COLOR_PALETTE.len() as f32).floor() as usize;
    if idx >= AUTO_COLOR_PALETTE.len() {
        idx = AUTO_COLOR_PALETTE.len() - 1;
    }

    let (name, rgb) = AUTO_COLOR_PALETTE[idx];
    (idx, name, rgb)
}

impl WledOutput {
    fn apply_phrase_pattern(&mut self, phrase: &PhraseEntry, phrase_idx: usize) {
        if !self.auto_mode {
            return;
        }

        if self.has_empty_auto_override_profile() {
            self.current_phrase_idx = Some(phrase_idx);
            self.bar_in_phrase = 0;
            self.clear_auto_fallback_diagnostic();
            self.apply_empty_override_output();
            self.push_output_update();
            return;
        }

        self.phrase_switch_count = self.phrase_switch_count.wrapping_add(1);

        if let Some((pattern, speed, intensity, rule_id)) = self
            .resolve_beat_override(self.current_abs_beat)
            .map(|rule| (rule.pattern, rule.speed, rule.intensity, rule.id.clone()))
        {
            self.active_pattern = pattern;
            self.speed = speed;
            self.intensity = intensity;
            self.reverse = self.last_manual_reverse;
            self.resolved_source = "auto_override";
            self.resolved_rule_id = Some(rule_id);
        } else if let Some((pattern, speed, intensity, rule_id)) = self
            .resolve_phrase_override(phrase.index)
            .map(|rule| (rule.pattern, rule.speed, rule.intensity, rule.id.clone()))
        {
            self.active_pattern = pattern;
            self.speed = speed;
            self.intensity = intensity;
            self.reverse = self.last_manual_reverse;
            self.resolved_source = "auto_override";
            self.resolved_rule_id = rule_id;
        } else if let Some(segment) = self
            .active_runtime_profile()
            .filter(|p| p.source == "saved")
            .and_then(|p| p.segment_for_beat(phrase.start_beat as usize))
            .cloned()
        {
            self.apply_runtime_segment_settings(&segment, false);
            self.resolved_source = "song_follow";
            self.resolved_rule_id = Some(segment.id.clone());
        } else {
            self.resolved_source = "auto_randomized";
            self.resolved_rule_id = None;
            self.active_pattern = self.random_pattern_for_phrase(phrase, phrase_idx);
            self.speed = self.last_manual_speed;
            self.intensity = self.last_manual_intensity;
            self.reverse = self.last_manual_reverse;
        }

        self.clear_auto_fallback_diagnostic();

        if self.resolved_source != "song_follow" {
            let (color_idx, _color_name_seeded, _color_rgb_seeded) = auto_color_for_phrase(
                phrase,
                phrase_idx,
                self.active_track_identity
                    .as_ref()
                    .map(|x| hash_str_to_u32(&x.analysis_sig))
                    .unwrap_or(self.phrase_switch_count),
            );
            let (_color_name, color_rgb) = AUTO_COLOR_PALETTE[color_idx];
            self.color = color_rgb;
            self.last_auto_color_idx = Some(color_idx);
        }

        self.bar_in_phrase = 0;
        self.current_phrase_idx = Some(phrase_idx);

        self.push_output_update();
    }

    fn has_saved_profile(&self) -> bool {
        self.active_runtime_profile()
            .is_some_and(|p| p.source == "saved")
    }

    fn should_apply_song_follow_profile(&self) -> bool {
        self.song_follow_mode || (self.auto_mode && self.has_saved_profile())
    }

    /// Returns the runtime profile only when it targets the currently-loaded
    /// master track. This is the single source of truth for "is the saved
    /// config eligible to drive output right now?" — every song-follow code
    /// path must go through this to avoid applying a stale profile during the
    /// brief window between a track change and the bridge pushes the new
    /// profile. If the bridge has not pushed any profile yet (no current track
    /// keys recorded), we trust the profile (start-of-process case).
    fn active_runtime_profile(&self) -> Option<&SongRuntimeProfile> {
        let profile = self.song_runtime_profile.as_ref()?;
        match &self.current_master_track_keys {
            Some((title_key, artist_key)) => {
                if profile.title_key == *title_key && profile.artist_key == *artist_key {
                    Some(profile)
                } else {
                    None
                }
            }
            None => Some(profile),
        }
    }
}

impl OutputModule for WledOutput {
    fn track_changed_master(&mut self, track: &crate::beatkeeper::TrackInfo) {
        if track.is_empty() {
            self.active_track_identity = None;
            self.current_song_structure = None;
            self.current_song_structure_track_key = None;
            self.reset_master_timing_context();
            self.reset_random_phrase_assignments(None);
            self.phrase_overrides.clear();
            self.beat_overrides.clear();
            self.loaded_profile_revision = None;
            self.profile_source = "none";
            self.resolved_source = mode_resolved_source(self.auto_mode);
            self.resolved_rule_id = None;
            if self.song_follow_mode {
                if let Some(profile) = &self.song_runtime_profile {
                    let payload = inactive_payload(profile.track_epoch);
                    self.broadcast_snapshot_json(&payload);
                }
            }
            self.current_master_track_keys = None;
            self.song_runtime_profile = None;
            self.awaiting_runtime_profile = false;
            self.runtime_profile_request_id = self.runtime_profile_request_id.wrapping_add(1);
            self.last_active_segment_id = None;
            if self.auto_mode {
                self.log_auto_fallback_if_changed("track_changed_master_empty");
            } else {
                self.clear_auto_fallback_diagnostic();
            }
            self.push_output_update();
        } else {
            let next_master_track_keys = (
                normalize_track_key_part(&track.title),
                normalize_track_key_part(&track.artist),
            );
            if self.current_master_track_keys.as_ref() == Some(&next_master_track_keys) {
                return;
            }

            // Clear the runtime profile so we don't use stale data from the previous track.
            // The bridge will push a new profile when it processes the track change.
            self.current_song_structure = None;
            self.current_song_structure_track_key = None;
            self.reset_master_timing_context();
            self.reset_random_phrase_assignments(None);
            self.phrase_overrides.clear();
            self.beat_overrides.clear();
            self.loaded_profile_revision = None;
            self.song_runtime_profile = None;
            self.runtime_profile_request_id = self.runtime_profile_request_id.wrapping_add(1);
            self.awaiting_runtime_profile = true;
            self.profile_source = "none";
            self.resolved_source = mode_resolved_source(self.auto_mode);
            self.resolved_rule_id = None;
            self.last_active_segment_id = None;
            self.current_master_track_keys = Some(next_master_track_keys);
            if self.auto_mode {
                self.apply_last_manual_output("pending_runtime_profile");
            } else {
                self.apply_last_manual_output("manual");
            }
            self.push_output_update();
            self.log_master_source_decision("track_changed");
        }
    }

    fn beat_index_update_master(&mut self, beat_idx: usize) {
        self.current_abs_beat = beat_idx.saturating_add(1);
        if self.should_apply_song_follow_profile() {
            self.apply_song_follow_for_beat();
        } else {
            self.sync_phrase_from_current_beat();
        }
    }

    fn beat_update_master(&mut self, beat: f32) {
        self.apply_commands();

        let prev_beat_floor = self.beat.floor() as u32;
        let new_beat_floor = beat.floor() as u32;
        if new_beat_floor != prev_beat_floor {
            self.beat_count = self.beat_count.wrapping_add(1);

            // Track bars within phrase: detect bar boundary when beat wraps from ~3 to ~0
            if self.auto_mode && beat < self.beat {
                self.bar_in_phrase = self.bar_in_phrase.wrapping_add(1);
            }
        }
        self.beat = beat;
        if self.should_apply_song_follow_profile() {
            self.apply_song_follow_for_beat();
        }
        self.send_current_frame(true);
    }

    fn song_structure_changed_master(&mut self, structure: &SongStructureInfo) {
        let active_track_key = self.active_track_key();
        let unchanged = self
            .current_song_structure
            .as_ref()
            .map(|current| {
                self.current_song_structure_track_key.as_ref() == active_track_key.as_ref()
                    && current.mood == structure.mood
                    && current.bank == structure.bank
                    && current.end_beat == structure.end_beat
                    && current.phrases.len() == structure.phrases.len()
                    && current
                        .phrases
                        .iter()
                        .zip(structure.phrases.iter())
                        .all(|(a, b)| {
                            a.index == b.index
                                && a.start_beat == b.start_beat
                                && a.label == b.label
                                && a.has_fill == b.has_fill
                                && a.fill_start == b.fill_start
                        })
            })
            .unwrap_or(false);

        if unchanged {
            return;
        }

        // Preserve current phrase index if it's still valid in the new structure.
        // The beatkeeper dispatches phrase_changed_master immediately after this call
        // which will set the correct phrase index. Resetting to None unconditionally
        // causes a transient fallback to manual output and the "Falling back to manual
        // output in auto mode" warning on every song structure load.
        let preserved_phrase_idx = self
            .current_phrase_idx
            .filter(|&idx| idx < structure.phrases.len());
        self.current_song_structure = Some(structure.clone());
        self.current_song_structure_track_key = active_track_key;
        self.current_phrase_idx = preserved_phrase_idx;
        self.bar_in_phrase = 0;
        if self.active_track_identity.is_some() {
            self.load_automation_for_active_identity();
        } else {
            self.apply_current_phrase_if_available();
        }
    }

    fn track_identity_changed_master(&mut self, identity: &TrackIdentityContext) {
        self.reset_random_phrase_assignments(Some(identity));
        self.active_track_identity = Some(identity.clone());
        self.load_automation_for_active_identity();
    }

    fn phrase_changed_master(&mut self, phrase: &PhraseEntry, phrase_idx: usize) {
        if self.awaiting_runtime_profile {
            let _ = (phrase, phrase_idx);
            self.apply_current_phrase_if_available();
            return;
        }

        if self.current_phrase_idx == Some(phrase_idx)
            && self
                .current_song_structure
                .as_ref()
                .and_then(|ss| ss.phrases.get(phrase_idx))
                .map(|p| p.index)
                == Some(phrase.index)
        {
            return;
        }
        self.apply_phrase_pattern(phrase, phrase_idx);
    }

    fn slow_update(&mut self) {
        self.apply_commands();
        self.send_current_frame(false);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::beatkeeper::PhraseLabel;

    fn sample_phrase(index: u16, raw_kind: u16) -> PhraseEntry {
        PhraseEntry {
            index,
            start_beat: 1,
            label: PhraseLabel::Intro,
            has_fill: false,
            fill_start: 0,
            raw_kind,
        }
    }

    #[test]
    fn clamps_speed_to_nearest_allowed_value() {
        assert!((clamp_to_allowed_speed(0.3) - 0.25).abs() < 0.001);
        assert!((clamp_to_allowed_speed(0.75) - 0.5).abs() < 0.001);
        assert!((clamp_to_allowed_speed(3.2) - 4.0).abs() < 0.001);
    }

    #[test]
    fn normalize_track_key_part_matches_electron_normalize_key_part() {
        // Real saved-config keys from user's library — must match what the
        // Electron bridge writes so identity comparison succeeds.
        assert_eq!(normalize_track_key_part("See Me Coming"), "see me coming");
        assert_eq!(
            normalize_track_key_part("Nico Moreno, Samuel Moriero"),
            "nico moreno samuel moriero",
        );
        assert_eq!(
            normalize_track_key_part("Body To The Bass (Extended Mix)"),
            "body to the bass extended mix",
        );
        assert_eq!(normalize_track_key_part("Ali James"), "ali james");
        // Edge cases mirroring the JS regex behavior.
        assert_eq!(normalize_track_key_part("  Foo   Bar  "), "foo bar");
        assert_eq!(normalize_track_key_part("foo!@#bar"), "foobar");
    }

    #[test]
    fn seeded_random_pattern_is_deterministic() {
        let phrase = sample_phrase(7, 3);
        let patterns = auto_random_patterns();

        assert_eq!(patterns.len(), 18);
        assert_eq!(
            seeded_random_pattern_for_phrase(12345, &phrase, 2),
            seeded_random_pattern_for_phrase(12345, &phrase, 2)
        );
        assert!(!patterns.contains(&PatternId::Solid));
        assert!(!patterns.contains(&PatternId::ColorWave));
    }

    #[test]
    fn solid_pattern_outputs_color_at_intensity() {
        assert_eq!(PatternId::from_str("solid"), Some(PatternId::Solid));

        let frame = generate_frame(FrameParams {
            pattern: PatternId::Solid,
            beat: 0.0,
            beat_count: 0,
            color: (128, 64, 32),
            led_count: 4,
            speed: 1.0,
            intensity: 0.5,
            reverse: false,
            bar_in_phrase: 0,
            segment_size: 1,
            spacer_size: 0,
            travel_size: None,
            fade_type: FadeType::Smooth,
            min_brightness: 0.0,
            max_brightness: 1.0,
        });

        assert_eq!(frame, vec![(64, 32, 16); 4]);
    }

    #[test]
    fn append_color_ordered_applies_configured_order() {
        let mut buf = Vec::new();

        append_color_ordered(&mut buf, &[(1, 2, 3), (4, 5, 6)], ColorOrder::Bgr);

        assert_eq!(buf, vec![3, 2, 1, 6, 5, 4]);
    }

    #[test]
    fn pixel_blocks_pulse_is_stationary() {
        assert_eq!(
            PatternId::from_str("pixelBlocksPulse"),
            Some(PatternId::PixelBlocksPulse)
        );

        let frame_a = generate_frame(FrameParams {
            pattern: PatternId::PixelBlocksPulse,
            beat: 0.25,
            beat_count: 0,
            color: (255, 255, 255),
            led_count: 12,
            speed: 1.0,
            intensity: 1.0,
            reverse: false,
            bar_in_phrase: 8,
            segment_size: 2,
            spacer_size: 2,
            travel_size: None,
            fade_type: FadeType::Smooth,
            min_brightness: 0.0,
            max_brightness: 1.0,
        });
        let frame_b = generate_frame(FrameParams {
            pattern: PatternId::PixelBlocksPulse,
            beat: 0.75,
            beat_count: 0,
            color: (255, 255, 255),
            led_count: 12,
            speed: 1.0,
            intensity: 1.0,
            reverse: false,
            bar_in_phrase: 8,
            segment_size: 2,
            spacer_size: 2,
            travel_size: None,
            fade_type: FadeType::Smooth,
            min_brightness: 0.0,
            max_brightness: 1.0,
        });

        let lit_indices = |frame: &[(u8, u8, u8)]| {
            frame
                .iter()
                .enumerate()
                .filter_map(|(idx, pixel)| (*pixel != (0, 0, 0)).then_some(idx))
                .collect::<Vec<_>>()
        };

        assert_eq!(lit_indices(&frame_a), vec![0, 1, 4, 5, 8, 9]);
        assert_eq!(lit_indices(&frame_a), lit_indices(&frame_b));
    }

    #[test]
    fn split_expand_reverse_originates_at_strip_ends() {
        let frame = generate_frame(FrameParams {
            pattern: PatternId::SplitExpand,
            beat: 0.25,
            beat_count: 0,
            color: (255, 255, 255),
            led_count: 11,
            speed: 1.0,
            intensity: 1.0,
            reverse: true,
            bar_in_phrase: 8,
            segment_size: DEFAULT_SEGMENT_SIZE,
            spacer_size: DEFAULT_SPACER_SIZE,
            travel_size: None,
            fade_type: FadeType::Smooth,
            min_brightness: 0.0,
            max_brightness: 1.0,
        });

        assert_ne!(frame[0], (0, 0, 0));
        assert_ne!(frame[10], (0, 0, 0));
        assert_eq!(frame[5], (0, 0, 0));
    }
}
