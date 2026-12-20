/**
 * AudioWorkletProcessor dédié à la capture microphone temps réel d'Ada.
 * Remplace ScriptProcessorNode (déprécié) en regroupant des blocs PCM Float32
 * d'environ 100 ms hors du thread principal.
 */
class AdaPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = Math.max(512, Math.round(sampleRate * 0.1));
    this.buffer = new Float32Array(this.bufferSize);
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const channel = input[0];
    let idx = 0;
    while (idx < channel.length) {
      const remaining = this.bufferSize - this.offset;
      const toCopy = Math.min(remaining, channel.length - idx);
      this.buffer.set(channel.subarray(idx, idx + toCopy), this.offset);
      this.offset += toCopy;
      idx += toCopy;

      if (this.offset >= this.bufferSize) {
        const chunk = this.buffer.slice(0);
        this.port.postMessage(chunk, [chunk.buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('ada-pcm-capture', AdaPcmCaptureProcessor);
