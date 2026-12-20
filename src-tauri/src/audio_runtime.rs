#![cfg_attr(not(test), allow(dead_code))]

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender, SyncSender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};

const GAP_SECONDS: f32 = 0.015;
const FADE_IN_SECONDS: f32 = 0.006;
const FADE_OUT_SECONDS: f32 = 0.012;
const PENDING_SOUND_FRESHNESS: Duration = Duration::from_secs(2);
const COMMAND_RESPONSE_TIMEOUT: Duration = Duration::from_secs(2);
const ACTIVE_OUTPUT_ID_POLL_INTERVAL: Duration = Duration::from_millis(250);
const RETRY_DELAYS: [Duration; 5] = [
    Duration::from_millis(100),
    Duration::from_millis(250),
    Duration::from_millis(500),
    Duration::from_secs(1),
    Duration::from_secs(2),
];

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
        self.fill(output);
    }

    fn fill<T>(&mut self, output: &mut [T])
    where
        T: cpal::FromSample<f32>,
    {
        for sample in output.iter_mut() {
            *sample = T::from_sample_(self.samples.pop_front().unwrap_or(0.0));
        }
    }

    fn clear(&mut self) {
        self.samples.clear();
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
    pub device_id: String,
}

#[cfg_attr(test, allow(dead_code))]
pub(crate) trait OutputBackend: Send + 'static {
    type Stream: Send + 'static;

    fn open<F>(
        &mut self,
        mixer: Arc<Mutex<CaptureSoundMixer>>,
        on_error: F,
    ) -> Result<OpenOutput<Self::Stream>, String>
    where
        F: FnMut(String) + Send + 'static;

    fn current_default_output_id(&mut self) -> Result<Option<String>, String>;

    #[cfg(test)]
    fn before_active_mixer_enqueue(&self) {}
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
        let device_id = device
            .id()
            .map_err(|error| {
                format!("Nao foi possivel identificar a saida de audio atual: {error}")
            })?
            .to_string();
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
            device_id,
        })
    }

    #[cfg_attr(test, allow(dead_code))]
    pub(crate) fn current_default_output_id() -> Result<Option<String>, String> {
        let host = cpal::default_host();
        host.default_output_device()
            .map(|device| {
                device
                    .id()
                    .map(|device_id| device_id.to_string())
                    .map_err(|error| {
                        format!("Nao foi possivel identificar a saida de audio atual: {error}")
                    })
            })
            .transpose()
    }
}

impl OutputBackend for CpalOutputBackend {
    type Stream = cpal::Stream;

    fn open<F>(
        &mut self,
        mixer: Arc<Mutex<CaptureSoundMixer>>,
        on_error: F,
    ) -> Result<OpenOutput<Self::Stream>, String>
    where
        F: FnMut(String) + Send + 'static,
    {
        Self::open(mixer, on_error)
    }

    fn current_default_output_id(&mut self) -> Result<Option<String>, String> {
        Self::current_default_output_id()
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
            *config,
            move |output: &mut [T], _| {
                if let Ok(mut mixer) = mixer.try_lock() {
                    mixer.fill(output);
                } else {
                    write_silence(output);
                }
            },
            move |error| on_error(error.to_string()),
            None,
        )
        .map_err(|error| format!("Nao foi possivel abrir a saida de audio: {error}"))
}

fn write_silence<T>(output: &mut [T])
where
    T: cpal::FromSample<f32>,
{
    for sample in output {
        *sample = T::from_sample_(0.0);
    }
}

fn write_converted_samples<T>(input: &[f32], output: &mut [T])
where
    T: cpal::FromSample<f32>,
{
    for (input_sample, output_sample) in input.iter().zip(output.iter_mut()) {
        *output_sample = T::from_sample_(*input_sample);
    }
}

#[derive(Clone, Debug, Eq, PartialEq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum AudioRuntimeState {
    Stopped,
    Starting,
    Ready,
    Reconnecting,
    Failed,
}

#[derive(Clone, Debug, Eq, PartialEq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum AudioRuntimeErrorCode {
    OutputUnavailable,
    DeviceInvalidated,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AudioRuntimeSnapshot {
    pub(crate) state: AudioRuntimeState,
    pub(crate) backend: &'static str,
    pub(crate) reconnect_count: u32,
    pub(crate) last_error: Option<AudioRuntimeErrorCode>,
}

impl Default for AudioRuntimeSnapshot {
    fn default() -> Self {
        Self {
            state: AudioRuntimeState::Stopped,
            backend: "wasapi_shared",
            reconnect_count: 0,
            last_error: None,
        }
    }
}

struct PendingSound {
    kind: Option<CaptureSoundKind>,
    queued_at: Instant,
}

type ActiveOutput<S> = (S, Arc<Mutex<CaptureSoundMixer>>, String);

