#![cfg_attr(not(test), allow(dead_code))]

use std::collections::VecDeque;

const GAP_SECONDS: f32 = 0.015;
const FADE_IN_SECONDS: f32 = 0.006;
const FADE_OUT_SECONDS: f32 = 0.012;

const TEXT_PROFILE: [ToneStep; 2] = [
    ToneStep::new(620.0, 0.07, 0.30),
    ToneStep::new(920.0, 0.06, 0.24),
];

const IMAGE_PROFILE: [ToneStep; 2] = [
    ToneStep::new(880.0, 0.055, 0.35),
    ToneStep::new(1320.0, 0.06, 0.28),
];

const TOPIC_PROFILE: [ToneStep; 3] = [
    ToneStep::new(392.0, 0.07, 0.29),
    ToneStep::new(523.0, 0.07, 0.24),
    ToneStep::new(659.0, 0.09, 0.20),
];

const UNDO_PROFILE: [ToneStep; 3] = [
    ToneStep::new(520.0, 0.04, 0.27),
    ToneStep::new(330.0, 0.05, 0.23),
    ToneStep::new(180.0, 0.075, 0.19),
];

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CaptureSoundKind {
    Text,
    Image,
    Topic,
    Undo,
}

impl CaptureSoundKind {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Text => "text",
            Self::Image => "image",
            Self::Topic => "topic",
            Self::Undo => "undo",
        }
    }
}

impl TryFrom<&str> for CaptureSoundKind {
    type Error = ();

    fn try_from(value: &str) -> Result<Self, Self::Error> {
        match value {
            "text" => Ok(Self::Text),
            "image" => Ok(Self::Image),
            "topic" => Ok(Self::Topic),
            "undo" => Ok(Self::Undo),
            _ => Err(()),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct ToneStep {
    pub frequency_hz: f32,
    pub duration_seconds: f32,
    pub gain: f32,
}

impl ToneStep {
    pub const fn new(frequency_hz: f32, duration_seconds: f32, gain: f32) -> Self {
        Self {
            frequency_hz,
            duration_seconds,
            gain,
        }
    }
}

pub(crate) fn sound_profile(kind: CaptureSoundKind) -> &'static [ToneStep] {
    match kind {
        CaptureSoundKind::Text => &TEXT_PROFILE,
        CaptureSoundKind::Image => &IMAGE_PROFILE,
        CaptureSoundKind::Topic => &TOPIC_PROFILE,
        CaptureSoundKind::Undo => &UNDO_PROFILE,
    }
}

pub(crate) struct CaptureSoundMixer {
    sample_rate: u32,
    channels: u16,
    samples: VecDeque<f32>,
}

impl CaptureSoundMixer {
    pub(crate) fn new(sample_rate: u32, channels: u16) -> Self {
        Self {
            sample_rate: sample_rate.max(1),
            channels: channels.max(1),
            samples: VecDeque::new(),
        }
    }

    pub(crate) fn enqueue(&mut self, kind: CaptureSoundKind) {
        let sample_rate = self.sample_rate as f32;
        let channels = usize::from(self.channels);
        let gap_frames = (sample_rate * GAP_SECONDS) as usize;

        for tone in sound_profile(kind) {
            let tone_frames = (sample_rate * tone.duration_seconds) as usize;
            let fade_in_frames = sample_rate * FADE_IN_SECONDS;
            let fade_out_frames = sample_rate * FADE_OUT_SECONDS;

            for index in 0..tone_frames {
                let t = index as f32 / sample_rate;
                let fade_in = (index as f32 / fade_in_frames).min(1.0);
                let fade_out = ((tone_frames - index) as f32 / fade_out_frames).min(1.0);
                let envelope = fade_in.min(fade_out);
                let sample =
                    (t * tone.frequency_hz * std::f32::consts::TAU).sin() * tone.gain * envelope;

                for _ in 0..channels {
                    self.samples.push_back(sample);
                }
            }

            for _ in 0..gap_frames {
                for _ in 0..channels {
                    self.samples.push_back(0.0);
                }
            }
        }
    }

    pub(crate) fn fill_f32(&mut self, output: &mut [f32]) {
        for sample in output.iter_mut() {
            *sample = self.samples.pop_front().unwrap_or(0.0);
        }
    }

    pub(crate) fn queued_frames(&self) -> usize {
        self.samples.len() / usize::from(self.channels)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profiles_preserve_the_existing_native_sound_contract() {
        assert_eq!(CaptureSoundKind::Text.as_str(), "text");
        assert_eq!(CaptureSoundKind::Image.as_str(), "image");
        assert_eq!(CaptureSoundKind::Topic.as_str(), "topic");
        assert_eq!(CaptureSoundKind::Undo.as_str(), "undo");
        assert_eq!(
            sound_profile(CaptureSoundKind::Text),
            &[
                ToneStep::new(620.0, 0.07, 0.30),
                ToneStep::new(920.0, 0.06, 0.24),
            ]
        );
        assert_eq!(
            sound_profile(CaptureSoundKind::Image),
            &[
                ToneStep::new(880.0, 0.055, 0.35),
                ToneStep::new(1320.0, 0.06, 0.28),
            ]
        );
        assert_eq!(
            sound_profile(CaptureSoundKind::Topic),
            &[
                ToneStep::new(392.0, 0.07, 0.29),
                ToneStep::new(523.0, 0.07, 0.24),
                ToneStep::new(659.0, 0.09, 0.20),
            ]
        );
        assert_eq!(
            sound_profile(CaptureSoundKind::Undo),
            &[
                ToneStep::new(520.0, 0.04, 0.27),
                ToneStep::new(330.0, 0.05, 0.23),
                ToneStep::new(180.0, 0.075, 0.19),
            ]
        );
    }

    #[test]
    fn mixer_outputs_digital_silence_while_idle() {
        let mut mixer = CaptureSoundMixer::new(48_000, 2);
        let mut output = vec![1.0; 960];
        mixer.fill_f32(&mut output);
        assert!(output.iter().all(|sample| *sample == 0.0));
    }

    #[test]
    fn mixer_queues_confirmations_without_overlap() {
        let mut mixer = CaptureSoundMixer::new(48_000, 2);
        mixer.enqueue(CaptureSoundKind::Text);
        mixer.enqueue(CaptureSoundKind::Image);
        let expected_frames = mixer.queued_frames();
        let mut output = vec![0.0; expected_frames * 2];
        mixer.fill_f32(&mut output);
        assert_eq!(mixer.queued_frames(), 0);
        assert!(output.iter().any(|sample| *sample != 0.0));
    }
}
