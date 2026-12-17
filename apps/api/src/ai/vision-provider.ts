import type { ProviderObservation } from '@ayu/domain';

export type VisionProviderCapabilities = { multiItem: boolean; local: boolean };

export interface VisionObservationProvider {
  readonly providerId: string;
  readonly modelId: string;
  readonly capabilities: VisionProviderCapabilities;
  analyse(image: Buffer): Promise<ProviderObservation[]>;
}
