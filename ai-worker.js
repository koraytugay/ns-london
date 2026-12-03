importScripts('data.js', 'ai.js');
onmessage = (e) => postMessage({ id: e.data.id, move: self.NSLAI.choose(e.data.input) });
