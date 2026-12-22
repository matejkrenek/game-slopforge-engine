// Music pixelation: lower sample rate and fewer bits. amount 0 = unchanged, 1 = the coarsest
registerProcessor('pixels', class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]; }
  constructor() { super(); this.phase = 1; this.held = [0, 0]; }
  process([input], [output], { amount }) {
    const a = amount[0], step = 1 / (1 + a * 11), levels = Math.pow(2, 12 - 7 * a);
    if (!input.length) return true;
    for (let i = 0; i < output[0].length; i++) {
      this.phase += step;
      const take = this.phase >= 1;
      if (take) this.phase -= 1;
      for (let c = 0; c < output.length; c++) {
        const x = (input[c] ?? input[0])[i];
        if (take) this.held[c] = Math.round(x * levels) / levels;
        output[c][i] = a < 0.005 ? x : this.held[c];
      }
    }
    return true;
  }
});
