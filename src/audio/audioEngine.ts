/**
 * Browser Web Audio API decoding, validation, download helpers, and single-track playback engine.
 * All audio stays strictly inside the user's browser — nothing is uploaded to any server.
 */

import { encodeWavBuffer } from '../dsp/audioMath';

export interface DecodedAudioRecording {
  id: string;
  name: string;
  description?: string;
  sourceType: 'uploaded' | 'demo';
  sampleRate: number;
  duration: number;
  numSamples: number;
  numChannels: number;
  left: Float32Array;
  right: Float32Array | null;
  wasTruncated?: boolean;
}

const MAX_DECODE_DURATION_SEC = 180; // Cap memory safely at 3 minutes per recording

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

/** Decode an uploaded audio File (WAV, MP3, OGG, M4A, WebM, FLAC, etc.) into Float32 samples. */
export async function decodeAudioFile(file: File): Promise<DecodedAudioRecording> {
  if (!file || file.size === 0) {
    throw new Error('The selected file is empty. Please choose a valid audio recording.');
  }

  const validExt = /\.(wav|mp3|ogg|oga|m4a|mp4|aac|flac|webm|opus)$/i;
  if (!file.type.startsWith('audio/') && !validExt.test(file.name)) {
    throw new Error(`Unsupported file format (${file.name}). Please upload a WAV, MP3, OGG, M4A, FLAC, or WebM audio file.`);
  }

  const arrayBuffer = await file.arrayBuffer();
  if (arrayBuffer.byteLength < 16) {
    throw new Error('The audio file appears corrupted or too small to decode.');
  }

  const ctx = getAudioContext();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    throw new Error(`Could not decode "${file.name}". Ensure it is a valid browser-supported audio file.`);
  }

  if (audioBuffer.length === 0 || audioBuffer.duration <= 0) {
    throw new Error('The decoded recording contains zero audio samples.');
  }

  const maxSamples = Math.floor(audioBuffer.sampleRate * MAX_DECODE_DURATION_SEC);
  const wasTruncated = audioBuffer.length > maxSamples;
  const numSamples = Math.min(audioBuffer.length, maxSamples);

  const leftRaw = audioBuffer.getChannelData(0);
  const left = new Float32Array(numSamples);
  left.set(leftRaw.subarray(0, numSamples));

  let right: Float32Array | null = null;
  if (audioBuffer.numberOfChannels >= 2) {
    const rightRaw = audioBuffer.getChannelData(1);
    right = new Float32Array(numSamples);
    right.set(rightRaw.subarray(0, numSamples));
  }

  return {
    id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    sourceType: 'uploaded',
    sampleRate: audioBuffer.sampleRate,
    duration: numSamples / audioBuffer.sampleRate,
    numSamples,
    numChannels: audioBuffer.numberOfChannels >= 2 ? 2 : 1,
    left,
    right,
    wasTruncated,
  };
}

/** Build a playable Web Audio AudioBuffer from Float32Array samples. */
export function createAudioBufferFromSamples(
  samples: Float32Array,
  sampleRate: number,
  rightSamples: Float32Array | null = null
): AudioBuffer {
  const ctx = getAudioContext();
  const safeRate = Math.max(8000, Math.min(192000, Math.round(sampleRate)));
  const numFrames = Math.max(1, samples.length);
  const channels = rightSamples ? 2 : 1;
  const buf = ctx.createBuffer(channels, numFrames, safeRate);
  buf.getChannelData(0).set(samples.subarray(0, numFrames));
  if (rightSamples) {
    buf.getChannelData(1).set(rightSamples.subarray(0, numFrames));
  }
  return buf;
}

/** Trigger a real browser file download for a WAV audio file preserving its exact sample rate. */
export function downloadWavFile(
  filename: string,
  left: Float32Array,
  sampleRate: number,
  right: Float32Array | null = null
): void {
  const wav = encodeWavBuffer(left, sampleRate, right);
  const blob = new Blob([wav], { type: 'audio/wav' });
  triggerBlobDownload(blob, filename.endsWith('.wav') ? filename : `${filename}.wav`);
}

/** Trigger a real browser download for CSV or HTML text content. */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(blob, filename);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 500);
}
