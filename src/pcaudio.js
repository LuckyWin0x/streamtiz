// Transforme le son brut envoyé par le programme natif en piste audio publiable.
const WORKLET = `
registerProcessor('pc-audio', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 48000; this.buf = [new Float32Array(this.size), new Float32Array(this.size)];
    this.r = 0; this.n = 0; this.playing = false;
    this.port.onmessage = ({ data }) => {
      for (let i = 0; i < data.length; i += 2) {
        if (this.n === this.size) { this.r = (this.r + 1) % this.size; this.n--; }
        const w = (this.r + this.n) % this.size;
        this.buf[0][w] = data[i]; this.buf[1][w] = data[i + 1]; this.n++;
      }
      // Trop de retard : on rattrape pour rester calé sur l'image
      if (this.n > 9600) { this.r = (this.r + this.n - 1920) % this.size; this.n = 1920; }
    };
  }
  process(_, [out]) {
    if (!this.playing && this.n >= 1920) this.playing = true; // 40 ms d'avance contre les coupures
    if (!this.playing) return true;
    const len = out[0].length;
    if (this.n < len) { this.playing = false; return true; }
    for (let i = 0; i < len; i++) {
      out[0][i] = this.buf[0][this.r]; out[1][i] = this.buf[1][this.r];
      this.r = (this.r + 1) % this.size;
    }
    this.n -= len;
    return true;
  }
});`;

export async function capturePcAudio() {
  const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
  let off = () => {};
  const stop = () => { off(); window.api.stopAudio(); if (ctx.state !== 'closed') ctx.close(); };
  try {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(ctx, 'pc-audio', { numberOfInputs: 0, outputChannelCount: [2] });
    const dest = new MediaStreamAudioDestinationNode(ctx, { channelCount: 2 });
    node.connect(dest);
    off = window.api.onAudio(bytes => {
      const pcm = new Float32Array(bytes.slice().buffer);
      node.port.postMessage(pcm, [pcm.buffer]);
    });
    await window.api.startAudio();
    await ctx.resume();
    return { track: dest.stream.getAudioTracks()[0], stop };
  } catch (e) { stop(); throw e; }
}