impl PendingSound {
    fn new(kind: CaptureSoundKind, queued_at: Instant) -> Self {
        Self {
            kind: Some(kind),
            queued_at,
        }
    }

    fn take_if_fresh(&mut self, now: Instant) -> Option<CaptureSoundKind> {
        let kind = self.kind.take()?;
        let age = now
            .checked_duration_since(self.queued_at)
            .unwrap_or_default();
        (age <= PENDING_SOUND_FRESHNESS).then_some(kind)
    }
}

enum AudioCommand {
    Start(SyncSender<Result<(), String>>),
    Enqueue(CaptureSoundKind, Instant, SyncSender<Result<(), String>>),
    Stop(SyncSender<Result<(), String>>),
    Rebuild(u64),
    Shutdown,
}

pub(crate) struct AudioRuntime {
    command_tx: Sender<AudioCommand>,
    snapshot: Arc<Mutex<AudioRuntimeSnapshot>>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl AudioRuntime {
    pub(crate) fn new() -> Self {
        Self::with_backend(CpalOutputBackend)
    }

    fn with_backend<B: OutputBackend>(backend: B) -> Self {
        let (command_tx, command_rx) = mpsc::channel();
        let snapshot = Arc::new(Mutex::new(AudioRuntimeSnapshot::default()));
        let worker_snapshot = Arc::clone(&snapshot);
        let worker_tx = command_tx.clone();
        let worker = thread::Builder::new()
            .name("capture-audio-supervisor".to_string())
            .spawn(move || run_audio_worker(backend, command_rx, worker_tx, worker_snapshot))
            .expect("failed to start capture audio supervisor");

        Self {
            command_tx,
            snapshot,
            worker: Mutex::new(Some(worker)),
        }
    }

    pub(crate) fn start(&self, timeout: Duration) -> Result<(), String> {
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        self.command_tx
            .send(AudioCommand::Start(reply_tx))
            .map_err(|_| "O supervisor de audio nao esta disponivel".to_string())?;
        reply_rx
            .recv_timeout(timeout)
            .map_err(|error| match error {
                RecvTimeoutError::Timeout => {
                    "Tempo esgotado ao preparar a saida persistente de audio".to_string()
                }
                RecvTimeoutError::Disconnected => {
                    "O supervisor de audio foi encerrado antes de responder".to_string()
                }
            })?
    }

    pub(crate) fn enqueue(&self, kind: CaptureSoundKind) -> Result<(), String> {
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        self.command_tx
            .send(AudioCommand::Enqueue(kind, Instant::now(), reply_tx))
            .map_err(|_| "O supervisor de audio nao esta disponivel".to_string())?;
        receive_command_reply(reply_rx)
    }

    pub(crate) fn stop(&self) -> Result<(), String> {
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        self.command_tx
            .send(AudioCommand::Stop(reply_tx))
            .map_err(|_| "O supervisor de audio nao esta disponivel".to_string())?;
        receive_command_reply(reply_rx)
    }

    pub(crate) fn snapshot(&self) -> AudioRuntimeSnapshot {
        lock_snapshot(&self.snapshot).clone()
    }
}

impl Default for AudioRuntime {
    fn default() -> Self {
        Self::new()
    }
}

impl Drop for AudioRuntime {
    fn drop(&mut self) {
        let _ = self.command_tx.send(AudioCommand::Shutdown);
        let mut worker = self
            .worker
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if let Some(worker) = worker.take() {
            let _ = worker.join();
        }
    }
}

fn receive_command_reply(reply_rx: Receiver<Result<(), String>>) -> Result<(), String> {
    reply_rx
        .recv_timeout(COMMAND_RESPONSE_TIMEOUT)
        .map_err(|error| match error {
            RecvTimeoutError::Timeout => "O supervisor de audio nao respondeu a tempo".to_string(),
            RecvTimeoutError::Disconnected => {
                "O supervisor de audio foi encerrado antes de responder".to_string()
            }
        })?
}

fn run_audio_worker<B: OutputBackend>(
    mut backend: B,
    command_rx: Receiver<AudioCommand>,
    command_tx: Sender<AudioCommand>,
    snapshot: Arc<Mutex<AudioRuntimeSnapshot>>,
) {
    let mut desired_active = false;
    let mut stream: Option<B::Stream> = None;
    let mut mixer: Option<Arc<Mutex<CaptureSoundMixer>>> = None;
    let mut active_device_id: Option<String> = None;
    let mut active_generation = 0_u64;
    let mut pending: Option<PendingSound> = None;
    let mut pending_reply: Option<SyncSender<Result<(), String>>> = None;
    let mut retry_index: Option<usize> = None;

    loop {
        let command = match retry_index {
            Some(index) => match command_rx.recv_timeout(retry_delay(index)) {
                Ok(command) => Some(command),
                Err(RecvTimeoutError::Timeout) => {
                    if desired_active && stream.is_none() {
                        let opening_generation = active_generation.saturating_add(1);
                        match open_output(
                            &mut backend,
                            &command_tx,
                            opening_generation,
                            &mut pending,
                        ) {
                            Ok(((new_stream, new_mixer, new_device_id), pending_accepted)) => {
                                stream = Some(new_stream);
                                mixer = Some(Arc::clone(&new_mixer));
                                active_device_id = Some(new_device_id);
                                active_generation = opening_generation;
                                retry_index = None;
                                update_snapshot(&snapshot, |value| {
                                    value.state = AudioRuntimeState::Ready;
                                });
                                let result = if pending_accepted {
                                    Ok(())
                                } else {
                                    Err("O supervisor de audio nao respondeu a tempo".to_string())
                                };
                                finish_pending_enqueue(
                                    &mut pending_reply,
                                    result,
                                    Some(&new_mixer),
                                );
                            }
                            Err(_) => {
                                retry_index = Some(index.saturating_add(1));
                                update_snapshot(&snapshot, |value| {
                                    value.state = AudioRuntimeState::Reconnecting;
                                    value.last_error =
                                        Some(AudioRuntimeErrorCode::OutputUnavailable);
                                });
                            }
                        }
                    } else {
                        retry_index = None;
                    }
                    None
                }
                Err(RecvTimeoutError::Disconnected) => break,
            },
            None if desired_active && stream.is_some() => {
                match command_rx.recv_timeout(ACTIVE_OUTPUT_ID_POLL_INTERVAL) {
                    Ok(command) => Some(command),
                    Err(RecvTimeoutError::Timeout) => {
                        if default_output_changed(&mut backend, active_device_id.as_deref())
                            .unwrap_or(false)
                        {
                            let _ = command_tx.send(AudioCommand::Rebuild(active_generation));
                        }
                        None
                    }
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
            None => match command_rx.recv() {
                Ok(command) => Some(command),
                Err(_) => break,
            },
        };

        let Some(command) = command else {
            continue;
        };

        match command {
            AudioCommand::Start(reply) => {
                if desired_active && stream.is_some() {
                    let _ = reply.send(Ok(()));
                    continue;
                }
                if desired_active {
                    let _ = reply.send(Err(
                        "A saida persistente de audio esta sendo reconectada".to_string()
                    ));
                    continue;
                }

                desired_active = true;
                update_snapshot(&snapshot, |value| {
                    value.state = AudioRuntimeState::Starting;
                    value.last_error = None;
                });
                let opening_generation = active_generation.saturating_add(1);
                let result = match open_output(
                    &mut backend,
                    &command_tx,
                    opening_generation,
                    &mut pending,
                ) {
                    Ok(((new_stream, new_mixer, new_device_id), _)) => {
                        stream = Some(new_stream);
                        mixer = Some(new_mixer);
                        active_device_id = Some(new_device_id);
                        active_generation = opening_generation;
                        update_snapshot(&snapshot, |value| {
                            value.state = AudioRuntimeState::Ready;
                            value.last_error = None;
                        });
                        Ok(())
                    }
                    Err(error) => {
                        desired_active = false;
                        update_snapshot(&snapshot, |value| {
                            value.state = AudioRuntimeState::Failed;
                            value.last_error = Some(AudioRuntimeErrorCode::OutputUnavailable);
                        });
                        Err(error)
                    }
                };

                let started = result.is_ok();
                if reply.send(result).is_err() && started {
                    desired_active = false;
                    clear_audio(&mut stream, &mut mixer, &mut active_device_id, &mut pending);
                    update_snapshot(&snapshot, |value| {
                        value.state = AudioRuntimeState::Stopped;
                        value.last_error = None;
                    });
                }
            }
            AudioCommand::Enqueue(kind, requested_at, reply) => {
                if mixer.is_none() && !desired_active {
                    let _ = reply.send(Err(
                        "A saida persistente de audio nao esta ativa".to_string()
                    ));
                    continue;
                }

                if pending_reply.is_some() {
                    let _ = reply.send(Err(
                        "A saida persistente de audio esta sendo reconectada".to_string()
                    ));
                    continue;
                }

                if desired_active
                    && stream.is_some()
                    && default_output_changed(&mut backend, active_device_id.as_deref())
                        .unwrap_or(false)
                {
                    pending = Some(PendingSound::new(kind, requested_at));
                    pending_reply = Some(reply);
                    if command_tx
                        .send(AudioCommand::Rebuild(active_generation))
                        .is_err()
                    {
                        pending.take();
                        finish_pending_enqueue(
                            &mut pending_reply,
                            Err("O supervisor de audio nao esta disponivel".to_string()),
                            None,
                        );
                    }
                    continue;
                }

                if let Some(active_mixer) = mixer.as_ref() {
                    #[cfg(test)]
                    backend.before_active_mixer_enqueue();
                    let mut active_mixer = active_mixer
                        .lock()
                        .unwrap_or_else(|error| error.into_inner());
                    if command_timed_out(requested_at, Instant::now()) {
                        let _ = reply.send(Err(
                            "O supervisor de audio nao respondeu a tempo".to_string()
                        ));
                        continue;
                    }
                    active_mixer.enqueue(kind);
                } else if desired_active {
                    if command_timed_out(requested_at, Instant::now()) {
                        let _ = reply.send(Err(
                            "O supervisor de audio nao respondeu a tempo".to_string()
                        ));
                        continue;
                    }
                    pending = Some(PendingSound::new(kind, Instant::now()));
                }

                let _ = reply.send(Ok(()));
            }
            AudioCommand::Stop(reply) => {
                desired_active = false;
                retry_index = None;
                finish_pending_enqueue(
                    &mut pending_reply,
                    Err("A saida persistente de audio foi interrompida".to_string()),
                    None,
                );
                clear_audio(&mut stream, &mut mixer, &mut active_device_id, &mut pending);
                update_snapshot(&snapshot, |value| {
                    value.state = AudioRuntimeState::Stopped;
                    value.last_error = None;
                });
                let _ = reply.send(Ok(()));
            }
            AudioCommand::Rebuild(generation) => {
                if !desired_active || stream.is_none() || generation != active_generation {
                    continue;
                }

                clear_active_output(&mut stream, &mut mixer, &mut active_device_id);
                update_snapshot(&snapshot, |value| {
                    value.state = AudioRuntimeState::Reconnecting;
                    value.reconnect_count = value.reconnect_count.saturating_add(1);
                    value.last_error = Some(AudioRuntimeErrorCode::DeviceInvalidated);
                });
                let opening_generation = active_generation.saturating_add(1);
                match open_output(&mut backend, &command_tx, opening_generation, &mut pending) {
                    Ok(((new_stream, new_mixer, new_device_id), pending_accepted)) => {
                        stream = Some(new_stream);
                        mixer = Some(Arc::clone(&new_mixer));
                        active_device_id = Some(new_device_id);
                        active_generation = opening_generation;
                        retry_index = None;
                        update_snapshot(&snapshot, |value| {
                            value.state = AudioRuntimeState::Ready;
                        });
                        let result = if pending_accepted {
                            Ok(())
                        } else {
                            Err("O supervisor de audio nao respondeu a tempo".to_string())
                        };
                        finish_pending_enqueue(&mut pending_reply, result, Some(&new_mixer));
                    }
                    Err(_) => {
                        retry_index = Some(0);
                        update_snapshot(&snapshot, |value| {
                            value.last_error = Some(AudioRuntimeErrorCode::OutputUnavailable);
                        });
                    }
                }
            }
            AudioCommand::Shutdown => {
                finish_pending_enqueue(
                    &mut pending_reply,
                    Err("O supervisor de audio foi encerrado".to_string()),
                    None,
                );
                clear_audio(&mut stream, &mut mixer, &mut active_device_id, &mut pending);
                break;
            }
        }
    }
}

fn open_output<B: OutputBackend>(
    backend: &mut B,
    command_tx: &Sender<AudioCommand>,
    generation: u64,
    pending: &mut Option<PendingSound>,
) -> Result<(ActiveOutput<B::Stream>, bool), String> {
    let mixer = Arc::new(Mutex::new(CaptureSoundMixer::new(48_000, 2)));
    let rebuild_tx = command_tx.clone();
    let rebuild_requested = Arc::new(AtomicBool::new(false));
    let output = backend.open(Arc::clone(&mixer), move |_| {
        if !rebuild_requested.swap(true, Ordering::AcqRel) {
            let _ = rebuild_tx.send(AudioCommand::Rebuild(generation));
        }
    })?;

    let mut pending_accepted = false;
    {
        let mut active_mixer = mixer.lock().unwrap_or_else(|error| error.into_inner());
        *active_mixer = CaptureSoundMixer::new(output.sample_rate, output.channels);
        if let Some(mut queued) = pending.take() {
            if let Some(kind) = queued.take_if_fresh(Instant::now()) {
                active_mixer.enqueue(kind);
                pending_accepted = true;
            }
        }
    }

    Ok(((output.stream, mixer, output.device_id), pending_accepted))
}

fn default_output_changed<B: OutputBackend>(
    backend: &mut B,
    active_device_id: Option<&str>,
) -> Result<bool, String> {
    Ok(match backend.current_default_output_id()? {
        Some(current_device_id) => active_device_id != Some(current_device_id.as_str()),
        None => true,
    })
}

fn clear_audio<S>(
    stream: &mut Option<S>,
    mixer: &mut Option<Arc<Mutex<CaptureSoundMixer>>>,
    active_device_id: &mut Option<String>,
    pending: &mut Option<PendingSound>,
) {
    pending.take();
    clear_active_output(stream, mixer, active_device_id);
}

fn clear_active_output<S>(
    stream: &mut Option<S>,
    mixer: &mut Option<Arc<Mutex<CaptureSoundMixer>>>,
    active_device_id: &mut Option<String>,
) {
    if let Some(active_mixer) = mixer.as_ref() {
        active_mixer
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clear();
    }
    stream.take();
    mixer.take();
    active_device_id.take();
}

fn retry_delay(index: usize) -> Duration {
    RETRY_DELAYS[index.min(RETRY_DELAYS.len() - 1)]
}

fn command_timed_out(requested_at: Instant, now: Instant) -> bool {
    now.checked_duration_since(requested_at).unwrap_or_default() > COMMAND_RESPONSE_TIMEOUT
}

fn finish_pending_enqueue(
    pending_reply: &mut Option<SyncSender<Result<(), String>>>,
    result: Result<(), String>,
    mixer: Option<&Arc<Mutex<CaptureSoundMixer>>>,
) {
    let accepted = result.is_ok();
    if let Some(reply) = pending_reply.take() {
        if reply.send(result).is_err() && accepted {
            if let Some(mixer) = mixer {
                mixer
                    .lock()
                    .unwrap_or_else(|error| error.into_inner())
                    .clear();
            }
        }
    }
}

fn lock_snapshot(
    snapshot: &Mutex<AudioRuntimeSnapshot>,
) -> std::sync::MutexGuard<'_, AudioRuntimeSnapshot> {
    snapshot.lock().unwrap_or_else(|error| error.into_inner())
}

fn update_snapshot(
    snapshot: &Mutex<AudioRuntimeSnapshot>,
    update: impl FnOnce(&mut AudioRuntimeSnapshot),
) {
    update(&mut lock_snapshot(snapshot));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::mpsc;
    use std::thread;
    use std::time::{Duration, Instant};

    #[derive(Clone)]
    struct FakeBackend {
        shared: Arc<FakeBackendShared>,
    }

    type FakeErrorCallback = Box<dyn FnMut(String) + Send>;
    type FakeDefaultIdGate = (mpsc::SyncSender<()>, mpsc::Receiver<()>);

    struct FakeBackendShared {
        open_count: AtomicUsize,
        drop_count: AtomicUsize,
        failures_remaining: AtomicUsize,
        failure: Option<String>,
        current_error_callback: Mutex<Option<FakeErrorCallback>>,
        current_mixer: Mutex<Option<Arc<Mutex<CaptureSoundMixer>>>>,
        current_default_device: Mutex<String>,
        current_open_device_id: Mutex<String>,
        next_open_gate: Mutex<Option<mpsc::Receiver<()>>>,
        next_open_entered: Mutex<Option<mpsc::SyncSender<()>>>,
        next_default_id_gate: Mutex<Option<FakeDefaultIdGate>>,
        next_active_mixer_enqueue_gate: Mutex<Option<mpsc::SyncSender<()>>>,
    }

    impl FakeBackend {
        fn succeeds() -> Self {
            Self::with_failures(0, None)
        }

        fn fails_with(error: &str) -> Self {
            Self::with_failures(usize::MAX, Some(error.to_string()))
        }

        fn with_failures(failures: usize, failure: Option<String>) -> Self {
            Self {
                shared: Arc::new(FakeBackendShared {
                    open_count: AtomicUsize::new(0),
                    drop_count: AtomicUsize::new(0),
                    failures_remaining: AtomicUsize::new(failures),
                    failure,
                    current_error_callback: Mutex::new(None),
                    current_mixer: Mutex::new(None),
                    current_default_device: Mutex::new("wasapi:bluetooth-headset".to_string()),
                    current_open_device_id: Mutex::new(String::new()),
                    next_open_gate: Mutex::new(None),
                    next_open_entered: Mutex::new(None),
                    next_default_id_gate: Mutex::new(None),
                    next_active_mixer_enqueue_gate: Mutex::new(None),
                }),
            }
        }

        fn open_count(&self) -> usize {
            self.shared.open_count.load(Ordering::SeqCst)
        }

        fn drop_count(&self) -> usize {
            self.shared.drop_count.load(Ordering::SeqCst)
        }

        fn invalidate_current_stream(&self) {
            let callback = self.shared.current_error_callback.lock().unwrap().take();
            if let Some(mut callback) = callback {
                callback("device invalidated".to_string());
            }
        }

        fn invalidate_current_stream_twice(&self) {
            let callback = self.shared.current_error_callback.lock().unwrap().take();
            if let Some(mut callback) = callback {
                callback("device invalidated".to_string());
                callback("device invalidated again".to_string());
            }
        }

        fn wait_for_open_count(&self, expected: usize, timeout: Duration) -> bool {
            let deadline = Instant::now() + timeout;
            while Instant::now() < deadline {
                if self.open_count() >= expected {
                    return true;
                }
                thread::yield_now();
            }
            self.open_count() >= expected
        }

        fn queued_frames(&self) -> usize {
            let mixer = self.shared.current_mixer.lock().unwrap().clone();
            mixer
                .map(|mixer| mixer.lock().unwrap().queued_frames())
                .unwrap_or(0)
        }

        fn block_next_open(&self) -> mpsc::SyncSender<()> {
            let (release_tx, release_rx) = mpsc::sync_channel(1);
            *self.shared.next_open_gate.lock().unwrap() = Some(release_rx);
            release_tx
        }

        fn block_next_open_with_signal(&self) -> (mpsc::Receiver<()>, mpsc::SyncSender<()>) {
            let (entered_tx, entered_rx) = mpsc::sync_channel(1);
            *self.shared.next_open_entered.lock().unwrap() = Some(entered_tx);
            (entered_rx, self.block_next_open())
        }

        fn set_default_device(&self, device_id: &str) {
            *self.shared.current_default_device.lock().unwrap() = device_id.to_string();
        }

        fn current_open_device_id(&self) -> String {
            self.shared.current_open_device_id.lock().unwrap().clone()
        }

        fn block_next_default_id_query(&self) -> (mpsc::Receiver<()>, mpsc::SyncSender<()>) {
            let (entered_tx, entered_rx) = mpsc::sync_channel(1);
            let (release_tx, release_rx) = mpsc::sync_channel(1);
            *self.shared.next_default_id_gate.lock().unwrap() = Some((entered_tx, release_rx));
            (entered_rx, release_tx)
        }

        fn wait_for_next_active_mixer_enqueue(&self) -> mpsc::Receiver<()> {
            let (entered_tx, entered_rx) = mpsc::sync_channel(1);
            *self.shared.next_active_mixer_enqueue_gate.lock().unwrap() = Some(entered_tx);
            entered_rx
        }
    }

    struct FakeStream {
        shared: Arc<FakeBackendShared>,
        owner_thread: thread::ThreadId,
    }

    impl Drop for FakeStream {
        fn drop(&mut self) {
            assert_eq!(thread::current().id(), self.owner_thread);
            self.shared.drop_count.fetch_add(1, Ordering::SeqCst);
        }
    }

    fn wait_for_state(
        runtime: &AudioRuntime,
        expected: AudioRuntimeState,
        timeout: Duration,
    ) -> bool {
        let deadline = Instant::now() + timeout;
        while Instant::now() < deadline {
            if runtime.snapshot().state == expected {
                return true;
            }
            thread::yield_now();
        }
        runtime.snapshot().state == expected
    }

    impl OutputBackend for FakeBackend {
        type Stream = FakeStream;

        fn open<F>(
            &mut self,
            mixer: Arc<Mutex<CaptureSoundMixer>>,
            on_error: F,
        ) -> Result<OpenOutput<Self::Stream>, String>
        where
            F: FnMut(String) + Send + 'static,
        {
            self.shared.open_count.fetch_add(1, Ordering::SeqCst);
            let should_fail = {
                let mut current = self.shared.failures_remaining.load(Ordering::SeqCst);
                loop {
                    let Some(next) = current.checked_sub(1) else {
                        break false;
                    };
                    match self.shared.failures_remaining.compare_exchange(
                        current,
                        next,
                        Ordering::SeqCst,
                        Ordering::SeqCst,
                    ) {
                        Ok(_) => break true,
                        Err(actual) => current = actual,
                    }
                }
            };
            if should_fail {
                return Err(self
                    .shared
                    .failure
                    .clone()
                    .unwrap_or_else(|| "temporary failure".to_string()));
            }

            let open_gate = self.shared.next_open_gate.lock().unwrap().take();
            if let Some(entered) = self.shared.next_open_entered.lock().unwrap().take() {
                let _ = entered.send(());
            }
            if let Some(open_gate) = open_gate {
                let _ = open_gate.recv();
            }

            let device_id = self.shared.current_default_device.lock().unwrap().clone();
            *self.shared.current_error_callback.lock().unwrap() = Some(Box::new(on_error));
            *self.shared.current_mixer.lock().unwrap() = Some(mixer);
            *self.shared.current_open_device_id.lock().unwrap() = device_id.clone();
            Ok(OpenOutput {
                stream: FakeStream {
                    shared: Arc::clone(&self.shared),
                    owner_thread: thread::current().id(),
                },
                sample_rate: 48_000,
                channels: 2,
                device_id,
            })
        }

        fn current_default_output_id(&mut self) -> Result<Option<String>, String> {
            let gate = self.shared.next_default_id_gate.lock().unwrap().take();
            if let Some((entered_tx, release_rx)) = gate {
                let _ = entered_tx.send(());
                let _ = release_rx.recv();
            }
            Ok(Some(
                self.shared.current_default_device.lock().unwrap().clone(),
            ))
        }

        fn before_active_mixer_enqueue(&self) {
            let gate = self
                .shared
                .next_active_mixer_enqueue_gate
                .lock()
                .unwrap()
                .take();
            if let Some(gate) = gate {
                let _ = gate.send(());
            }
        }
    }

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

    #[test]
    fn runtime_keeps_the_output_open_until_shortcuts_stop() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        runtime.start(Duration::from_secs(1)).unwrap();
        assert_eq!(runtime.snapshot().state, AudioRuntimeState::Ready);
        assert_eq!(backend.open_count(), 1);
        runtime.stop().unwrap();
        assert_eq!(runtime.snapshot().state, AudioRuntimeState::Stopped);
        assert_eq!(backend.drop_count(), 1);
    }

    #[test]
    fn runtime_rebuilds_an_invalidated_default_output() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        backend.invalidate_current_stream();
        assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
        assert!(wait_for_state(
            &runtime,
            AudioRuntimeState::Ready,
            Duration::from_secs(1)
        ));
        assert_eq!(runtime.snapshot().state, AudioRuntimeState::Ready);
        assert_eq!(backend.drop_count(), 1);
    }

