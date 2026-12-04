// Trabalhador (Web Worker) da IA offline: roda o WebLLM fora da tela principal, para o app não travar enquanto o modelo gera o texto.
import { WebWorkerMLCEngineHandler } from './vendor/web-llm/web-llm.js';
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (msg) => handler.onmessage(msg);
