import { type SSTVMode, getMode } from './modes';

type DecoderState = 'SEARCHING_VIS' | 'READING_VIS' | 'DECODING_IMAGE';

export class SSTVDecoder {
  private state: DecoderState = 'SEARCHING_VIS';
  private sampleRate: number = 44100;
  private mode: SSTVMode | null = null;

  // Goertzel State
  private windowSize: number = 512;
  private hopSize: number = 128;
  private audioBuffer: Float32Array = new Float32Array(0);
  private bufferPos: number = 0;
  private totalSamplesProcessed: number = 0;

  // VIS Detection State
  private visStartSample: number = -1;
  private visBits: number[] = [];
  
  // Image Decoding State
  private currentSequenceIdx: number = 0;
  private sequenceStartSample: number = 0;
  private currentLine: number = 0;
  private lineBuffer: Uint8ClampedArray | null = null;
  
  // PD mode buffers
  private yBuffer: Uint8ClampedArray | null = null;
  private rBuffer: Uint8ClampedArray | null = null;
  private bBuffer: Uint8ClampedArray | null = null;
  
  // Sync tracking
  private lastFreq: number = 0;
  private inSyncPulse: boolean = false;
  
  // Diagnostic counters
  private lineStartSamples: number[] = [];
  private syncCorrections: number = 0;
  
  public skewMs: number = 0;
  public debugMode: boolean = false;

