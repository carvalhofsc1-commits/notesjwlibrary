// 6.16.77: a parte da transcrição rápida das Anotações que roda junto do som (AudioWorklet): entrega ao app o que o microfone ouve, em quadros de
// 40 ms, sem buracos entre um e outro. O corte em trechos e o envio ficam no app.js (transcreverRapido).
class MicrofoneAudio extends AudioWorkletProcessor {
  constructor() {
    super();
    this.tamanho = Math.round(sampleRate * 0.04);
    this.novo();
  }
  novo() {
    this.quadro = new Float32Array(this.tamanho);
    this.n = 0;
  }
  process(entradas) {
    const som = entradas[0] && entradas[0][0];
    if (!som) return true;
    for (let i = 0; i < som.length; i++) {
      this.quadro[this.n++] = som[i];
      if (this.n === this.tamanho) {
        this.port.postMessage(this.quadro, [this.quadro.buffer]);
        this.novo();
      }
    }
    return true;
  }
}
registerProcessor('microfone-audio', MicrofoneAudio);
