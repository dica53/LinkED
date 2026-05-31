use crate::beatkeeper::{PhraseEntry, PhraseLabel, SongStructureInfo};
use rekordcrate::anlz;

pub trait PhraseClassifier: Send {
    fn classify(&self, ss: &anlz::SongStructure) -> Option<SongStructureInfo>;
}

pub struct RekordboxPhraseClassifier;

impl RekordboxPhraseClassifier {
    fn mood_to_string(mood: &anlz::Mood) -> String {
        match mood {
            anlz::Mood::High => "High".to_string(),
            anlz::Mood::Mid => "Mid".to_string(),
            anlz::Mood::Low => "Low".to_string(),
        }
    }

    fn bank_to_string(bank: &anlz::Bank) -> String {
        match bank {
            anlz::Bank::Default => "Default".to_string(),
            anlz::Bank::Cool => "Cool".to_string(),
            anlz::Bank::Natural => "Natural".to_string(),
            anlz::Bank::Hot => "Hot".to_string(),
            anlz::Bank::Subtle => "Subtle".to_string(),
            anlz::Bank::Warm => "Warm".to_string(),
            anlz::Bank::Vivid => "Vivid".to_string(),
            anlz::Bank::Club1 => "Club1".to_string(),
            anlz::Bank::Club2 => "Club2".to_string(),
        }
    }

    fn classify_kind(mood: &anlz::Mood, kind: u16) -> PhraseLabel {
        match mood {
            anlz::Mood::High => match kind {
                1 => PhraseLabel::Intro,
                2 => PhraseLabel::Up,
                3 => PhraseLabel::Down,
                5 => PhraseLabel::Chorus,
                6 => PhraseLabel::Outro,
                other => PhraseLabel::Unknown(other),
            },
            anlz::Mood::Mid => match kind {
                1 => PhraseLabel::Intro,
                2 => PhraseLabel::Verse,
                3 => PhraseLabel::Chorus,
                4 => PhraseLabel::Bridge,
                5 => PhraseLabel::Outro,
                other => PhraseLabel::Unknown(other),
            },
            anlz::Mood::Low => match kind {
                1 => PhraseLabel::Intro,
                2 | 3 => PhraseLabel::Verse,
                5 => PhraseLabel::Chorus,
                6 => PhraseLabel::Bridge,
                7 => PhraseLabel::Outro,
                other => PhraseLabel::Unknown(other),
            },
        }
    }
}

impl PhraseClassifier for RekordboxPhraseClassifier {
    fn classify(&self, ss: &anlz::SongStructure) -> Option<SongStructureInfo> {
        let data = &ss.data;
        let mood = &data.mood;

        let phrases: Vec<PhraseEntry> = data
            .phrases
            .iter()
            .map(|p| PhraseEntry {
                index: p.index,
                start_beat: p.beat,
                label: Self::classify_kind(mood, p.kind),
                has_fill: p.fill != 0,
                fill_start: p.beat_fill,
                raw_kind: p.kind,
            })
            .collect();

        if phrases.is_empty() {
            return None;
        }

        Some(SongStructureInfo {
            mood: Self::mood_to_string(mood),
            bank: Self::bank_to_string(&data.bank),
            end_beat: data.end_beat,
            phrases,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_high_mood_kinds() {
        assert_eq!(
            RekordboxPhraseClassifier::classify_kind(&anlz::Mood::High, 1),
            PhraseLabel::Intro
        );
        assert_eq!(
            RekordboxPhraseClassifier::classify_kind(&anlz::Mood::High, 2),
            PhraseLabel::Up
        );
        assert_eq!(
            RekordboxPhraseClassifier::classify_kind(&anlz::Mood::High, 3),
            PhraseLabel::Down
        );
        assert_eq!(
            RekordboxPhraseClassifier::classify_kind(&anlz::Mood::High, 5),
            PhraseLabel::Chorus
        );
        assert_eq!(
            RekordboxPhraseClassifier::classify_kind(&anlz::Mood::High, 6),
            PhraseLabel::Outro
        );
    }

    #[test]
    fn maps_low_mood_unknown_kind() {
        assert_eq!(
            RekordboxPhraseClassifier::classify_kind(&anlz::Mood::Low, 999),
            PhraseLabel::Unknown(999)
        );
    }
}