    #[test]
    fn runtime_rebuilds_when_default_output_changes_without_stream_error() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        let initial_device = backend.current_open_device_id();

        backend.set_default_device("wasapi:computer-speakers");

        assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
        assert!(wait_for_state(
            &runtime,
            AudioRuntimeState::Ready,
            Duration::from_secs(1)
        ));
        assert_ne!(backend.current_open_device_id(), initial_device);
    }

    #[test]
    fn runtime_keeps_fresh_sound_when_enqueue_observes_default_output_change() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        let initial_device = backend.current_open_device_id();

        backend.set_default_device("wasapi:computer-speakers");
        runtime.enqueue(CaptureSoundKind::Text).unwrap();

        assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
        assert!(wait_for_state(
            &runtime,
            AudioRuntimeState::Ready,
            Duration::from_secs(1)
        ));
        assert_ne!(backend.current_open_device_id(), initial_device);
        assert!(backend.queued_frames() > 0);
    }

    #[test]
    fn enqueue_during_default_output_rebuild_waits_for_reopened_mixer() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        backend.set_default_device("wasapi:computer-speakers");
        let (open_entered, release_open) = backend.block_next_open_with_signal();
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);

        runtime
            .command_tx
            .send(AudioCommand::Enqueue(
                CaptureSoundKind::Text,
                Instant::now(),
                reply_tx,
            ))
            .unwrap();

        open_entered.recv_timeout(Duration::from_secs(1)).unwrap();
        assert!(matches!(
            reply_rx.recv_timeout(Duration::from_millis(100)),
            Err(RecvTimeoutError::Timeout)
        ));

        release_open.send(()).unwrap();
        reply_rx
            .recv_timeout(Duration::from_secs(1))
            .unwrap()
            .unwrap();
        assert!(backend.queued_frames() > 0);
    }

    #[test]
    fn runtime_coalesces_poll_and_enqueue_rebuilds_for_the_same_output_change() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();

        backend.set_default_device("wasapi:computer-speakers");
        let (default_id_entered, release_default_id) = backend.block_next_default_id_query();
        default_id_entered
            .recv_timeout(Duration::from_secs(1))
            .unwrap();

        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        runtime
            .command_tx
            .send(AudioCommand::Enqueue(
                CaptureSoundKind::Text,
                Instant::now(),
                reply_tx,
            ))
            .unwrap();
        release_default_id.send(()).unwrap();

        reply_rx
            .recv_timeout(Duration::from_secs(1))
            .unwrap()
            .unwrap();
        assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
        assert!(wait_for_state(
            &runtime,
            AudioRuntimeState::Ready,
            Duration::from_secs(1)
        ));
        assert!(!backend.wait_for_open_count(3, Duration::from_millis(300)));
        assert_eq!(runtime.snapshot().reconnect_count, 1);
        assert!(backend.queued_frames() > 0);
    }

    #[test]
    fn runtime_snapshot_keeps_normalized_recovery_history() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        backend.invalidate_current_stream();
        assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
        assert!(wait_for_state(
            &runtime,
            AudioRuntimeState::Ready,
            Duration::from_secs(1)
        ));
        let snapshot = runtime.snapshot();
        assert_eq!(snapshot.reconnect_count, 1);
        assert_eq!(
            snapshot.last_error,
            Some(AudioRuntimeErrorCode::DeviceInvalidated)
        );
    }

    #[test]
    fn runtime_coalesces_repeated_errors_from_the_same_stream() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        backend.invalidate_current_stream_twice();
        runtime.stop().unwrap();
        assert_eq!(backend.open_count(), 2);
    }

    #[test]
    fn runtime_refuses_to_report_ready_when_no_output_can_open() {
        let backend = FakeBackend::fails_with("device unavailable");
        let runtime = AudioRuntime::with_backend(backend);
        let error = runtime.start(Duration::from_millis(200)).unwrap_err();
        assert!(error.contains("device unavailable"));
        assert_eq!(runtime.snapshot().state, AudioRuntimeState::Failed);
    }

    #[test]
    fn runtime_retries_rebuild_until_the_default_output_recovers() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        backend.shared.failures_remaining.store(2, Ordering::SeqCst);
        backend.invalidate_current_stream();
        assert!(backend.wait_for_open_count(4, Duration::from_secs(2)));
        assert!(wait_for_state(
            &runtime,
            AudioRuntimeState::Ready,
            Duration::from_secs(1)
        ));
        assert_eq!(runtime.snapshot().state, AudioRuntimeState::Ready);
    }

    #[test]
    fn stop_clears_samples_waiting_in_the_persistent_mixer() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        runtime.enqueue(CaptureSoundKind::Topic).unwrap();
        assert!(backend.queued_frames() > 0);
        runtime.stop().unwrap();
        assert_eq!(backend.queued_frames(), 0);
    }

    #[test]
    fn enqueue_returns_after_samples_reach_the_persistent_mixer() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();

        let enqueue_entered = backend.wait_for_next_active_mixer_enqueue();
        let mixer = backend
            .shared
            .current_mixer
            .lock()
            .unwrap()
            .clone()
            .unwrap();
        let mixer_guard = mixer.lock().unwrap();

        thread::scope(|scope| {
            let runtime_ref = &runtime;
            let (result_tx, result_rx) = mpsc::sync_channel(1);
            scope.spawn(move || {
                let _ = result_tx.send(runtime_ref.enqueue(CaptureSoundKind::Topic));
            });

            enqueue_entered
                .recv_timeout(Duration::from_secs(1))
                .unwrap();

            assert!(matches!(
                result_rx.recv_timeout(Duration::from_millis(100)),
                Err(RecvTimeoutError::Timeout)
            ));

            drop(mixer_guard);

            result_rx
                .recv_timeout(Duration::from_secs(1))
                .unwrap()
                .unwrap();
        });

        assert!(backend.queued_frames() > 0);
    }

    #[test]
    fn timed_out_enqueue_is_not_replayed_after_a_blocked_rebuild() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        let release_open = backend.block_next_open();
        backend.invalidate_current_stream();
        assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));

        thread::scope(|scope| {
            let (result_tx, result_rx) = mpsc::sync_channel(1);
            let runtime_ref = &runtime;
            scope.spawn(move || {
                let _ = result_tx.send(runtime_ref.enqueue(CaptureSoundKind::Text));
            });
            let error = result_rx
                .recv_timeout(Duration::from_secs(3))
                .unwrap()
                .unwrap_err();
            assert!(error.contains("nao respondeu a tempo"));
            release_open.send(()).unwrap();
        });

        assert!(wait_for_state(
            &runtime,
            AudioRuntimeState::Ready,
            Duration::from_secs(1)
        ));
        runtime.start(Duration::from_secs(1)).unwrap();
        assert_eq!(backend.queued_frames(), 0);
    }

    #[test]
    fn stale_confirmation_is_not_replayed_after_a_long_reconnect() {
        let mut pending = PendingSound::new(CaptureSoundKind::Text, Instant::now());
        assert!(pending
            .take_if_fresh(Instant::now() + Duration::from_secs(3))
            .is_none());
    }

    #[test]
    fn worker_shutdown_does_not_wait_for_the_retry_cap() {
        let backend = FakeBackend::succeeds();
        let runtime = AudioRuntime::with_backend(backend.clone());
        runtime.start(Duration::from_secs(1)).unwrap();
        backend
            .shared
            .failures_remaining
            .store(usize::MAX, Ordering::SeqCst);
        backend.invalidate_current_stream();
        assert!(backend.wait_for_open_count(2, Duration::from_secs(1)));
        let started = Instant::now();
        runtime.stop().unwrap();
        assert!(started.elapsed() < Duration::from_millis(250));
    }

    #[test]
    fn retry_schedule_reaches_and_stays_at_the_two_second_cap() {
        let delays: Vec<_> = (0..7).map(retry_delay).collect();
        assert_eq!(
            delays,
            vec![
                Duration::from_millis(100),
                Duration::from_millis(250),
                Duration::from_millis(500),
                Duration::from_secs(1),
                Duration::from_secs(2),
                Duration::from_secs(2),
                Duration::from_secs(2),
            ]
        );
    }
}
