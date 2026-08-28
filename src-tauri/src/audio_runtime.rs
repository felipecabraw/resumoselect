#![cfg_attr(not(test), allow(dead_code))]

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};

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

#[cfg_attr(test, allow(dead_code))]
pub(crate) struct OpenOutput<S> {
    pub stream: S,
    pub sample_rate: u32,
    pub channels: u16,
}

#[cfg_attr(test, allow(dead_code))]
pub(crate) trait OutputBackend: Send + 'static {
    type Stream: Send + 'static;

    fn open<F>(
        mixer: Arc<Mutex<CaptureSoundMixer>>,
        on_error: F,
    ) -> Result<OpenOutput<Self::Stream>, String>
    where
        F: FnMut(String) + Send + 'static;
}

#[cfg_attr(test, allow(dead_code))]
pub(crate) struct CpalOutputBackend;

impl CpalOutputBackend {
    #[cfg_attr(test, allow(dead_code))]
    pub(crate) fn open<F>(
        mixer: Arc<Mutex<CaptureSoundMixer>>,
        on_error: F,
    ) -> Result<OpenOutput<cpal::Stream>, String>
    where
        F: FnMut(String) + Send + 'static,
    {
        let host = cpal::default_host();
        let device = host
            .default_output_device()
            .ok_or_else(|| "Nenhum dispositivo de audio disponivel".to_string())?;
        let supported = device
            .default_output_config()
            .map_err(|error| format!("Nao foi possivel consultar a saida de audio: {error}"))?;
        let sample_rate = supported.sample_rate();
        let channels = supported.channels();
        validate_output_config(channels, sample_rate)?;

        let config = supported.config();
        let stream = match supported.sample_format() {
            cpal::SampleFormat::I8 => {
                build_output_stream::<i8, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::I16 => {
                build_output_stream::<i16, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::I24 => {
                build_output_stream::<cpal::I24, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::I32 => {
                build_output_stream::<i32, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::I64 => {
                build_output_stream::<i64, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::U8 => {
                build_output_stream::<u8, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::U16 => {
                build_output_stream::<u16, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::U24 => {
                build_output_stream::<cpal::U24, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::U32 => {
                build_output_stream::<u32, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::U64 => {
                build_output_stream::<u64, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::F32 => {
                build_output_stream::<f32, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::F64 => {
                build_output_stream::<f64, F>(&device, &config, mixer, on_error)
            }
            cpal::SampleFormat::DsdU8 | cpal::SampleFormat::DsdU16 | cpal::SampleFormat::DsdU32 => {
                Err(format!(
                    "Formato de audio sem conversao PCM suportada: {}",
                    supported.sample_format()
                ))
            }
            _ => Err(format!(
                "Formato de audio nao suportado: {}",
                supported.sample_format()
            )),
        }?;

        stream
            .play()
            .map_err(|error| format!("Nao foi possivel iniciar a saida de audio: {error}"))?;

        Ok(OpenOutput {
            stream,
            sample_rate,
            channels,
        })
    }
}

impl OutputBackend for CpalOutputBackend {
    type Stream = cpal::Stream;

    fn open<F>(
        mixer: Arc<Mutex<CaptureSoundMixer>>,
        on_error: F,
    ) -> Result<OpenOutput<Self::Stream>, String>
    where
        F: FnMut(String) + Send + 'static,
    {
        Self::open(mixer, on_error)
    }
}

fn validate_output_config(channels: u16, sample_rate: u32) -> Result<(), String> {
    if channels == 0 {
        return Err("A saida de audio deve ter pelo menos um canal".to_string());
    }

    if sample_rate == 0 {
        return Err("A saida de audio deve ter taxa de amostragem positiva".to_string());
    }

    Ok(())
}

#[cfg_attr(test, allow(dead_code))]
fn build_output_stream<T, F>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    mixer: Arc<Mutex<CaptureSoundMixer>>,
    mut on_error: F,
) -> Result<cpal::Stream, String>
where
    T: cpal::SizedSample + cpal::FromSample<f32>,
    F: FnMut(String) + Send + 'static,
{
    device
        .build_output_stream(
            config.clone(),
            move |output: &mut [T], _| {
                let mut samples = vec![0.0; output.len()];
                if let Ok(mut mixer) = mixer.try_lock() {
                    mixer.fill_f32(&mut samples);
                }
                write_converted_samples(&samples, output);
            },
            move |error| on_error(error.to_string()),
            None,
        )
        .map_err(|error| format!("Nao foi possivel abrir a saida de audio: {error}"))
}

fn write_converted_samples<T>(input: &[f32], output: &mut [T])
where
    T: cpal::FromSample<f32>,
{
    for (input_sample, output_sample) in input.iter().zip(output.iter_mut()) {
        *output_sample = T::from_sample_(*input_sample);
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

    #[test]
    fn output_writer_converts_f32_samples_without_changing_silence_or_polarity() {
        let input = [-1.0_f32, 0.0, 1.0];
        let mut i16_output = [0_i16; 3];
        write_converted_samples(&input, &mut i16_output);
        assert_eq!(i16_output, [i16::MIN, 0, i16::MAX]);
    }

    #[test]
    fn default_output_config_requires_at_least_one_channel_and_positive_rate() {
        assert!(validate_output_config(0, 48_000).is_err());
        assert!(validate_output_config(2, 0).is_err());
        assert!(validate_output_config(2, 48_000).is_ok());
    }
}
