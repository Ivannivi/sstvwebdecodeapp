export interface ScanlinePart {
  type: 'SYNC' | 'GAP' | 'IMAGE';
  channel?: 'R' | 'G' | 'B' | 'Y' | 'Cr' | 'Cb';
  duration: number; // ms
  emitLine?: boolean;
}

export interface SSTVMode {
  name: string;
  visCode: number;
  width: number;
  height: number;
  sequence: ScanlinePart[];
}

export const MODES: Record<number, SSTVMode> = {
  // Martin 1
  44: {
    name: 'Martin 1',
    visCode: 44,
    width: 320,
    height: 256,
    sequence: [
      { type: 'SYNC', duration: 4.862 },
      { type: 'GAP', duration: 0.572 },
      { type: 'IMAGE', channel: 'G', duration: 146.432 },
      { type: 'GAP', duration: 0.572 },
      { type: 'IMAGE', channel: 'B', duration: 146.432 },
      { type: 'GAP', duration: 0.572 },
      { type: 'IMAGE', channel: 'R', duration: 146.432 },
      { type: 'GAP', duration: 0.572 },
    ]
  },
  // Martin 2
  40: {
    name: 'Martin 2',
    visCode: 40,
    width: 320,
    height: 256,
    sequence: [
      { type: 'SYNC', duration: 4.862 },
      { type: 'GAP', duration: 0.572 },
      { type: 'IMAGE', channel: 'G', duration: 73.216 },
      { type: 'GAP', duration: 0.572 },
      { type: 'IMAGE', channel: 'B', duration: 73.216 },
      { type: 'GAP', duration: 0.572 },
      { type: 'IMAGE', channel: 'R', duration: 73.216 },
      { type: 'GAP', duration: 0.572 },
    ]
  },
  // Scottie 1
  60: {
    name: 'Scottie 1',
    visCode: 60,
    width: 320,
    height: 256,
    sequence: [
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'G', duration: 138.240 },
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'B', duration: 138.240 },
      { type: 'SYNC', duration: 9.0 },
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'R', duration: 138.240 },
    ]
  },
  // Scottie 2
  56: {
    name: 'Scottie 2',
    visCode: 56,
    width: 320,
    height: 256,
    sequence: [
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'G', duration: 88.064 },
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'B', duration: 88.064 },
      { type: 'SYNC', duration: 9.0 },
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'R', duration: 88.064 },
    ]
  },
  // Scottie DX
  76: {
    name: 'Scottie DX',
    visCode: 76,
    width: 320,
    height: 256,
    sequence: [
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'G', duration: 345.600 },
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'B', duration: 345.600 },
      { type: 'SYNC', duration: 9.0 },
      { type: 'GAP', duration: 1.5 },
      { type: 'IMAGE', channel: 'R', duration: 345.600 },
    ]
  },
  // PD Modes
  // PD 50
  93: {
    name: 'PD 50',
    visCode: 93,
    width: 320,
    height: 256,
    sequence: [
      { type: 'SYNC', duration: 20.0 },
      { type: 'GAP', duration: 2.08 },
      { type: 'IMAGE', channel: 'Y', duration: 91.520 },
      { type: 'IMAGE', channel: 'R', duration: 91.520 }, 
      { type: 'IMAGE', channel: 'B', duration: 91.520, emitLine: true },
      { type: 'IMAGE', channel: 'Y', duration: 91.520, emitLine: true },
    ]
  },
  // PD 90
  99: {
    name: 'PD 90',
    visCode: 99,
    width: 320,
    height: 256,
    sequence: [
      { type: 'SYNC', duration: 20.0 },
      { type: 'GAP', duration: 2.08 },
      { type: 'IMAGE', channel: 'Y', duration: 170.240 },
      { type: 'IMAGE', channel: 'R', duration: 170.240 },
      { type: 'IMAGE', channel: 'B', duration: 170.240, emitLine: true },
      { type: 'IMAGE', channel: 'Y', duration: 170.240, emitLine: true },
    ]
  },
  // PD 120 (640x496)
  95: {
    name: 'PD 120',
    visCode: 95,
    width: 640,
    height: 496,
    sequence: [
      { type: 'SYNC', duration: 20.0 },
      { type: 'GAP', duration: 2.08 },
      { type: 'IMAGE', channel: 'Y', duration: 121.600 },
      { type: 'IMAGE', channel: 'R', duration: 121.600 },
      { type: 'IMAGE', channel: 'B', duration: 121.600, emitLine: true },
      { type: 'IMAGE', channel: 'Y', duration: 121.600, emitLine: true },
    ]
  },
  // PD 160 (512x400)
  98: {
    name: 'PD 160',
    visCode: 98,
    width: 512,
    height: 400,
    sequence: [
      { type: 'SYNC', duration: 20.0 },
      { type: 'GAP', duration: 2.08 },
      { type: 'IMAGE', channel: 'Y', duration: 195.584 },
      { type: 'IMAGE', channel: 'R', duration: 195.584 },
      { type: 'IMAGE', channel: 'B', duration: 195.584, emitLine: true },
      { type: 'IMAGE', channel: 'Y', duration: 195.584, emitLine: true },
    ]
  },
  // PD 180 (640x496)
  96: {
    name: 'PD 180',
    visCode: 96,
    width: 640,
    height: 496,
    sequence: [
      { type: 'SYNC', duration: 20.0 },
      { type: 'GAP', duration: 2.08 },
      { type: 'IMAGE', channel: 'Y', duration: 183.040 },
      { type: 'IMAGE', channel: 'R', duration: 183.040 },
      { type: 'IMAGE', channel: 'B', duration: 183.040, emitLine: true },
      { type: 'IMAGE', channel: 'Y', duration: 183.040, emitLine: true },
    ]
  },
  // PD 240 (640x496)
  97: {
    name: 'PD 240',
    visCode: 97,
    width: 640,
    height: 496,
    sequence: [
      { type: 'SYNC', duration: 20.0 },
      { type: 'GAP', duration: 2.08 },
      { type: 'IMAGE', channel: 'Y', duration: 244.480 },
      { type: 'IMAGE', channel: 'R', duration: 244.480 },
      { type: 'IMAGE', channel: 'B', duration: 244.480, emitLine: true },
      { type: 'IMAGE', channel: 'Y', duration: 244.480, emitLine: true },
    ]
  },
  // PD 290 (800x616)
  94: {
    name: 'PD 290',
    visCode: 94,
    width: 800,
    height: 616,
    sequence: [
      { type: 'SYNC', duration: 20.0 },
      { type: 'GAP', duration: 2.08 },
      { type: 'IMAGE', channel: 'Y', duration: 228.800 },
      { type: 'IMAGE', channel: 'R', duration: 228.800 },
      { type: 'IMAGE', channel: 'B', duration: 228.800, emitLine: true },
      { type: 'IMAGE', channel: 'Y', duration: 228.800, emitLine: true },
    ]
  }
};

// Helper to get mode by VIS
export function getMode(vis: number): SSTVMode | undefined {
  return MODES[vis];
}
