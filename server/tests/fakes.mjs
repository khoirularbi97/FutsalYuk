import http from 'node:http';
import S3rver from 's3rver';
const state = {};
http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    const j = body ? JSON.parse(body) : {};
    const send = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (req.headers.authorization !== 'Basic ' + Buffer.from('SB-test:').toString('base64')) return send({ status_code: '401', status_message: 'unauthorized' });
    let m;
    if (req.url === '/v2/charge') {
      const id = j.transaction_details.order_id;
      state[id] = { transaction_status: 'pending', gross_amount: j.transaction_details.gross_amount.toFixed(2), transaction_id: 'tx-' + id, order_id: id };
      return send({ status_code: '201', transaction_id: 'tx-' + id, qr_string: '00020101021226QRIS-' + id, actions: [{ name: 'generate-qr-code', url: 'http://fake/qr/' + id }] });
    }
    if ((m = req.url.match(/^\/v2\/([^/]+)\/status$/))) return send(state[decodeURIComponent(m[1])] || { status_code: '404' });
    if ((m = req.url.match(/^\/v2\/([^/]+)\/cancel$/))) { const s = state[decodeURIComponent(m[1])]; if (s) s.transaction_status = 'cancel'; return send({ status_code: '200' }); }
    if ((m = req.url.match(/^\/_set\/([^/]+)\/(\w+)$/))) { state[decodeURIComponent(m[1])].transaction_status = m[2]; return send({ ok: true }); }
    send({ status_code: '404' });
  });
}).listen(4100);
await new S3rver({ port: 4569, address: '127.0.0.1', silent: true, directory: '/tmp/s3data' }).run();
console.log('fakes up');
