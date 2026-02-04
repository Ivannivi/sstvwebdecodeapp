import React, { useEffect, useRef, useState } from 'react';
import { AudioInput } from './lib/audio/AudioInput';
import { SSTVDecoder } from './lib/sstv/SSTVDecoder';
import './App.css';

function App() {
  const [status, setStatus] = useState('Idle');
  const [currentMode, setCurrentMode] = useState<string>('-');
  const [isRunning, setIsRunning] = useState(false);
  
  const audioInputRef = useRef<AudioInput | null>(null);
  const decoderRef = useRef<SSTVDecoder | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spectrumRef = useRef<HTMLCanvasElement>(null);
  
  useEffect(() => {
      // Init Decoder
      const decoder = new SSTVDecoder(44100);
      decoder.onModeDetected = (mode) => {
          setCurrentMode(mode.name);
          setStatus(`Receiving ${mode.name}...`);
          // Resize canvas if needed
          if (canvasRef.current) {
              canvasRef.current.width = mode.width;
              canvasRef.current.height = mode.height;
              // Clear
              const ctx = canvasRef.current.getContext('2d');
              ctx?.clearRect(0, 0, mode.width, mode.height);
          }
      };
      
      decoder.onLineDecoded = (y, data) => {
          if (canvasRef.current) {
              const ctx = canvasRef.current.getContext('2d');
              if (ctx) {
                  const imageData = new ImageData(data as any, canvasRef.current.width, 1);
                  ctx.putImageData(imageData, 0, y);
              }
          }
      };
      
      decoderRef.current = decoder;
      
      // Init Audio Input
      const audioInput = new AudioInput((buffer) => {
          decoder.process(buffer);
      });
      
      // Ensure decoder uses the actual sample rate of the AudioContext (e.g. 48000 vs 44100)
      decoder.setSampleRate(audioInput.getSampleRate());
      
      audioInput.onEnded = () => {
          setIsRunning(false);
          setStatus('File finished');
      };
      audioInputRef.current = audioInput;
      
      return () => {
          audioInput.stop();
      };
  }, []);

  const startMic = async () => {
      try {
          await audioInputRef.current?.startMicrophone();
          setIsRunning(true);
          setStatus('Listening (Mic)...');
          decoderRef.current?.reset();
          setCurrentMode('-');
      } catch(e) {
          console.error(e);
          setStatus('Error accessing Mic');
      }
  };
  
  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files[0]) {
          const file = e.target.files[0];
          setStatus(`Loading ${file.name}...`);
          try {
              await audioInputRef.current?.startFile(file);
              setIsRunning(true);
              setStatus(`Playing ${file.name}...`);
              decoderRef.current?.reset();
              setCurrentMode('-');
          } catch(err) {
              console.error(err);
              setStatus('Error loading file');
          }
          // Reset value to allow re-selecting the same file
          e.target.value = '';
      }
  };
  
  const stop = () => {
      audioInputRef.current?.stop();
      setIsRunning(false);
      setStatus('Stopped');
  };

  const handleDownload = () => {
      if (canvasRef.current) {
          const link = document.createElement('a');
          link.download = `sstv-decode-${new Date().toISOString()}.png`;
          link.href = canvasRef.current.toDataURL();
          link.click();
      }
  };

  const handleSkewChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = parseFloat(e.target.value);
      if (decoderRef.current) {
          decoderRef.current.skewMs = val;
      }
  };

  // Spectrum Visualizer
  useEffect(() => {
      let animationId: number;
      
      const drawSpectrum = () => {
          if (spectrumRef.current && audioInputRef.current?.analyser && audioInputRef.current.isRunning) {
              const canvas = spectrumRef.current;
              const ctx = canvas.getContext('2d');
              const analyser = audioInputRef.current.analyser;
              
              if (ctx) {
                  const bufferLength = analyser.frequencyBinCount;
                  const dataArray = new Uint8Array(bufferLength);
                  analyser.getByteFrequencyData(dataArray);
                  
                  ctx.fillStyle = '#1a1a1a';
                  ctx.fillRect(0, 0, canvas.width, canvas.height);
                  
                  const barWidth = (canvas.width / bufferLength) * 2.5;
                  let barHeight;
                  let x = 0;
                  
                  for(let i = 0; i < bufferLength; i++) {
                      barHeight = dataArray[i] / 2;
                      
                      // Color based on SSTV Frequencies
                      // 1200Hz (Sync) -> Reddish
                      // 1500Hz (Black) -> Dark Grey
                      // 1900Hz (Leader) -> Orange
                      // 2300Hz (White) -> White
                      // We need to map index to frequency. Freq = i * SampleRate / FFTSize
                      // SampleRate = 44100, FFT = 4096. Bin width = 10.7 Hz.
                      const freq = i * 44100 / 4096;
                      
                      if (Math.abs(freq - 1200) < 50) ctx.fillStyle = 'rgb(255, 50, 50)';
                      else if (Math.abs(freq - 1500) < 50) ctx.fillStyle = 'rgb(100, 100, 100)';
                      else if (Math.abs(freq - 1900) < 50) ctx.fillStyle = 'rgb(255, 165, 0)';
                      else if (Math.abs(freq - 2300) < 50) ctx.fillStyle = 'rgb(255, 255, 255)';
                      else ctx.fillStyle = `rgb(50, 50, ${barHeight + 100})`;

                      ctx.fillRect(x, canvas.height - barHeight, barWidth, barHeight);
                      
                      x += barWidth + 1;
                  }
              }
          }
          animationId = requestAnimationFrame(drawSpectrum);
      };
      
      drawSpectrum();
      return () => cancelAnimationFrame(animationId);
  }, []);

  return (
      <div className="container">
        <h1>SSTV Web Decoder</h1>
        <div className="controls">
            <button onClick={startMic} disabled={isRunning}>Start Microphone</button>
            <div className="file-input-wrapper">
                <label>Or select file:</label>
                <input type="file" onChange={handleFile} accept="audio/*" disabled={isRunning} />
            </div>
            <button onClick={stop} disabled={!isRunning} className="stop-btn">Stop</button>
            <button onClick={handleDownload} disabled={currentMode === '-'}>Download Image</button>
        </div>

        <div className="controls">
            <label style={{color: 'white'}}>Fine Tune (Shift Left/Right):</label>
            <input 
                type="range" 
                min="-50" 
                max="50" 
                step="0.1" 
                defaultValue="0" 
                onChange={handleSkewChange} 
                style={{width: '200px'}}
            />
        </div>
        
        <div className="status-panel">
            <div className="status-item">Status: <strong>{status}</strong></div>
            <div className="status-item">Mode: <strong>{currentMode}</strong></div>
        </div>
        
        <div className="display-area">
            <div className="canvas-wrapper">
                <canvas ref={canvasRef} width={320} height={256} className="sstv-canvas" />
                {!isRunning && currentMode === '-' && <div className="placeholder-text">Waiting for signal...</div>}
            </div>
            
            <div className="spectrum-wrapper">
                <h3>Spectrum</h3>
                <canvas ref={spectrumRef} width={800} height={100} className="spectrum-canvas" />
            </div>
        </div>
      </div>
  );
}

export default App;