  public onModeDetected?: (mode: SSTVMode) => void;
  public onLineDecoded?: (y: number, data: Uint8ClampedArray) => void;
  public onFinished?: () => void;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.audioBuffer = new Float32Array(this.windowSize * 2);
  }

  setSampleRate(rate: number) {
    this.sampleRate = rate;
    this.audioBuffer = new Float32Array(this.windowSize * 2);
  }

  reset() {
    this.state = 'SEARCHING_VIS';
    this.mode = null;
    this.bufferPos = 0;
    this.totalSamplesProcessed = 0;
    this.audioBuffer.fill(0);
    this.lineStartSamples = [];
    this.syncCorrections = 0;
  }

  process(buffer: Float32Array) {
    for (let i = 0; i < buffer.length; i++) {
      this.audioBuffer[this.bufferPos] = buffer[i];
      this.bufferPos++;
      
      // Analyze every hopSize samples
      if (this.bufferPos >= this.windowSize && (this.bufferPos - this.windowSize) % this.hopSize === 0) {
        const freq = this.detectFrequency();
        const sampleIndex = this.totalSamplesProcessed + i;
        
        if (freq > 0) {
          this.processFrequency(freq, sampleIndex);
        }
      }
      
      // Wrap buffer
      if (this.bufferPos >= this.audioBuffer.length) {
        this.audioBuffer.copyWithin(0, this.bufferPos - this.windowSize, this.bufferPos);
        this.bufferPos = this.windowSize;
      }
    }
    
    this.totalSamplesProcessed += buffer.length;
  }

  private detectFrequency(): number {
    const startIdx = this.bufferPos - this.windowSize;
    
    // Test SSTV frequencies
    const testFreqs = [1100, 1200, 1300, 1500, 1700, 1900, 2100, 2300];
    let maxMag = 0;
    let detectedFreq = 0;
    
    for (const freq of testFreqs) {
      const mag = this.goertzel(freq, startIdx);
      if (mag > maxMag) {
        maxMag = mag;
        detectedFreq = freq;
      }
    }
    
    // Fine-tune always (removed threshold to catch extremely weak signals)
    // We rely on the VIS detection logic (duration/parity) to filter noise.
    if (maxMag > 0.000001) {
      for (let f = detectedFreq - 40; f <= detectedFreq + 40; f += 20) {
        const mag = this.goertzel(f, startIdx);
        if (mag > maxMag) {
          maxMag = mag;
          detectedFreq = f;
        }
      }
    }
    
    // Return frequency regardless of magnitude (unless it's literally 0)
    // This ensures we pass even the faintest signals to the state machine.
    return detectedFreq;
  }

  private goertzel(targetFreq: number, startIdx: number): number {
    const k = Math.round(this.windowSize * targetFreq / this.sampleRate);
    const omega = (2 * Math.PI * k) / this.windowSize;
    const coeff = 2 * Math.cos(omega);
    
    let s0 = 0, s1 = 0, s2 = 0;
    
    for (let i = 0; i < this.windowSize; i++) {
      const windowVal = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (this.windowSize - 1));
      const sample = this.audioBuffer[startIdx + i] * windowVal;
      
      s0 = sample + coeff * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    
    const real = s1 - s2 * Math.cos(omega);
    const imag = s2 * Math.sin(omega);
    
    return Math.sqrt(real * real + imag * imag) / this.windowSize;
  }

  private processFrequency(freq: number, sampleIndex: number) {
    switch (this.state) {
      case 'SEARCHING_VIS':
        this.detectVisStart(freq, sampleIndex);
        break;
      case 'READING_VIS':
        this.readVis(freq, sampleIndex);
        break;
      case 'DECODING_IMAGE':
        this.decodeImage(freq, sampleIndex);
        break;
    }
    
    this.lastFreq = freq;
  }

  private detectVisStart(freq: number, sampleIndex: number) {
    // Widen tolerance to 100Hz to catch off-pitch signals (e.g. 1140Hz)
    if (Math.abs(freq - 1200) < 100) {
      if (this.visStartSample === -1) {
        this.visStartSample = sampleIndex;
      } else {
        const duration = (sampleIndex - this.visStartSample) / this.sampleRate;
        if (duration >= 0.1) {
          if (this.debugMode) console.log('VIS leader detected at sample', sampleIndex);
          this.state = 'READING_VIS';
          this.visBits = new Array(8).fill(0);
        }
      }
    } else {
      this.visStartSample = -1;
    }
  }

  private readVis(freq: number, sampleIndex: number) {
    if (this.visStartSample === -1) {
      this.visStartSample = sampleIndex;
      return;
    }
    
    const elapsed = (sampleIndex - this.visStartSample) / this.sampleRate;
    
    if (elapsed > 0.65) {
      this.finalizeVis();
      return;
    }
    
    const bitTime = elapsed - 0.31;
    if (bitTime >= 0) {
      const bitIndex = Math.floor(bitTime / 0.03);
      
      if (bitIndex >= 0 && bitIndex < 8) {
        if (Math.abs(freq - 1100) < Math.abs(freq - 1300)) {
          this.visBits[bitIndex]++;
        } else {
          this.visBits[bitIndex]--;
        }
      }
    }
  }

  private finalizeVis() {
    let code = 0;
    let parity = 0;
    
    for (let i = 0; i < 7; i++) {
      const bit = this.visBits[i] > 0 ? 1 : 0;
      code |= (bit << i);
      if (bit) parity++;
    }
    
    const parityBit = this.visBits[7] > 0 ? 1 : 0;
    
    if ((parity % 2) === parityBit) {
      const mode = getMode(code);
      if (mode) {
        console.log('✓ Mode detected:', mode.name, `(VIS ${code})`);
        this.mode = mode;
        this.onModeDetected?.(mode);
        this.startDecodingImage();
        return;
      }
    }
    
    console.log('✗ VIS decode failed. Code:', code);
    this.reset();
  }

  private startDecodingImage() {
    this.state = 'DECODING_IMAGE';
    this.currentLine = 0;
    this.currentSequenceIdx = 0;
    this.sequenceStartSample = this.totalSamplesProcessed;
    this.lineStartSamples = [this.sequenceStartSample];
    
    if (this.debugMode) {
      console.log('Image decoding started at sample', this.sequenceStartSample);
      console.log('Sample rate:', this.sampleRate);
    }
    
    if (this.mode) {
      this.lineBuffer = new Uint8ClampedArray(this.mode.width * 4);
      this.lineBuffer.fill(0);
      for (let i = 3; i < this.lineBuffer.length; i += 4) {
        this.lineBuffer[i] = 255;
      }
      
      if (this.isPDMode()) {
        this.yBuffer = new Uint8ClampedArray(this.mode.width);
        this.rBuffer = new Uint8ClampedArray(this.mode.width);
        this.bBuffer = new Uint8ClampedArray(this.mode.width);
      }
    }
  }

  private isPDMode(): boolean {
    return this.mode?.name.startsWith('PD') || false;
  }

  private decodeImage(freq: number, sampleIndex: number) {
    if (!this.mode || !this.lineBuffer) return;

    // CRITICAL: Calculate elapsed time from CURRENT sequence start
    const elapsedSamples = sampleIndex - this.sequenceStartSample;
    const elapsedMs = (elapsedSamples / this.sampleRate) * 1000;
    
    // Find which part of the sequence we're in
    let accumulatedMs = 0;
    let partIndex = -1;
    
    for (let i = 0; i < this.mode.sequence.length; i++) {
      if (elapsedMs < accumulatedMs + this.mode.sequence[i].duration) {
        partIndex = i;
        break;
      }
      accumulatedMs += this.mode.sequence[i].duration;
    }
    
    // Check if sequence completed
    const totalSequenceMs = this.mode.sequence.reduce((sum, p) => sum + p.duration, 0);
    
    if (elapsedMs >= totalSequenceMs || partIndex === -1) {
      // Sequence complete - emit line and reset
      if (!this.isPDMode()) {
        this.emitLine();
        this.currentLine++;
        
        if (this.currentLine >= this.mode.height) {
          this.printDiagnostics();
          this.onFinished?.();
          this.reset();
          return;
        }
        
        this.lineBuffer.fill(0);
        for (let i = 3; i < this.lineBuffer.length; i += 4) {
          this.lineBuffer[i] = 255;
        }
      }
      
      // CRITICAL: Reset sequence start to current position
      this.sequenceStartSample = sampleIndex;
      this.lineStartSamples.push(sampleIndex);
      this.currentSequenceIdx = 0;
      
      if (this.debugMode && this.currentLine % 10 === 0) {
        console.log(`Line ${this.currentLine}: started at sample ${sampleIndex}, elapsed was ${elapsedMs.toFixed(2)}ms`);
      }
      
      return;
    }
    
    const part = this.mode.sequence[partIndex];
    const timeInPart = elapsedMs - accumulatedMs + this.skewMs;
    
    // Sync detection and correction
    if (part.type === 'SYNC') {
      if (Math.abs(freq - 1200) < 50) {
        this.inSyncPulse = true;
      } else if (this.inSyncPulse && freq > 1400) {
        // Rising edge detected - sync ended
        this.inSyncPulse = false;
        
        const expectedEndSample = this.sequenceStartSample + ((accumulatedMs + part.duration) / 1000 * this.sampleRate);
        const drift = sampleIndex - expectedEndSample;
        const driftMs = (drift / this.sampleRate) * 1000;
        
        // Correct if drift is within reasonable bounds
        if (Math.abs(driftMs) < 10) {
          this.sequenceStartSample = sampleIndex - ((accumulatedMs + part.duration) / 1000 * this.sampleRate);
          this.syncCorrections++;
          
          if (this.debugMode) {
            console.log(`Sync correction: drift=${driftMs.toFixed(2)}ms at line ${this.currentLine}`);
          }
        }
      }
    }
    
    // Image data decoding
    if (part.type === 'IMAGE' && part.channel && timeInPart >= 0 && timeInPart <= part.duration) {
      const x = Math.floor((timeInPart / part.duration) * this.mode.width);
      
      if (x >= 0 && x < this.mode.width) {
        let val = ((freq - 1500) / (2300 - 1500)) * 255;
        val = Math.max(0, Math.min(255, val));
        
        if (this.isPDMode()) {
          if (part.channel === 'Y' && this.yBuffer) this.yBuffer[x] = val;
          if (part.channel === 'R' && this.rBuffer) this.rBuffer[x] = val;
          if (part.channel === 'B' && this.bBuffer) this.bBuffer[x] = val;
          
          if ((part as any).emitLine && x === this.mode.width - 1) {
            this.emitPDLine();
            this.currentLine++;
            
            if (this.currentLine >= this.mode.height) {
              this.printDiagnostics();
              this.onFinished?.();
              this.reset();
              return;
            }
            
            if (this.yBuffer && this.rBuffer && this.bBuffer) {
              this.yBuffer.fill(0);
              this.rBuffer.fill(0);
              this.bBuffer.fill(0);
            }
          }
        } else {
          const idx = x * 4;
          if (part.channel === 'R') this.lineBuffer[idx] = val;
          if (part.channel === 'G') this.lineBuffer[idx + 1] = val;
          if (part.channel === 'B') this.lineBuffer[idx + 2] = val;
          if (part.channel === 'Y') {
            this.lineBuffer[idx] = val;
            this.lineBuffer[idx + 1] = val;
            this.lineBuffer[idx + 2] = val;
          }
          this.lineBuffer[idx + 3] = 255;
        }
      }
    }
    
    this.currentSequenceIdx = partIndex;
  }

  private emitLine() {
    if (this.onLineDecoded && this.lineBuffer) {
      this.onLineDecoded(this.currentLine, new Uint8ClampedArray(this.lineBuffer));
    }
  }

  private emitPDLine() {
    if (!this.onLineDecoded || !this.lineBuffer || !this.yBuffer || !this.rBuffer || !this.bBuffer || !this.mode) {
      return;
    }
    
    for (let x = 0; x < this.mode.width; x++) {
      const y = this.yBuffer[x];
      const ry = this.rBuffer[x] - 128;
      const by = this.bBuffer[x] - 128;
      
      let r = y + ry;
      let g = y - 0.51 * ry - 0.186 * by;
      let b = y + by;
      
      r = Math.max(0, Math.min(255, r));
      g = Math.max(0, Math.min(255, g));
      b = Math.max(0, Math.min(255, b));
      
      const idx = x * 4;
      this.lineBuffer[idx] = r;
      this.lineBuffer[idx + 1] = g;
      this.lineBuffer[idx + 2] = b;
      this.lineBuffer[idx + 3] = 255;
    }
    
    this.onLineDecoded(this.currentLine, new Uint8ClampedArray(this.lineBuffer));
  }

  private printDiagnostics() {
    if (!this.mode) return;
    
    console.log('\n=== Decoding Diagnostics ===');
    console.log('Mode:', this.mode.name);
    console.log('Sample Rate:', this.sampleRate);
    console.log('Total Lines:', this.currentLine);
    console.log('Sync Corrections:', this.syncCorrections);
    
    if (this.lineStartSamples.length > 1) {
      const intervals = [];
      for (let i = 1; i < Math.min(10, this.lineStartSamples.length); i++) {
        const interval = this.lineStartSamples[i] - this.lineStartSamples[i - 1];
        intervals.push(interval);
      }
      
      const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const expectedInterval = this.mode.sequence.reduce((sum, p) => sum + p.duration, 0) / 1000 * this.sampleRate;
      const deviation = ((avgInterval - expectedInterval) / expectedInterval * 100).toFixed(2);
      
      console.log('Avg samples per line:', avgInterval.toFixed(1));
      console.log('Expected samples per line:', expectedInterval.toFixed(1));
      console.log('Deviation:', deviation + '%');
      
      if (Math.abs(parseFloat(deviation)) > 5) {
        console.warn('⚠️  Large deviation detected! Possible sample rate mismatch.');
        console.warn('   Check that audio sample rate matches decoder sample rate.');
      }
    }
    console.log('===========================\n');
  }
}
