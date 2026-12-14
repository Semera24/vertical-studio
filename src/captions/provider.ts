// Caption providers (B7). Only "manual" exists. A cloud service and a local
// model are later, optional slots; the app must work offline without them (C6).

import { cuesFromTaps } from './edit';
import { emptyTrack, type CaptionLanguage, type CaptionTrack } from './model';

export interface TranscribeRequest {
  /** Mono or stereo PCM of the clip. */
  audio: { sampleRate: number; channels: readonly Float32Array[] };
  language: CaptionLanguage;
}

export interface CaptionProvider {
  id: 'manual' | 'cloud' | 'local';
  label: string;
  /** True if it sends audio over the network. Such providers must be opt-in. */
  requiresNetwork: boolean;
  /** Automatic transcription with word timings. Absent for the manual provider. */
  transcribe?: (request: TranscribeRequest) => Promise<CaptionTrack>;
}

/**
 * The manual provider: the operator types the lines, then taps a key while the
 * clip plays to set when each line appears (see cuesFromTaps).
 */
export interface ManualProvider extends CaptionProvider {
  id: 'manual';
  requiresNetwork: false;
  fromTaps(lines: readonly string[], taps: readonly number[], clipEndS: number, language: CaptionLanguage): CaptionTrack;
}

export const manualProvider: ManualProvider = {
  id: 'manual',
  label: 'Type and tap (offline)',
  requiresNetwork: false,
  fromTaps(lines, taps, clipEndS, language) {
    return { ...emptyTrack(language), cues: cuesFromTaps(lines, taps, clipEndS) };
  },
};

export const PROVIDERS: readonly CaptionProvider[] = [manualProvider];
