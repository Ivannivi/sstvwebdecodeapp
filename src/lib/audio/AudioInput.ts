export type AudioCallback = (buffer: Float32Array) => void;

export class AudioInput {
  private context: AudioContext;
  private source: MediaStreamAudioSourceNode | AudioBufferSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private gain: GainNode;
  public analyser: AnalyserNode;
  private stream: MediaStream | null = null;
  private onAudioProcess: AudioCallback;
  public onEnded?: () => void;
  public isRunning: boolean = false;

  constructor(onAudioProcess: AudioCallback) {
    this.onAudioProcess = onAudioProcess;
    // Prefer standard AudioContext, fallback if needed
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    this.context = new AudioContextClass({ sampleRate: 44100 });
    
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 4096;
    this.analyser.smoothingTimeConstant = 0.5;

    // Mute output to avoid feedback loop or loud noises
    this.gain = this.context.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(this.context.destination);
  }

  async startMicrophone() {
    this.stop();
    await this.ensureContext();
    
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ 
          audio: { 
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false 
          } 
      });
      this.source = this.context.createMediaStreamSource(this.stream);
      this.setupProcessor();
    } catch (err) {
      console.error('Error accessing microphone:', err);
      throw err;
    }
  }

  async startFile(file: File) {
    this.stop();
    await this.ensureContext();

    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await this.context.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    
    this.isRunning = true;

    // Fast processing loop
    let offset = 0;
    // Process ~0.5s of audio per frame (approx 30x speed at 60fps)
    const samplesPerFrame = 22050; 

    const processLoop = () => {
        if (!this.isRunning) return;

        const end = Math.min(offset + samplesPerFrame, channelData.length);
        const chunk = channelData.subarray(offset, end);
        
        this.onAudioProcess(chunk);
        
        offset = end;
        if (offset < channelData.length) {
            requestAnimationFrame(processLoop);
        } else {
            this.stop();
            this.onEnded?.();
        }
    };

    processLoop();
  }

  private async ensureContext() {
    if (this.context.state === 'suspended') {
        await this.context.resume();
    }
  }

  private setupProcessor() {
    if (!this.source) return;

    // Buffer size 4096 gives ~92ms latency at 44.1kHz
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (e) => {
      const inputData = e.inputBuffer.getChannelData(0);
      this.onAudioProcess(inputData);
    };

    this.source.connect(this.processor);
    this.source.connect(this.analyser);
    // Connect to gain (muted) to keep the graph alive
    this.processor.connect(this.gain);
    this.isRunning = true;
  }

  stop() {
    if (this.source) {
      this.source.disconnect();
      if (this.source instanceof AudioBufferSourceNode) {
          try { this.source.stop(); } catch(e) {}
      }
      this.source = null;
    }
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    this.isRunning = false;
  }
  
  getSampleRate() {
      return this.context.sampleRate;
  }
  
  // Optional: Allow unmuting for file playback if desired
  setVolume(value: number) {
      this.gain.gain.value = value;
  }
}
