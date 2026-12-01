// Real wall-clock time for the viewer benchmark (npm run bench:clock, port 5180).
// A headless browser started with --virtual-time-budget fakes performance.now(), so the benchmark
// (?bench=N&clock=http://localhost:5180/) asks this server for the time instead.
//
// Example (Chrome headless, software rendering is dominated by pixel work like the lights add):
//   chrome --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --virtual-time-budget=500000 \
//     --window-size=720,460 --dump-dom "http://localhost:5173/?night&cam=0,3.4,-1.2&look=-2.5,3.9,-5&bench=2&matrix=4&clock=http://localhost:5180/"
// and read the #bench line of the printed DOM.
import http from 'node:http';

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  res.end(String(performance.timeOrigin + performance.now()));
}).listen(5180, () => console.log('clock on http://localhost:5180/'));
