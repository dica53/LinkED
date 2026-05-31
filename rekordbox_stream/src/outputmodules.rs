use crate::beatkeeper::{
    ColorWaveform, PhraseEntry, SongStructureInfo, TrackIdentityContext, TrackInfo,
};
use crate::config::Config;
use crate::log::ScopedLogger;

pub mod abletonlink;
pub mod file;
pub mod osc;
pub mod sacn;
pub mod setlist;
pub mod wled;

pub trait OutputModule {
    fn pre_update(&mut self) {}

    fn master_deck_changed(&mut self, _deck: usize) {}

    fn bpm_changed(&mut self, _bpm: f32, _deck: usize) {}
    fn bpm_changed_master(&mut self, _bpm: f32) {}

    fn original_bpm_changed(&mut self, _bpm: f32, _deck: usize) {}
    fn original_bpm_changed_master(&mut self, _bpm: f32) {}

    fn beat_update(&mut self, _beat: f32, _deck: usize) {}
    fn beat_update_master(&mut self, _beat: f32) {}

    fn time_update(&mut self, _time: f32, _deck: usize) {}
    fn time_update_master(&mut self, _time: f32) {}

    fn track_changed(&mut self, _track: &TrackInfo, _deck: usize) {}
    fn track_changed_master(&mut self, _track: &TrackInfo) {}

    fn waveform_changed(&mut self, _waveform: &ColorWaveform, _deck: usize) {}
    fn duration_changed(&mut self, _duration: f32, _deck: usize) {}

    fn song_structure_changed(&mut self, _structure: &SongStructureInfo, _deck: usize) {}
    fn song_structure_changed_master(&mut self, _structure: &SongStructureInfo) {}
    fn phrase_changed(&mut self, _phrase: &PhraseEntry, _phrase_idx: usize, _deck: usize) {}
    fn phrase_changed_master(&mut self, _phrase: &PhraseEntry, _phrase_idx: usize) {}
    fn beat_index_update(&mut self, _beat_idx: usize, _deck: usize) {}
    fn beat_index_update_master(&mut self, _beat_idx: usize) {}

    /// Bar position (1-4) of the first beat in the loaded beatgrid. Lets
    /// renderers compute the bar offset of the track without waiting for
    /// playback to emit a beat tick. Pass -1 to signal "no beatgrid loaded".
    fn beatgrid_first_beat_changed(&mut self, _first_beat_number: i32, _deck: usize) {}
    fn beatgrid_first_beat_changed_master(&mut self, _first_beat_number: i32) {}
    fn track_identity_changed(&mut self, _identity: &TrackIdentityContext, _deck: usize) {}
    fn track_identity_changed_master(&mut self, _identity: &TrackIdentityContext) {}

    fn slow_update(&mut self) {}
}

pub struct ModuleDefinition {
    pub config_name: String,
    pub pretty_name: String,
    pub create: fn(Config, ScopedLogger) -> ModuleCreateOutput,
}

impl ModuleDefinition {
    pub fn new(
        confname: &str,
        prettyname: &str,
        create: fn(Config, ScopedLogger) -> ModuleCreateOutput,
    ) -> Self {
        ModuleDefinition {
            config_name: confname.to_string(),
            pretty_name: prettyname.to_string(),
            create,
        }
    }
}

pub type ModuleCreateOutput = Result<Box<dyn OutputModule>, ()>;
