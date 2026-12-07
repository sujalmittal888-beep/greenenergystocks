/**
 * MLP in TensorFlow.js with Paper 2's configuration: hidden layers 100 → 50, ReLU, Adam (lr 0.001),
 * early stopping. Linear output + MSE for regression, softmax + categorical cross-entropy for classification.
 * Validation for early stopping is the LAST 15% of the training rows in time order (never random).
 */
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import * as tfl from '@tensorflow/tfjs-layers';
import { mulberry32 } from '../stats/util';

let ready: Promise<unknown> | null = null;
export interface AsyncPredictor { predict(X: number[][]): Promise<number[][]>; dispose(): void }

export async function fitMLP(X: number[][], Y: number[][], classify: boolean, seed: number, maxEpochs = 300, patience = 20): Promise<AsyncPredictor> {
  ready ??= tf.setBackend('cpu').then(() => tf.ready());
  await ready;
  const n = X.length, p = X[0]!.length, K = Y[0]!.length;
  const nVal = Math.max(4, Math.round(n * 0.15)), nTr = n - nVal; // rows arrive sorted by time
  const order = Array.from({ length: nTr }, (_, i) => i);
  const rng = mulberry32(seed);
  for (let i = nTr - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
  const init = (s: number) => tfl.initializers.glorotUniform({ seed: seed + s });
  const model = tfl.sequential({
    layers: [
      tfl.layers.dense({ inputShape: [p], units: 100, activation: 'relu', kernelInitializer: init(1) }),
      tfl.layers.dense({ units: 50, activation: 'relu', kernelInitializer: init(2) }),
      tfl.layers.dense({ units: K, activation: classify ? 'softmax' : 'linear', kernelInitializer: init(3) }),
    ],
  });
  model.compile({ optimizer: tf.train.adam(0.001), loss: classify ? 'categoricalCrossentropy' : 'meanSquaredError' });
  const xt = tf.tensor2d(order.map((i) => X[i]!)), yt = tf.tensor2d(order.map((i) => Y[i]!));
  const xv = tf.tensor2d(X.slice(nTr)), yv = tf.tensor2d(Y.slice(nTr));
  let best = Infinity, wait = 0, bestW: tf.Tensor[] | null = null;
  await model.fit(xt, yt, {
    epochs: maxEpochs, batchSize: 16, shuffle: false, verbose: 0, validationData: [xv, yv],
    callbacks: {
      onEpochEnd: async (_e, logs) => {
        const v = logs?.val_loss as number;
        if (v < best - 1e-5) { best = v; wait = 0; bestW?.forEach((w) => w.dispose()); bestW = model.getWeights().map((w) => w.clone()); }
        else if (++wait >= patience) model.stopTraining = true;
      },
    },
  });
  if (bestW) { model.setWeights(bestW); (bestW as tf.Tensor[]).forEach((w) => w.dispose()); }
  tf.dispose([xt, yt, xv, yv]);
  return {
    predict: async (Xn) => {
      const t = tf.tensor2d(Xn), out = model.predict(t, { batchSize: 512 }) as tf.Tensor;
      const arr = (await out.array()) as number[][];
      tf.dispose([t, out]);
      return arr;
    },
    dispose: () => model.dispose(),
  };
}
