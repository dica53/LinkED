use serde::{Deserialize, Serialize};

/// Single segment of a SongFollow runtime profile. Uses 1-indexed beat numbers
/// (inclusive) to match the editor's representation. Gaps between segments are
/// allowed and render as "off" (all channels zero).
#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct RuntimeSegment {
    pub id: String,
    pub label: String,
    pub start_beat: usize,
    pub end_beat: usize,
    pub pattern_id: String,
    pub color: [u8; 3],
    pub speed: f32,
    pub intensity: f32,
    #[serde(default)]
    pub reverse: bool,
    #[serde(default)]
    pub decay_ms: Option<u32>,
    #[serde(default)]
    pub min_brightness: Option<f32>,
    #[serde(default)]
    pub max_brightness: Option<f32>,
    #[serde(default)]
    pub segment_size: Option<u32>,
    #[serde(default)]
    pub spacer_size: Option<u32>,
    #[serde(default)]
    pub travel_size: Option<u32>,
    #[serde(default)]
    pub fade_type: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SongRuntimeResolution {
    pub mode: String,
    pub has_saved_config: bool,
    pub has_rekordbox_phrase_profile: bool,
    pub phrase_profile_source: String,
    pub profile_source: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct SongRuntimeProfile {
    #[serde(rename = "type")]
    pub msg_type: String,
    #[serde(default)]
    pub request_id: Option<u64>,
    pub track_epoch: u64,
    pub title_key: String,
    pub artist_key: String,
    pub display_title: String,
    pub display_artist: String,
    pub end_beat: usize,
    pub bpm: f32,
    pub source: String,
    #[serde(default)]
    pub resolution: Option<SongRuntimeResolution>,
    pub segments: Vec<RuntimeSegment>,
}

impl SongRuntimeProfile {
    /// Find the segment whose beat range covers the given 1-indexed beat.
    /// Returns `None` when the beat falls in a gap or outside the profile.
    pub fn segment_for_beat(&self, abs_beat: usize) -> Option<&RuntimeSegment> {
        self.segments
            .iter()
            .find(|s| abs_beat >= s.start_beat && abs_beat <= s.end_beat)
    }

    /// True when the profile targets the given (title_key, artist_key).
    #[allow(dead_code)]
    pub fn matches_track(&self, title_key: &str, artist_key: &str) -> bool {
        self.title_key == title_key && self.artist_key == artist_key
    }
}

/// Serialize an `/song_follow/active_segment` payload for publishing to the
/// Electron snapshot listener.
pub fn active_segment_payload(track_epoch: u64, segment: &RuntimeSegment) -> serde_json::Value {
    serde_json::json!({
        "type": "song_follow_active_segment",
        "track_epoch": track_epoch,
        "segment_id": segment.id,
        "start_beat": segment.start_beat,
        "end_beat": segment.end_beat,
        "pattern_id": segment.pattern_id,
        "fade_type": segment.fade_type.as_deref(),
        "label": segment.label,
    })
}

/// Payload broadcast when the beat is inside a gap (no active segment).
pub fn inactive_payload(track_epoch: u64) -> serde_json::Value {
    serde_json::json!({
        "type": "song_follow_active_segment",
        "track_epoch": track_epoch,
        "segment_id": null,
        "start_beat": null,
        "end_beat": null,
        "pattern_id": null,
        "fade_type": null,
        "label": null,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_segment(id: &str, start: usize, end: usize) -> RuntimeSegment {
        RuntimeSegment {
            id: id.to_string(),
            label: id.to_string(),
            start_beat: start,
            end_beat: end,
            pattern_id: "alternating".to_string(),
            color: [255, 255, 255],
            speed: 1.0,
            intensity: 1.0,
            reverse: false,
            decay_ms: None,
            min_brightness: None,
            max_brightness: None,
            segment_size: None,
            spacer_size: None,
            travel_size: None,
            fade_type: None,
        }
    }

    #[test]
    fn finds_matching_segment() {
        let profile = SongRuntimeProfile {
            msg_type: "song_runtime_profile".to_string(),
            request_id: None,
            track_epoch: 1,
            title_key: "t".to_string(),
            artist_key: "a".to_string(),
            display_title: "T".to_string(),
            display_artist: "A".to_string(),
            end_beat: 64,
            bpm: 128.0,
            source: "saved".to_string(),
            resolution: None,
            segments: vec![
                sample_segment("intro", 1, 16),
                sample_segment("verse", 17, 32),
                sample_segment("drop", 40, 56),
            ],
        };

        assert_eq!(
            profile.segment_for_beat(1).map(|s| s.id.as_str()),
            Some("intro")
        );
        assert_eq!(
            profile.segment_for_beat(24).map(|s| s.id.as_str()),
            Some("verse")
        );
        assert_eq!(profile.segment_for_beat(35).map(|s| s.id.as_str()), None); // gap
        assert_eq!(
            profile.segment_for_beat(56).map(|s| s.id.as_str()),
            Some("drop")
        );
        assert_eq!(profile.segment_for_beat(200).map(|s| s.id.as_str()), None);
    }

    #[test]
    fn segment_payloads_include_fade_type() {
        let mut segment = sample_segment("drop", 17, 32);
        segment.fade_type = Some("sharp".to_string());

        let active = active_segment_payload(42, &segment);
        assert_eq!(active["fade_type"], "sharp");

        let inactive = inactive_payload(42);
        assert!(inactive["fade_type"].is_null());
    }
}
